import mongoose from "mongoose";

const MessageSchema = new mongoose.Schema({
    role: {
        type: String,
        enum: ["user", "assistant"],
        required: true
    },
    content: {
        type: String,
        required: true
    },
    imageName: {
        type: String,
        default: ""
    },
    timestamp: {
        type: Date,
        default: Date.now
    }
});

const PdfPageSchema = new mongoose.Schema({
    pageNumber: { type: Number, required: true },
    text: { type: String, default: "" }
}, { _id: false });

const ImageContextSchema = new mongoose.Schema({
    name: { type: String, default: "" },
    mimeType: { type: String, default: "" },
    base64: { type: String, default: "" },
    extractedText: { type: String, default: "" },
    omittedLargeBinary: { type: Boolean, default: false }
}, { _id: false });

const ThreadSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    threadId: {
        type: String,
        required: true,
        unique: true
    },
    title: {
        type: String,
        default: "New Chat"
    },
    persona: {
        type: String,
        default: "default"
    },
    isImportant: {
        type: Boolean,
        default: false
    },
    pdfName: {
        type: String,
        default: ""
    },
    pdfContext: {
        type: String,
        default: ""
    },
    pdfPages: {
        type: [PdfPageSchema],
        default: []
    },
    imageContext: {
        type: ImageContextSchema,
        default: null
    },
    messages: [MessageSchema],
    createdAt: {
        type: Date,
        default: Date.now
    },
    updatedAt: {
        type: Date,
        default: Date.now
    }
});

export default mongoose.model("Thread", ThreadSchema);
