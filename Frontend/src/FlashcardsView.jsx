import { useState, useEffect, useContext, useCallback } from "react";
import { MyContext } from "./MyContext.jsx";
import { API_BASE_URL, getAuthHeaders, parseApiResponse } from "./api.js";
import "./SavedAnswersView.css";
import "./FlashcardsView.css";

function FlashcardsView() {
    const { setActiveView, currThreadId, activePdfName } = useContext(MyContext);

    const [activeTab, setActiveTab] = useState("review"); // review | generate | deck
    const [allCards, setAllCards] = useState([]);
    const [dueCards, setDueCards] = useState([]);
    const [savedNotes, setSavedNotes] = useState([]);

    const [currentIdx, setCurrentIdx] = useState(0);
    const [isFlipped, setIsFlipped] = useState(false);
    const [showHint, setShowHint] = useState(false);
    const [reviewBusy, setReviewBusy] = useState(false);

    // Generator state
    const [sourceType, setSourceType] = useState("notes");
    const [selectedNoteId, setSelectedNoteId] = useState("");
    const [customTopic, setCustomTopic] = useState("");
    const [cardCount, setCardCount] = useState(8);
    const [generating, setGenerating] = useState(false);
    const [savingDeck, setSavingDeck] = useState(false);
    const [previewCards, setPreviewCards] = useState([]);

    // Manual creation state
    const [showManualForm, setShowManualForm] = useState(false);
    const [manualTopic, setManualTopic] = useState("");
    const [manualQuestion, setManualQuestion] = useState("");
    const [manualAnswer, setManualAnswer] = useState("");
    const [manualHint, setManualHint] = useState("");
    const [savingManual, setSavingManual] = useState(false);

    const [error, setError] = useState("");
    const [successMsg, setSuccessMsg] = useState("");

    const fetchFlashcards = useCallback(async () => {
        try {
            const [allRes, dueRes, notesRes] = await Promise.all([
                fetch(`${API_BASE_URL}/api/flashcards`, { headers: getAuthHeaders() }),
                fetch(`${API_BASE_URL}/api/flashcards?due=true`, { headers: getAuthHeaders() }),
                fetch(`${API_BASE_URL}/api/notes`, { headers: getAuthHeaders() })
            ]);
            if (allRes.ok) {
                const allData = await parseApiResponse(allRes);
                if (Array.isArray(allData)) setAllCards(allData);
            }
            if (dueRes.ok) {
                const dueData = await parseApiResponse(dueRes);
                if (Array.isArray(dueData)) {
                    setDueCards(dueData);
                    setCurrentIdx(0);
                    setIsFlipped(false);
                    setShowHint(false);
                }
            }
            if (notesRes.ok) {
                const notesData = await parseApiResponse(notesRes);
                if (Array.isArray(notesData)) {
                    setSavedNotes(notesData);
                    if (notesData.length > 0) {
                        setSelectedNoteId((prev) => prev || notesData[0]._id);
                    }
                }
            }
        } catch {
            setError("Unable to load flashcards from backend.");
        }
    }, []);

    useEffect(() => {
        fetchFlashcards();
    }, [fetchFlashcards]);

    const currentDueCard = dueCards[currentIdx] || null;

    const handleRateCard = async (rating) => {
        if (!currentDueCard || reviewBusy) return;
        setReviewBusy(true);
        setError("");

        try {
            const res = await fetch(`${API_BASE_URL}/api/flashcards/${currentDueCard._id}/review`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify({ rating })
            });
            const updated = await parseApiResponse(res);
            if (!res.ok) {
                setError(updated.error || "Failed to submit review rating");
                return;
            }

            setAllCards((prev) => prev.map((c) => (c._id === updated._id ? updated : c)));
            let remaining = dueCards.filter((_, idx) => idx !== currentIdx);
            const prevRetries = Number(currentDueCard._retryCount) || 0;
            if (rating === "hard" && prevRetries < 2) {
                remaining = [...remaining, { ...updated, _retryInSession: true, _retryCount: prevRetries + 1 }];
            }
            setDueCards(remaining);
            setCurrentIdx(0);
            setIsFlipped(false);
            setShowHint(false);
        } catch {
            setError("Backend unavailable while recording review.");
        } finally {
            setReviewBusy(false);
        }
    };

    const handleGenerate = async (e) => {
        e.preventDefault();
        if (generating) return;

        setGenerating(true);
        setError("");
        setSuccessMsg("");

        try {
            const res = await fetch(`${API_BASE_URL}/api/flashcards/generate`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify({
                    sourceType,
                    threadId: currThreadId,
                    noteId: sourceType === "notes" ? selectedNoteId : "",
                    topic: customTopic.trim(),
                    count: Number(cardCount) || 8
                })
            });
            const data = await parseApiResponse(res);
            if (!res.ok) {
                setError(data.error || "Failed to generate flashcards");
            } else {
                setPreviewCards(data.flashcards || []);
            }
        } catch {
            setError("Backend unavailable. Unable to generate flashcards.");
        } finally {
            setGenerating(false);
        }
    };

    const handleSavePreviewCards = async () => {
        if (previewCards.length === 0 || savingDeck) return;
        setSavingDeck(true);
        setError("");
        setSuccessMsg("");

        try {
            const res = await fetch(`${API_BASE_URL}/api/flashcards`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify({
                    sourceType,
                    cards: previewCards.map((c) => ({ ...c, sourceType }))
                })
            });
            const data = await parseApiResponse(res);
            if (!res.ok) {
                setError(data.error || "Failed to save flashcards");
            } else {
                setSuccessMsg(`Saved ${Array.isArray(data) ? data.length : previewCards.length} flashcards to your daily revision queue!`);
                setPreviewCards([]);
                await fetchFlashcards();
            }
        } catch {
            setError("Backend unavailable while saving flashcards.");
        } finally {
            setSavingDeck(false);
        }
    };

    const handleCreateManualCard = async (e) => {
        e.preventDefault();
        if (!manualQuestion.trim() || !manualAnswer.trim() || savingManual) return;
        setSavingManual(true);
        setError("");
        setSuccessMsg("");

        try {
            const res = await fetch(`${API_BASE_URL}/api/flashcards`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify({
                    sourceType: "manual",
                    topic: manualTopic.trim() || "General",
                    question: manualQuestion.trim(),
                    answer: manualAnswer.trim(),
                    hint: manualHint.trim(),
                    difficulty: "medium"
                })
            });
            const data = await parseApiResponse(res);
            if (!res.ok) {
                setError(data.error || "Failed to create flashcard");
            } else {
                setManualQuestion("");
                setManualAnswer("");
                setManualHint("");
                setShowManualForm(false);
                setSuccessMsg("Manual flashcard added to your daily revision queue!");
                await fetchFlashcards();
            }
        } catch {
            setError("Backend unavailable while creating flashcard.");
        } finally {
            setSavingManual(false);
        }
    };

    const handleDeleteCard = async (id) => {
        setError("");
        try {
            const res = await fetch(`${API_BASE_URL}/api/flashcards/${id}`, {
                method: "DELETE",
                headers: getAuthHeaders()
            });
            if (!res.ok) {
                const data = await parseApiResponse(res);
                setError(data.error || "Failed to delete flashcard");
                return;
            }
            setAllCards((prev) => prev.filter((c) => c._id !== id));
            setDueCards((prev) => prev.filter((c) => c._id !== id));
        } catch {
            setError("Unable to delete flashcard.");
        }
    };

    const revisionHistoryEntries = allCards
        .flatMap((card) =>
            (card.revisionHistory || []).map((rev) => ({
                id: `${card._id}-${rev.reviewedAt}`,
                topic: card.topic,
                question: card.question,
                rating: rev.rating,
                intervalDays: rev.intervalDays,
                reviewedAt: rev.reviewedAt
            }))
        )
        .sort((a, b) => new Date(b.reviewedAt) - new Date(a.reviewedAt))
        .slice(0, 15);

    return (
        <div className="featureView">
            <div className="featureHeader">
                <div className="featureHeaderLeft">
                    <button className="backDashBtn" onClick={() => setActiveView("chat")}>
                        <i className="fa-solid fa-arrow-left"></i> Back to Chat
                    </button>
                    <h2><i className="fa-solid fa-clone" style={{ color: "#339cff" }}></i> Smart Flashcards &amp; Revision</h2>
                </div>
                <div className="featureHeaderRight">
                    <button
                        className={`tabSwitchBtn ${activeTab === "review" ? "activeTab" : ""}`}
                        onClick={() => setActiveTab("review")}
                    >
                        Due Today ({dueCards.length})
                    </button>
                    <button
                        className={`tabSwitchBtn ${activeTab === "generate" ? "activeTab" : ""}`}
                        onClick={() => setActiveTab("generate")}
                    >
                        Generate Cards
                    </button>
                    <button
                        className={`tabSwitchBtn ${activeTab === "deck" ? "activeTab" : ""}`}
                        onClick={() => setActiveTab("deck")}
                    >
                        All Cards ({allCards.length})
                    </button>
                </div>
            </div>

            {error && (
                <div className="featureErrorBanner">
                    <span>{error}</span>
                    <i className="fa-solid fa-xmark" onClick={() => setError("")}></i>
                </div>
            )}

            {successMsg && (
                <div className="featureSuccessBanner">
                    <span><i className="fa-solid fa-check-circle"></i> {successMsg}</span>
                    <i className="fa-solid fa-xmark" onClick={() => setSuccessMsg("")}></i>
                </div>
            )}

            <div className="flashcardsWorkspace">
                {activeTab === "review" && (
                    <div className="reviewQueueContainer">
                        {!currentDueCard ? (
                            <div className="featureEmptyState">
                                <i className="fa-solid fa-circle-check" style={{ color: "#22c55e" }}></i>
                                <h3>Daily Revision Queue Complete!</h3>
                                <p>
                                    {allCards.length === 0
                                        ? "You have no flashcards yet. Generate flashcards from your notes, PDFs, weak topics, or chats."
                                        : "All due flashcards have been reviewed for today. Come back later or generate new cards."}
                                </p>
                                <button
                                    className="primaryActionBtn"
                                    style={{ marginTop: "16px" }}
                                    onClick={() => setActiveTab("generate")}
                                >
                                    <i className="fa-solid fa-wand-magic-sparkles"></i> Generate New Flashcards
                                </button>
                            </div>
                        ) : (
                            <>
                                <div className="queueMetaBar">
                                    <span>Remaining Due: <strong>{dueCards.length}</strong></span>
                                    <span className="modeBadge">{currentDueCard.topic}</span>
                                    {currentDueCard._retryInSession && (
                                        <span className="diffBadge diff-hard">Same-session retry</span>
                                    )}
                                    <span className={`diffBadge diff-${currentDueCard.difficulty}`}>
                                        {currentDueCard.difficulty}
                                    </span>
                                </div>

                                <div
                                    className={`flashcardFlipStage ${isFlipped ? "flipped" : ""}`}
                                    onClick={() => setIsFlipped((prev) => !prev)}
                                >
                                    <div className="flashcardFace">
                                        <span className="cardSideLabel">
                                            {isFlipped ? "ANSWER (Click to flip back)" : "QUESTION (Click to reveal answer)"}
                                        </span>
                                        <p className="cardMainText">
                                            {isFlipped ? currentDueCard.answer : currentDueCard.question}
                                        </p>
                                        {!isFlipped && currentDueCard.hint && (
                                            <div className="hintRow" onClick={(e) => e.stopPropagation()}>
                                                {showHint ? (
                                                    <span className="hintText">Hint: {currentDueCard.hint}</span>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        className="revealAnswerBtn"
                                                        onClick={() => setShowHint(true)}
                                                    >
                                                        Show Hint
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <div className="ratingControlsRow">
                                    <button
                                        className="rateBtn rateHard"
                                        disabled={reviewBusy}
                                        onClick={() => handleRateCard("hard")}
                                    >
                                        <i className="fa-solid fa-rotate-left"></i> Hard (1 day)
                                    </button>
                                    <button
                                        className="rateBtn rateMedium"
                                        disabled={reviewBusy}
                                        onClick={() => handleRateCard("medium")}
                                    >
                                        <i className="fa-solid fa-check"></i> Medium ({currentDueCard.repetitions >= 1 ? "3+ days" : "1 day"})
                                    </button>
                                    <button
                                        className="rateBtn rateEasy"
                                        disabled={reviewBusy}
                                        onClick={() => handleRateCard("easy")}
                                    >
                                        <i className="fa-solid fa-bolt"></i> Easy (3+ days)
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                )}

                {activeTab === "generate" && (
                    <div className="flashcardGenSection">
                        <form className="flashcardGenForm" onSubmit={handleGenerate}>
                            <div className="genFieldGroup">
                                <label>Source Material</label>
                                <select value={sourceType} onChange={(e) => setSourceType(e.target.value)}>
                                    <option value="notes">Saved Topic Notes or Custom Topic</option>
                                    <option value="weak_topics">Detected Weak Topics</option>
                                    <option value="pdf">Active Chat PDF {activePdfName ? `(${activePdfName})` : ""}</option>
                                    <option value="chat">Current Chat Conversation</option>
                                </select>
                            </div>

                            {sourceType === "notes" && savedNotes.length > 0 && (
                                <div className="genFieldGroup">
                                    <label>Saved Notes Pack (Optional)</label>
                                    <select value={selectedNoteId} onChange={(e) => setSelectedNoteId(e.target.value)}>
                                        <option value="">-- Use custom topic below --</option>
                                        {savedNotes.map((n) => (
                                            <option key={n._id} value={n._id}>{n.title}</option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            <div className="genFieldGroup">
                                <label>Topic / Focus (Optional if source selected)</label>
                                <input
                                    type="text"
                                    placeholder="e.g., Operating Systems Scheduling, Thermodynamics"
                                    value={customTopic}
                                    onChange={(e) => setCustomTopic(e.target.value)}
                                />
                            </div>

                            <div className="genFieldGroup">
                                <label>Number of Cards</label>
                                <select value={cardCount} onChange={(e) => setCardCount(e.target.value)}>
                                    <option value={5}>5 Flashcards</option>
                                    <option value={8}>8 Flashcards</option>
                                    <option value={12}>12 Flashcards</option>
                                </select>
                            </div>

                            <button type="submit" className="primaryActionBtn" disabled={generating}>
                                <i className={generating ? "fa-solid fa-spinner fa-spin" : "fa-solid fa-wand-magic-sparkles"}></i>
                                {generating ? "Generating Flashcards..." : "Generate Flashcards"}
                            </button>
                        </form>

                        {previewCards.length > 0 && (
                            <div className="previewDeckSection">
                                <div className="previewDeckHeader">
                                    <h3>Preview ({previewCards.length} Generated Cards)</h3>
                                    <button
                                        className="primaryActionBtn"
                                        onClick={handleSavePreviewCards}
                                        disabled={savingDeck}
                                    >
                                        <i className={savingDeck ? "fa-solid fa-spinner fa-spin" : "fa-solid fa-bookmark"}></i>
                                        {savingDeck ? "Saving..." : "Save All to My Deck"}
                                    </button>
                                </div>
                                <div className="previewCardsGrid">
                                    {previewCards.map((card, idx) => (
                                        <div key={idx} className="previewCardItem">
                                            <div className="previewCardTop">
                                                <span className="modeBadge">{card.topic}</span>
                                                <button
                                                    type="button"
                                                    className="iconActionBtn deleteBtn"
                                                    onClick={() => setPreviewCards((prev) => prev.filter((_, i) => i !== idx))}
                                                    title="Discard card"
                                                >
                                                    <i className="fa-solid fa-xmark"></i>
                                                </button>
                                            </div>
                                            <p><strong>Q:</strong> {card.question}</p>
                                            <p className="previewAns"><strong>A:</strong> {card.answer}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {activeTab === "deck" && (
                    <div className="deckOverviewGrid">
                        <div className="deckCardsColumn">
                            <div className="previewDeckHeader">
                                <h3>Saved Flashcards ({allCards.length})</h3>
                                <button
                                    type="button"
                                    className="secondaryActionBtn"
                                    onClick={() => setShowManualForm((prev) => !prev)}
                                >
                                    <i className={showManualForm ? "fa-solid fa-xmark" : "fa-solid fa-plus"}></i>
                                    {showManualForm ? "Cancel" : "Add Card Manually"}
                                </button>
                            </div>

                            {showManualForm && (
                                <form className="flashcardGenForm" style={{ marginBottom: "14px" }} onSubmit={handleCreateManualCard}>
                                    <div className="genFieldGroup">
                                        <label>Topic</label>
                                        <input
                                            type="text"
                                            placeholder="e.g., DBMS Joins"
                                            value={manualTopic}
                                            onChange={(e) => setManualTopic(e.target.value)}
                                        />
                                    </div>
                                    <div className="genFieldGroup">
                                        <label>Question (Front)</label>
                                        <input
                                            type="text"
                                            placeholder="Enter card prompt"
                                            value={manualQuestion}
                                            onChange={(e) => setManualQuestion(e.target.value)}
                                            required
                                        />
                                    </div>
                                    <div className="genFieldGroup">
                                        <label>Answer (Back)</label>
                                        <input
                                            type="text"
                                            placeholder="Enter answer"
                                            value={manualAnswer}
                                            onChange={(e) => setManualAnswer(e.target.value)}
                                            required
                                        />
                                    </div>
                                    <div className="genFieldGroup">
                                        <label>Hint (Optional)</label>
                                        <input
                                            type="text"
                                            placeholder="Short memory cue"
                                            value={manualHint}
                                            onChange={(e) => setManualHint(e.target.value)}
                                        />
                                    </div>
                                    <button type="submit" className="primaryActionBtn" disabled={savingManual}>
                                        {savingManual ? "Saving..." : "Save Flashcard"}
                                    </button>
                                </form>
                            )}

                            {allCards.length === 0 ? (
                                <p className="mutedInfoText">No flashcards saved yet.</p>
                            ) : (
                                <div className="deckList">
                                    {allCards.map((card) => (
                                        <div key={card._id} className="deckCardRow">
                                            <div className="deckCardBody">
                                                <div className="deckCardMeta">
                                                    <span className="modeBadge">{card.topic}</span>
                                                    <span>Interval: {card.intervalDays}d &bull; Reps: {card.repetitions}</span>
                                                    <span>
                                                        Next review:{" "}
                                                        {new Date(card.nextReviewAt) <= new Date()
                                                            ? "Due now"
                                                            : new Date(card.nextReviewAt).toLocaleDateString()}
                                                    </span>
                                                </div>
                                                <p className="deckQ">{card.question}</p>
                                                <p className="deckA">{card.answer}</p>
                                            </div>
                                            <button
                                                className="iconActionBtn deleteBtn"
                                                onClick={() => handleDeleteCard(card._id)}
                                                title="Delete flashcard"
                                            >
                                                <i className="fa-solid fa-trash"></i>
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="revisionHistoryColumn">
                            <h3>Recent Revision History</h3>
                            {revisionHistoryEntries.length === 0 ? (
                                <p className="mutedInfoText">Rate cards in your Daily Revision Queue to track history.</p>
                            ) : (
                                <div className="historyLogList">
                                    {revisionHistoryEntries.map((entry) => (
                                        <div key={entry.id} className="historyLogItem">
                                            <div className="historyLogTop">
                                                <span className={`diffBadge diff-${entry.rating}`}>{entry.rating}</span>
                                                <span>+{entry.intervalDays}d interval</span>
                                                <span>{new Date(entry.reviewedAt).toLocaleDateString()}</span>
                                            </div>
                                            <p>{entry.question}</p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export default FlashcardsView;
