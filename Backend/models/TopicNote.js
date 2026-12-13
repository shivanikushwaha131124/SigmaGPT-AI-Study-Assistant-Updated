import mongoose from "mongoose";

const ShortQuestionSchema = new mongoose.Schema({
    question: { type: String, required: true },
    answer: { type: String, default: "" }
}, { _id: false });

const LongQuestionSchema = new mongoose.Schema({
    question: { type: String, required: true },
    keyPoints: { type: [String], default: [] }
}, { _id: false });

const McqItemSchema = new mongoose.Schema({
    question: { type: String, required: true },
    options: { type: [String], default: [] },
    correctAnswer: { type: String, default: "" },
    explanation: { type: String, default: "" }
}, { _id: false });

const TopicBlockSchema = new mongoose.Schema({
    topicTitle: { type: String, required: true },
    subtopics: { type: [String], default: [] },
    simpleExplanation: { type: String, default: "" },
    keyDefinitions: { type: [String], default: [] },
    formulasAndConcepts: { type: [String], default: [] },
    pageReferences: { type: [Number], default: [] },
    shortAnswerQuestions: { type: [ShortQuestionSchema], default: [] },
    longAnswerQuestions: { type: [LongQuestionSchema], default: [] },
    mcqs: { type: [McqItemSchema], default: [] }
}, { _id: false });

const TopicNoteSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    title: {
        type: String,
        required: true,
        trim: true
    },
    sourceType: {
        type: String,
        enum: ["pdf", "subject"],
        default: "subject"
    },
    subject: {
        type: String,
        default: ""
    },
    pdfName: {
        type: String,
        default: ""
    },
    threadId: {
        type: String,
        default: ""
    },
    disclaimer: {
        type: String,
        default: "Exam-oriented practice questions are study aids and do not guarantee appearance on any exam."
    },
    topics: {
        type: [TopicBlockSchema],
        default: []
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

export default mongoose.model("TopicNote", TopicNoteSchema);
