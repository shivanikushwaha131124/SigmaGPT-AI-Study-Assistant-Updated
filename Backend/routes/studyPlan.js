import express from "express";
import mongoose from "mongoose";
import crypto from "crypto";
import StudyPlan from "../models/StudyPlan.js";
import { protect } from "../middleware/auth.js";
import { getGeminiStudyPlanResponse } from "../utils/gemini.js";
import { memoryStudyPlans } from "../utils/memoryStore.js";

const router = express.Router();
const isDbConnected = () => mongoose.connection.readyState === 1;
const ALLOWED_LEVELS = new Set(["Beginner", "Intermediate", "Advanced"]);

router.use(protect);

// GET /api/study-plans - list saved study plans for current user
router.get("/", async (req, res) => {
    try {
        const plans = isDbConnected()
            ? await StudyPlan.find({ userId: req.userId }).sort({ createdAt: -1 })
            : memoryStudyPlans.findByUser(req.userId);
        return res.json(plans);
    } catch (err) {
        console.error("Fetch study plans error:", err);
        return res.status(500).json({ error: "Failed to fetch study plans" });
    }
});

// POST /api/study-plans/generate - generate a personalized study plan via Gemini
router.post("/generate", async (req, res) => {
    const { subject, topics, dailyHours, deadline, level } = req.body;

    if (typeof subject !== "string" || !subject.trim()) {
        return res.status(400).json({ error: "Subject is required" });
    }
    const topicsList = Array.isArray(topics)
        ? topics.map((t) => String(t).trim()).filter(Boolean)
        : typeof topics === "string"
            ? topics.split(/[\n,]+/).map((t) => t.trim()).filter(Boolean)
            : [];

    if (topicsList.length === 0) {
        return res.status(400).json({ error: "Please provide at least one topic to study" });
    }

    const parsedHours = Number(dailyHours);
    if (!Number.isFinite(parsedHours) || parsedHours <= 0 || parsedHours > 16) {
        return res.status(400).json({ error: "Daily study hours must be between 0.5 and 16" });
    }

    if (typeof deadline !== "string" || !deadline.trim() || Number.isNaN(Date.parse(deadline))) {
        return res.status(400).json({ error: "A valid exam preparation deadline is required" });
    }

    const safeLevel = ALLOWED_LEVELS.has(level) ? level : "Beginner";

    try {
        const generated = await getGeminiStudyPlanResponse({
            subject: subject.trim(),
            topics: topicsList,
            dailyHours: parsedHours,
            deadline: deadline.trim(),
            level: safeLevel
        });

        return res.json({
            plan: {
                title: generated.title,
                subject: subject.trim(),
                topics: topicsList,
                dailyHours: parsedHours,
                deadline: deadline.trim(),
                level: safeLevel,
                overview: generated.overview,
                days: generated.days
            }
        });
    } catch (err) {
        console.error("Study plan generation error:", err);
        return res.status(500).json({ error: err.message || "Failed to generate study plan" });
    }
});

// POST /api/study-plans - save a generated study plan for the authenticated user
router.post("/", async (req, res) => {
    const { title, subject, topics, dailyHours, deadline, level, overview = "", days } = req.body;

    if (typeof subject !== "string" || !subject.trim() || !Array.isArray(days) || days.length === 0) {
        return res.status(400).json({ error: "Valid study plan data is required" });
    }

    const topicsList = Array.isArray(topics)
        ? topics.map((t) => String(t).trim()).filter(Boolean)
        : [];
    const parsedHours = Number(dailyHours) || 2;
    const safeLevel = ALLOWED_LEVELS.has(level) ? level : "Beginner";

    const sanitizedDays = days.map((day, dIdx) => ({
        dayNumber: Number(day.dayNumber) || dIdx + 1,
        dateLabel: String(day.dateLabel || `Day ${dIdx + 1}`),
        focus: String(day.focus || ""),
        tasks: (Array.isArray(day.tasks) ? day.tasks : []).map((t) => ({
            taskId: typeof t.taskId === "string" && t.taskId ? t.taskId : crypto.randomUUID(),
            title: String(t.title || "Study Task"),
            topic: String(t.topic || subject.trim()),
            durationMinutes: Number(t.durationMinutes) || 45,
            description: String(t.description || ""),
            completed: Boolean(t.completed)
        }))
    }));

    const payload = {
        userId: req.userId,
        title: typeof title === "string" && title.trim() ? title.trim() : `${subject.trim()} Study Plan`,
        subject: subject.trim(),
        topics: topicsList,
        dailyHours: parsedHours,
        deadline: String(deadline || ""),
        level: safeLevel,
        overview: typeof overview === "string" ? overview : "",
        days: sanitizedDays
    };

    try {
        const saved = isDbConnected()
            ? await StudyPlan.create(payload)
            : memoryStudyPlans.create(payload);

        return res.status(201).json(saved);
    } catch (err) {
        console.error("Save study plan error:", err);
        return res.status(500).json({ error: "Failed to save study plan" });
    }
});

// PATCH /api/study-plans/:id/tasks/:taskId - mark a task completed/incomplete
router.patch("/:id/tasks/:taskId", async (req, res) => {
    const { id, taskId } = req.params;
    const { completed } = req.body;

    try {
        if (isDbConnected()) {
            if (!mongoose.Types.ObjectId.isValid(id)) {
                return res.status(400).json({ error: "Invalid study plan ID" });
            }
            const plan = await StudyPlan.findOne({ _id: id, userId: req.userId });
            if (!plan) {
                return res.status(404).json({ error: "Study plan not found" });
            }

            let found = false;
            for (const day of plan.days) {
                const task = day.tasks.find((t) => t.taskId === taskId);
                if (task) {
                    task.completed = typeof completed === "boolean" ? completed : !task.completed;
                    found = true;
                    break;
                }
            }
            if (!found) {
                return res.status(404).json({ error: "Task not found" });
            }

            plan.updatedAt = new Date();
            await plan.save();
            return res.json(plan);
        } else {
            const updated = memoryStudyPlans.toggleTask(id, taskId, req.userId, completed);
            if (!updated) {
                return res.status(404).json({ error: "Study plan or task not found" });
            }
            return res.json(updated);
        }
    } catch (err) {
        console.error("Toggle task error:", err);
        return res.status(500).json({ error: "Failed to update task status" });
    }
});

// DELETE /api/study-plans/:id - delete a saved study plan
router.delete("/:id", async (req, res) => {
    const { id } = req.params;

    try {
        if (isDbConnected() && !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ error: "Invalid study plan ID" });
        }

        const deleted = isDbConnected()
            ? await StudyPlan.findOneAndDelete({ _id: id, userId: req.userId })
            : memoryStudyPlans.deleteOne(id, req.userId);

        if (!deleted) {
            return res.status(404).json({ error: "Study plan not found" });
        }

        return res.json({ success: "Study plan deleted" });
    } catch (err) {
        console.error("Delete study plan error:", err);
        return res.status(500).json({ error: "Failed to delete study plan" });
    }
});

export default router;
