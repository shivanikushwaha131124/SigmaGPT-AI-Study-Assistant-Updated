import { useContext, useState } from "react";
import { MyContext } from "./MyContext.jsx";
import { API_BASE_URL, getAuthHeaders, parseApiResponse } from "./api.js";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import "highlight.js/styles/github-dark.css";
import "./SavedAnswersView.css";

function SavedAnswersView() {
    const { savedAnswers, setSavedAnswers, setActiveView, theme, toggleTheme } = useContext(MyContext);
    const [searchQuery, setSearchQuery] = useState("");
    const [errorMsg, setErrorMsg] = useState("");
    const [copiedId, setCopiedId] = useState(null);

    const handleDelete = async (id) => {
        setErrorMsg("");
        try {
            const response = await fetch(`${API_BASE_URL}/api/saved-answers/${id}`, {
                method: "DELETE",
                headers: getAuthHeaders()
            });
            if (!response.ok) {
                const data = await parseApiResponse(response);
                setErrorMsg(data.error || "Failed to delete saved answer");
                return;
            }
            setSavedAnswers((prev) => prev.filter((item) => item._id !== id));
        } catch {
            setErrorMsg("Backend server is unavailable. Unable to delete saved answer.");
        }
    };

    const handleCopy = async (id, content) => {
        try {
            await navigator.clipboard.writeText(content);
            setCopiedId(id);
            setTimeout(() => setCopiedId(null), 1800);
        } catch {
            // Clipboard unavailable
        }
    };

    const filteredAnswers = savedAnswers.filter((item) => {
        const q = searchQuery.toLowerCase();
        return (
            (item.title || "").toLowerCase().includes(q) ||
            (item.question || "").toLowerCase().includes(q) ||
            (item.content || "").toLowerCase().includes(q)
        );
    });

    return (
        <div className="featureView">
            <div className="featureHeader">
                <div className="featureHeaderLeft">
                    <button className="backDashBtn" onClick={() => setActiveView("chat")}>
                        <i className="fa-solid fa-arrow-left"></i> Back to Chat
                    </button>
                    <h2><i className="fa-solid fa-bookmark"></i> Saved Answers</h2>
                </div>
                <div className="featureHeaderRight">
                    <button className="navIconBtn" onClick={toggleTheme} title="Toggle Dark/Light Mode">
                        <i className={theme === "dark" ? "fa-solid fa-sun" : "fa-solid fa-moon"}></i>
                    </button>
                </div>
            </div>

            <div className="savedToolbar">
                <div className="savedSearchBox">
                    <i className="fa-solid fa-magnifying-glass"></i>
                    <input
                        type="text"
                        placeholder="Search saved answers..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>
                <span className="savedCountLabel">{filteredAnswers.length} saved</span>
            </div>

            {errorMsg && (
                <div className="featureErrorBanner">
                    <span>{errorMsg}</span>
                    <i className="fa-solid fa-xmark" onClick={() => setErrorMsg("")}></i>
                </div>
            )}

            <div className="savedList">
                {filteredAnswers.length === 0 ? (
                    <div className="featureEmptyState">
                        <i className="fa-regular fa-bookmark"></i>
                        <h3>No saved answers yet</h3>
                        <p>Click the Save button below any AI response to bookmark important explanations here.</p>
                    </div>
                ) : (
                    filteredAnswers.map((item) => (
                        <div className="savedCard" key={item._id}>
                            <div className="savedCardHeader">
                                <div>
                                    <h3>{item.title}</h3>
                                    <div className="savedMeta">
                                        <span className="modeBadge">{item.mode || "beginner"}</span>
                                        <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                                    </div>
                                </div>
                                <div className="savedCardActions">
                                    <button
                                        className="iconActionBtn"
                                        onClick={() => handleCopy(item._id, item.content)}
                                        title="Copy Answer"
                                    >
                                        <i className={copiedId === item._id ? "fa-solid fa-check" : "fa-regular fa-copy"}></i>
                                    </button>
                                    <button
                                        className="iconActionBtn deleteBtn"
                                        onClick={() => handleDelete(item._id)}
                                        title="Delete Saved Answer"
                                    >
                                        <i className="fa-solid fa-trash"></i>
                                    </button>
                                </div>
                            </div>

                            {item.question && (
                                <div className="savedQuestion">
                                    <strong>Prompt:</strong> {item.question}
                                </div>
                            )}

                            <div className="savedMarkdown">
                                <ReactMarkdown rehypePlugins={[rehypeHighlight]}>
                                    {item.content}
                                </ReactMarkdown>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}

export default SavedAnswersView;
