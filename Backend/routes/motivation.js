import express from "express";
import mongoose from "mongoose";
import FavoriteMotivation from "../models/FavoriteMotivation.js";
import { protect } from "../middleware/auth.js";
import { getGeminiMotivationResponse, MOTIVATION_MOODS } from "../utils/gemini.js";
import { memoryFavoriteMotivations } from "../utils/memoryStore.js";

const router = express.Router();
const isDbConnected = () => mongoose.connection.readyState === 1;

const isAllowedMusicUrl = (rawUrl) => {
    if (typeof rawUrl !== "string" || !rawUrl) return false;
    try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== "https:") return false;
        return (
            parsed.hostname === "www.youtube.com" ||
            parsed.hostname === "youtube.com" ||
            parsed.hostname === "youtu.be" ||
            parsed.hostname === "open.spotify.com"
        );
    } catch {
        return false;
    }
};

router.use(protect);

// POST /api/motivation/generate - generate empathetic support, story, affirmation, action & music links
router.post("/generate", async (req, res) => {
    const { mood } = req.body;

    if (typeof mood !== "string" || !MOTIVATION_MOODS[mood]) {
        return res.status(400).json({ error: "Please select a valid mood" });
    }

    try {
        const motivation = await getGeminiMotivationResponse(mood);
        return res.json({ motivation });
    } catch (err) {
        console.error("Motivation generation error:", err);
        return res.status(500).json({ error: err.message || "Failed to generate motivation" });
    }
});

// GET /api/motivation/favorites - list saved motivation favorites for user
router.get("/favorites", async (req, res) => {
    try {
        const items = isDbConnected()
            ? await FavoriteMotivation.find({ userId: req.userId }).sort({ createdAt: -1 })
            : memoryFavoriteMotivations.findByUser(req.userId);
        return res.json(items);
    } catch (err) {
        console.error("Fetch favorite motivations error:", err);
        return res.status(500).json({ error: "Failed to fetch favorite motivations" });
    }
});

// POST /api/motivation/favorites - save a motivation card to favorites
router.post("/favorites", async (req, res) => {
    const {
        mood,
        moodLabel,
        supportiveMessage,
        motivationalStory,
        affirmation,
        practicalAction,
        musicRecommendations = []
    } = req.body;

    if (
        typeof mood !== "string" ||
        !MOTIVATION_MOODS[mood] ||
        typeof supportiveMessage !== "string" ||
        !supportiveMessage.trim()
    ) {
        return res.status(400).json({ error: "Valid motivation content is required" });
    }

    const sanitizedTracks = Array.isArray(musicRecommendations)
        ? musicRecommendations.slice(0, 5).map((t) => ({
            title: String(t.title || "").slice(0, 120),
            artistOrChannel: String(t.artistOrChannel || "").slice(0, 120),
            platform: t.platform === "Spotify" ? "Spotify" : "YouTube",
            reason: String(t.reason || "").slice(0, 300),
            youtubeUrl: isAllowedMusicUrl(t.youtubeUrl) ? t.youtubeUrl : "",
            spotifyUrl: isAllowedMusicUrl(t.spotifyUrl) ? t.spotifyUrl : ""
        }))
        : [];

    const payload = {
        userId: req.userId,
        mood,
        moodLabel: typeof moodLabel === "string" && moodLabel.trim() ? moodLabel.trim() : MOTIVATION_MOODS[mood].label,
        supportiveMessage: supportiveMessage.trim(),
        motivationalStory: typeof motivationalStory === "string" ? motivationalStory.trim() : "",
        affirmation: typeof affirmation === "string" ? affirmation.trim() : "",
        practicalAction: typeof practicalAction === "string" ? practicalAction.trim() : "",
        musicRecommendations: sanitizedTracks
    };

    try {
        const saved = isDbConnected()
            ? await FavoriteMotivation.create(payload)
            : memoryFavoriteMotivations.create(payload);
        return res.status(201).json(saved);
    } catch (err) {
        console.error("Save favorite motivation error:", err);
        return res.status(500).json({ error: "Failed to save favorite motivation" });
    }
});

// DELETE /api/motivation/favorites/:id - remove a saved favorite motivation
router.delete("/favorites/:id", async (req, res) => {
    const { id } = req.params;

    try {
        if (isDbConnected() && !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ error: "Invalid favorite ID" });
        }

        const deleted = isDbConnected()
            ? await FavoriteMotivation.findOneAndDelete({ _id: id, userId: req.userId })
            : memoryFavoriteMotivations.deleteOne(id, req.userId);

        if (!deleted) {
            return res.status(404).json({ error: "Favorite motivation not found" });
        }

        return res.json({ success: "Removed from favorites" });
    } catch (err) {
        console.error("Delete favorite motivation error:", err);
        return res.status(500).json({ error: "Failed to delete favorite motivation" });
    }
});

export default router;
