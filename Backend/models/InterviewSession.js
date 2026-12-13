import mongoose from "mongoose";

const InterviewTurnSchema = new mongoose.Schema({
    questionNumber: { type: Number, required: true },
    question: { type: String, required: true },
    userAnswer: { type: String, default: "" },
    correctnessScore: { type: Number, default: 0 },
    clarityScore: { type: Number, default: 0 },
    evaluationSummary: { type: String, default: "" },
    missingConcepts: { type: [String], default: [] },
    improvedAnswer: { type: String, default: "" },
    answeredAt: { type: Date, default: null }
}, { _id: false });

const InterviewSessionSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    subject: {
        type: String,
        required: true,
        trim: true
    },
    difficulty: {
        type: String,
        enum: ["Easy", "Medium", "Hard"],
        default: "Medium"
    },
    totalQuestions: {
        type: Number,
        default: 5
    },
    status: {
        type: String,
        enum: ["in_progress", "completed"],
        default: "in_progress"
    },
    turns: {
        type: [InterviewTurnSchema],
        default: []
    },
    report: {
        overallScore: { type: Number, default: 0 },
        avgCorrectness: { type: Number, default: 0 },
        avgClarity: { type: Number, default: 0 },
        strengths: { type: [String], default: [] },
        weakAreas: { type: [String], default: [] },
        summary: { type: String, default: "" }
    },
    createdAt: {
        type: Date,
        default: Date.now
    },
    completedAt: {
        type: Date,
        default: null
    }
});

export default mongoose.model("InterviewSession", InterviewSessionSchema);
