import express from "express";
import mongoose from "mongoose";
import InterviewSession from "../models/InterviewSession.js";
import { protect } from "../middleware/auth.js";
import {
    INTERVIEW_SUBJECTS,
    getGeminiInterviewQuestion,
    getGeminiInterviewEvaluation,
    getGeminiInterviewReport
} from "../utils/gemini.js";
import { memoryInterviewSessions } from "../utils/memoryStore.js";

const router = express.Router();
const isDbConnected = () => mongoose.connection.readyState === 1;

router.use(protect);

// List past and active interview sessions for current user
router.get("/", async (req, res) => {
    try {
        const sessions = isDbConnected()
            ? await InterviewSession.find({ userId: req.userId }).sort({ createdAt: -1 })
            : memoryInterviewSessions.findByUser(req.userId);
        return res.json(sessions);
    } catch (err) {
        console.error("Fetch interviews error:", err);
        return res.status(500).json({ error: "Failed to fetch interview sessions" });
    }
});

// Get single interview session
router.get("/:id", async (req, res) => {
    try {
        const session = isDbConnected()
            ? await InterviewSession.findOne({ _id: req.params.id, userId: req.userId })
            : memoryInterviewSessions.findOne(req.params.id, req.userId);
        if (!session) {
            return res.status(404).json({ error: "Interview session not found" });
        }
        return res.json(session);
    } catch (err) {
        console.error("Get interview error:", err);
        return res.status(500).json({ error: "Failed to fetch interview session" });
    }
});

// Start a new AI Interview Practice session
router.post("/start", async (req, res) => {
    const { subject, difficulty = "Medium", totalQuestions = 5 } = req.body || {};

    const matchedSubject = INTERVIEW_SUBJECTS.find(
        (s) => s.toLowerCase() === String(subject || "").trim().toLowerCase()
    );
    if (!matchedSubject) {
        return res.status(400).json({
            error: `Invalid subject. Choose one of: ${INTERVIEW_SUBJECTS.join(", ")}`
        });
    }

    const safeDifficulty = ["Easy", "Medium", "Hard"].includes(difficulty) ? difficulty : "Medium";
    const safeTotal = Math.min(Math.max(Number(totalQuestions) || 5, 2), 8);

    try {
        const firstQuestion = await getGeminiInterviewQuestion({
            subject: matchedSubject,
            difficulty: safeDifficulty,
            previousQuestions: [],
            questionNumber: 1,
            totalQuestions: safeTotal
        });

        const payload = {
            userId: req.userId,
            subject: matchedSubject,
            difficulty: safeDifficulty,
            totalQuestions: safeTotal,
            status: "in_progress",
            turns: [
                {
                    questionNumber: 1,
                    question: firstQuestion,
                    userAnswer: "",
                    correctnessScore: 0,
                    clarityScore: 0,
                    evaluationSummary: "",
                    missingConcepts: [],
                    improvedAnswer: "",
                    answeredAt: null
                }
            ],
            report: {
                overallScore: 0,
                avgCorrectness: 0,
                avgClarity: 0,
                strengths: [],
                weakAreas: [],
                summary: ""
            }
        };

        const session = isDbConnected()
            ? await InterviewSession.create(payload)
            : memoryInterviewSessions.create(payload);

        return res.status(201).json(session);
    } catch (err) {
        console.error("Start interview error:", err);
        return res.status(500).json({ error: err.message || "Failed to start interview session" });
    }
});

// Submit answer for the current question -> evaluate -> ask next question or finish report
router.post("/:id/answer", async (req, res) => {
    const { userAnswer } = req.body || {};

    if (typeof userAnswer !== "string" || !userAnswer.trim()) {
        return res.status(400).json({ error: "Please provide an answer before submitting." });
    }

    try {
        const session = isDbConnected()
            ? await InterviewSession.findOne({ _id: req.params.id, userId: req.userId })
            : memoryInterviewSessions.findOne(req.params.id, req.userId);

        if (!session) {
            return res.status(404).json({ error: "Interview session not found" });
        }
        if (session.status === "completed") {
            return res.status(400).json({ error: "This interview session is already completed." });
        }

        const currentTurn = session.turns[session.turns.length - 1];
        if (!currentTurn || currentTurn.userAnswer) {
            return res.status(400).json({ error: "No pending question in this interview session." });
        }

        const evaluation = await getGeminiInterviewEvaluation({
            subject: session.subject,
            difficulty: session.difficulty,
            question: currentTurn.question,
            userAnswer: userAnswer.trim()
        });

        currentTurn.userAnswer = userAnswer.trim();
        currentTurn.correctnessScore = evaluation.correctnessScore;
        currentTurn.clarityScore = evaluation.clarityScore;
        currentTurn.evaluationSummary = evaluation.evaluationSummary;
        currentTurn.missingConcepts = evaluation.missingConcepts;
        currentTurn.improvedAnswer = evaluation.improvedAnswer;
        currentTurn.answeredAt = new Date();

        if (session.turns.length < session.totalQuestions) {
            const nextQuestion = await getGeminiInterviewQuestion({
                subject: session.subject,
                difficulty: session.difficulty,
                previousQuestions: session.turns.map((t) => t.question),
                questionNumber: session.turns.length + 1,
                totalQuestions: session.totalQuestions
            });

            session.turns.push({
                questionNumber: session.turns.length + 1,
                question: nextQuestion,
                userAnswer: "",
                correctnessScore: 0,
                clarityScore: 0,
                evaluationSummary: "",
                missingConcepts: [],
                improvedAnswer: "",
                answeredAt: null
            });
        } else {
            const report = await getGeminiInterviewReport({
                subject: session.subject,
                difficulty: session.difficulty,
                turns: session.turns
            });
            session.report = report;
            session.status = "completed";
            session.completedAt = new Date();
        }

        if (isDbConnected()) {
            await session.save();
        }

        return res.json({ session, latestTurn: currentTurn });
    } catch (err) {
        console.error("Submit interview answer error:", err);
        return res.status(500).json({ error: err.message || "Failed to evaluate interview answer" });
    }
});

// Finish an in-progress interview early and generate final performance report
router.post("/:id/finish", async (req, res) => {
    try {
        const session = isDbConnected()
            ? await InterviewSession.findOne({ _id: req.params.id, userId: req.userId })
            : memoryInterviewSessions.findOne(req.params.id, req.userId);

        if (!session) {
            return res.status(404).json({ error: "Interview session not found" });
        }

        const answeredTurns = (session.turns || []).filter((t) => t.userAnswer && t.userAnswer.trim());
        if (answeredTurns.length === 0) {
            return res.status(400).json({ error: "Answer at least one question before generating a report." });
        }

        // Trim any unanswered trailing question
        session.turns = answeredTurns;
        session.report = await getGeminiInterviewReport({
            subject: session.subject,
            difficulty: session.difficulty,
            turns: answeredTurns
        });
        session.status = "completed";
        session.completedAt = new Date();

        if (isDbConnected()) {
            await session.save();
        }

        return res.json(session);
    } catch (err) {
        console.error("Finish interview error:", err);
        return res.status(500).json({ error: err.message || "Failed to generate final interview report" });
    }
});

// Delete an interview session
router.delete("/:id", async (req, res) => {
    try {
        const deleted = isDbConnected()
            ? await InterviewSession.findOneAndDelete({ _id: req.params.id, userId: req.userId })
            : memoryInterviewSessions.deleteOne(req.params.id, req.userId);
        if (!deleted) {
            return res.status(404).json({ error: "Interview session not found" });
        }
        return res.json({ success: true });
    } catch (err) {
        console.error("Delete interview error:", err);
        return res.status(500).json({ error: "Failed to delete interview session" });
    }
});

export default router;
