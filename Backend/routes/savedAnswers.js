import express from "express";
import mongoose from "mongoose";
import SavedAnswer from "../models/SavedAnswer.js";
import { protect } from "../middleware/auth.js";
import { memorySavedAnswers } from "../utils/memoryStore.js";

const router = express.Router();
const isDbConnected = () => mongoose.connection.readyState === 1;

router.use(protect);

// GET /api/saved-answers - list saved answers for authenticated user
router.get("/", async (req, res) => {
    try {
        const items = isDbConnected()
            ? await SavedAnswer.find({ userId: req.userId }).sort({ createdAt: -1 })
            : memorySavedAnswers.findByUser(req.userId);
        return res.json(items);
    } catch (err) {
        console.error("Fetch saved answers error:", err);
        return res.status(500).json({ error: "Failed to fetch saved answers" });
    }
});

// POST /api/saved-answers - save an important AI response
router.post("/", async (req, res) => {
    const { threadId = "", title = "", question = "", content, mode = "beginner" } = req.body;

    if (typeof content !== "string" || !content.trim()) {
        return res.status(400).json({ error: "Answer content is required" });
    }

    const derivedTitle = (typeof title === "string" && title.trim())
        ? title.trim().slice(0, 100)
        : (typeof question === "string" && question.trim())
            ? question.trim().slice(0, 100)
            : content.trim().split("\n")[0].replace(/[#*`]/g, "").trim().slice(0, 100) || "Saved Answer";

    const safeMode = ["beginner", "technical", "socratic"].includes(mode) ? mode : "beginner";

    try {
        const saved = isDbConnected()
            ? await SavedAnswer.create({
                userId: req.userId,
                threadId: typeof threadId === "string" ? threadId : "",
                title: derivedTitle,
                question: typeof question === "string" ? question.trim() : "",
                content: content.trim(),
                mode: safeMode
            })
            : memorySavedAnswers.create({
                userId: req.userId,
                threadId: typeof threadId === "string" ? threadId : "",
                title: derivedTitle,
                question: typeof question === "string" ? question.trim() : "",
                content: content.trim(),
                mode: safeMode
            });

        return res.status(201).json(saved);
    } catch (err) {
        console.error("Save answer error:", err);
        return res.status(500).json({ error: "Failed to save answer" });
    }
});

// DELETE /api/saved-answers/:id - delete a saved answer belonging to authenticated user
router.delete("/:id", async (req, res) => {
    const { id } = req.params;

    try {
        if (isDbConnected() && !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ error: "Invalid saved answer ID" });
        }

        const deleted = isDbConnected()
            ? await SavedAnswer.findOneAndDelete({ _id: id, userId: req.userId })
            : memorySavedAnswers.deleteOne(id, req.userId);

        if (!deleted) {
            return res.status(404).json({ error: "Saved answer not found" });
        }

        return res.json({ success: "Saved answer deleted" });
    } catch (err) {
        console.error("Delete saved answer error:", err);
        return res.status(500).json({ error: "Failed to delete saved answer" });
    }
});

export default router;
