import mongoose from "mongoose";

const MusicRecommendationSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true
    },
    artistOrChannel: {
        type: String,
        default: ""
    },
    platform: {
        type: String,
        enum: ["YouTube", "Spotify"],
        default: "YouTube"
    },
    reason: {
        type: String,
        default: ""
    },
    youtubeUrl: {
        type: String,
        default: ""
    },
    spotifyUrl: {
        type: String,
        default: ""
    }
}, { _id: false });

const FavoriteMotivationSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    mood: {
        type: String,
        required: true
    },
    moodLabel: {
        type: String,
        required: true
    },
    supportiveMessage: {
        type: String,
        required: true
    },
    motivationalStory: {
        type: String,
        required: true
    },
    affirmation: {
        type: String,
        required: true
    },
    practicalAction: {
        type: String,
        required: true
    },
    musicRecommendations: [MusicRecommendationSchema],
    createdAt: {
        type: Date,
        default: Date.now
    }
});

export default mongoose.model("FavoriteMotivation", FavoriteMotivationSchema);
