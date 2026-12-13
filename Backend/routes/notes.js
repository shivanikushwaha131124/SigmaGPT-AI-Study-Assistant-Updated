import express from "express";
import multer from "multer";
import mongoose from "mongoose";
import TopicNote from "../models/TopicNote.js";
import Thread from "../models/Thread.js";
import { protect } from "../middleware/auth.js";
import { getGeminiTopicNotesResponse } from "../utils/gemini.js";
import { extractPdfWithPages } from "../utils/pdfParser.js";
import { memoryThreads, memoryTopicNotes } from "../utils/memoryStore.js";

const router = express.Router();
const isDbConnected = () => mongoose.connection.readyState === 1;

const pdfUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (file.mimetype === "application/pdf") {
            cb(null, true);
        } else {
            cb(new Error("Only PDF files are allowed"));
        }
    }
});

const handleMulter = (uploader) => (req, res, next) => {
    uploader(req, res, (err) => {
        if (err) {
            const msg = err.code === "LIMIT_FILE_SIZE"
                ? "PDF exceeds maximum 10MB file size."
                : err.message || "Invalid PDF file";
            return res.status(400).json({ error: msg });
        }
        return next();
    });
};

router.use(protect);

// Get all saved topic notes for current user
router.get("/", async (req, res) => {
    try {
        const items = isDbConnected()
            ? await TopicNote.find({ userId: req.userId }).sort({ createdAt: -1 })
            : memoryTopicNotes.findByUser(req.userId);
        return res.json(items);
    } catch (err) {
        console.error("Fetch topic notes error:", err);
        return res.status(500).json({ error: "Failed to fetch saved topic notes" });
    }
});

// Generate topic-wise notes from subject OR existing thread PDF
router.post("/generate", async (req, res) => {
    const { subject = "", threadId = "" } = req.body || {};

    try {
        let pdfText = "";
        let pdfPages = [];
        let pdfName = "";

        if (typeof threadId === "string" && threadId.trim()) {
            const thread = isDbConnected()
                ? await Thread.findOne({ threadId: threadId.trim(), userId: req.userId })
                : memoryThreads.findOne(threadId.trim(), req.userId);
            if (thread && thread.pdfContext) {
                pdfText = thread.pdfContext;
                pdfPages = Array.isArray(thread.pdfPages) ? thread.pdfPages : [];
                pdfName = thread.pdfName || "";
            }
        }

        const cleanSubject = String(subject || "").trim();
        if (!pdfText && !cleanSubject) {
            return res.status(400).json({
                error: "Please enter a subject/topic or select/upload a PDF to generate notes."
            });
        }

        const generated = await getGeminiTopicNotesResponse({
            subject: cleanSubject,
            pdfText,
            pdfPages,
            pdfName
        });

        return res.json({
            ...generated,
            sourceType: pdfText ? "pdf" : "subject",
            subject: cleanSubject,
            pdfName,
            threadId: pdfText ? threadId : ""
        });
    } catch (err) {
        console.error("Generate topic notes error:", err);
        return res.status(500).json({ error: err.message || "Failed to generate topic-wise notes" });
    }
});

// Upload a PDF directly in Topic Notes and generate notes with exact page references
router.post("/upload-pdf", handleMulter(pdfUpload.single("pdf")), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: "Please select a PDF file to upload." });
    }

    try {
        const {
            text: pdfText,
            pages: pdfPages,
            totalPages,
            extractedPagesCount,
            wasTruncated
        } = await extractPdfWithPages(req.file.buffer);
        if (!pdfText) {
            return res.status(400).json({ error: "Could not extract readable text from this PDF." });
        }

        const generated = await getGeminiTopicNotesResponse({
            subject: req.body?.subject ? String(req.body.subject).trim() : "",
            pdfText,
            pdfPages,
            pdfName: req.file.originalname
        });

        return res.json({
            ...generated,
            sourceType: "pdf",
            subject: req.body?.subject ? String(req.body.subject).trim() : "",
            pdfName: req.file.originalname,
            threadId: "",
            totalPages,
            extractedPagesCount,
            wasTruncated
        });
    } catch (err) {
        console.error("PDF topic notes error:", err);
        const status = /not a valid PDF|empty PDF/i.test(err.message || "") ? 400 : 500;
        return res.status(status).json({ error: err.message || "Failed to process PDF for notes" });
    }
});

// Save a generated topic-wise notes pack
router.post("/", async (req, res) => {
    const {
        title,
        sourceType = "subject",
        subject = "",
        pdfName = "",
        threadId = "",
        disclaimer = "",
        topics
    } = req.body || {};

    if (!title || !String(title).trim() || !Array.isArray(topics) || topics.length === 0) {
        return res.status(400).json({ error: "Notes title and at least one topic block are required." });
    }

    const payload = {
        userId: req.userId,
        title: String(title).trim(),
        sourceType: sourceType === "pdf" ? "pdf" : "subject",
        subject: String(subject || "").trim(),
        pdfName: String(pdfName || "").trim(),
        threadId: String(threadId || "").trim(),
        disclaimer: String(
            disclaimer || "Exam-oriented practice questions are study aids and do not guarantee appearance on any exam."
        ).trim(),
        topics
    };

    try {
        if (isDbConnected()) {
            const saved = await TopicNote.create(payload);
            return res.status(201).json(saved);
        }
        const saved = memoryTopicNotes.create(payload);
        return res.status(201).json(saved);
    } catch (err) {
        console.error("Save topic notes error:", err);
        return res.status(500).json({ error: "Failed to save topic notes" });
    }
});

// Delete saved topic notes
router.delete("/:id", async (req, res) => {
    try {
        const deleted = isDbConnected()
            ? await TopicNote.findOneAndDelete({ _id: req.params.id, userId: req.userId })
            : memoryTopicNotes.deleteOne(req.params.id, req.userId);

        if (!deleted) {
            return res.status(404).json({ error: "Saved topic note not found" });
        }
        return res.json({ success: true });
    } catch (err) {
        console.error("Delete topic note error:", err);
        return res.status(500).json({ error: "Failed to delete saved topic note" });
    }
});

export default router;
