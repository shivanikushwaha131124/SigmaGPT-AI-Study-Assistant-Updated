import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "../models/User.js";
import AuthRateLimit from "../models/AuthRateLimit.js";
import { protect, getJwtSecret } from "../middleware/auth.js";
import { memoryUsers } from "../utils/memoryStore.js";

const router = express.Router();
const isDbConnected = () => mongoose.connection.readyState === 1;

const AUTH_WINDOW_MS = 15 * 60 * 1000;
const AUTH_MAX_ATTEMPTS = 25;
const authRateMap = new Map();

const extractClientIp = (req) => {
    const raw = req.headers["x-forwarded-for"]?.toString().split(",")[0].trim() || req.ip || "unknown";
    return raw.slice(0, 64);
};

const checkInMemoryRateLimit = (ip, now) => {
    const timestamps = (authRateMap.get(ip) || []).filter((ts) => now - ts < AUTH_WINDOW_MS);
    if (timestamps.length >= AUTH_MAX_ATTEMPTS) {
        return false;
    }
    timestamps.push(now);
    authRateMap.set(ip, timestamps);
    if (authRateMap.size > 1000) {
        for (const [key, list] of authRateMap.entries()) {
            if (!list.some((ts) => now - ts < AUTH_WINDOW_MS)) {
                authRateMap.delete(key);
            }
        }
    }
    return true;
};

const incrementMongoRateBucket = async (rateKey, bucketExpiresAt) => {
    try {
        return await AuthRateLimit.findOneAndUpdate(
            { key: rateKey },
            {
                $inc: { count: 1 },
                $setOnInsert: { key: rateKey, expiresAt: bucketExpiresAt }
            },
            { upsert: true, returnDocument: "after" }
        );
    } catch (err) {
        // Concurrent first-request upsert can race on the unique key index; retry once cleanly
        if (err?.code === 11000) {
            return AuthRateLimit.findOneAndUpdate(
                { key: rateKey },
                { $inc: { count: 1 } },
                { returnDocument: "after" }
            );
        }
        throw err;
    }
};

const authRateLimiter = async (req, res, next) => {
    const ip = extractClientIp(req);
    const now = Date.now();

    if (isDbConnected()) {
        const bucket = Math.floor(now / AUTH_WINDOW_MS);
        const rateKey = `auth:${ip}:${bucket}`;
        const bucketExpiresAt = new Date((bucket + 1) * AUTH_WINDOW_MS + 60_000);
        try {
            const doc = await incrementMongoRateBucket(rateKey, bucketExpiresAt);
            if (doc && doc.count > AUTH_MAX_ATTEMPTS) {
                return res.status(429).json({
                    error: "Too many authentication attempts. Please wait a few minutes and try again."
                });
            }
            return next();
        } catch (err) {
            console.warn("Shared auth rate limit unavailable, falling back to local memory:", err?.message || err);
        }
    }

    if (!checkInMemoryRateLimit(ip, now)) {
        return res.status(429).json({
            error: "Too many authentication attempts. Please wait a few minutes and try again."
        });
    }
    return next();
};

const generateToken = (userId) => {
    return jwt.sign(
        { userId },
        getJwtSecret(),
        { expiresIn: "7d" }
    );
};

// POST /api/auth/signup
router.post("/signup", authRateLimiter, async (req, res) => {
    const { name, email, password } = req.body || {};

    if (!name || !email || !password) {
        return res.status(400).json({ error: "Name, email, and password are required" });
    }
    if (String(password).length < 6) {
        return res.status(400).json({ error: "Password must be at least 6 characters" });
    }

    try {
        const normalizedEmail = String(email).toLowerCase().trim();
        const existingUser = isDbConnected()
            ? await User.findOne({ email: normalizedEmail })
            : memoryUsers.findOneByEmail(normalizedEmail);

        if (existingUser) {
            return res.status(409).json({ error: "User already exists with this email" });
        }

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(String(password), salt);

        const user = isDbConnected()
            ? await User.create({
                name: String(name).trim(),
                email: normalizedEmail,
                password: hashedPassword
            })
            : memoryUsers.create({
                name: String(name).trim(),
                email: normalizedEmail,
                password: hashedPassword
            });

        const token = generateToken(user._id);
        return res.status(201).json({
            token,
            user: { id: user._id, name: user.name, email: user.email }
        });
    } catch (err) {
        console.error("Signup error:", err);
        const status = /JWT_SECRET/i.test(err?.message || "") ? 503 : 500;
        return res.status(status).json({ error: status === 503 ? err.message : "Failed to register user" });
    }
});

// POST /api/auth/login
router.post("/login", authRateLimiter, async (req, res) => {
    const { email, password } = req.body || {};

    if (!email || !password) {
        return res.status(400).json({ error: "Email and password are required" });
    }

    try {
        const normalizedEmail = String(email).toLowerCase().trim();
        const user = isDbConnected()
            ? await User.findOne({ email: normalizedEmail })
            : memoryUsers.findOneByEmail(normalizedEmail);

        if (!user) {
            return res.status(401).json({ error: "Invalid email or password" });
        }

        const isMatch = await bcrypt.compare(String(password), user.password);
        if (!isMatch) {
            return res.status(401).json({ error: "Invalid email or password" });
        }

        const token = generateToken(user._id);
        return res.json({
            token,
            user: { id: user._id, name: user.name, email: user.email }
        });
    } catch (err) {
        console.error("Login error:", err);
        const status = /JWT_SECRET/i.test(err?.message || "") ? 503 : 500;
        return res.status(status).json({ error: status === 503 ? err.message : "Failed to log in" });
    }
});

// GET /api/auth/me
router.get("/me", protect, async (req, res) => {
    try {
        const user = isDbConnected()
            ? await User.findById(req.userId).select("-password")
            : memoryUsers.findById(req.userId);

        if (!user) {
            return res.status(404).json({ error: "User not found" });
        }
        return res.json({ user: { id: user._id, name: user.name, email: user.email } });
    } catch (err) {
        console.error("Auth me error:", err);
        return res.status(500).json({ error: "Failed to fetch user profile" });
    }
});

export default router;
