import "./Sidebar.css";
import { useContext, useEffect, useState, useCallback } from "react";
import { MyContext } from "./MyContext.jsx";
import { API_BASE_URL, getAuthHeaders } from "./api.js";
import { v1 as uuidv1 } from "uuid";
import blackLogo from "./assets/blacklogo.png";

function Sidebar() {
    const {
        allThreads, setAllThreads,
        currThreadId, setNewChat,
        setPrompt, setReply,
        setCurrThreadId, setPrevChats,
        prevChats, setActivePdfName,
        setActiveImageContext,
        setAiPersona,
        setIsThreadImportant,
        openThreadById,
        activeView, setActiveView,
        savedAnswers,
        threadsVersion
    } = useContext(MyContext);

    const [searchQuery, setSearchQuery] = useState("");
    const [editingId, setEditingId] = useState(null);
    const [editTitle, setEditTitle] = useState("");

    const getAllThreads = useCallback(async () => {
        try {
            const response = await fetch(`${API_BASE_URL}/api/thread`, {
                headers: getAuthHeaders()
            });
            if (!response.ok) return;
            const res = await response.json();
            const filteredData = res.map((thread) => ({
                threadId: thread.threadId,
                title: thread.title,
                persona: thread.persona || "default",
                isImportant: Boolean(thread.isImportant),
                pdfName: thread.pdfName || ""
            }));
            setAllThreads(filteredData);
        } catch (err) {
            console.error(err);
        }
    }, [setAllThreads]);

    useEffect(() => {
        getAllThreads();
    }, [currThreadId, threadsVersion, getAllThreads]);

    const createNewChat = () => {
        setActiveView("chat");
        setNewChat(true);
        setPrompt("");
        setReply(null);
        setCurrThreadId(uuidv1());
        setPrevChats([]);
        setActivePdfName("");
        setActiveImageContext(null);
        setAiPersona("default");
        setIsThreadImportant(false);
    };

    const changeThread = async (newThreadId) => {
        await openThreadById(newThreadId);
    };

    const deleteThread = async (threadId) => {
        try {
            const response = await fetch(`${API_BASE_URL}/api/thread/${threadId}`, {
                method: "DELETE",
                headers: getAuthHeaders()
            });
            if (!response.ok) return;

            setAllThreads((prev) => prev.filter((thread) => thread.threadId !== threadId));
            if (threadId === currThreadId) {
                createNewChat();
            }
        } catch (err) {
            console.error(err);
        }
    };

    const startRename = (e, thread) => {
        e.stopPropagation();
        setEditingId(thread.threadId);
        setEditTitle(thread.title);
    };

    const saveRename = async (e, threadId) => {
        e.stopPropagation();
        if (!editTitle.trim()) {
            setEditingId(null);
            return;
        }

        try {
            const response = await fetch(`${API_BASE_URL}/api/thread/${threadId}`, {
                method: "PATCH",
                headers: getAuthHeaders(),
                body: JSON.stringify({ title: editTitle.trim() })
            });
            if (response.ok) {
                setAllThreads((prev) =>
                    prev.map((t) => (t.threadId === threadId ? { ...t, title: editTitle.trim() } : t))
                );
            }
        } catch (err) {
            console.error(err);
        } finally {
            setEditingId(null);
        }
    };

    const exportCurrentChat = () => {
        if (!prevChats || prevChats.length === 0) return;

        const currentThread = allThreads.find((t) => t.threadId === currThreadId);
        const title = currentThread?.title || "SigmaGPT-Chat";
        const markdown = [
            `# ${title}`,
            `Exported on: ${new Date().toLocaleString()}`,
            "",
            ...prevChats.map((m) => `### ${m.role === "user" ? "You" : "SigmaGPT"}\n${m.content}\n`)
        ].join("\n");

        const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${title.replace(/[^a-z0-9]/gi, "_").toLowerCase()}.md`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const filteredThreads = allThreads.filter((thread) =>
        thread.title.toLowerCase().includes(searchQuery.toLowerCase())
    );

    return (
        <section className="sidebar">
            <button className="newChatBtn" onClick={createNewChat}>
                <img src={blackLogo} alt="gpt logo" className="logo" />
                <span>New Chat <i className="fa-solid fa-pen-to-square"></i></span>
            </button>

            <div className="sidebarNavSection">
                <button
                    className={`sidebarNavBtn ${activeView === "continue" ? "activeNavBtn" : ""}`}
                    onClick={() => setActiveView("continue")}
                >
                    <span><i className="fa-solid fa-compass"></i> Continue Learning</span>
                </button>
                <button
                    className={`sidebarNavBtn ${activeView === "library" ? "activeNavBtn" : ""}`}
                    onClick={() => setActiveView("library")}
                >
                    <span><i className="fa-solid fa-folder-open"></i> My Study Library</span>
                </button>
                <button
                    className={`sidebarNavBtn ${activeView === "dashboard" ? "activeNavBtn" : ""}`}
                    onClick={() => setActiveView("dashboard")}
                >
                    <span><i className="fa-solid fa-chart-pie"></i> Learning Dashboard</span>
                </button>
                <button
                    className={`sidebarNavBtn ${activeView === "interview" ? "activeNavBtn" : ""}`}
                    onClick={() => setActiveView("interview")}
                >
                    <span><i className="fa-solid fa-user-tie"></i> Interview Practice</span>
                </button>
                <button
                    className={`sidebarNavBtn ${activeView === "codeReview" ? "activeNavBtn" : ""}`}
                    onClick={() => setActiveView("codeReview")}
                >
                    <span><i className="fa-solid fa-code"></i> AI Code Reviewer</span>
                </button>
                <button
                    className={`sidebarNavBtn ${activeView === "notes" ? "activeNavBtn" : ""}`}
                    onClick={() => setActiveView("notes")}
                >
                    <span><i className="fa-solid fa-book-open"></i> Topic Notes</span>
                </button>
                <button
                    className={`sidebarNavBtn ${activeView === "flashcards" ? "activeNavBtn" : ""}`}
                    onClick={() => setActiveView("flashcards")}
                >
                    <span><i className="fa-solid fa-clone"></i> Flashcards</span>
                </button>
                <button
                    className={`sidebarNavBtn ${activeView === "saved" ? "activeNavBtn" : ""}`}
                    onClick={() => setActiveView("saved")}
                >
                    <span><i className="fa-solid fa-bookmark"></i> Saved Answers</span>
                    {savedAnswers.length > 0 && <span className="navCount">{savedAnswers.length}</span>}
                </button>
                <button
                    className={`sidebarNavBtn ${activeView === "study" ? "activeNavBtn" : ""}`}
                    onClick={() => setActiveView("study")}
                >
                    <span><i className="fa-solid fa-calendar-check"></i> Study Planner</span>
                </button>
                <button
                    className={`sidebarNavBtn motivationNavBtn ${activeView === "motivation" ? "activeNavBtn" : ""}`}
                    onClick={() => setActiveView("motivation")}
                >
                    <span><i className="fa-solid fa-heart"></i> Motivation Corner ❤️</span>
                </button>
            </div>

            <div className="sidebarSearch">
                <i className="fa-solid fa-magnifying-glass"></i>
                <input
                    type="text"
                    placeholder="Search chats..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                />
            </div>

            <ul className="history">
                {filteredThreads.map((thread) => (
                    <li
                        key={thread.threadId}
                        onClick={() => changeThread(thread.threadId)}
                        className={activeView === "chat" && thread.threadId === currThreadId ? "highlighted" : ""}
                    >
                        {editingId === thread.threadId ? (
                            <input
                                className="renameInput"
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                                onClick={(e) => e.stopPropagation()}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") saveRename(e, thread.threadId);
                                    if (e.key === "Escape") setEditingId(null);
                                }}
                                onBlur={(e) => saveRename(e, thread.threadId)}
                                autoFocus
                            />
                        ) : (
                            <span className="threadTitle">
                                {thread.isImportant && (
                                    <i className="fa-solid fa-star" style={{ color: "#eab308", marginRight: "6px", fontSize: "11px" }}></i>
                                )}
                                {thread.title}
                            </span>
                        )}

                        <div className="threadActions">
                            <i
                                className="fa-solid fa-pen"
                                title="Rename"
                                onClick={(e) => startRename(e, thread)}
                            ></i>
                            <i
                                className="fa-solid fa-trash"
                                title="Delete"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    deleteThread(thread.threadId);
                                }}
                            ></i>
                        </div>
                    </li>
                ))}
            </ul>

            <div className="sidebarFooter">
                <button
                    className="exportBtn"
                    onClick={exportCurrentChat}
                    disabled={!prevChats || prevChats.length === 0}
                    title="Export current chat as Markdown"
                >
                    <i className="fa-solid fa-download"></i> Export Chat (.md)
                </button>
                <div className="sign">
                    <p>SigmaGPT &bull; Powered by Gemini</p>
                </div>
            </div>
        </section>
    );
}

export default Sidebar;
