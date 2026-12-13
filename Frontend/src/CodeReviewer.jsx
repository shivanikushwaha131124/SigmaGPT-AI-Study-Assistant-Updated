import { useState, useEffect, useContext, useRef, useCallback } from "react";
import { MyContext } from "./MyContext.jsx";
import { API_BASE_URL, getAuthHeaders, parseApiResponse } from "./api.js";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import "./SavedAnswersView.css";
import "./CodeReviewer.css";

const LANGUAGES = [
    { value: "auto", label: "Auto-Detect Language" },
    { value: "JavaScript", label: "JavaScript" },
    { value: "TypeScript", label: "TypeScript" },
    { value: "Python", label: "Python" },
    { value: "Java", label: "Java" },
    { value: "C++", label: "C++" },
    { value: "C", label: "C" },
    { value: "Go", label: "Go" },
    { value: "SQL", label: "SQL" }
];

function CodeReviewer() {
    const { setActiveView } = useContext(MyContext);

    const [code, setCode] = useState("");
    const [language, setLanguage] = useState("auto");
    const [reviewing, setReviewing] = useState(false);
    const [error, setError] = useState("");

    const [reviews, setReviews] = useState([]);
    const [selectedReview, setSelectedReview] = useState(null);

    const codeFileRef = useRef(null);

    const loadReviews = useCallback(async () => {
        try {
            const res = await fetch(`${API_BASE_URL}/api/code-review`, {
                headers: getAuthHeaders()
            });
            if (!res.ok) return;
            const data = await parseApiResponse(res);
            if (Array.isArray(data)) {
                setReviews(data);
            }
        } catch {
            // Silent background fetch
        }
    }, []);

    useEffect(() => {
        loadReviews();
    }, [loadReviews]);

    const handleSubmitPaste = async (e) => {
        e.preventDefault();
        if (!code.trim() || reviewing) {
            setError("Please paste code or upload a code file to review.");
            return;
        }

        setReviewing(true);
        setError("");

        try {
            const res = await fetch(`${API_BASE_URL}/api/code-review`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify({ code: code.trim(), language })
            });
            const data = await parseApiResponse(res);
            if (!res.ok) {
                setError(data.error || "Failed to review code");
            } else {
                setSelectedReview(data);
                setReviews((prev) => [data, ...prev]);
            }
        } catch {
            setError("Backend server is unavailable. Unable to review code.");
        } finally {
            setReviewing(false);
        }
    };

    const handleFileUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        e.target.value = "";

        if (file.size > 200 * 1024) {
            setError("Code file exceeds maximum 200KB limit.");
            return;
        }

        setReviewing(true);
        setError("");

        try {
            const text = await file.text();
            setCode(text);

            const formData = new FormData();
            formData.append("file", file);
            formData.append("language", language);

            const res = await fetch(`${API_BASE_URL}/api/code-review`, {
                method: "POST",
                headers: getAuthHeaders(true),
                body: formData
            });
            const data = await parseApiResponse(res);
            if (!res.ok) {
                setError(data.error || "Failed to review uploaded file");
            } else {
                setSelectedReview(data);
                setReviews((prev) => [data, ...prev]);
            }
        } catch {
            setError("Backend server unavailable while reviewing file.");
        } finally {
            setReviewing(false);
        }
    };

    const handleDeleteReview = async (id) => {
        setError("");
        try {
            const res = await fetch(`${API_BASE_URL}/api/code-review/${id}`, {
                method: "DELETE",
                headers: getAuthHeaders()
            });
            if (!res.ok) {
                const data = await parseApiResponse(res);
                setError(data.error || "Failed to delete code review");
                return;
            }
            setReviews((prev) => prev.filter((r) => r._id !== id));
            if (selectedReview?._id === id) setSelectedReview(null);
        } catch {
            setError("Unable to delete code review.");
        }
    };

    return (
        <div className="featureView">
            <div className="featureHeader">
                <div className="featureHeaderLeft">
                    <button className="backDashBtn" onClick={() => setActiveView("chat")}>
                        <i className="fa-solid fa-arrow-left"></i> Back to Chat
                    </button>
                    <h2><i className="fa-solid fa-code" style={{ color: "#339cff" }}></i> AI Code Reviewer</h2>
                </div>
            </div>

            {error && (
                <div className="featureErrorBanner">
                    <span>{error}</span>
                    <i className="fa-solid fa-xmark" onClick={() => setError("")}></i>
                </div>
            )}

            <div className="codeReviewWorkspace">
                <div className="codeReviewTopGrid">
                    <form className="codeInputPanel" onSubmit={handleSubmitPaste}>
                        <div className="codePanelToolbar">
                            <select value={language} onChange={(e) => setLanguage(e.target.value)}>
                                {LANGUAGES.map((l) => (
                                    <option key={l.value} value={l.value}>{l.label}</option>
                                ))}
                            </select>

                            <input
                                type="file"
                                ref={codeFileRef}
                                accept=".js,.jsx,.mjs,.cjs,.ts,.tsx,.py,.java,.cpp,.cc,.c,.h,.hpp,.cs,.go,.rs,.rb,.php,.sql,.kt,.kts,.swift,.dart,.sh,.html,.css,.json,.yaml,.yml,.xml,.txt,.md"
                                style={{ display: "none" }}
                                onChange={handleFileUpload}
                            />
                            <button
                                type="button"
                                className="secondaryActionBtn"
                                onClick={() => codeFileRef.current?.click()}
                                disabled={reviewing}
                            >
                                <i className="fa-solid fa-file-arrow-up"></i> Upload Code File
                            </button>

                            <button type="submit" className="primaryActionBtn" disabled={reviewing || !code.trim()}>
                                <i className={reviewing ? "fa-solid fa-spinner fa-spin" : "fa-solid fa-magnifying-glass-chart"}></i>
                                {reviewing ? "Analyzing..." : "Review Code"}
                            </button>
                        </div>

                        <textarea
                            className="codeEditorTextarea"
                            rows={11}
                            placeholder="Paste your Java, Python, C++, JavaScript, or SQL code here for static AI analysis..."
                            value={code}
                            onChange={(e) => setCode(e.target.value)}
                        />
                    </form>

                    <div className="codeHistoryPanel">
                        <h3>Saved Reviews ({reviews.length})</h3>
                        {reviews.length === 0 ? (
                            <p className="mutedInfoText">No code reviews saved yet.</p>
                        ) : (
                            <div className="codeHistoryList">
                                {reviews.map((rev) => (
                                    <div
                                        key={rev._id}
                                        className={`codeHistoryItem ${selectedReview?._id === rev._id ? "selected" : ""}`}
                                        onClick={() => {
                                            setSelectedReview(rev);
                                            setCode(rev.code || "");
                                        }}
                                    >
                                        <div>
                                            <strong>{rev.title}</strong>
                                            <span>{rev.language} &bull; {new Date(rev.createdAt).toLocaleDateString()}</span>
                                        </div>
                                        <button
                                            type="button"
                                            className="iconActionBtn deleteBtn"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handleDeleteReview(rev._id);
                                            }}
                                            title="Delete review"
                                        >
                                            <i className="fa-solid fa-trash"></i>
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {selectedReview && (
                    <div className="reviewResultCard">
                        <div className="reviewResultHeader">
                            <div>
                                <h3>{selectedReview.title}</h3>
                                <span className="modeBadge">{selectedReview.language}</span>
                            </div>
                            <span className="staticNoticeTag">
                                <i className="fa-solid fa-shield-halved"></i>{" "}
                                {selectedReview.staticAnalysisNotice || "Static AI review only — not executed"}
                            </span>
                        </div>

                        <div className="complexityGrid">
                            <div className="complexityBox">
                                <strong><i className="fa-solid fa-clock"></i> Time Complexity</strong>
                                <p>{selectedReview.timeComplexity || "N/A"}</p>
                            </div>
                            <div className="complexityBox">
                                <strong><i className="fa-solid fa-memory"></i> Space Complexity</strong>
                                <p>{selectedReview.spaceComplexity || "N/A"}</p>
                            </div>
                        </div>

                        <div className="reviewSectionBlock">
                            <h4><i className="fa-solid fa-book-open"></i> Code Explanation</h4>
                            <p>{selectedReview.explanation}</p>
                        </div>

                        <div className="reviewTwoCol">
                            <div className="reviewSectionBlock bugsBlock">
                                <h4><i className="fa-solid fa-bug"></i> Identified Bugs &amp; Edge Cases</h4>
                                {Array.isArray(selectedReview.bugs) && selectedReview.bugs.length > 0 ? (
                                    <ul>
                                        {selectedReview.bugs.map((b, i) => <li key={i}>{b}</li>)}
                                    </ul>
                                ) : (
                                    <p>No obvious bugs flagged in static review.</p>
                                )}
                            </div>

                            <div className="reviewSectionBlock improveBlock">
                                <h4><i className="fa-solid fa-wand-magic-sparkles"></i> Suggested Improvements</h4>
                                {Array.isArray(selectedReview.improvements) && selectedReview.improvements.length > 0 ? (
                                    <ul>
                                        {selectedReview.improvements.map((imp, i) => <li key={i}>{imp}</li>)}
                                    </ul>
                                ) : (
                                    <p>Code structure looks clean.</p>
                                )}
                            </div>
                        </div>

                        {selectedReview.cleanerApproach && (
                            <div className="reviewSectionBlock">
                                <h4><i className="fa-solid fa-sparkles"></i> Cleaner Approach &amp; Refactored Code</h4>
                                <div className="reviewMarkdown">
                                    <ReactMarkdown rehypePlugins={[rehypeHighlight]}>
                                        {selectedReview.cleanerApproach}
                                    </ReactMarkdown>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

export default CodeReviewer;
