import { useState, useEffect, useContext, useCallback } from "react";
import { MyContext } from "./MyContext.jsx";
import { API_BASE_URL, getAuthHeaders, parseApiResponse } from "./api.js";
import "./SavedAnswersView.css";
import "./StudyLibrary.css";

const TABS = [
    { key: "all", label: "All Items" },
    { key: "pdfs", label: "PDFs" },
    { key: "notes", label: "Notes" },
    { key: "saved", label: "Saved Answers" },
    { key: "flashcards", label: "Flashcards" },
    { key: "plans", label: "Study Plans" },
    { key: "chats", label: "Important Chats" }
];

function StudyLibrary({ onOpenThread }) {
    const { setActiveView, setSavedAnswers, setAllThreads } = useContext(MyContext);

    const [library, setLibrary] = useState({
        pdfs: [],
        notes: [],
        savedAnswers: [],
        flashcards: [],
        studyPlans: [],
        importantConversations: [],
        allConversations: []
    });
    const [activeTab, setActiveTab] = useState("all");
    const [searchQuery, setSearchQuery] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const loadLibrary = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const res = await fetch(`${API_BASE_URL}/api/library`, {
                headers: getAuthHeaders()
            });
            const data = await parseApiResponse(res);
            if (!res.ok) {
                setError(data.error || "Failed to load Personal Study Library");
            } else {
                setLibrary(data);
            }
        } catch {
            setError("Backend server is unavailable. Unable to load library.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadLibrary();
    }, [loadLibrary]);

    const q = searchQuery.trim().toLowerCase();
    const matches = (...fields) =>
        !q || fields.some((f) => String(f || "").toLowerCase().includes(q));

    const deleteItem = async (endpoint, categoryKey, idField, idVal) => {
        setError("");
        try {
            const res = await fetch(`${API_BASE_URL}${endpoint}`, {
                method: "DELETE",
                headers: getAuthHeaders()
            });
            if (!res.ok) {
                const data = await parseApiResponse(res);
                setError(data.error || "Failed to delete item");
                return;
            }
            setLibrary((prev) => ({
                ...prev,
                [categoryKey]: prev[categoryKey].filter((item) => item[idField] !== idVal)
            }));
            if (categoryKey === "savedAnswers") {
                setSavedAnswers((prev) => prev.filter((item) => item._id !== idVal));
            }
            if (endpoint.startsWith("/api/thread/")) {
                setAllThreads((prev) => prev.filter((t) => t.threadId !== idVal));
                await loadLibrary();
            }
        } catch {
            setError("Unable to delete item right now.");
        }
    };

    const toggleImportantChat = async (threadId, nextVal) => {
        setError("");
        try {
            const res = await fetch(`${API_BASE_URL}/api/thread/${threadId}/important`, {
                method: "PATCH",
                headers: getAuthHeaders(),
                body: JSON.stringify({ isImportant: nextVal })
            });
            if (!res.ok) {
                const data = await parseApiResponse(res);
                setError(data.error || "Failed to update conversation");
                return;
            }
            await loadLibrary();
        } catch {
            setError("Unable to update conversation status.");
        }
    };

    const filteredPdfs = (library.pdfs || []).filter((p) => matches(p.pdfName, p.title));
    const filteredNotes = (library.notes || []).filter((n) =>
        matches(n.title, n.subject, n.pdfName, ...(n.topics || []).map((t) => t.topicTitle))
    );
    const filteredSaved = (library.savedAnswers || []).filter((s) =>
        matches(s.title, s.question, s.content)
    );
    const filteredCards = (library.flashcards || []).filter((c) =>
        matches(c.topic, c.question, c.answer)
    );
    const filteredPlans = (library.studyPlans || []).filter((p) =>
        matches(p.title, p.subject, ...(p.topics || []))
    );
    const filteredImportant = (library.importantConversations || []).filter((c) =>
        matches(c.title, c.persona, c.pdfName)
    );

    const showSection = (tabKey) => activeTab === "all" || activeTab === tabKey;

    return (
        <div className="featureView">
            <div className="featureHeader">
                <div className="featureHeaderLeft">
                    <button className="backDashBtn" onClick={() => setActiveView("chat")}>
                        <i className="fa-solid fa-arrow-left"></i> Back to Chat
                    </button>
                    <h2><i className="fa-solid fa-folder-open" style={{ color: "#339cff" }}></i> My Personal Study Library</h2>
                </div>
                <div className="featureHeaderRight">
                    <button className="secondaryActionBtn" onClick={loadLibrary} disabled={loading}>
                        <i className={loading ? "fa-solid fa-spinner fa-spin" : "fa-solid fa-rotate"}></i> Refresh
                    </button>
                </div>
            </div>

            {error && (
                <div className="featureErrorBanner">
                    <span>{error}</span>
                    <i className="fa-solid fa-xmark" onClick={() => setError("")}></i>
                </div>
            )}

            <div className="libraryToolbar">
                <div className="savedSearchBox">
                    <i className="fa-solid fa-magnifying-glass"></i>
                    <input
                        type="text"
                        placeholder="Search PDFs, notes, flashcards, saved answers, plans, chats..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>
                <div className="libraryTabsRow">
                    {TABS.map((t) => (
                        <button
                            key={t.key}
                            className={`tabSwitchBtn ${activeTab === t.key ? "activeTab" : ""}`}
                            onClick={() => setActiveTab(t.key)}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="libraryWorkspace">
                {loading ? (
                    <div className="featureEmptyState">
                        <i className="fa-solid fa-spinner fa-spin"></i>
                        <h3>Loading Your Study Library...</h3>
                    </div>
                ) : (
                    <>
                        {showSection("pdfs") && (
                            <div className="libSection">
                                <div className="libSectionHeader">
                                    <h3><i className="fa-solid fa-file-pdf"></i> Uploaded PDFs ({filteredPdfs.length})</h3>
                                </div>
                                {filteredPdfs.length === 0 ? (
                                    <p className="mutedInfoText">No matching uploaded PDFs.</p>
                                ) : (
                                    <div className="libCardsGrid">
                                        {filteredPdfs.map((pdf) => (
                                            <div key={pdf.threadId} className="libItemCard">
                                                <div>
                                                    <strong>{pdf.pdfName}</strong>
                                                    <span>
                                                        {pdf.pageCount ? `${pdf.pageCount} page(s) • ` : ""}
                                                        {pdf.title}
                                                    </span>
                                                </div>
                                                <div className="libCardActions">
                                                    <button className="practiceTopicBtn" onClick={() => onOpenThread?.(pdf.threadId)}>
                                                        Open Chat
                                                    </button>
                                                    <button
                                                        className="iconActionBtn deleteBtn"
                                                        title="Delete PDF chat thread"
                                                        onClick={() => deleteItem(`/api/thread/${pdf.threadId}`, "pdfs", "threadId", pdf.threadId)}
                                                    >
                                                        <i className="fa-solid fa-trash"></i>
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {showSection("notes") && (
                            <div className="libSection">
                                <div className="libSectionHeader">
                                    <h3><i className="fa-solid fa-book-open"></i> Generated Topic Notes ({filteredNotes.length})</h3>
                                    <button className="practiceTopicBtn" onClick={() => setActiveView("notes")}>Open Notes</button>
                                </div>
                                {filteredNotes.length === 0 ? (
                                    <p className="mutedInfoText">No matching saved topic notes.</p>
                                ) : (
                                    <div className="libCardsGrid">
                                        {filteredNotes.map((note) => (
                                            <div key={note._id} className="libItemCard">
                                                <div>
                                                    <strong>{note.title}</strong>
                                                    <span>{(note.topics || []).length} topics &bull; {note.sourceType === "pdf" ? note.pdfName : (note.subject || "Subject")}</span>
                                                </div>
                                                <div className="libCardActions">
                                                    <button className="practiceTopicBtn" onClick={() => setActiveView("notes")}>View</button>
                                                    <button
                                                        className="iconActionBtn deleteBtn"
                                                        onClick={() => deleteItem(`/api/notes/${note._id}`, "notes", "_id", note._id)}
                                                    >
                                                        <i className="fa-solid fa-trash"></i>
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {showSection("saved") && (
                            <div className="libSection">
                                <div className="libSectionHeader">
                                    <h3><i className="fa-solid fa-bookmark"></i> Saved Answers ({filteredSaved.length})</h3>
                                    <button className="practiceTopicBtn" onClick={() => setActiveView("saved")}>Open Saved Answers</button>
                                </div>
                                {filteredSaved.length === 0 ? (
                                    <p className="mutedInfoText">No matching saved answers.</p>
                                ) : (
                                    <div className="libCardsGrid">
                                        {filteredSaved.map((item) => (
                                            <div key={item._id} className="libItemCard">
                                                <div>
                                                    <strong>{item.title}</strong>
                                                    <span>{(item.content || "").slice(0, 95)}...</span>
                                                </div>
                                                <div className="libCardActions">
                                                    <button className="practiceTopicBtn" onClick={() => setActiveView("saved")}>Read</button>
                                                    <button
                                                        className="iconActionBtn deleteBtn"
                                                        onClick={() => deleteItem(`/api/saved-answers/${item._id}`, "savedAnswers", "_id", item._id)}
                                                    >
                                                        <i className="fa-solid fa-trash"></i>
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {showSection("flashcards") && (
                            <div className="libSection">
                                <div className="libSectionHeader">
                                    <h3><i className="fa-solid fa-clone"></i> Flashcards ({filteredCards.length})</h3>
                                    <button className="practiceTopicBtn" onClick={() => setActiveView("flashcards")}>Practice Deck</button>
                                </div>
                                {filteredCards.length === 0 ? (
                                    <p className="mutedInfoText">No matching flashcards.</p>
                                ) : (
                                    <div className="libCardsGrid">
                                        {filteredCards.slice(0, 12).map((card) => (
                                            <div key={card._id} className="libItemCard">
                                                <div>
                                                    <strong>{card.question}</strong>
                                                    <span>{card.topic} &bull; {card.difficulty}</span>
                                                </div>
                                                <div className="libCardActions">
                                                    <button
                                                        className="iconActionBtn deleteBtn"
                                                        onClick={() => deleteItem(`/api/flashcards/${card._id}`, "flashcards", "_id", card._id)}
                                                    >
                                                        <i className="fa-solid fa-trash"></i>
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {showSection("plans") && (
                            <div className="libSection">
                                <div className="libSectionHeader">
                                    <h3><i className="fa-solid fa-calendar-check"></i> Study Plans ({filteredPlans.length})</h3>
                                    <button className="practiceTopicBtn" onClick={() => setActiveView("study")}>Open Planner</button>
                                </div>
                                {filteredPlans.length === 0 ? (
                                    <p className="mutedInfoText">No matching study plans.</p>
                                ) : (
                                    <div className="libCardsGrid">
                                        {filteredPlans.map((plan) => (
                                            <div key={plan._id} className="libItemCard">
                                                <div>
                                                    <strong>{plan.title}</strong>
                                                    <span>{plan.subject} &bull; Deadline: {plan.deadline}</span>
                                                </div>
                                                <div className="libCardActions">
                                                    <button className="practiceTopicBtn" onClick={() => setActiveView("study")}>Open</button>
                                                    <button
                                                        className="iconActionBtn deleteBtn"
                                                        onClick={() => deleteItem(`/api/study-plans/${plan._id}`, "studyPlans", "_id", plan._id)}
                                                    >
                                                        <i className="fa-solid fa-trash"></i>
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {showSection("chats") && (
                            <div className="libSection">
                                <div className="libSectionHeader">
                                    <h3><i className="fa-solid fa-star" style={{ color: "#eab308" }}></i> Important Conversations ({filteredImportant.length})</h3>
                                </div>
                                {filteredImportant.length === 0 ? (
                                    <p className="mutedInfoText">
                                        No starred conversations yet. Click the star icon in any chat navbar to save important discussions here.
                                    </p>
                                ) : (
                                    <div className="libCardsGrid">
                                        {filteredImportant.map((chat) => (
                                            <div key={chat.threadId} className="libItemCard">
                                                <div>
                                                    <strong>{chat.title}</strong>
                                                    <span>{chat.messageCount} messages</span>
                                                </div>
                                                <div className="libCardActions">
                                                    <button className="practiceTopicBtn" onClick={() => onOpenThread?.(chat.threadId)}>
                                                        Open Chat
                                                    </button>
                                                    <button
                                                        className="iconActionBtn"
                                                        title="Remove star"
                                                        onClick={() => toggleImportantChat(chat.threadId, false)}
                                                    >
                                                        <i className="fa-solid fa-star" style={{ color: "#eab308" }}></i>
                                                    </button>
                                                    <button
                                                        className="iconActionBtn deleteBtn"
                                                        title="Delete conversation"
                                                        onClick={() => deleteItem(`/api/thread/${chat.threadId}`, "importantConversations", "threadId", chat.threadId)}
                                                    >
                                                        <i className="fa-solid fa-trash"></i>
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}

export default StudyLibrary;
