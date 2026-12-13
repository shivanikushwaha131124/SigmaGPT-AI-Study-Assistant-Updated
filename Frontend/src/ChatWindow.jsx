import "./ChatWindow.css";
import Chat from "./Chat.jsx";
import { MyContext } from "./MyContext.jsx";
import { API_BASE_URL, getAuthHeaders, parseApiResponse } from "./api.js";
import { isSpeechRecognitionSupported, startVoiceRecognition } from "./utils/speech.js";
import { useContext, useState, useRef } from "react";
import { ScaleLoader } from "react-spinners";

const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const PERSONA_OPTIONS = [
    { value: "default", label: "SigmaGPT Tutor" },
    { value: "java_mentor", label: "Java Mentor" },
    { value: "dsa_interviewer", label: "DSA Interviewer" },
    { value: "exam_coach", label: "Exam Preparation Coach" },
    { value: "system_design", label: "System Design Mentor" },
    { value: "code_reviewer", label: "Code Reviewer" }
];

function ChatWindow() {
    const {
        prompt, setPrompt,
        setReply,
        currThreadId, prevChats, setPrevChats,
        setNewChat,
        user, theme, toggleTheme,
        answerMode, setAnswerMode,
        aiPersona, setAiPersona,
        isThreadImportant, setIsThreadImportant,
        activePdfName, setActivePdfName,
        activeImageContext, setActiveImageContext,
        openQuizModal, handleLogout,
        setSavedAnswers,
        setActiveView,
        setAllThreads,
        triggerThreadsRefresh
    } = useContext(MyContext);

    const [loading, setLoading] = useState(false);
    const [explainBusy, setExplainBusy] = useState(false);
    const [busyActionKey, setBusyActionKey] = useState("");
    const [isOpen, setIsOpen] = useState(false);
    const [errorMsg, setErrorMsg] = useState("");
    const [pdfNotice, setPdfNotice] = useState("");
    const [isListening, setIsListening] = useState(false);
    const [uploadingPdf, setUploadingPdf] = useState(false);

    // Staged image upload & multimodal Q&A state
    const [stagedImage, setStagedImage] = useState(null);
    const [analyzingImage, setAnalyzingImage] = useState(false);

    const fileInputRef = useRef(null);
    const imageInputRef = useRef(null);
    const recognitionRef = useRef(null);

    const speechSupported = isSpeechRecognitionSupported();

    const clearStagedImage = () => {
        if (stagedImage?.previewUrl) {
            URL.revokeObjectURL(stagedImage.previewUrl);
        }
        setStagedImage(null);
    };

    const analyzeStagedImage = async (taskType = "analyze") => {
        if (!stagedImage || analyzingImage || loading) return;

        setAnalyzingImage(true);
        setLoading(true);
        setErrorMsg("");
        setNewChat(false);

        const currentQuestion = prompt.trim();
        const formData = new FormData();
        formData.append("image", stagedImage.file);
        formData.append("taskType", currentQuestion && taskType === "analyze" ? "custom" : taskType);
        formData.append("prompt", currentQuestion);
        formData.append("mode", answerMode);
        formData.append("persona", aiPersona);

        try {
            const response = await fetch(`${API_BASE_URL}/api/thread/${currThreadId}/upload-image`, {
                method: "POST",
                headers: getAuthHeaders(true),
                body: formData
            });
            const data = await parseApiResponse(response);

            if (!response.ok) {
                setErrorMsg(data.error || "Failed to analyze uploaded image");
            } else {
                const reader = new FileReader();
                const fileRef = stagedImage.file;
                const imgName = stagedImage.name;
                const appendWithPreview = (dataUrl) => {
                    setReply(null);
                    setPrevChats((prev) => [
                        ...prev,
                        {
                            role: "user",
                            content: data.userMessage,
                            imageName: imgName,
                            imagePreview: dataUrl
                        },
                        { role: "assistant", content: data.reply }
                    ]);
                    setActiveImageContext(data.imageContext || { name: imgName });
                    setPrompt("");
                    clearStagedImage();
                    triggerThreadsRefresh?.();
                };
                reader.onload = () => appendWithPreview(reader.result);
                reader.onerror = () => appendWithPreview("");
                reader.readAsDataURL(fileRef);
            }
        } catch {
            setErrorMsg("Backend server is unavailable. Unable to analyze image.");
        } finally {
            setAnalyzingImage(false);
            setLoading(false);
        }
    };

    const getReply = async () => {
        if (stagedImage) {
            await analyzeStagedImage("analyze");
            return;
        }
        if (!prompt.trim() || loading) return;

        setLoading(true);
        setErrorMsg("");
        setNewChat(false);

        const currentPrompt = prompt.trim();
        setPrompt("");

        try {
            const response = await fetch(`${API_BASE_URL}/api/chat`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify({
                    message: currentPrompt,
                    threadId: currThreadId,
                    mode: answerMode,
                    persona: aiPersona
                })
            });
            const res = await parseApiResponse(response);

            if (!response.ok) {
                setErrorMsg(res.error || "Failed to get AI response");
                setPrompt(currentPrompt);
            } else {
                setReply(res.reply);
                setPrevChats((prev) => [
                    ...prev,
                    { role: "user", content: currentPrompt },
                    { role: "assistant", content: res.reply }
                ]);
            }
        } catch {
            setErrorMsg("Backend server is unavailable. Please try again shortly.");
            setPrompt(currentPrompt);
        } finally {
            setLoading(false);
        }
    };

    const handleToggleImportantThread = async () => {
        if (!prevChats || prevChats.length === 0) return;
        setErrorMsg("");
        try {
            const res = await fetch(`${API_BASE_URL}/api/thread/${currThreadId}/important`, {
                method: "PATCH",
                headers: getAuthHeaders(),
                body: JSON.stringify({ isImportant: !isThreadImportant })
            });
            const data = await parseApiResponse(res);
            if (!res.ok) {
                setErrorMsg(data.error || "Unable to update conversation bookmark");
                return;
            }
            setIsThreadImportant(Boolean(data.isImportant));
            setAllThreads((prev) =>
                prev.map((t) =>
                    t.threadId === currThreadId ? { ...t, isImportant: Boolean(data.isImportant) } : t
                )
            );
        } catch {
            setErrorMsg("Unable to reach backend to update important flag.");
        }
    };

    const handleExplainAction = async (previousAnswer, action, actionLabel, key) => {
        if (explainBusy || loading) return;

        setExplainBusy(true);
        setBusyActionKey(key);
        setLoading(true);
        setErrorMsg("");
        setNewChat(false);

        try {
            const response = await fetch(`${API_BASE_URL}/api/chat/explain`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify({
                    threadId: currThreadId,
                    previousAnswer,
                    action,
                    mode: answerMode,
                    persona: aiPersona
                })
            });
            const data = await parseApiResponse(response);

            if (!response.ok) {
                setErrorMsg(data.error || "Failed to generate explanation");
            } else {
                setReply(null);
                setPrevChats((prev) => [
                    ...prev,
                    { role: "user", content: data.actionLabel || actionLabel },
                    { role: "assistant", content: data.reply }
                ]);
            }
        } catch {
            setErrorMsg("Backend server is unavailable. Please try again shortly.");
        } finally {
            setExplainBusy(false);
            setBusyActionKey("");
            setLoading(false);
        }
    };

    const handleToggleBookmark = async (content, question, existingEntry) => {
        setErrorMsg("");
        try {
            if (existingEntry) {
                const response = await fetch(`${API_BASE_URL}/api/saved-answers/${existingEntry._id}`, {
                    method: "DELETE",
                    headers: getAuthHeaders()
                });
                if (!response.ok) {
                    const data = await parseApiResponse(response);
                    setErrorMsg(data.error || "Failed to remove saved answer");
                    return;
                }
                setSavedAnswers((prev) => prev.filter((item) => item._id !== existingEntry._id));
            } else {
                const response = await fetch(`${API_BASE_URL}/api/saved-answers`, {
                    method: "POST",
                    headers: getAuthHeaders(),
                    body: JSON.stringify({
                        threadId: currThreadId,
                        question,
                        content,
                        mode: answerMode
                    })
                });
                const data = await parseApiResponse(response);
                if (!response.ok) {
                    setErrorMsg(data.error || "Failed to save answer");
                    return;
                }
                setSavedAnswers((prev) => [data, ...prev]);
            }
        } catch {
            setErrorMsg("Unable to reach backend to update saved answers.");
        }
    };

    const handlePdfUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setUploadingPdf(true);
        setErrorMsg("");

        const formData = new FormData();
        formData.append("pdf", file);

        try {
            const response = await fetch(`${API_BASE_URL}/api/thread/${currThreadId}/upload-pdf`, {
                method: "POST",
                headers: getAuthHeaders(true),
                body: formData
            });
            const data = await parseApiResponse(response);

            if (!response.ok) {
                setErrorMsg(data.error || "Failed to upload PDF");
            } else {
                setActivePdfName(data.pdfName);
                setNewChat(false);
                triggerThreadsRefresh?.();
                if (data.wasTruncated) {
                    setPdfNotice(
                        `Large PDF: indexed ${data.extractedPagesCount || data.totalPages} of ${data.totalPages} pages. Questions automatically match relevant indexed pages.`
                    );
                } else {
                    setPdfNotice("");
                }
            }
        } catch {
            setErrorMsg("Backend server is unavailable. Unable to upload PDF.");
        } finally {
            setUploadingPdf(false);
            e.target.value = "";
        }
    };

    const handleImageSelect = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        e.target.value = "";

        if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
            setErrorMsg("Unsupported image format. Please select a PNG, JPEG, WEBP, or GIF image.");
            return;
        }
        if (file.size > MAX_IMAGE_SIZE) {
            setErrorMsg("Image exceeds maximum 5MB file size limit.");
            return;
        }

        clearStagedImage();
        setErrorMsg("");
        setStagedImage({
            file,
            name: file.name,
            previewUrl: URL.createObjectURL(file)
        });
    };

    const toggleVoiceInput = () => {
        if (isListening && recognitionRef.current) {
            recognitionRef.current.stop();
            setIsListening(false);
            return;
        }

        recognitionRef.current = startVoiceRecognition({
            onStart: () => {
                setErrorMsg("");
                setIsListening(true);
            },
            onEnd: () => setIsListening(false),
            onError: (msg) => {
                setIsListening(false);
                setErrorMsg(msg);
            },
            onResult: (transcript) => {
                setPrompt((prev) => (prev ? `${prev} ${transcript}` : transcript));
            }
        });
    };

    return (
        <div className="chatWindow">
            <div className="navbar">
                <div className="navLeft">
                    <span className="brandTitle">SigmaGPT</span>
                    <div className="modeToggle">
                        <button
                            className={answerMode === "beginner" ? "activeMode" : ""}
                            onClick={() => setAnswerMode("beginner")}
                        >
                            Beginner
                        </button>
                        <button
                            className={answerMode === "technical" ? "activeMode" : ""}
                            onClick={() => setAnswerMode("technical")}
                        >
                            Technical
                        </button>
                        <button
                            className={answerMode === "socratic" ? "activeMode socraticModeBtn" : ""}
                            onClick={() => setAnswerMode("socratic")}
                            title="Socratic Tutor Mode: hints & guiding questions instead of direct answers"
                        >
                            Socratic
                        </button>
                    </div>

                    <select
                        className="personaSelect"
                        value={aiPersona}
                        onChange={(e) => setAiPersona(e.target.value)}
                        title="Select AI Persona"
                    >
                        {PERSONA_OPTIONS.map((p) => (
                            <option key={p.value} value={p.value}>{p.label}</option>
                        ))}
                    </select>
                </div>

                <div className="navRight">
                    {prevChats.length > 0 && (
                        <button
                            className={`navIconBtn ${isThreadImportant ? "importantStarActive" : ""}`}
                            onClick={handleToggleImportantThread}
                            title={isThreadImportant ? "Marked Important (in Study Library)" : "Mark Conversation Important"}
                        >
                            <i className={isThreadImportant ? "fa-solid fa-star" : "fa-regular fa-star"}></i>
                        </button>
                    )}

                    <button className="navActionBtn" onClick={() => setActiveView("continue")} title="Continue Learning">
                        <i className="fa-solid fa-compass"></i> Continue
                    </button>

                    <button className="navActionBtn" onClick={() => setActiveView("interview")} title="AI Interview Practice">
                        <i className="fa-solid fa-user-tie"></i> Interview
                    </button>

                    <button className="navActionBtn" onClick={() => openQuizModal("standard", "")} title="Generate Quiz">
                        <i className="fa-solid fa-brain"></i> Quiz
                    </button>

                    <button className="navIconBtn" onClick={toggleTheme} title="Toggle Dark/Light Mode">
                        <i className={theme === "dark" ? "fa-solid fa-sun" : "fa-solid fa-moon"}></i>
                    </button>

                    <div className="userIconDiv" onClick={() => setIsOpen(!isOpen)}>
                        <span className="userIcon"><i className="fa-solid fa-user"></i></span>
                    </div>
                </div>
            </div>

            {isOpen && (
                <div className="dropDown">
                    <div className="dropDownUser">
                        <strong>{user?.name}</strong>
                        <span>{user?.email}</span>
                    </div>
                    <div className="dropDownItem" onClick={() => { setActiveView("library"); setIsOpen(false); }}>
                        <i className="fa-solid fa-folder-open"></i> My Study Library
                    </div>
                    <div className="dropDownItem" onClick={() => { setActiveView("dashboard"); setIsOpen(false); }}>
                        <i className="fa-solid fa-chart-pie"></i> Learning Dashboard
                    </div>
                    <div className="dropDownItem" onClick={() => { setActiveView("codeReview"); setIsOpen(false); }}>
                        <i className="fa-solid fa-code"></i> AI Code Reviewer
                    </div>
                    <div className="dropDownItem" onClick={() => { setActiveView("flashcards"); setIsOpen(false); }}>
                        <i className="fa-solid fa-clone"></i> Flashcards
                    </div>
                    <div className="dropDownItem" onClick={() => { setActiveView("saved"); setIsOpen(false); }}>
                        <i className="fa-solid fa-bookmark"></i> Saved Answers
                    </div>
                    <div className="dropDownItem" onClick={() => { toggleTheme(); setIsOpen(false); }}>
                        <i className={theme === "dark" ? "fa-solid fa-sun" : "fa-solid fa-moon"}></i>
                        {theme === "dark" ? "Light Mode" : "Dark Mode"}
                    </div>
                    <div className="dropDownItem" onClick={handleLogout}>
                        <i className="fa-solid fa-arrow-right-from-bracket"></i> Log out
                    </div>
                </div>
            )}

            {(answerMode === "socratic" || aiPersona !== "default" || activePdfName || activeImageContext?.name) && (
                <div className="activeContextBar">
                    {answerMode === "socratic" && (
                        <div className="pdfBanner socraticBanner">
                            <i className="fa-solid fa-chalkboard-user"></i>
                            <span><strong>Socratic Tutor Mode</strong>: Hints &amp; step-by-step guidance active</span>
                        </div>
                    )}
                    {aiPersona !== "default" && (
                        <div className="pdfBanner">
                            <i className="fa-solid fa-user-astronaut"></i>
                            <span>Persona: <strong>{PERSONA_OPTIONS.find((p) => p.value === aiPersona)?.label}</strong></span>
                        </div>
                    )}
                    {activePdfName && (
                        <div className="pdfBanner">
                            <i className="fa-solid fa-file-pdf"></i>
                            <span>Active PDF: <strong>{activePdfName}</strong></span>
                        </div>
                    )}
                    {activePdfName && pdfNotice && (
                        <div className="pdfBanner">
                            <i className="fa-solid fa-circle-info"></i>
                            <span>{pdfNotice}</span>
                        </div>
                    )}
                    {activeImageContext?.name && (
                        <div className="pdfBanner">
                            <i className="fa-solid fa-image"></i>
                            <span>Active Image: <strong>{activeImageContext.name}</strong></span>
                        </div>
                    )}
                </div>
            )}

            {errorMsg && (
                <div className="errorBanner">
                    <span>{errorMsg}</span>
                    <i className="fa-solid fa-xmark" onClick={() => setErrorMsg("")}></i>
                </div>
            )}

            <Chat
                onExplainAction={handleExplainAction}
                onToggleBookmark={handleToggleBookmark}
                explainBusy={explainBusy}
                busyActionKey={busyActionKey}
            />

            <ScaleLoader color={theme === "dark" ? "#fff" : "#339cff"} loading={loading} />

            <div className="chatInput">
                {stagedImage && (
                    <div className="stagedImageBar">
                        <div className="stagedImagePreviewGroup">
                            <img src={stagedImage.previewUrl} alt="Preview" className="stagedThumb" />
                            <div className="stagedImageMeta">
                                <strong>{stagedImage.name}</strong>
                                <span>Choose an action or type a question below</span>
                            </div>
                        </div>
                        <div className="stagedImageActions">
                            <button type="button" onClick={() => analyzeStagedImage("analyze")} disabled={analyzingImage}>
                                Analyze / Solve
                            </button>
                            <button type="button" onClick={() => analyzeStagedImage("extract")} disabled={analyzingImage}>
                                Extract Text
                            </button>
                            <button type="button" onClick={() => analyzeStagedImage("diagram")} disabled={analyzingImage}>
                                Explain Diagram
                            </button>
                            <button type="button" onClick={() => analyzeStagedImage("notes")} disabled={analyzingImage}>
                                Make Notes
                            </button>
                            <button type="button" className="stagedCloseBtn" onClick={clearStagedImage} title="Remove image">
                                <i className="fa-solid fa-xmark"></i>
                            </button>
                        </div>
                    </div>
                )}

                <div className="inputBox">
                    <input
                        type="file"
                        accept="application/pdf"
                        ref={fileInputRef}
                        style={{ display: "none" }}
                        onChange={handlePdfUpload}
                    />
                    <button
                        className="inputActionBtn"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadingPdf}
                        title="Upload PDF for Q&A"
                    >
                        <i className={uploadingPdf ? "fa-solid fa-spinner fa-spin" : "fa-solid fa-paperclip"}></i>
                    </button>

                    <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        ref={imageInputRef}
                        style={{ display: "none" }}
                        onChange={handleImageSelect}
                    />
                    <button
                        className="inputActionBtn"
                        onClick={() => imageInputRef.current?.click()}
                        disabled={analyzingImage}
                        title="Upload Image (Notes, Diagram, Math/Code Question)"
                    >
                        <i className={analyzingImage ? "fa-solid fa-spinner fa-spin" : "fa-solid fa-image"}></i>
                    </button>

                    <input
                        placeholder={
                            stagedImage
                                ? `Ask a question about ${stagedImage.name} or pick an action above...`
                                : answerMode === "socratic"
                                    ? "Share a problem or your next step for Socratic guidance..."
                                    : "Ask anything (or upload a PDF / Image)..."
                        }
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        onKeyDown={(e) => (e.key === "Enter" ? getReply() : null)}
                    />

                    <button
                        className={`inputActionBtn ${isListening ? "listening" : ""}`}
                        onClick={toggleVoiceInput}
                        title={
                            speechSupported
                                ? (isListening ? "Stop listening" : "Voice Input (Speech-to-Text)")
                                : "Voice input not supported in this browser — type instead"
                        }
                    >
                        <i className="fa-solid fa-microphone"></i>
                    </button>

                    <div id="submit" onClick={getReply} title="Send">
                        <i className="fa-solid fa-paper-plane"></i>
                    </div>
                </div>
                <p className="info">
                    SigmaGPT (Gemini) can make mistakes. Check important info.
                </p>
            </div>
        </div>
    );
}

export default ChatWindow;
