import jwt from "jsonwebtoken";
import crypto from "crypto";

const RUNTIME_JWT_FALLBACK = crypto.randomBytes(32).toString("hex");

const isStrictProduction = () => Boolean(process.env.VERCEL || process.env.NODE_ENV === "production");

export const getJwtSecret = () => {
    const secret = (process.env.JWT_SECRET || "").trim();
    if (secret) return secret;
    if (isStrictProduction()) {
        throw new Error("Server authentication is misconfigured (JWT_SECRET is required in production).");
    }
    return RUNTIME_JWT_FALLBACK;
};

export const protect = (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ error: "Not authorized, no token provided" });
    }

    let secret;
    try {
        secret = getJwtSecret();
    } catch (err) {
        return res.status(503).json({ error: err.message });
    }

    const token = authHeader.split(" ")[1];
    try {
        const decoded = jwt.verify(token, secret);
        req.userId = decoded.userId;
        next();
    } catch {
        return res.status(401).json({ error: "Not authorized, invalid or expired token" });
    }
};
