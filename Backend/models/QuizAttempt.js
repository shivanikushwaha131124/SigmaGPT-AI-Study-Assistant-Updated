import mongoose from "mongoose";

const AttemptQuestionSchema = new mongoose.Schema({
    question: { type: String, required: true },
    topic: { type: String, default: "General" },
    difficulty: {
        type: String,
        enum: ["easy", "medium", "hard"],
        default: "medium"
    },
    options: { type: [String], default: [] },
    correctAnswer: { type: String, required: true },
    userAnswer: { type: String, default: "" },
    isCorrect: { type: Boolean, required: true },
    explanation: { type: String, default: "" }
}, { _id: false });

const QuizAttemptSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    threadId: {
        type: String,
        default: ""
    },
    topic: {
        type: String,
        default: "General"
    },
    difficulty: {
        type: String,
        enum: ["easy", "medium", "hard"],
        default: "medium"
    },
    isAdaptive: {
        type: Boolean,
        default: false
    },
    totalQuestions: {
        type: Number,
        required: true
    },
    correctCount: {
        type: Number,
        required: true
    },
    accuracy: {
        type: Number,
        required: true
    },
    questions: {
        type: [AttemptQuestionSchema],
        default: []
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

export default mongoose.model("QuizAttempt", QuizAttemptSchema);
