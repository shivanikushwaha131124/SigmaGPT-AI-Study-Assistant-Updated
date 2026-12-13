import { useContext, useState, useEffect, useCallback } from "react";
import { MyContext } from "./MyContext.jsx";
import { API_BASE_URL, getAuthHeaders, parseApiResponse } from "./api.js";
import "./MotivationCorner.css";

const MOOD_CARDS = [
    { key: "sad", label: "Feeling Sad 😔", subtitle: "Gentle warmth & comfort" },
    { key: "demotivated", label: "Feeling Demotivated 😞", subtitle: "Rebuild your spark" },
    { key: "stressed", label: "Feeling Stressed 😩", subtitle: "Calm your mind & breathe" },
    { key: "lazy", label: "Feeling Lazy 😴", subtitle: "Tiny steps to get moving" },
    { key: "exam_worry", label: "Worried About Exams 😟", subtitle: "Steady confidence & focus" },
    { key: "need_motivation", label: "Need Motivation ❤️", subtitle: "Uplifting energy & purpose" },
    { key: "relax", label: "Want to Relax 🎵", subtitle: "Unwind & recharge peacefully" }
];

const isSafeExternalUrl = (url) => {
    if (typeof url !== "string" || !url) return false;
    try {
        const parsed = new URL(url);
        return parsed.protocol === "https:" && (
            parsed.hostname === "www.youtube.com" ||
            parsed.hostname === "youtube.com" ||
            parsed.hostname === "youtu.be" ||
            parsed.hostname === "open.spotify.com"
        );
    } catch {
        return false;
    }
};

function MotivationCorner() {
    const { setActiveView, theme, toggleTheme } = useContext(MyContext);

    const [selectedMood, setSelectedMood] = useState("");
    const [motivationData, setMotivationData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [savedCurrent, setSavedCurrent] = useState(false);
    const [showFavorites, setShowFavorites] = useState(false);
    const [favorites, setFavorites] = useState([]);
    const [errorMsg, setErrorMsg] = useState("");

    const fetchFavorites = useCallback(async () => {
        try {
            const response = await fetch(`${API_BASE_URL}/api/motivation/favorites`, {
                headers: getAuthHeaders()
            });
            if (!response.ok) return;
            const data = await response.json();
            setFavorites(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error("Failed to fetch motivation favorites:", err);
        }
    }, []);

    useEffect(() => {
        fetchFavorites();
    }, [fetchFavorites]);

    const requestMotivation = async (moodToUse) => {
        const targetMood = moodToUse || selectedMood;
        if (!targetMood || loading) return;

        setLoading(true);
        setErrorMsg("");
        setSavedCurrent(false);

        try {
            const response = await fetch(`${API_BASE_URL}/api/motivation/generate`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify({ mood: targetMood })
            });
            const data = await parseApiResponse(response);
            if (!response.ok) {
                setErrorMsg(data.error || "Failed to generate motivation");
            } else {
                setMotivationData(data.motivation);
                setShowFavorites(false);
            }
        } catch {
            setErrorMsg("Backend server is unavailable. Please try again later.");
        } finally {
            setLoading(false);
        }
    };

    const handleSaveFavorite = async () => {
        if (!motivationData || saving || savedCurrent) return;
        setSaving(true);
        setErrorMsg("");

        try {
            const response = await fetch(`${API_BASE_URL}/api/motivation/favorites`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify(motivationData)
            });
            const data = await parseApiResponse(response);
            if (!response.ok) {
                setErrorMsg(data.error || "Failed to save to favorites");
            } else {
                setFavorites((prev) => [data, ...prev]);
                setSavedCurrent(true);
            }
        } catch {
            setErrorMsg("Backend server is unavailable. Unable to save favorite.");
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteFavorite = async (id) => {
        setErrorMsg("");
        try {
            const response = await fetch(`${API_BASE_URL}/api/motivation/favorites/${id}`, {
                method: "DELETE",
                headers: getAuthHeaders()
            });
            if (!response.ok) {
                const data = await parseApiResponse(response);
                setErrorMsg(data.error || "Failed to delete favorite");
                return;
            }
            setFavorites((prev) => prev.filter((item) => item._id !== id));
        } catch {
            setErrorMsg("Backend server is unavailable. Unable to delete favorite.");
        }
    };

    const renderMotivationCard = (item, isFavoriteView = false) => (
        <div className="motivationResultCard" key={item._id || item.moodLabel}>
            <div className="motivationResultTop">
                <span className="moodBadge">{item.moodLabel}</span>
                {isFavoriteView && (
                    <button
                        className="iconActionBtn deleteBtn"
                        onClick={() => handleDeleteFavorite(item._id)}
                        title="Remove from Favorites"
                    >
                        <i className="fa-solid fa-trash"></i>
                    </button>
                )}
            </div>

            <div className="motivationSection">
                <h4><i className="fa-solid fa-hand-holding-heart"></i> Supportive Message</h4>
                <p>{item.supportiveMessage}</p>
            </div>

            <div className="motivationSection">
                <h4><i className="fa-solid fa-book-open"></i> Short Original Story</h4>
                <p>{item.motivationalStory}</p>
            </div>

            <div className="motivationTwoCol">
                <div className="motivationSection highlightBox">
                    <h4><i className="fa-solid fa-sun"></i> Positive Affirmation</h4>
                    <p className="affirmationText">&ldquo;{item.affirmation}&rdquo;</p>
                </div>

                <div className="motivationSection actionBox">
                    <h4><i className="fa-solid fa-bolt"></i> Practical Next Step</h4>
                    <p>{item.practicalAction}</p>
                </div>
            </div>

            {Array.isArray(item.musicRecommendations) && item.musicRecommendations.length > 0 && (
                <div className="motivationSection">
                    <h4><i className="fa-solid fa-music"></i> Music Recommendations</h4>
                    <div className="musicGrid">
                        {item.musicRecommendations.map((track, idx) => (
                            <div className="musicCard" key={idx}>
                                <div className="musicCardInfo">
                                    <strong>{track.title}</strong>
                                    {track.artistOrChannel && <span className="musicArtist">{track.artistOrChannel}</span>}
                                    {track.reason && <p className="musicReason">{track.reason}</p>}
                                </div>
                                <div className="musicLinks">
                                    {isSafeExternalUrl(track.youtubeUrl) && (
                                        <a
                                            href={track.youtubeUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="musicLinkBtn yt"
                                        >
                                            <i className="fa-brands fa-youtube"></i> YouTube
                                        </a>
                                    )}
                                    {isSafeExternalUrl(track.spotifyUrl) && (
                                        <a
                                            href={track.spotifyUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="musicLinkBtn sp"
                                        >
                                            <i className="fa-brands fa-spotify"></i> Spotify
                                        </a>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );

    return (
        <div className="featureView">
            <div className="featureHeader">
                <div className="featureHeaderLeft">
                    <button className="backDashBtn" onClick={() => setActiveView("chat")}>
                        <i className="fa-solid fa-arrow-left"></i> Back to Dashboard
                    </button>
                    <h2><i className="fa-solid fa-heart" style={{ color: "#ef4444" }}></i> Motivation Corner</h2>
                </div>
                <div className="featureHeaderRight">
                    <button
                        className={`navActionBtn ${!showFavorites ? "activeTabBtn" : ""}`}
                        onClick={() => setShowFavorites(false)}
                    >
                        Mood Boost
                    </button>
                    <button
                        className={`navActionBtn ${showFavorites ? "activeTabBtn" : ""}`}
                        onClick={() => setShowFavorites(true)}
                    >
                        <i className="fa-solid fa-star"></i> Favorites ({favorites.length})
                    </button>
                    <button className="navIconBtn" onClick={toggleTheme} title="Toggle Dark/Light Mode">
                        <i className={theme === "dark" ? "fa-solid fa-sun" : "fa-solid fa-moon"}></i>
                    </button>
                </div>
            </div>

            {errorMsg && (
                <div className="featureErrorBanner">
                    <span>{errorMsg}</span>
                    <i className="fa-solid fa-xmark" onClick={() => setErrorMsg("")}></i>
                </div>
            )}

            <div className="motivationContainer">
                {showFavorites ? (
                    <div className="favoritesList">
                        {favorites.length === 0 ? (
                            <div className="featureEmptyState">
                                <i className="fa-regular fa-heart"></i>
                                <h3>No favorite motivations saved yet</h3>
                                <p>Pick a mood, get personalized encouragement, and click Save to Favorites.</p>
                            </div>
                        ) : (
                            favorites.map((fav) => renderMotivationCard(fav, true))
                        )}
                    </div>
                ) : !motivationData ? (
                    <div className="moodSelectionWrap">
                        <div className="moodIntro">
                            <h3>How are you feeling right now?</h3>
                            <p>No typing needed — just pick a mood card below and tap Get Motivation.</p>
                        </div>

                        <div className="moodGrid">
                            {MOOD_CARDS.map((card) => (
                                <button
                                    key={card.key}
                                    type="button"
                                    className={`moodCard ${selectedMood === card.key ? "selected" : ""}`}
                                    onClick={() => setSelectedMood(card.key)}
                                >
                                    <strong>{card.label}</strong>
                                    <span>{card.subtitle}</span>
                                </button>
                            ))}
                        </div>

                        <div className="moodSubmitRow">
                            <button
                                className="getMotivationBtn"
                                disabled={!selectedMood || loading}
                                onClick={() => requestMotivation(selectedMood)}
                            >
                                <i className={`fa-solid ${loading ? "fa-spinner fa-spin" : "fa-wand-magic-sparkles"}`}></i>
                                {loading ? "Creating Something Special..." : "Get Motivation"}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="motivationResultWrap">
                        {renderMotivationCard(motivationData, false)}

                        <div className="motivationActionRow">
                            <button
                                className="studySecondaryBtn"
                                onClick={() => {
                                    setMotivationData(null);
                                    setSavedCurrent(false);
                                }}
                            >
                                <i className="fa-solid fa-arrows-rotate"></i> Change Mood
                            </button>
                            <button
                                className="studySecondaryBtn"
                                disabled={loading}
                                onClick={() => requestMotivation(selectedMood || motivationData.mood)}
                            >
                                <i className={`fa-solid ${loading ? "fa-spinner fa-spin" : "fa-wand-magic-sparkles"}`}></i>
                                {loading ? "Refreshing..." : "Get Another Motivation"}
                            </button>
                            <button
                                className="studyPrimaryBtn"
                                disabled={saving || savedCurrent}
                                onClick={handleSaveFavorite}
                            >
                                <i className={`fa-solid ${savedCurrent ? "fa-check" : "fa-heart"}`}></i>
                                {savedCurrent ? "Saved to Favorites" : saving ? "Saving..." : "Save to Favorites"}
                            </button>
                            <button
                                className="studySecondaryBtn"
                                onClick={() => setActiveView("chat")}
                            >
                                <i className="fa-solid fa-house"></i> Back to Dashboard
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export default MotivationCorner;
