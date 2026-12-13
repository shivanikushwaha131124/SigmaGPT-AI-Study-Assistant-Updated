import express from "express";
import crypto from "crypto";
import mongoose from "mongoose";
import Thread from "../models/Thread.js";
import TopicNote from "../models/TopicNote.js";
import QuizAttempt from "../models/QuizAttempt.js";
import { protect, getJwtSecret } from "../middleware/auth.js";
import { getGeminiQuizResponse, getGeminiAdaptiveQuizResponse } from "../utils/gemini.js";
import { computeTopicStats } from "../utils/analytics.js";
import { selectRelevantPdfContext } from "../utils/pdfParser.js";
import { memoryThreads, memoryTopicNotes, memoryQuizAttempts } from "../utils/memoryStore.js";

const router = express.Router();
const isDbConnected = () => mongoose.connection.readyState === 1;
const QUIZ_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

router.use(protect);

const getQuizSealKey = () => crypto.createHash("sha256").update(getJwtSecret()).digest();

const sealQuizPayload = (payload) => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", getQuizSealKey(), iv);
    const encrypted = Buffer.concat([
        cipher.update(JSON.stringify(payload), "utf8"),
        cipher.final()
    ]);
    const tag = cipher.getAuthTag();
    return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
};

const unsealQuizPayload = (token) => {
    if (typeof token !== "string" || !token) return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    try {
        const iv = Buffer.from(parts[0], "base64url");
        const tag = Buffer.from(parts[1], "base64url");
        const data = Buffer.from(parts[2], "base64url");
        const decipher = crypto.createDecipheriv("aes-256-gcm", getQuizSealKey(), iv);
        decipher.setAuthTag(tag);
        const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
        const parsed = JSON.parse(decrypted);
        if (!parsed || !parsed.issuedAt || Date.now() - Number(parsed.issuedAt) > QUIZ_TOKEN_TTL_MS) {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
};

const sanitizeGeneratedQuestions = (rawQuestions = [], defaultTopic = "General", defaultDifficulty = "medium") => {
    const valid = [];
    for (const q of rawQuestions) {
        const questionText = String(q?.question || "").trim();
        if (!questionText) continue;

        const seenOpts = new Set();
        const options = [];
        for (const rawOpt of Array.isArray(q?.options) ? q.options : []) {
            const cleanOpt = String(rawOpt || "").trim();
            if (cleanOpt && !seenOpts.has(cleanOpt)) {
                seenOpts.add(cleanOpt);
                options.push(cleanOpt);
            }
        }
        if (options.length < 2) continue;

        const rawCorrect = String(q?.correctAnswer || "").trim();
        let matchedCorrect = options.find((opt) => opt === rawCorrect);
        if (!matchedCorrect && rawCorrect) {
            matchedCorrect = options.find((opt) => opt.toLowerCase() === rawCorrect.toLowerCase());
        }
        if (!matchedCorrect) continue;

        valid.push({
            question: questionText,
            topic: String(q?.topic || defaultTopic || "General").trim() || "General",
            difficulty: ["easy", "medium", "hard"].includes(q?.difficulty) ? q.difficulty : defaultDifficulty,
            options: options.slice(0, 4),
            correctAnswer: matchedCorrect,
            explanation: String(q?.explanation || "").trim()
        });
    }
    return valid;
};

const toPublicQuestions = (questions) =>
    questions.map(({ question, topic, difficulty, options }) => ({
        question,
        topic,
        difficulty,
        options
    }));

const getUserAttempts = async (userId) => {
    if (isDbConnected()) {
        return await QuizAttempt.find({ userId }).sort({ createdAt: -1 });
    }
    return memoryQuizAttempts.findByUser(userId);
};

// Standard quiz generation from thread, PDF, or topic
router.post("/", async (req, res) => {
    const { threadId = "", topic = "", numQuestions = 5, difficulty = "medium" } = req.body || {};

    try {
        let contextText = "";
        let defaultTopic = String(topic || "").trim() || "General";

        if (threadId) {
            const thread = isDbConnected()
                ? await Thread.findOne({ threadId, userId: req.userId })
                : memoryThreads.findOne(threadId, req.userId);
            if (thread) {
                const chatText = thread.messages
                    .slice(-10)
                    .map((m) => `${m.role}: ${m.content}`)
                    .join("\n");
                contextText = [
                    thread.pdfContext ? `PDF (${thread.pdfName}):\n${thread.pdfContext.slice(0, 5000)}` : "",
                    chatText
                ]
                    .filter(Boolean)
                    .join("\n\n");
                if (!String(topic || "").trim()) {
                    defaultTopic = thread.pdfName || thread.title || "General";
                }
            }
        }

        if (!contextText && topic && String(topic).trim()) {
            contextText = `Topic: ${String(topic).trim()}`;
        }

        if (!contextText) {
            return res.status(400).json({
                error: "Please have a conversation, upload a PDF, or provide a topic to generate a quiz."
            });
        }

        const attempts = await getUserAttempts(req.userId);
        const { askedQuestions } = computeTopicStats(attempts);
        const safeDifficulty = ["easy", "medium", "hard"].includes(difficulty) ? difficulty : "medium";

        const rawQuestions = await getGeminiQuizResponse(
            contextText,
            Math.min(Number(numQuestions) || 5, 10),
            defaultTopic,
            safeDifficulty,
            askedQuestions
        );
        const sanitized = sanitizeGeneratedQuestions(rawQuestions, defaultTopic, safeDifficulty);
        const askedSet = new Set(askedQuestions.map((q) => q.toLowerCase().trim()));
        const nonDuplicate = sanitized.filter((q) => !askedSet.has(q.question.toLowerCase().trim()));
        const validatedQuestions = nonDuplicate.length > 0 ? nonDuplicate : sanitized;
        if (validatedQuestions.length === 0) {
            return res.status(502).json({ error: "Could not generate valid quiz questions. Please try again." });
        }

        const quizToken = sealQuizPayload({
            userId: String(req.userId),
            threadId: String(threadId || ""),
            topic: defaultTopic,
            difficulty: safeDifficulty,
            isAdaptive: false,
            questions: validatedQuestions,
            issuedAt: Date.now()
        });

        return res.json({
            quizToken,
            questions: toPublicQuestions(validatedQuestions),
            topic: defaultTopic,
            difficulty: safeDifficulty,
            isAdaptive: false
        });
    } catch (err) {
        console.error("Quiz generation error:", err);
        return res.status(500).json({ error: err.message || "Failed to generate quiz" });
    }
});

// Adaptive quiz generation targeting weak topics and scaling difficulty with performance
router.post("/adaptive", async (req, res) => {
    const { threadId = "", focusTopic = "", numQuestions = 5 } = req.body || {};

    try {
        const attempts = await getUserAttempts(req.userId);
        const stats = computeTopicStats(attempts);

        let targetTopics = [];
        let targetDifficulty = "easy";

        if (focusTopic && String(focusTopic).trim()) {
            const cleanFocus = String(focusTopic).trim();
            const existingTopicStat = stats.topicBreakdown.find(
                (t) => t.topic.toLowerCase() === cleanFocus.toLowerCase()
            );
            targetTopics = [cleanFocus];
            targetDifficulty = existingTopicStat ? existingTopicStat.recommendedDifficulty : "easy";
        } else if (stats.weakTopics.length > 0) {
            targetTopics = stats.weakTopics.slice(0, 3).map((t) => t.topic);
            targetDifficulty = "easy";
        } else if (stats.averageTopics.length > 0) {
            targetTopics = stats.averageTopics.slice(0, 3).map((t) => t.topic);
            targetDifficulty = "medium";
        } else if (stats.strongTopics.length > 0) {
            targetTopics = stats.strongTopics.slice(0, 3).map((t) => t.topic);
            targetDifficulty = "hard";
        } else {
            return res.status(400).json({
                error: "Complete at least one standard quiz or enter a specific topic so we can adapt to your performance."
            });
        }

        const contextParts = [];
        if (threadId) {
            const thread = isDbConnected()
                ? await Thread.findOne({ threadId, userId: req.userId })
                : memoryThreads.findOne(threadId, req.userId);
            if (thread) {
                const threadCtx = thread.pdfContext
                    ? selectRelevantPdfContext(thread.pdfPages, thread.pdfContext, targetTopics.join(" "), 3000)
                    : thread.messages.slice(-6).map((m) => `${m.role}: ${m.content}`).join("\n");
                if (threadCtx) contextParts.push(threadCtx);
            }
        }

        // Enrich adaptive quiz with matching saved Topic Notes & recent mistakes on target topics
        const targetKeys = targetTopics.map((t) => t.toLowerCase());
        const userNotes = isDbConnected()
            ? await TopicNote.find({ userId: req.userId }).sort({ createdAt: -1 }).limit(15)
            : memoryTopicNotes.findByUser(req.userId).slice(0, 15);

        const matchingNotes = [];
        for (const note of userNotes) {
            for (const nt of note.topics || []) {
                const hay = `${nt.topicTitle || ""} ${note.subject || ""} ${note.title || ""}`.toLowerCase();
                if (targetKeys.some((tk) => hay.includes(tk) || tk.includes((nt.topicTitle || "").toLowerCase()))) {
                    matchingNotes.push(
                        `Saved Note (${nt.topicTitle}): ${nt.simpleExplanation || ""} Definitions: ${(nt.keyDefinitions || []).slice(0, 3).join("; ")}`
                    );
                }
            }
        }
        if (matchingNotes.length > 0) {
            contextParts.push(matchingNotes.slice(0, 4).join("\n").slice(0, 2000));
        }

        const recentMistakes = [];
        for (const att of attempts.slice(0, 10)) {
            for (const q of att.questions || []) {
                if (!q.isCorrect && q.question) {
                    const qTopicLower = String(q.topic || att.topic || "").toLowerCase();
                    if (targetKeys.some((tk) => qTopicLower.includes(tk) || tk.includes(qTopicLower))) {
                        recentMistakes.push(`Missed earlier: "${q.question}" (answered "${q.userAnswer || "none"}", correct "${q.correctAnswer}")`);
                    }
                }
            }
        }
        if (recentMistakes.length > 0) {
            contextParts.push(recentMistakes.slice(0, 5).join("\n"));
        }

        const contextText = contextParts.join("\n\n").slice(0, 4000);

        const rawQuestions = await getGeminiAdaptiveQuizResponse({
            contextText,
            weakTopics: targetTopics,
            targetDifficulty,
            numQuestions: Math.min(Number(numQuestions) || 5, 10),
            avoidQuestions: stats.askedQuestions
        });
        const topicLabel = targetTopics.join(", ");
        const sanitized = sanitizeGeneratedQuestions(rawQuestions, topicLabel, targetDifficulty);
        const askedSet = new Set(stats.askedQuestions.map((q) => q.toLowerCase().trim()));
        const nonDuplicate = sanitized.filter((q) => !askedSet.has(q.question.toLowerCase().trim()));
        const validatedQuestions = nonDuplicate.length > 0 ? nonDuplicate : sanitized;
        if (validatedQuestions.length === 0) {
            return res.status(502).json({ error: "Could not generate valid adaptive quiz questions. Please try again." });
        }

        const quizToken = sealQuizPayload({
            userId: String(req.userId),
            threadId: String(threadId || ""),
            topic: topicLabel,
            difficulty: targetDifficulty,
            isAdaptive: true,
            questions: validatedQuestions,
            issuedAt: Date.now()
        });

        return res.json({
            quizToken,
            questions: toPublicQuestions(validatedQuestions),
            topic: topicLabel,
            targetTopics,
            difficulty: targetDifficulty,
            isAdaptive: true
        });
    } catch (err) {
        console.error("Adaptive quiz error:", err);
        return res.status(500).json({ error: err.message || "Failed to generate adaptive quiz" });
    }
});

// Grade strictly against server-sealed quiz payload and persist attempt
router.post("/submit", async (req, res) => {
    const { quizToken, answers } = req.body || {};

    const sealedQuiz = unsealQuizPayload(quizToken);
    if (!sealedQuiz || sealedQuiz.userId !== String(req.userId) || !Array.isArray(sealedQuiz.questions) || sealedQuiz.questions.length === 0) {
        return res.status(400).json({ error: "Invalid or expired quiz session. Please generate a new quiz." });
    }

    if (!Array.isArray(answers)) {
        return res.status(400).json({ error: "Submitted answers array is required" });
    }

    const gradedQuestions = sealedQuiz.questions.map((q, idx) => {
        const userAnswer = String(answers[idx] || "").trim();
        const isCorrect = Boolean(userAnswer && userAnswer === q.correctAnswer);
        return {
            question: q.question,
            topic: q.topic,
            difficulty: q.difficulty,
            options: q.options,
            correctAnswer: q.correctAnswer,
            userAnswer,
            isCorrect,
            explanation: q.explanation
        };
    });

    const totalQuestions = gradedQuestions.length;
    const correctCount = gradedQuestions.filter((q) => q.isCorrect).length;
    const accuracy = Math.round((correctCount / totalQuestions) * 100);

    const payload = {
        userId: req.userId,
        threadId: String(sealedQuiz.threadId || ""),
        topic: String(sealedQuiz.topic || "General").trim() || "General",
        difficulty: ["easy", "medium", "hard"].includes(sealedQuiz.difficulty) ? sealedQuiz.difficulty : "medium",
        isAdaptive: Boolean(sealedQuiz.isAdaptive),
        totalQuestions,
        correctCount,
        accuracy,
        questions: gradedQuestions
    };

    try {
        const savedAttempt = isDbConnected()
            ? await QuizAttempt.create(payload)
            : memoryQuizAttempts.create(payload);

        const allAttempts = await getUserAttempts(req.userId);
        const stats = computeTopicStats(allAttempts);

        return res.status(201).json({
            attempt: savedAttempt,
            overallAccuracy: stats.overallAccuracy,
            topicBreakdown: stats.topicBreakdown,
            weakTopics: stats.weakTopics
        });
    } catch (err) {
        console.error("Quiz submit error:", err);
        return res.status(500).json({ error: "Failed to save quiz attempt" });
    }
});

// Get user quiz history and topic breakdown
router.get("/history", async (req, res) => {
    try {
        const attempts = await getUserAttempts(req.userId);
        const stats = computeTopicStats(attempts);
        return res.json({
            attempts,
            ...stats
        });
    } catch (err) {
        console.error("Quiz history error:", err);
        return res.status(500).json({ error: "Failed to fetch quiz history" });
    }
});

export default router;
