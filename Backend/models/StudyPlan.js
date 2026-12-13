import mongoose from "mongoose";

const StudyTaskSchema = new mongoose.Schema({
    taskId: {
        type: String,
        required: true
    },
    title: {
        type: String,
        required: true,
        trim: true
    },
    topic: {
        type: String,
        default: ""
    },
    durationMinutes: {
        type: Number,
        default: 60
    },
    description: {
        type: String,
        default: ""
    },
    completed: {
        type: Boolean,
        default: false
    }
});

const StudyDaySchema = new mongoose.Schema({
    dayNumber: {
        type: Number,
        required: true
    },
    dateLabel: {
        type: String,
        required: true
    },
    focus: {
        type: String,
        default: ""
    },
    tasks: [StudyTaskSchema]
});

const StudyPlanSchema = new mongoose.Schema({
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
    subject: {
        type: String,
        required: true,
        trim: true
    },
    topics: [{
        type: String,
        trim: true
    }],
    dailyHours: {
        type: Number,
        required: true
    },
    deadline: {
        type: String,
        required: true
    },
    level: {
        type: String,
        enum: ["Beginner", "Intermediate", "Advanced"],
        default: "Beginner"
    },
    overview: {
        type: String,
        default: ""
    },
    days: [StudyDaySchema],
    createdAt: {
        type: Date,
        default: Date.now
    },
    updatedAt: {
        type: Date,
        default: Date.now
    }
});

export default mongoose.model("StudyPlan", StudyPlanSchema);
