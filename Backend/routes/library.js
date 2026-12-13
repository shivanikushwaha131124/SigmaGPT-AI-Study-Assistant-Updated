import express from "express";
import mongoose from "mongoose";
import Thread from "../models/Thread.js";
import TopicNote from "../models/TopicNote.js";
import SavedAnswer from "../models/SavedAnswer.js";
import Flashcard from "../models/Flashcard.js";
import StudyPlan from "../models/StudyPlan.js";
import { protect } from "../middleware/auth.js";
import {
    memoryThreads,
    memoryTopicNotes,
    memorySavedAnswers,
    memoryFlashcards,
    memoryStudyPlans
} from "../utils/memoryStore.js";

const router = express.Router();
const isDbConnected = () => mongoose.connection.readyState === 1;

router.use(protect);

// Central Personal Study Library aggregating all user-owned study artifacts
router.get("/", async (req, res) => {
    try {
        let threads, notes, savedAnswers, flashcards, studyPlans;

        if (isDbConnected()) {
            [threads, notes, savedAnswers, flashcards, studyPlans] = await Promise.all([
                Thread.find({ userId: req.userId })
                    .select("threadId title persona isImportant pdfName pdfPages messages createdAt updatedAt")
                    .sort({ updatedAt: -1 }),
                TopicNote.find({ userId: req.userId }).sort({ createdAt: -1 }),
                SavedAnswer.find({ userId: req.userId }).sort({ createdAt: -1 }),
                Flashcard.find({ userId: req.userId }).sort({ createdAt: -1 }),
                StudyPlan.find({ userId: req.userId }).sort({ createdAt: -1 })
            ]);
        } else {
            threads = memoryThreads.findFullByUser(req.userId);
            notes = memoryTopicNotes.findByUser(req.userId);
            savedAnswers = memorySavedAnswers.findByUser(req.userId);
            flashcards = memoryFlashcards.findByUser(req.userId);
            studyPlans = memoryStudyPlans.findByUser(req.userId);
        }

        const pdfs = threads
            .filter((t) => Boolean(t.pdfName))
            .map((t) => ({
                threadId: t.threadId,
                title: t.title,
                pdfName: t.pdfName,
                pageCount: Array.isArray(t.pdfPages) ? t.pdfPages.length : 0,
                updatedAt: t.updatedAt
            }));

        const importantConversations = threads
            .filter((t) => Boolean(t.isImportant))
            .map((t) => ({
                threadId: t.threadId,
                title: t.title,
                persona: t.persona || "default",
                pdfName: t.pdfName || "",
                messageCount: Array.isArray(t.messages) ? t.messages.length : 0,
                updatedAt: t.updatedAt
            }));

        const allConversations = threads.map((t) => ({
            threadId: t.threadId,
            title: t.title,
            isImportant: Boolean(t.isImportant),
            persona: t.persona || "default",
            messageCount: Array.isArray(t.messages) ? t.messages.length : 0,
            updatedAt: t.updatedAt
        }));

        return res.json({
            pdfs,
            notes,
            savedAnswers,
            flashcards,
            studyPlans,
            importantConversations,
            allConversations
        });
    } catch (err) {
        console.error("Study library error:", err);
        return res.status(500).json({ error: "Failed to load Personal Study Library" });
    }
});

export default router;
