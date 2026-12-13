import "./Chat.css";
import { useContext, useState, useEffect, useRef } from "react";
import { MyContext } from "./MyContext";
import { isSpeechSynthesisSupported, speakText, stopSpeaking } from "./utils/speech.js";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import "highlight.js/styles/github-dark.css";

const EXPLAIN_BUTTONS = [
    { action: "simple", label: "Explain Simply", icon: "fa-lightbulb" },
    { action: "hindi", label: "Explain in Hindi", icon: "fa-language" },
    { action: "example", label: "Give Real-Life Example", icon: "fa-globe" },
    { action: "detail", label: "Explain in Detail", icon: "fa-layer-group" },
    { action: "practice", label: "Generate Practice Questions", icon: "fa-list-check" }
];

const SOCRATIC_BUTTONS = [
    { action: "hint", label: "Give Next Hint", icon: "fa-shoe-prints" },
    { action: "solution", label: "Reveal Complete Solution", icon: "fa-key" }
];

function Chat({ onExplainAction, onToggleBookmark, explainBusy, busyActionKey }) {
    const { newChat, prevChats, reply, savedAnswers, answerMode } = useContext(MyContext);
    const [latestReply, setLatestReply] = useState(null);
    const [speakingIdx, setSpeakingIdx] = useState(null);
    const [savingIdx, setSavingIdx] = useState(null);
    const bottomRef = useRef(null);

    const ttsSupported = isSpeechSynthesisSupported();

    useEffect(() => {
        if (reply === null) {
            setLatestReply(null);
            return;
        }

        if (!prevChats?.length) return;

        const content = reply.split(" ");
        let idx = 0;
        const interval = setInterval(() => {
            setLatestReply(content.slice(0, idx + 1).join(" "));
            idx++;
            if (idx >= content.length) clearInterval(interval);
        }, 30);

        return () => clearInterval(interval);
    }, [prevChats, reply]);

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [prevChats, latestReply]);

    const handleSpeak = (text, idx) => {
        if (!ttsSupported) return;

        if (speakingIdx === idx) {
            stopSpeaking();
            setSpeakingIdx(null);
            return;
        }

        speakText(text, {
            onStart: () => setSpeakingIdx(idx),
            onEnd: () => setSpeakingIdx(null),
            onError: () => setSpeakingIdx(null)
        });
    };

    const findSavedEntry = (content) => {
        const trimmed = (content || "").trim();
        return savedAnswers.find((item) => (item.content || "").trim() === trimmed);
    };

    const handleBookmarkClick = async (content, idx) => {
        if (!onToggleBookmark || savingIdx === idx) return;
        const precedingUserMsg =
            idx > 0 && prevChats[idx - 1]?.role === "user" ? prevChats[idx - 1].content : "";
        setSavingIdx(idx);
        try {
            await onToggleBookmark(content, precedingUserMsg, findSavedEntry(content));
        } finally {
            setSavingIdx(null);
        }
    };

    const renderAssistantMessage = (content, idx, fullContentForActions = content) => {
        const savedEntry = findSavedEntry(fullContentForActions);
        const isSaved = Boolean(savedEntry);

        return (
            <div className="gptDiv" key={idx}>
                <div className="gptContent">
                    <ReactMarkdown rehypePlugins={[rehypeHighlight]}>{content}</ReactMarkdown>
                </div>

                <div className="msgToolRow">
                    <button
                        className="speakBtn"
                        onClick={() => handleSpeak(fullContentForActions, idx)}
                        disabled={!ttsSupported}
                        title={
                            !ttsSupported
                                ? "Voice output not supported in this browser"
                                : (speakingIdx === idx ? "Stop speaking" : "Listen to AI response")
                        }
                    >
                        <i className={speakingIdx === idx ? "fa-solid fa-stop" : "fa-solid fa-volume-high"}></i>
                    </button>

                    <button
                        className={`speakBtn bookmarkBtn ${isSaved ? "bookmarked" : ""}`}
                        onClick={() => handleBookmarkClick(fullContentForActions, idx)}
                        disabled={savingIdx === idx}
                        title={isSaved ? "Remove from Saved Answers" : "Save Important Answer"}
                    >
                        <i className={isSaved ? "fa-solid fa-bookmark" : "fa-regular fa-bookmark"}></i>{" "}
                        {isSaved ? "Saved" : "Save"}
                    </button>
                </div>

                {answerMode === "socratic" && (
                    <div className="explainActionsBar">
                        {SOCRATIC_BUTTONS.map((btn) => {
                            const isThisBusy = explainBusy && busyActionKey === `${idx}-${btn.action}`;
                            return (
                                <button
                                    key={btn.action}
                                    className="explainActionBtn socraticActionBtn"
                                    disabled={explainBusy}
                                    onClick={() => onExplainAction?.(fullContentForActions, btn.action, btn.label, `${idx}-${btn.action}`)}
                                >
                                    <i className={`fa-solid ${isThisBusy ? "fa-spinner fa-spin" : btn.icon}`}></i>
                                    <span>{btn.label}</span>
                                </button>
                            );
                        })}
                    </div>
                )}

                <div className="explainActionsBar">
                    {EXPLAIN_BUTTONS.map((btn) => {
                        const isThisBusy = explainBusy && busyActionKey === `${idx}-${btn.action}`;
                        return (
                            <button
                                key={btn.action}
                                className="explainActionBtn"
                                disabled={explainBusy}
                                onClick={() => onExplainAction?.(fullContentForActions, btn.action, btn.label, `${idx}-${btn.action}`)}
                            >
                                <i className={`fa-solid ${isThisBusy ? "fa-spinner fa-spin" : btn.icon}`}></i>
                                <span>{btn.label}</span>
                            </button>
                        );
                    })}
                </div>
            </div>
        );
    };

    return (
        <>
            {newChat && <h1 className="newChatHeading">Start a New Chat!</h1>}
            <div className="chats">
                {prevChats?.slice(0, -1).map((chat, idx) =>
                    chat.role === "user" ? (
                        <div className="userDiv" key={idx}>
                            <div className="userMessage">
                                {chat.imagePreview && (
                                    <img src={chat.imagePreview} alt={chat.imageName || "Uploaded"} className="chatUserImage" />
                                )}
                                {!chat.imagePreview && chat.imageName && (
                                    <div className="chatImageTag">
                                        <i className="fa-solid fa-image"></i> {chat.imageName}
                                    </div>
                                )}
                                <span>{chat.content}</span>
                            </div>
                        </div>
                    ) : (
                        renderAssistantMessage(chat.content, idx)
                    )
                )}

                {prevChats.length > 0 && (
                    prevChats[prevChats.length - 1].role === "user" ? (
                        <div className="userDiv" key="last-user">
                            <div className="userMessage">
                                {prevChats[prevChats.length - 1].imagePreview && (
                                    <img
                                        src={prevChats[prevChats.length - 1].imagePreview}
                                        alt={prevChats[prevChats.length - 1].imageName || "Uploaded"}
                                        className="chatUserImage"
                                    />
                                )}
                                {!prevChats[prevChats.length - 1].imagePreview && prevChats[prevChats.length - 1].imageName && (
                                    <div className="chatImageTag">
                                        <i className="fa-solid fa-image"></i> {prevChats[prevChats.length - 1].imageName}
                                    </div>
                                )}
                                <span>{prevChats[prevChats.length - 1].content}</span>
                            </div>
                        </div>
                    ) : (
                        renderAssistantMessage(
                            latestReply === null ? prevChats[prevChats.length - 1].content : latestReply,
                            prevChats.length - 1,
                            prevChats[prevChats.length - 1].content
                        )
                    )
                )}
                <div ref={bottomRef} />
            </div>
        </>
    );
}

export default Chat;
