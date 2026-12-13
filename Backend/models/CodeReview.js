import mongoose from "mongoose";

const CodeReviewSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    title: {
        type: String,
        default: "Code Review",
        trim: true
    },
    language: {
        type: String,
        default: "auto",
        trim: true
    },
    code: {
        type: String,
        required: true
    },
    explanation: {
        type: String,
        default: ""
    },
    bugs: {
        type: [String],
        default: []
    },
    improvements: {
        type: [String],
        default: []
    },
    timeComplexity: {
        type: String,
        default: ""
    },
    spaceComplexity: {
        type: String,
        default: ""
    },
    cleanerApproach: {
        type: String,
        default: ""
    },
    staticAnalysisNotice: {
        type: String,
        default: "Static AI code review only — code was not executed in a runtime sandbox."
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

export default mongoose.model("CodeReview", CodeReviewSchema);
