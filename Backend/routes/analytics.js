import express from "express";
import mongoose from "mongoose";
import QuizAttempt from "../models/QuizAttempt.js";
import Flashcard from "../models/Flashcard.js";
import StudyPlan from "../models/StudyPlan.js";
import TopicNote from "../models/TopicNote.js";
import SavedAnswer from "../models/SavedAnswer.js";
import Thread from "../models/Thread.js";
import InterviewSession from "../models/InterviewSession.js";
import CodeReview from "../models/CodeReview.js";
import { protect } from "../middleware/auth.js";
import { computeDashboardMetrics, computeContinueLearning } from "../utils/analytics.js";
import {
    memoryQuizAttempts,
    memoryFlashcards,
    memoryStudyPlans,
    memoryTopicNotes,
    memorySavedAnswers,
    memoryThreads,
    memoryInterviewSessions,
    memoryCodeReviews
} from "../utils/memoryStore.js";

const router = express.Router();
const isDbConnected = () => mongoose.connection.readyState === 1;

router.use(protect);

// Aggregated real user learning analytics dashboard
router.get("/dashboard", async (req, res) => {
    try {
        let attempts, flashcards, studyPlans, topicNotes, savedAnswers, interviews, codeReviews;

        if (isDbConnected()) {
            [attempts, flashcards, studyPlans, topicNotes, savedAnswers, interviews, codeReviews] = await Promise.all([
                QuizAttempt.find({ userId: req.userId }).sort({ createdAt: -1 }),
                Flashcard.find({ userId: req.userId }).sort({ nextReviewAt: 1 }),
                StudyPlan.find({ userId: req.userId }).sort({ createdAt: -1 }),
                TopicNote.find({ userId: req.userId }).sort({ createdAt: -1 }),
                SavedAnswer.find({ userId: req.userId }).sort({ createdAt: -1 }),
                InterviewSession.find({ userId: req.userId }).sort({ createdAt: -1 }),
                CodeReview.find({ userId: req.userId }).sort({ createdAt: -1 })
            ]);
        } else {
            attempts = memoryQuizAttempts.findByUser(req.userId);
            flashcards = memoryFlashcards.findByUser(req.userId);
            studyPlans = memoryStudyPlans.findByUser(req.userId);
            topicNotes = memoryTopicNotes.findByUser(req.userId);
            savedAnswers = memorySavedAnswers.findByUser(req.userId);
            interviews = memoryInterviewSessions.findByUser(req.userId);
            codeReviews = memoryCodeReviews.findByUser(req.userId);
        }

        const metrics = computeDashboardMetrics({
            attempts,
            flashcards,
            studyPlans,
            topicNotes,
            savedAnswers,
            interviews,
            codeReviews
        });

        return res.json(metrics);
    } catch (err) {
        console.error("Analytics dashboard error:", err);
        return res.status(500).json({ error: "Failed to load learning analytics" });
    }
});

// Personalized Continue Learning feed grounded strictly in real user history
router.get("/continue-learning", async (req, res) => {
    try {
        let attempts, flashcards, studyPlans, topicNotes, threads, interviews;

        if (isDbConnected()) {
            [attempts, flashcards, studyPlans, topicNotes, threads, interviews] = await Promise.all([
                QuizAttempt.find({ userId: req.userId }).sort({ createdAt: -1 }),
                Flashcard.find({ userId: req.userId }).sort({ nextReviewAt: 1 }),
                StudyPlan.find({ userId: req.userId }).sort({ createdAt: -1 }),
                TopicNote.find({ userId: req.userId }).sort({ createdAt: -1 }),
                Thread.find({ userId: req.userId }).select("threadId title pdfName updatedAt createdAt"),
                InterviewSession.find({ userId: req.userId }).sort({ createdAt: -1 })
            ]);
        } else {
            attempts = memoryQuizAttempts.findByUser(req.userId);
            flashcards = memoryFlashcards.findByUser(req.userId);
            studyPlans = memoryStudyPlans.findByUser(req.userId);
            topicNotes = memoryTopicNotes.findByUser(req.userId);
            threads = memoryThreads.findByUser(req.userId);
            interviews = memoryInterviewSessions.findByUser(req.userId);
        }

        const continueData = computeContinueLearning({
            attempts,
            flashcards,
            studyPlans,
            topicNotes,
            threads,
            interviews
        });

        return res.json(continueData);
    } catch (err) {
        console.error("Continue learning error:", err);
        return res.status(500).json({ error: "Failed to load Continue Learning recommendations" });
    }
});

export default router;
