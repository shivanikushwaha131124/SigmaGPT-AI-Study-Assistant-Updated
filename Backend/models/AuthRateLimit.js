import mongoose from "mongoose";

const AuthRateLimitSchema = new mongoose.Schema(
    {
        key: {
            type: String,
            required: true,
            unique: true
        },
        count: {
            type: Number,
            default: 0
        },
        expiresAt: {
            type: Date,
            required: true
        }
    },
    { versionKey: false }
);

AuthRateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model("AuthRateLimit", AuthRateLimitSchema);
