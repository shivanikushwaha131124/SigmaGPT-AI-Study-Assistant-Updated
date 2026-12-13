import express from "express";
import multer from "multer";
import mongoose from "mongoose";
import path from "path";
import CodeReview from "../models/CodeReview.js";
import { protect } from "../middleware/auth.js";
import { getGeminiCodeReviewResponse } from "../utils/gemini.js";
import { memoryCodeReviews } from "../utils/memoryStore.js";

const router = express.Router();
const isDbConnected = () => mongoose.connection.readyState === 1;

const MAX_CODE_BYTES = 200 * 1024; // 200KB text limit

const ALLOWED_EXTENSIONS = new Set([
    ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx",
    ".py", ".java", ".cpp", ".cc", ".c", ".h", ".hpp",
    ".cs", ".go", ".rs", ".rb", ".php", ".sql",
    ".kt", ".kts", ".swift", ".dart", ".sh",
    ".html", ".css", ".json", ".yaml", ".yml", ".xml", ".txt", ".md"
]);

const ALLOWED_EXTENSIONLESS_FILES = new Set(["dockerfile", "makefile"]);
const BLOCKED_SENSITIVE_PATTERN = /(^|\.)env(\.|$)|\.(pem|key|pfx|p12|crt|der)$/i;

const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

export const validateCodeFileUpload = (file) => {
    if (!file || !file.buffer) {
        return { error: "No file uploaded." };
    }
    const baseName = path.basename(String(file.originalname || "")).trim().toLowerCase();
    if (!baseName) {
        return { error: "Uploaded file must have a valid filename." };
    }
    if (BLOCKED_SENSITIVE_PATTERN.test(baseName)) {
        return { error: "Sensitive environment or key files cannot be uploaded for code review." };
    }

    const lastDot = baseName.lastIndexOf(".");
    const ext = lastDot >= 0 ? baseName.slice(lastDot) : "";

    if (ext) {
        if (!ALLOWED_EXTENSIONS.has(ext)) {
            return { error: `Unsupported code file extension "${ext}".` };
        }
    } else if (!ALLOWED_EXTENSIONLESS_FILES.has(baseName)) {
        return { error: "Uploaded file must include a supported code file extension (e.g. .js, .py, .java, .cpp, .ts)." };
    }

    if (file.buffer.includes(0)) {
        return { error: "Binary files cannot be reviewed. Upload plain-text source code." };
    }

    try {
        const text = utf8Decoder.decode(file.buffer);
        return { text };
    } catch {
        return { error: "Uploaded file is not valid UTF-8 plain-text source code." };
    }
};

const codeUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_CODE_BYTES }
});

const handleCodeMulter = (req, res, next) => {
    codeUpload.single("file")(req, res, (err) => {
        if (err) {
            const msg = err.code === "LIMIT_FILE_SIZE"
                ? "Code file exceeds maximum 200KB limit."
                : err.message || "Invalid file upload";
            return res.status(400).json({ error: msg });
        }
        return next();
    });
};

router.use(protect);

// List past code reviews for current user
router.get("/", async (req, res) => {
    try {
        const reviews = isDbConnected()
            ? await CodeReview.find({ userId: req.userId }).sort({ createdAt: -1 })
            : memoryCodeReviews.findByUser(req.userId);
        return res.json(reviews);
    } catch (err) {
        console.error("Fetch code reviews error:", err);
        return res.status(500).json({ error: "Failed to fetch code reviews" });
    }
});

// Perform static AI code review from pasted text or uploaded file
router.post("/", handleCodeMulter, async (req, res) => {
    let rawCode = typeof req.body?.code === "string" ? req.body.code : "";
    const language = typeof req.body?.language === "string"
        ? req.body.language.trim().slice(0, 40)
        : "auto";

    if (req.file) {
        const validation = validateCodeFileUpload(req.file);
        if (validation.error) {
            return res.status(400).json({ error: validation.error });
        }
        rawCode = validation.text;
    }

    if (!rawCode || !rawCode.trim()) {
        return res.status(400).json({ error: "Please paste source code or upload a valid code file." });
    }

    if (Buffer.byteLength(rawCode, "utf8") > MAX_CODE_BYTES) {
        return res.status(400).json({ error: "Code input exceeds maximum 200KB limit." });
    }

    try {
        const review = await getGeminiCodeReviewResponse({
            code: rawCode.trim(),
            language: language || "auto"
        });

        const payload = {
            userId: req.userId,
            title: review.title,
            language: review.language,
            code: rawCode.trim().slice(0, 15000),
            explanation: review.explanation,
            bugs: review.bugs,
            improvements: review.improvements,
            timeComplexity: review.timeComplexity,
            spaceComplexity: review.spaceComplexity,
            cleanerApproach: review.cleanerApproach,
            staticAnalysisNotice: review.staticAnalysisNotice
        };

        const saved = isDbConnected()
            ? await CodeReview.create(payload)
            : memoryCodeReviews.create(payload);

        return res.status(201).json(saved);
    } catch (err) {
        console.error("Code review error:", err);
        return res.status(500).json({ error: err.message || "Failed to review code" });
    }
});

// Delete a saved code review
router.delete("/:id", async (req, res) => {
    try {
        if (isDbConnected() && !mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ error: "Invalid code review ID" });
        }
        const deleted = isDbConnected()
            ? await CodeReview.findOneAndDelete({ _id: req.params.id, userId: req.userId })
            : memoryCodeReviews.deleteOne(req.params.id, req.userId);
        if (!deleted) {
            return res.status(404).json({ error: "Code review not found" });
        }
        return res.json({ success: true });
    } catch (err) {
        console.error("Delete code review error:", err);
        return res.status(500).json({ error: "Failed to delete code review" });
    }
});

export default router;
