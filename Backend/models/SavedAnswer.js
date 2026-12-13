import mongoose from "mongoose";

const SavedAnswerSchema = new mongoose.Schema({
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
    title: {
        type: String,
        required: true,
        trim: true
    },
    question: {
        type: String,
        default: ""
    },
    content: {
        type: String,
        required: true
    },
    mode: {
        type: String,
        enum: ["beginner", "technical", "socratic"],
        default: "beginner"
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

export default mongoose.model("SavedAnswer", SavedAnswerSchema);
