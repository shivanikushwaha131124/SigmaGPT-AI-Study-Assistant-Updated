import express from "express";
import "dotenv/config";
import cors from "cors";
import mongoose from "mongoose";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import authRoutes from "./routes/auth.js";
import chatRoutes from "./routes/chat.js";
import savedAnswersRoutes from "./routes/savedAnswers.js";
import studyPlanRoutes from "./routes/studyPlan.js";
import motivationRoutes from "./routes/motivation.js";
import notesRoutes from "./routes/notes.js";
import quizRoutes from "./routes/quiz.js";
import flashcardsRoutes from "./routes/flashcards.js";
import analyticsRoutes from "./routes/analytics.js";
import interviewRoutes from "./routes/interview.js";
import codeReviewRoutes from "./routes/codeReview.js";
import libraryRoutes from "./routes/library.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

mongoose.set("bufferCommands", false);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const envOrigins = (process.env.FRONTEND_URL || "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);

const allowedOrigins = new Set([
    ...envOrigins,
    "https://sigma-gpt-ai-study-assistant-puoc.vercel.app"
]);

const corsOptions = {
    origin: (origin, callback) => {
        if (!origin) {
            return callback(null, true);
        }
        const normalizedOrigin = origin.replace(/\/+$/, "");
        if (
            allowedOrigins.has(normalizedOrigin) ||
            normalizedOrigin.endsWith(".run.app") ||
            (process.env.NODE_ENV !== "production" &&
                (normalizedOrigin.startsWith("http://localhost:") || normalizedOrigin.startsWith("http://127.0.0.1:")))
        ) {
            return callback(null, true);
        }
        return callback(new Error("Not allowed by CORS"));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true
};

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));
app.use(cors(corsOptions));

const isStrictProduction = Boolean(process.env.VERCEL || process.env.NODE_ENV === "production");

let lastAttemptTs = 0;
let dbConnectPromise = null;

const connectDB = async () => {
    if (mongoose.connection.readyState === 1) {
        return;
    }
    const uri = (process.env.MONGODB_URI || "").trim();
    if (!uri) {
        if (lastAttemptTs === 0) {
            lastAttemptTs = Date.now();
            console.warn(
                isStrictProduction
                    ? "[Production] MONGODB_URI is not set — refusing ephemeral in-memory storage."
                    : "[Dev] MONGODB_URI not set — using local in-memory store."
            );
        }
        return;
    }
    const now = Date.now();
    if (dbConnectPromise) {
        await dbConnectPromise;
        return;
    }
    if (lastAttemptTs && now - lastAttemptTs < 8000) {
        return;
    }
    lastAttemptTs = now;
    dbConnectPromise = mongoose
        .connect(uri, { serverSelectionTimeoutMS: 6000 })
        .then(() => {
            console.log("Connected with Database!");
        })
        .catch((err) => {
            console.warn(
                isStrictProduction
                    ? `[Production] MongoDB connection failed: ${err?.message || "unknown error"}`
                    : "[Dev] MongoDB not connected — using local in-memory store"
            );
        })
        .finally(() => {
            dbConnectPromise = null;
        });
    await dbConnectPromise;
};

// Attempt DB connection and prevent silent in-memory data loss in production
app.use(async (req, res, next) => {
    await connectDB();
    if (
        isStrictProduction &&
        req.path.startsWith("/api") &&
        req.path !== "/api/health" &&
        mongoose.connection.readyState !== 1
    ) {
        return res.status(503).json({
            error: "Database service is temporarily unavailable. Please verify MONGODB_URI and try again."
        });
    }
    next();
});

app.get("/api/health", (req, res) => {
    res.json({
        status: "ok",
        service: "SigmaGPT Backend (Gemini)",
        dbConnected: mongoose.connection.readyState === 1,
        geminiConfigured: Boolean((process.env.GEMINI_API_KEY || "").trim()),
        jwtConfigured: Boolean((process.env.JWT_SECRET || "").trim())
    });
});

app.use("/api/auth", authRoutes);
app.use("/api/saved-answers", savedAnswersRoutes);
app.use("/api/study-plans", studyPlanRoutes);
app.use("/api/motivation", motivationRoutes);
app.use("/api/notes", notesRoutes);
app.use("/api/quiz", quizRoutes);
app.use("/api/flashcards", flashcardsRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/interview", interviewRoutes);
app.use("/api/code-review", codeReviewRoutes);
app.use("/api/library", libraryRoutes);
app.use("/api", chatRoutes);

// Serve built Frontend SPA
const frontendDistPath = path.resolve(__dirname, "../Frontend/dist");
if (fs.existsSync(frontendDistPath)) {
    app.use(express.static(frontendDistPath));
    app.use((req, res, next) => {
        if (req.path.startsWith("/api")) {
            return res.status(404).json({ error: "API route not found" });
        }
        return res.sendFile(path.join(frontendDistPath, "index.html"));
    });
}

// Graceful fallback for Mongoose offline / mid-request database errors
app.use((err, req, res, next) => {
    const isDbError =
        err &&
        (err.name === "MongooseError" ||
            err.name === "MongoNetworkError" ||
            err.name === "MongoServerSelectionError" ||
            err.name === "MongoNotConnectedError" ||
            (typeof err.message === "string" &&
                (err.message.includes("buffering timed out") || err.message.includes("Topology is closed"))));

    if (isDbError) {
        if (isStrictProduction) {
            console.error("[Production] Database/network error during request:", err.message || err.name);
            return res.status(503).json({ error: "Service temporarily unavailable (database offline)" });
        }
        console.warn("[Dev] Database offline — returning empty GET fallback response");
        if (req.method === "GET") {
            return res.json(req.path.endsWith("s") || req.path.endsWith("s/") ? [] : {});
        }
        return res.status(503).json({ error: "Service temporarily unavailable (database offline)" });
    }
    return next(err);
});

// Only start local server when not running on Vercel
if (!process.env.VERCEL) {
    app.listen(PORT, "0.0.0.0", () => {
        console.log(`Server running on http://0.0.0.0:${PORT}`);
        connectDB();
    });
}

export default app;
