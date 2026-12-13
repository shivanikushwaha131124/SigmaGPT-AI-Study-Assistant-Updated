import { useState, useEffect, useContext, useRef } from "react";
import { MyContext } from "./MyContext.jsx";
import { API_BASE_URL, getAuthHeaders, parseApiResponse } from "./api.js";
import "./SavedAnswersView.css";
import "./TopicNotesView.css";

function TopicNotesView() {
    const { setActiveView, currThreadId, activePdfName } = useContext(MyContext);

    const [activeTab, setActiveTab] = useState("generate"); // generate | saved
    const [subject, setSubject] = useState("");
    const [useActivePdf, setUseActivePdf] = useState(Boolean(activePdfName));
    const [generating, setGenerating] = useState(false);
    const [uploadingPdf, setUploadingPdf] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [successMsg, setSuccessMsg] = useState("");

    const [generatedPack, setGeneratedPack] = useState(null);
    const [savedPacks, setSavedPacks] = useState([]);
    const [selectedSavedId, setSelectedSavedId] = useState(null);
    const [revealedShortAnswers, setRevealedShortAnswers] = useState({});
    const [selectedMcqOptions, setSelectedMcqOptions] = useState({});

    const pdfInputRef = useRef(null);

    const loadSavedNotes = async () => {
        try {
            const res = await fetch(`${API_BASE_URL}/api/notes`, {
                headers: getAuthHeaders()
            });
            if (!res.ok) return;
            const data = await parseApiResponse(res);
            if (Array.isArray(data)) {
                setSavedPacks(data);
            }
        } catch {
            // Silent background load failure; user sees error if interacting
        }
    };

    useEffect(() => {
        loadSavedNotes();
    }, []);

    useEffect(() => {
        setUseActivePdf(Boolean(activePdfName));
    }, [activePdfName]);

    const handleGenerateNotes = async (e) => {
        e.preventDefault();
        if (generating) return;
        if (!useActivePdf && !subject.trim()) {
            setError("Please enter a subject or topic, or upload a PDF.");
            return;
        }

        setGenerating(true);
        setError("");
        setSuccessMsg("");
        setRevealedShortAnswers({});
        setSelectedMcqOptions({});

        try {
            const res = await fetch(`${API_BASE_URL}/api/notes/generate`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify({
                    subject: subject.trim(),
                    threadId: useActivePdf ? currThreadId : ""
                })
            });
            const data = await parseApiResponse(res);
            if (!res.ok) {
                setError(data.error || "Failed to generate topic-wise notes");
            } else {
                setGeneratedPack(data);
                setSelectedSavedId(null);
            }
        } catch {
            setError("Backend server is unavailable. Unable to generate notes.");
        } finally {
            setGenerating(false);
        }
    };

    const handleDirectPdfUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
            setError("Please upload a valid PDF file.");
            e.target.value = "";
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            setError("PDF exceeds maximum 10MB file size.");
            e.target.value = "";
            return;
        }

        setUploadingPdf(true);
        setError("");
        setSuccessMsg("");
        setRevealedShortAnswers({});
        setSelectedMcqOptions({});

        const formData = new FormData();
        formData.append("pdf", file);
        if (subject.trim()) formData.append("subject", subject.trim());

        try {
            const res = await fetch(`${API_BASE_URL}/api/notes/upload-pdf`, {
                method: "POST",
                headers: getAuthHeaders(true),
                body: formData
            });
            const data = await parseApiResponse(res);
            if (!res.ok) {
                setError(data.error || "Failed to generate notes from PDF");
            } else {
                setGeneratedPack(data);
                setSelectedSavedId(null);
            }
        } catch {
            setError("Backend server is unavailable. Unable to upload PDF.");
        } finally {
            setUploadingPdf(false);
            e.target.value = "";
        }
    };

    const handleSavePack = async () => {
        if (!generatedPack || saving) return;
        setSaving(true);
        setError("");
        setSuccessMsg("");

        try {
            const res = await fetch(`${API_BASE_URL}/api/notes`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify(generatedPack)
            });
            const data = await parseApiResponse(res);
            if (!res.ok) {
                setError(data.error || "Failed to save topic notes");
            } else {
                setSavedPacks((prev) => [data, ...prev]);
                setSuccessMsg("Notes pack saved to your library!");
            }
        } catch {
            setError("Unable to reach backend to save notes.");
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteSaved = async (id) => {
        setError("");
        try {
            const res = await fetch(`${API_BASE_URL}/api/notes/${id}`, {
                method: "DELETE",
                headers: getAuthHeaders()
            });
            if (!res.ok) {
                const data = await parseApiResponse(res);
                setError(data.error || "Failed to delete saved note");
                return;
            }
            setSavedPacks((prev) => prev.filter((item) => item._id !== id));
            if (selectedSavedId === id) setSelectedSavedId(null);
        } catch {
            setError("Unable to delete note.");
        }
    };

    const activePack = activeTab === "saved"
        ? savedPacks.find((p) => p._id === selectedSavedId) || null
        : generatedPack;

    const renderPackContent = (pack, isAlreadySaved = false) => {
        if (!pack) return null;

        return (
            <div className="notesPackContainer">
                <div className="notesPackHeader">
                    <div>
                        <h3>{pack.title}</h3>
                        <div className="notesPackMeta">
                            <span className="modeBadge">
                                {pack.sourceType === "pdf" ? `PDF: ${pack.pdfName || "Document"}` : (pack.subject || "Subject Study")}
                            </span>
                            <span>{(pack.topics || []).length} Topic(s)</span>
                        </div>
                    </div>
                    {!isAlreadySaved && (
                        <button className="primaryActionBtn" onClick={handleSavePack} disabled={saving}>
                            <i className={saving ? "fa-solid fa-spinner fa-spin" : "fa-solid fa-bookmark"}></i>
                            {saving ? "Saving..." : "Save Notes Pack"}
                        </button>
                    )}
                </div>

                {pack.disclaimer && (
                    <div className="notesDisclaimer">
                        <i className="fa-solid fa-circle-info"></i>
                        <span>{pack.disclaimer}</span>
                    </div>
                )}

                {pack.wasTruncated && (
                    <div className="notesDisclaimer">
                        <i className="fa-solid fa-file-circle-exclamation"></i>
                        <span>
                            Note: This PDF has {pack.totalPages} pages. Notes were generated from the first {pack.extractedPagesCount} extracted pages (within the 16,000-character analysis window).
                        </span>
                    </div>
                )}

                <div className="topicsGrid">
                    {(pack.topics || []).map((topic, tIdx) => (
                        <div key={tIdx} className="topicNoteCard">
                            <div className="topicCardTop">
                                <h4>{tIdx + 1}. {topic.topicTitle}</h4>
                                {Array.isArray(topic.pageReferences) && topic.pageReferences.length > 0 && (
                                    <div className="pageRefsRow">
                                        {topic.pageReferences.map((pg) => (
                                            <span key={pg} className="pageRefBadge">
                                                <i className="fa-regular fa-file-lines"></i> Page {pg}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {Array.isArray(topic.subtopics) && topic.subtopics.length > 0 && (
                                <div className="subtopicsRow">
                                    {topic.subtopics.map((sub, sIdx) => (
                                        <span key={sIdx} className="subtopicTag">{sub}</span>
                                    ))}
                                </div>
                            )}

                            {topic.simpleExplanation && (
                                <div className="noteSectionBlock">
                                    <h5><i className="fa-solid fa-lightbulb"></i> Simple Explanation</h5>
                                    <p>{topic.simpleExplanation}</p>
                                </div>
                            )}

                            {Array.isArray(topic.keyDefinitions) && topic.keyDefinitions.length > 0 && (
                                <div className="noteSectionBlock highlightDefBlock">
                                    <h5><i className="fa-solid fa-book"></i> Key Definitions</h5>
                                    <ul>
                                        {topic.keyDefinitions.map((def, dIdx) => (
                                            <li key={dIdx}>{def}</li>
                                        ))}
                                    </ul>
                                </div>
                            )}

                            {Array.isArray(topic.formulasAndConcepts) && topic.formulasAndConcepts.length > 0 && (
                                <div className="noteSectionBlock highlightFormulaBlock">
                                    <h5><i className="fa-solid fa-square-root-variable"></i> Important Formulas &amp; Concepts</h5>
                                    <ul>
                                        {topic.formulasAndConcepts.map((fc, fIdx) => (
                                            <li key={fIdx}>{fc}</li>
                                        ))}
                                    </ul>
                                </div>
                            )}

                            {Array.isArray(topic.shortAnswerQuestions) && topic.shortAnswerQuestions.length > 0 && (
                                <div className="noteSectionBlock">
                                    <h5><i className="fa-solid fa-pen"></i> Exam-Oriented Short Answer Questions</h5>
                                    {topic.shortAnswerQuestions.map((sq, qIdx) => {
                                        const key = `${tIdx}-short-${qIdx}`;
                                        const revealed = Boolean(revealedShortAnswers[key]);
                                        return (
                                            <div key={qIdx} className="qaItem">
                                                <p className="qaQuestion">Q{qIdx + 1}. {sq.question}</p>
                                                <button
                                                    type="button"
                                                    className="revealAnswerBtn"
                                                    onClick={() => setRevealedShortAnswers((p) => ({ ...p, [key]: !p[key] }))}
                                                >
                                                    {revealed ? "Hide Model Answer" : "Show Model Answer"}
                                                </button>
                                                {revealed && <p className="qaAnswer">{sq.answer}</p>}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            {Array.isArray(topic.longAnswerQuestions) && topic.longAnswerQuestions.length > 0 && (
                                <div className="noteSectionBlock">
                                    <h5><i className="fa-solid fa-align-left"></i> Exam-Oriented Long Answer Questions</h5>
                                    {topic.longAnswerQuestions.map((lq, qIdx) => (
                                        <div key={qIdx} className="qaItem">
                                            <p className="qaQuestion">Q{qIdx + 1}. {lq.question}</p>
                                            {Array.isArray(lq.keyPoints) && lq.keyPoints.length > 0 && (
                                                <ul className="longAnswerPoints">
                                                    {lq.keyPoints.map((pt, pIdx) => (
                                                        <li key={pIdx}>{pt}</li>
                                                    ))}
                                                </ul>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}

                            {Array.isArray(topic.mcqs) && topic.mcqs.length > 0 && (
                                <div className="noteSectionBlock">
                                    <h5><i className="fa-solid fa-list-check"></i> Practice MCQs</h5>
                                    {topic.mcqs.map((mcq, mIdx) => {
                                        const mcqKey = `${tIdx}-mcq-${mIdx}`;
                                        const chosen = selectedMcqOptions[mcqKey];
                                        return (
                                            <div key={mIdx} className="noteMcqCard">
                                                <p className="qaQuestion">{mIdx + 1}. {mcq.question}</p>
                                                <div className="noteMcqOptions">
                                                    {mcq.options.map((opt, oIdx) => {
                                                        let cls = "noteMcqOption";
                                                        if (chosen) {
                                                            if (opt === mcq.correctAnswer) cls += " correct";
                                                            else if (opt === chosen) cls += " wrong";
                                                        }
                                                        return (
                                                            <button
                                                                type="button"
                                                                key={oIdx}
                                                                className={cls}
                                                                onClick={() => setSelectedMcqOptions((p) => ({ ...p, [mcqKey]: opt }))}
                                                            >
                                                                {opt}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                                {chosen && mcq.explanation && (
                                                    <p className="qaAnswer"><strong>Explanation:</strong> {mcq.explanation}</p>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </div>
        );
    };

    return (
        <div className="featureView">
            <div className="featureHeader">
                <div className="featureHeaderLeft">
                    <button className="backDashBtn" onClick={() => setActiveView("chat")}>
                        <i className="fa-solid fa-arrow-left"></i> Back to Chat
                    </button>
                    <h2><i className="fa-solid fa-book-open" style={{ color: "#339cff" }}></i> Topic-Wise Notes &amp; Questions</h2>
                </div>
                <div className="featureHeaderRight">
                    <button
                        className={`tabSwitchBtn ${activeTab === "generate" ? "activeTab" : ""}`}
                        onClick={() => setActiveTab("generate")}
                    >
                        Generate Notes
                    </button>
                    <button
                        className={`tabSwitchBtn ${activeTab === "saved" ? "activeTab" : ""}`}
                        onClick={() => setActiveTab("saved")}
                    >
                        Saved Notes ({savedPacks.length})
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

            <div className="notesWorkspace">
                {activeTab === "generate" ? (
                    <>
                        <form className="notesGeneratorCard" onSubmit={handleGenerateNotes}>
                            <div className="notesFormRow">
                                <input
                                    type="text"
                                    placeholder="Enter subject or topic (e.g., DBMS Normalization, Photosynthesis, Data Structures)"
                                    value={subject}
                                    onChange={(e) => setSubject(e.target.value)}
                                />
                                <button type="submit" className="primaryActionBtn" disabled={generating || uploadingPdf}>
                                    <i className={generating ? "fa-solid fa-spinner fa-spin" : "fa-solid fa-wand-magic-sparkles"}></i>
                                    {generating ? "Generating..." : "Generate Notes"}
                                </button>
                            </div>

                            <div className="notesSourceControls">
                                {activePdfName && (
                                    <label className="pdfCheckToggle">
                                        <input
                                            type="checkbox"
                                            checked={useActivePdf}
                                            onChange={(e) => setUseActivePdf(e.target.checked)}
                                        />
                                        <span>Use active chat PDF: <strong>{activePdfName}</strong></span>
                                    </label>
                                )}

                                <input
                                    type="file"
                                    accept="application/pdf"
                                    ref={pdfInputRef}
                                    style={{ display: "none" }}
                                    onChange={handleDirectPdfUpload}
                                />
                                <button
                                    type="button"
                                    className="secondaryActionBtn"
                                    onClick={() => pdfInputRef.current?.click()}
                                    disabled={uploadingPdf || generating}
                                >
                                    <i className={uploadingPdf ? "fa-solid fa-spinner fa-spin" : "fa-solid fa-file-pdf"}></i>
                                    {uploadingPdf ? "Extracting PDF & Generating..." : "Upload PDF for Page-Referenced Notes"}
                                </button>
                            </div>
                        </form>

                        {!generatedPack && !generating && !uploadingPdf && (
                            <div className="featureEmptyState">
                                <i className="fa-solid fa-book-open"></i>
                                <h3>Structured Topic-Wise Notes</h3>
                                <p>
                                    Upload a PDF textbook/handout or enter any subject to get clear explanations, definitions,
                                    formulas, short/long questions, and practice MCQs.
                                </p>
                            </div>
                        )}

                        {renderPackContent(generatedPack, false)}
                    </>
                ) : (
                    <div className="savedNotesSplit">
                        {savedPacks.length === 0 ? (
                            <div className="featureEmptyState">
                                <i className="fa-regular fa-bookmark"></i>
                                <h3>No Saved Topic Notes Yet</h3>
                                <p>Generate topic-wise notes and click &quot;Save Notes Pack&quot; to build your revision library.</p>
                            </div>
                        ) : (
                            <>
                                <div className="savedNotesList">
                                    {savedPacks.map((pack) => (
                                        <div
                                            key={pack._id}
                                            className={`savedNoteListItem ${selectedSavedId === pack._id ? "selected" : ""}`}
                                            onClick={() => setSelectedSavedId(pack._id)}
                                        >
                                            <div>
                                                <strong>{pack.title}</strong>
                                                <span>
                                                    {(pack.topics || []).length} topics &bull;{" "}
                                                    {new Date(pack.createdAt).toLocaleDateString()}
                                                </span>
                                            </div>
                                            <button
                                                className="iconActionBtn deleteBtn"
                                                title="Delete saved notes"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleDeleteSaved(pack._id);
                                                }}
                                            >
                                                <i className="fa-solid fa-trash"></i>
                                            </button>
                                        </div>
                                    ))}
                                </div>
                                <div className="savedNoteDetail">
                                    {activePack ? (
                                        renderPackContent(activePack, true)
                                    ) : (
                                        <div className="featureEmptyState">
                                            <i className="fa-solid fa-hand-pointer"></i>
                                            <h3>Select a Saved Notes Pack</h3>
                                            <p>Pick any saved notes pack on the left to review explanations and practice questions.</p>
                                        </div>
                                    )}
                                </div>
                            </>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

export default TopicNotesView;
