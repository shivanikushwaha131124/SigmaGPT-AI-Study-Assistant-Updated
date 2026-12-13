import express from "express";
import multer from "multer";
import mongoose from "mongoose";
import Thread from "../models/Thread.js";
import { protect } from "../middleware/auth.js";
import {
    getGeminiAPIResponse,
    getGeminiExplainResponse,
    getGeminiImageAnalysis,
    EXPLAIN_ACTIONS,
    IMAGE_TASKS,
    AI_PERSONAS
} from "../utils/gemini.js";
import { extractPdfWithPages, selectRelevantPdfContext } from "../utils/pdfParser.js";
import { memoryThreads } from "../utils/memoryStore.js";

const isDbConnected = () => mongoose.connection.readyState === 1;
const router = express.Router();

const ALLOWED_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"]);
const MAX_PERSISTED_IMAGE_BASE64_CHARS = 350000; // ~260KB raw binary cap inside MongoDB Thread documents

const detectImageMimeFromMagicBytes = (buffer) => {
    if (!buffer || buffer.length < 12) return null;
    // PNG: 89 50 4E 47
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
        return "image/png";
    }
    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return "image/jpeg";
    }
    // GIF: GIF87a or GIF89a
    const gifHeader = buffer.subarray(0, 6).toString("ascii");
    if (gifHeader === "GIF87a" || gifHeader === "GIF89a") {
        return "image/gif";
    }
    // WEBP: RIFF....WEBP
    if (
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
    ) {
        return "image/webp";
    }
    return null;
};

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

const imageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (ALLOWED_IMAGE_MIMES.has((file.mimetype || "").toLowerCase())) {
            cb(null, true);
        } else {
            cb(new Error("Only PNG, JPEG, WEBP, or GIF images are allowed (max 5MB)"));
        }
    }
});

const handleMulterMiddleware = (uploader) => (req, res, next) => {
    uploader(req, res, (err) => {
        if (err) {
            const msg = err.code === "LIMIT_FILE_SIZE"
                ? "Uploaded file exceeds the maximum allowed size limit."
                : err.message || "Invalid file upload";
            return res.status(400).json({ error: msg });
        }
        return next();
    });
};

// Protect all chat & thread routes
router.use(protect);

// Get all threads for logged-in user
router.get("/thread", async (req, res) => {
    try {
        const threads = isDbConnected()
            ? await Thread.find({ userId: req.userId })
                .select("threadId title persona isImportant pdfName imageContext.name createdAt updatedAt")
                .sort({ updatedAt: -1 })
            : memoryThreads.findByUser(req.userId);
        return res.json(threads);
    } catch (err) {
        console.error("Fetch threads error:", err);
        return res.status(500).json({ error: "Failed to fetch threads" });
    }
});

// Get single thread messages & metadata
router.get("/thread/:threadId", async (req, res) => {
    const { threadId } = req.params;

    try {
        const thread = isDbConnected()
            ? await Thread.findOne({ threadId, userId: req.userId })
            : memoryThreads.findOne(threadId, req.userId);
        if (!thread) {
            return res.status(404).json({ error: "Thread not found" });
        }

        return res.json({
            threadId: thread.threadId,
            title: thread.title,
            persona: thread.persona || "default",
            isImportant: Boolean(thread.isImportant),
            pdfName: thread.pdfName || "",
            pdfPageCount: Array.isArray(thread.pdfPages) ? thread.pdfPages.length : 0,
            imageContext: thread.imageContext?.name
                ? {
                    name: thread.imageContext.name,
                    mimeType: thread.imageContext.mimeType,
                    extractedText: thread.imageContext.extractedText || "",
                    binaryStored: Boolean(thread.imageContext.base64)
                }
                : null,
            messages: thread.messages
        });
    } catch (err) {
        console.error("Fetch thread error:", err);
        return res.status(500).json({ error: "Failed to fetch chat" });
    }
});

// Toggle important status on a thread for Personal Study Library
router.patch("/thread/:threadId/important", async (req, res) => {
    const { threadId } = req.params;
    const { isImportant } = req.body || {};

    try {
        let thread;
        if (isDbConnected()) {
            const existing = await Thread.findOne({ threadId, userId: req.userId });
            if (!existing) return res.status(404).json({ error: "Thread not found" });
            existing.isImportant = typeof isImportant === "boolean" ? isImportant : !existing.isImportant;
            existing.updatedAt = new Date();
            await existing.save();
            thread = existing;
        } else {
            const existing = memoryThreads.findOne(threadId, req.userId);
            if (!existing) return res.status(404).json({ error: "Thread not found" });
            const nextVal = typeof isImportant === "boolean" ? isImportant : !existing.isImportant;
            thread = memoryThreads.updateImportant(threadId, req.userId, nextVal);
        }

        return res.json({ threadId: thread.threadId, isImportant: Boolean(thread.isImportant) });
    } catch (err) {
        console.error("Toggle important thread error:", err);
        return res.status(500).json({ error: "Failed to update conversation status" });
    }
});

// Rename a thread
router.patch("/thread/:threadId", async (req, res) => {
    const { threadId } = req.params;
    const { title } = req.body;

    if (!title || !title.trim()) {
        return res.status(400).json({ error: "Title is required" });
    }

    try {
        const thread = isDbConnected()
            ? await Thread.findOneAndUpdate(
                { threadId, userId: req.userId },
                { title: title.trim(), updatedAt: new Date() },
                { returnDocument: "after" }
            )
            : memoryThreads.updateTitle(threadId, req.userId, title);

        if (!thread) {
            return res.status(404).json({ error: "Thread not found" });
        }

        return res.json({ threadId: thread.threadId, title: thread.title });
    } catch (err) {
        console.error("Rename thread error:", err);
        return res.status(500).json({ error: "Failed to rename thread" });
    }
});

// Delete a thread
router.delete("/thread/:threadId", async (req, res) => {
    const { threadId } = req.params;

    try {
        const deletedThread = isDbConnected()
            ? await Thread.findOneAndDelete({ threadId, userId: req.userId })
            : memoryThreads.deleteOne(threadId, req.userId);
        if (!deletedThread) {
            return res.status(404).json({ error: "Thread not found" });
        }

        return res.status(200).json({ success: "Thread deleted successfully" });
    } catch (err) {
        console.error("Delete thread error:", err);
        return res.status(500).json({ error: "Failed to delete thread" });
    }
});

// Upload PDF to a thread (with per-page text extraction)
router.post("/thread/:threadId/upload-pdf", handleMulterMiddleware(pdfUpload.single("pdf")), async (req, res) => {
    const { threadId } = req.params;

    if (!req.file) {
        return res.status(400).json({ error: "No PDF file uploaded" });
    }

    try {
        const {
            text: extractedText,
            pages,
            totalPages,
            extractedPagesCount,
            wasTruncated
        } = await extractPdfWithPages(req.file.buffer);

        if (!extractedText) {
            return res.status(400).json({ error: "Could not extract readable text from this PDF" });
        }

        if (isDbConnected()) {
            let thread = await Thread.findOne({ threadId, userId: req.userId });
            if (!thread) {
                thread = new Thread({
                    userId: req.userId,
                    threadId,
                    title: `PDF: ${req.file.originalname}`,
                    pdfName: req.file.originalname,
                    pdfContext: extractedText,
                    pdfPages: pages,
                    messages: []
                });
            } else {
                thread.pdfName = req.file.originalname;
                thread.pdfContext = extractedText;
                thread.pdfPages = pages;
                thread.updatedAt = new Date();
            }
            await thread.save();
            return res.json({
                message: "PDF uploaded and processed successfully",
                pdfName: thread.pdfName,
                charactersExtracted: extractedText.length,
                totalPages: totalPages || pages.length,
                extractedPagesCount,
                wasTruncated
            });
        } else {
            let thread = memoryThreads.findOne(threadId, req.userId);
            if (!thread) {
                thread = memoryThreads.create({
                    userId: req.userId,
                    threadId,
                    title: `PDF: ${req.file.originalname}`,
                    pdfName: req.file.originalname,
                    pdfContext: extractedText,
                    pdfPages: pages,
                    messages: []
                });
            } else {
                thread.pdfName = req.file.originalname;
                thread.pdfContext = extractedText;
                thread.pdfPages = pages;
                thread.updatedAt = new Date();
            }
            return res.json({
                message: "PDF uploaded and processed successfully",
                pdfName: thread.pdfName,
                charactersExtracted: extractedText.length,
                totalPages: totalPages || pages.length,
                extractedPagesCount,
                wasTruncated
            });
        }
    } catch (err) {
        console.error("PDF upload error:", err);
        const status = /not a valid PDF|empty PDF/i.test(err.message || "") ? 400 : 500;
        return res.status(status).json({ error: err.message || "Failed to process PDF" });
    }
});

// Upload image & run Gemini multimodal analysis / Q&A
router.post("/thread/:threadId/upload-image", handleMulterMiddleware(imageUpload.single("image")), async (req, res) => {
    const { threadId } = req.params;
    const { prompt = "", taskType = "analyze", mode = "beginner", persona = "default" } = req.body || {};

    if (!req.file) {
        return res.status(400).json({ error: "No image file uploaded" });
    }

    const detectedMime = detectImageMimeFromMagicBytes(req.file.buffer);
    if (!detectedMime) {
        return res.status(400).json({ error: "Invalid image file content. Supported formats: PNG, JPEG, WEBP, GIF." });
    }

    const normalizedTask = IMAGE_TASKS[taskType] ? taskType : "analyze";
    const safePersona = AI_PERSONAS[persona] ? persona : "default";
    const base64 = req.file.buffer.toString("base64");

    try {
        const safeMode = ["beginner", "technical", "socratic"].includes(mode) ? mode : "beginner";
        const { extractedText, analysis } = await getGeminiImageAnalysis({
            base64,
            mimeType: detectedMime,
            prompt: String(prompt || "").trim(),
            taskType: normalizedTask,
            mode: safeMode,
            persona: safePersona
        });

        const taskLabels = {
            analyze: "Analyze & Solve Image",
            extract: "Extract Text from Image",
            diagram: "Explain Diagram / Flowchart",
            notes: "Generate Notes from Image",
            custom: "Image Question"
        };

        const userDisplayText = String(prompt || "").trim()
            ? `[Image: ${req.file.originalname}] ${String(prompt).trim()}`
            : `[Image: ${req.file.originalname}] ${taskLabels[normalizedTask] || "Analyze Image"}`;

        const shouldPersistBase64 = base64.length <= MAX_PERSISTED_IMAGE_BASE64_CHARS;
        const imageContext = {
            name: req.file.originalname,
            mimeType: detectedMime,
            base64: shouldPersistBase64 ? base64 : "",
            extractedText,
            omittedLargeBinary: !shouldPersistBase64
        };

        let thread = isDbConnected()
            ? await Thread.findOne({ threadId, userId: req.userId })
            : memoryThreads.findOne(threadId, req.userId);

        if (!thread) {
            const title = `Image: ${req.file.originalname}`.slice(0, 60);
            const initialMessages = [
                { role: "user", content: userDisplayText, imageName: req.file.originalname },
                { role: "assistant", content: analysis }
            ];
            if (isDbConnected()) {
                thread = new Thread({
                    userId: req.userId,
                    threadId,
                    title,
                    persona: safePersona,
                    imageContext,
                    messages: initialMessages
                });
            } else {
                thread = memoryThreads.create({
                    userId: req.userId,
                    threadId,
                    title,
                    persona: safePersona,
                    imageContext,
                    messages: initialMessages
                });
            }
        } else {
            thread.persona = safePersona;
            thread.imageContext = imageContext;
            thread.messages.push({ role: "user", content: userDisplayText, imageName: req.file.originalname });
            thread.messages.push({ role: "assistant", content: analysis });
            thread.updatedAt = new Date();
        }

        if (isDbConnected()) {
            await thread.save();
        }

        return res.json({
            reply: analysis,
            userMessage: userDisplayText,
            imageContext: {
                name: req.file.originalname,
                mimeType: detectedMime,
                extractedText,
                binaryStored: shouldPersistBase64
            },
            title: thread.title
        });
    } catch (err) {
        console.error("Image upload analysis error:", err);
        return res.status(500).json({ error: err.message || "Failed to analyze uploaded image" });
    }
});

// Send chat message (multi-turn memory + beginner/technical/socratic mode + persona + PDF + Image context)
router.post("/chat", async (req, res) => {
    const { threadId, message, mode = "beginner", persona = "default" } = req.body;

    if (!threadId || !message || !message.trim()) {
        return res.status(400).json({ error: "Missing required fields: threadId and message" });
    }

    const safeMode = ["beginner", "technical", "socratic"].includes(mode) ? mode : "beginner";
    const safePersona = AI_PERSONAS[persona] ? persona : "default";

    try {
        let thread = isDbConnected()
            ? await Thread.findOne({ threadId, userId: req.userId })
            : memoryThreads.findOne(threadId, req.userId);

        if (!thread) {
            if (isDbConnected()) {
                thread = new Thread({
                    userId: req.userId,
                    threadId,
                    title: message.trim().slice(0, 60),
                    persona: safePersona,
                    messages: [{ role: "user", content: message.trim() }]
                });
            } else {
                thread = memoryThreads.create({
                    userId: req.userId,
                    threadId,
                    title: message.trim().slice(0, 60),
                    persona: safePersona,
                    messages: [{ role: "user", content: message.trim() }]
                });
            }
        } else {
            thread.persona = safePersona;
            thread.messages.push({ role: "user", content: message.trim() });
        }

        // Multi-turn memory: send last 12 messages for context + keyword-selected PDF pages
        const recentMessages = thread.messages.slice(-12);
        const relevantPdfContext = selectRelevantPdfContext(
            thread.pdfPages,
            thread.pdfContext,
            message
        );

        const assistantReply = await getGeminiAPIResponse(
            recentMessages,
            safeMode,
            relevantPdfContext,
            thread.pdfName,
            thread.imageContext || null,
            safePersona
        );

        thread.messages.push({ role: "assistant", content: assistantReply });
        thread.updatedAt = new Date();

        if (isDbConnected()) {
            await thread.save();
        }
        return res.json({ reply: assistantReply, title: thread.title, persona: safePersona });
    } catch (err) {
        console.error("Chat error:", err);
        return res.status(500).json({ error: err.message || "Something went wrong" });
    }
});

// One-Click Explain & Socratic follow-up action using previous AI response as context
router.post("/chat/explain", async (req, res) => {
    const { threadId, previousAnswer, action, mode = "beginner", persona = "default" } = req.body;

    if (typeof previousAnswer !== "string" || !previousAnswer.trim()) {
        return res.status(400).json({ error: "Previous AI response is required" });
    }

    const actionSpec = EXPLAIN_ACTIONS[action];
    if (!actionSpec) {
        return res.status(400).json({ error: "Invalid explain action" });
    }

    const safeMode = ["beginner", "technical", "socratic"].includes(mode) ? mode : "beginner";
    const safePersona = AI_PERSONAS[persona] ? persona : "default";

    try {
        let thread = null;
        if (typeof threadId === "string" && threadId.trim()) {
            thread = isDbConnected()
                ? await Thread.findOne({ threadId: threadId.trim(), userId: req.userId })
                : memoryThreads.findOne(threadId.trim(), req.userId);
        }

        const effectivePersona = safePersona !== "default" ? safePersona : (thread?.persona || "default");
        const relevantPdfContext = thread
            ? selectRelevantPdfContext(thread.pdfPages, thread.pdfContext, previousAnswer)
            : "";

        const reply = await getGeminiExplainResponse(
            previousAnswer.trim(),
            action,
            safeMode,
            relevantPdfContext,
            thread?.pdfName || "",
            thread?.imageContext || null,
            effectivePersona
        );

        if (thread) {
            thread.messages.push({ role: "user", content: actionSpec.label });
            thread.messages.push({ role: "assistant", content: reply });
            thread.updatedAt = new Date();
            if (isDbConnected()) {
                await thread.save();
            }
        }

        return res.json({ reply, actionLabel: actionSpec.label });
    } catch (err) {
        console.error("Explain action error:", err);
        return res.status(500).json({ error: err.message || "Failed to generate explanation" });
    }
});

export default router;