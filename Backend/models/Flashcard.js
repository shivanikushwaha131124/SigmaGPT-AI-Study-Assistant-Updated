import mongoose from "mongoose";

const RevisionEntrySchema = new mongoose.Schema({
    rating: {
        type: String,
        enum: ["easy", "medium", "hard"],
        required: true
    },
    intervalDays: {
        type: Number,
        required: true
    },
    reviewedAt: {
        type: Date,
        default: Date.now
    }
}, { _id: false });

const FlashcardSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    sourceType: {
        type: String,
        enum: ["pdf", "notes", "weak_topics", "chat", "manual"],
        default: "manual"
    },
    topic: {
        type: String,
        default: "General",
        trim: true
    },
    question: {
        type: String,
        required: true,
        trim: true
    },
    answer: {
        type: String,
        required: true,
        trim: true
    },
    hint: {
        type: String,
        default: ""
    },
    difficulty: {
        type: String,
        enum: ["easy", "medium", "hard"],
        default: "medium"
    },
    easeFactor: {
        type: Number,
        default: 2.5
    },
    intervalDays: {
        type: Number,
        default: 0
    },
    repetitions: {
        type: Number,
        default: 0
    },
    nextReviewAt: {
        type: Date,
        default: Date.now
    },
    lastReviewedAt: {
        type: Date,
        default: null
    },
    revisionHistory: {
        type: [RevisionEntrySchema],
        default: []
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

export default mongoose.model("Flashcard", FlashcardSchema);
