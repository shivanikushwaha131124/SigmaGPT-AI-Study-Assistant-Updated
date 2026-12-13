import express from "express";
import mongoose from "mongoose";
import Flashcard from "../models/Flashcard.js";
import TopicNote from "../models/TopicNote.js";
import Thread from "../models/Thread.js";
import QuizAttempt from "../models/QuizAttempt.js";
import { protect } from "../middleware/auth.js";
import { getGeminiFlashcardsResponse } from "../utils/gemini.js";
import { computeTopicStats } from "../utils/analytics.js";
import {
    memoryFlashcards,
    memoryTopicNotes,
    memoryThreads,
    memoryQuizAttempts
} from "../utils/memoryStore.js";

const router = express.Router();
const isDbConnected = () => mongoose.connection.readyState === 1;

router.use(protect);

// Get user flashcards (optional ?due=true for daily revision queue)
router.get("/", async (req, res) => {
    const dueOnly = req.query.due === "true";

    try {
        let cards;
        if (isDbConnected()) {
            const filter = { userId: req.userId };
            if (dueOnly) {
                filter.nextReviewAt = { $lte: new Date() };
            }
            cards = await Flashcard.find(filter).sort({ nextReviewAt: 1, createdAt: -1 });
        } else {
            cards = memoryFlashcards.findByUser(req.userId, { dueOnly });
        }
        return res.json(cards);
    } catch (err) {
        console.error("Fetch flashcards error:", err);
        return res.status(500).json({ error: "Failed to fetch flashcards" });
    }
});

// Generate flashcards from PDF, saved notes, weak topics, or chat
router.post("/generate", async (req, res) => {
    const {
        sourceType = "notes",
        threadId = "",
        noteId = "",
        topic = "",
        count = 8
    } = req.body || {};

    try {
        let contentText = "";
        let weakTopicsList = [];
        let resolvedTopic = String(topic || "").trim();

        if (sourceType === "pdf" || sourceType === "chat") {
            if (!threadId) {
                return res.status(400).json({ error: "Please select a chat thread with a conversation or PDF." });
            }
            const thread = isDbConnected()
                ? await Thread.findOne({ threadId, userId: req.userId })
                : memoryThreads.findOne(threadId, req.userId);
            if (!thread) {
                return res.status(404).json({ error: "Selected chat thread not found." });
            }

            if (sourceType === "pdf") {
                if (!thread.pdfContext) {
                    return res.status(400).json({ error: "The active chat does not have an uploaded PDF." });
                }
                contentText = thread.pdfContext;
                resolvedTopic = resolvedTopic || thread.pdfName || "PDF Study";
            } else {
                const chatText = (thread.messages || [])
                    .slice(-14)
                    .map((m) => `${m.role}: ${m.content}`)
                    .join("\n");
                if (!chatText) {
                    return res.status(400).json({ error: "This chat conversation is empty." });
                }
                contentText = chatText;
                resolvedTopic = resolvedTopic || thread.title || "Chat Review";
            }
        } else if (sourceType === "notes") {
            if (noteId) {
                const note = isDbConnected()
                    ? await TopicNote.findOne({ _id: noteId, userId: req.userId })
                    : memoryTopicNotes.findOne(noteId, req.userId);
                if (!note) {
                    return res.status(404).json({ error: "Saved topic note not found." });
                }
                contentText = (note.topics || [])
                    .map((t) =>
                        `Topic: ${t.topicTitle}\nExplanation: ${t.simpleExplanation}\nDefinitions: ${(t.keyDefinitions || []).join("; ")}\nFormulas/Concepts: ${(t.formulasAndConcepts || []).join("; ")}`
                    )
                    .join("\n\n");
                resolvedTopic = resolvedTopic || note.title;
            } else if (!resolvedTopic) {
                return res.status(400).json({ error: "Please select a saved note or enter a topic." });
            }
        } else if (sourceType === "weak_topics") {
            const attempts = isDbConnected()
                ? await QuizAttempt.find({ userId: req.userId })
                : memoryQuizAttempts.findByUser(req.userId);
            const stats = computeTopicStats(attempts);
            weakTopicsList = stats.weakTopics.map((w) => w.topic);
            if (weakTopicsList.length === 0 && stats.averageTopics.length > 0) {
                weakTopicsList = stats.averageTopics.map((a) => a.topic);
            }
            if (weakTopicsList.length === 0 && resolvedTopic) {
                weakTopicsList = [resolvedTopic];
            }
            if (weakTopicsList.length === 0) {
                return res.status(400).json({
                    error: "No weak topics detected yet. Complete a quiz first or choose another source."
                });
            }
            resolvedTopic = weakTopicsList[0];
        } else {
            return res.status(400).json({ error: "Unsupported flashcard source type." });
        }

        const flashcards = await getGeminiFlashcardsResponse({
            sourceType,
            topic: resolvedTopic,
            contentText,
            weakTopics: weakTopicsList,
            count
        });

        return res.json({ flashcards, sourceType, topic: resolvedTopic });
    } catch (err) {
        console.error("Generate flashcards error:", err);
        return res.status(500).json({ error: err.message || "Failed to generate flashcards" });
    }
});

// Save one or multiple flashcards
router.post("/", async (req, res) => {
    const body = req.body || {};
    const rawCards = Array.isArray(body.cards) ? body.cards : [body];

    const validCards = rawCards
        .filter((c) => c && String(c.question || "").trim() && String(c.answer || "").trim())
        .map((c) => ({
            userId: req.userId,
            sourceType: ["pdf", "notes", "weak_topics", "chat", "manual"].includes(c.sourceType || body.sourceType)
                ? (c.sourceType || body.sourceType)
                : "manual",
            topic: String(c.topic || body.topic || "General").trim(),
            question: String(c.question).trim(),
            answer: String(c.answer).trim(),
            hint: String(c.hint || "").trim(),
            difficulty: ["easy", "medium", "hard"].includes(c.difficulty) ? c.difficulty : "medium"
        }));

    if (validCards.length === 0) {
        return res.status(400).json({ error: "At least one valid flashcard (question & answer) is required." });
    }

    try {
        const saved = isDbConnected()
            ? await Flashcard.insertMany(validCards)
            : memoryFlashcards.createMany(validCards);
        return res.status(201).json(saved);
    } catch (err) {
        console.error("Save flashcards error:", err);
        return res.status(500).json({ error: "Failed to save flashcards" });
    }
});

// Spaced-repetition review rating: easy | medium | hard
router.post("/:id/review", async (req, res) => {
    const { rating } = req.body || {};
    if (!["easy", "medium", "hard"].includes(rating)) {
        return res.status(400).json({ error: "Rating must be 'easy', 'medium', or 'hard'" });
    }

    try {
        const card = isDbConnected()
            ? await Flashcard.findOne({ _id: req.params.id, userId: req.userId })
            : memoryFlashcards.findOne(req.params.id, req.userId);

        if (!card) {
            return res.status(404).json({ error: "Flashcard not found" });
        }

        const now = new Date();
        let easeFactor = Number(card.easeFactor) || 2.5;
        let repetitions = Number(card.repetitions) || 0;
        let intervalDays = Number(card.intervalDays) || 0;

        if (rating === "hard") {
            repetitions = 0;
            intervalDays = 1;
            easeFactor = Math.max(1.3, Number((easeFactor - 0.2).toFixed(2)));
        } else if (rating === "medium") {
            repetitions += 1;
            if (repetitions === 1) intervalDays = 1;
            else if (repetitions === 2) intervalDays = 3;
            else intervalDays = Math.max(2, Math.round(intervalDays * easeFactor));
            easeFactor = Math.max(1.3, Number((easeFactor - 0.05).toFixed(2)));
        } else {
            repetitions += 1;
            if (repetitions === 1) intervalDays = 3;
            else if (repetitions === 2) intervalDays = 6;
            else intervalDays = Math.max(3, Math.round(intervalDays * (easeFactor + 0.15)));
            easeFactor = Math.min(3.0, Number((easeFactor + 0.1).toFixed(2)));
        }

        const nextReviewAt = new Date(now.getTime() + intervalDays * 24 * 60 * 60 * 1000);
        const historyEntry = { rating, intervalDays, reviewedAt: now };

        if (isDbConnected()) {
            card.easeFactor = easeFactor;
            card.repetitions = repetitions;
            card.intervalDays = intervalDays;
            card.nextReviewAt = nextReviewAt;
            card.lastReviewedAt = now;
            card.difficulty = rating;
            card.revisionHistory.push(historyEntry);
            await card.save();
            return res.json(card);
        }

        const updatedHistory = [...(card.revisionHistory || []), historyEntry];
        const updated = memoryFlashcards.updateReview(req.params.id, req.userId, {
            easeFactor,
            repetitions,
            intervalDays,
            nextReviewAt,
            lastReviewedAt: now,
            difficulty: rating,
            revisionHistory: updatedHistory
        });
        return res.json(updated);
    } catch (err) {
        console.error("Flashcard review error:", err);
        return res.status(500).json({ error: "Failed to record flashcard review" });
    }
});

// Delete a flashcard
router.delete("/:id", async (req, res) => {
    try {
        const deleted = isDbConnected()
            ? await Flashcard.findOneAndDelete({ _id: req.params.id, userId: req.userId })
            : memoryFlashcards.deleteOne(req.params.id, req.userId);
        if (!deleted) {
            return res.status(404).json({ error: "Flashcard not found" });
        }
        return res.json({ success: true });
    } catch (err) {
        console.error("Delete flashcard error:", err);
        return res.status(500).json({ error: "Failed to delete flashcard" });
    }
});

export default router;
