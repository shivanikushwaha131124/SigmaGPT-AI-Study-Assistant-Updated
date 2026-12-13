import { useState, useEffect, useContext, useRef, useCallback } from "react";
import { MyContext } from "./MyContext.jsx";
import { API_BASE_URL, getAuthHeaders, parseApiResponse } from "./api.js";
import {
    isSpeechRecognitionSupported,
    isSpeechSynthesisSupported,
    startVoiceRecognition,
    speakText,
    stopSpeaking
} from "./utils/speech.js";
import "./SavedAnswersView.css";
import "./InterviewPractice.css";

const SUBJECTS = [
    "Java",
    "Python",
    "Data Structures and Algorithms",
    "DBMS",
    "Operating Systems",
    "Computer Networks",
    "Software Engineering"
];

function InterviewPractice() {
    const { setActiveView } = useContext(MyContext);

    const [subject, setSubject] = useState(SUBJECTS[0]);
    const [difficulty, setDifficulty] = useState("Medium");
    const [totalQuestions, setTotalQuestions] = useState(5);

    const [sessions, setSessions] = useState([]);
    const [activeSession, setActiveSession] = useState(null);
    const [answerInput, setAnswerInput] = useState("");
    const [latestFeedback, setLatestFeedback] = useState(null);

    const [starting, setStarting] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [finishing, setFinishing] = useState(false);
    const [error, setError] = useState("");

    const [isListening, setIsListening] = useState(false);
    const [speakingKey, setSpeakingKey] = useState("");
    const recognitionRef = useRef(null);

    const speechSupported = isSpeechRecognitionSupported();
    const ttsSupported = isSpeechSynthesisSupported();

    const loadSessions = useCallback(async () => {
        try {
            const res = await fetch(`${API_BASE_URL}/api/interview`, {
                headers: getAuthHeaders()
            });
            if (!res.ok) return;
            const data = await parseApiResponse(res);
            if (Array.isArray(data)) {
                setSessions(data);
            }
        } catch {
            // Non-blocking background history fetch
        }
    }, []);

    useEffect(() => {
        loadSessions();
        return () => stopSpeaking();
    }, [loadSessions]);

    const handleStart = async (e) => {
        e.preventDefault();
        if (starting) return;
        setStarting(true);
        setError("");
        setLatestFeedback(null);
        setAnswerInput("");

        try {
            const res = await fetch(`${API_BASE_URL}/api/interview/start`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify({
                    subject,
                    difficulty,
                    totalQuestions: Number(totalQuestions) || 5
                })
            });
            const data = await parseApiResponse(res);
            if (!res.ok) {
                setError(data.error || "Failed to start interview session");
            } else {
                setActiveSession(data);
                setSessions((prev) => [data, ...prev]);
            }
        } catch {
            setError("Backend server is unavailable. Unable to start interview.");
        } finally {
            setStarting(false);
        }
    };

    const handleSubmitAnswer = async () => {
        if (!activeSession || !answerInput.trim() || submitting) return;
        setSubmitting(true);
        setError("");

        try {
            const res = await fetch(`${API_BASE_URL}/api/interview/${activeSession._id}/answer`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify({ userAnswer: answerInput.trim() })
            });
            const data = await parseApiResponse(res);
            if (!res.ok) {
                setError(data.error || "Failed to evaluate answer");
            } else {
                setActiveSession(data.session);
                setLatestFeedback(data.latestTurn);
                setAnswerInput("");
                setSessions((prev) =>
                    prev.map((s) => (s._id === data.session._id ? data.session : s))
                );
            }
        } catch {
            setError("Backend server is unavailable. Unable to submit answer.");
        } finally {
            setSubmitting(false);
        }
    };

    const handleFinishEarly = async () => {
        if (!activeSession || finishing) return;
        setFinishing(true);
        setError("");

        try {
            const res = await fetch(`${API_BASE_URL}/api/interview/${activeSession._id}/finish`, {
                method: "POST",
                headers: getAuthHeaders()
            });
            const data = await parseApiResponse(res);
            if (!res.ok) {
                setError(data.error || "Failed to generate report");
            } else {
                setActiveSession(data);
                setSessions((prev) => prev.map((s) => (s._id === data._id ? data : s)));
            }
        } catch {
            setError("Backend server unavailable while finishing interview.");
        } finally {
            setFinishing(false);
        }
    };

    const handleDeleteSession = async (id) => {
        setError("");
        try {
            const res = await fetch(`${API_BASE_URL}/api/interview/${id}`, {
                method: "DELETE",
                headers: getAuthHeaders()
            });
            if (!res.ok) {
                const data = await parseApiResponse(res);
                setError(data.error || "Failed to delete interview session");
                return;
            }
            setSessions((prev) => prev.filter((s) => s._id !== id));
            if (activeSession?._id === id) {
                setActiveSession(null);
                setLatestFeedback(null);
            }
        } catch {
            setError("Unable to delete interview session.");
        }
    };

    const toggleVoiceAnswer = () => {
        if (isListening && recognitionRef.current) {
            recognitionRef.current.stop();
            setIsListening(false);
            return;
        }
        recognitionRef.current = startVoiceRecognition({
            onStart: () => {
                setError("");
                setIsListening(true);
            },
            onEnd: () => setIsListening(false),
            onError: (msg) => {
                setIsListening(false);
                setError(msg);
            },
            onResult: (transcript) => {
                setAnswerInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
            }
        });
    };

    const handleSpeakBlock = (key, text) => {
        if (!ttsSupported) return;
        if (speakingKey === key) {
            stopSpeaking();
            setSpeakingKey("");
            return;
        }
        speakText(text, {
            onStart: () => setSpeakingKey(key),
            onEnd: () => setSpeakingKey(""),
            onError: () => setSpeakingKey("")
        });
    };

    const currentTurn = activeSession?.status === "in_progress"
        ? activeSession.turns?.[activeSession.turns.length - 1]
        : null;

    const answeredTurnsCount = activeSession
        ? (activeSession.turns || []).filter((t) => Boolean(t.userAnswer)).length
        : 0;

    return (
        <div className="featureView">
            <div className="featureHeader">
                <div className="featureHeaderLeft">
                    <button className="backDashBtn" onClick={() => setActiveView("chat")}>
                        <i className="fa-solid fa-arrow-left"></i> Back to Chat
                    </button>
                    <h2><i className="fa-solid fa-user-tie" style={{ color: "#339cff" }}></i> AI Interview Practice Mode</h2>
                </div>
                <div className="featureHeaderRight">
                    {activeSession && (
                        <button
                            className="secondaryActionBtn"
                            onClick={() => {
                                setActiveSession(null);
                                setLatestFeedback(null);
                            }}
                        >
                            <i className="fa-solid fa-plus"></i> New Interview
                        </button>
                    )}
                </div>
            </div>

            {error && (
                <div className="featureErrorBanner">
                    <span>{error}</span>
                    <i className="fa-solid fa-xmark" onClick={() => setError("")}></i>
                </div>
            )}

            <div className="interviewWorkspace">
                {!activeSession ? (
                    <div className="interviewSetupGrid">
                        <form className="interviewSetupCard" onSubmit={handleStart}>
                            <h3>Configure Mock Interview</h3>
                            <p className="interviewSub">
                                One question at a time with real-time scoring on correctness, clarity, missing concepts, and an improved model answer.
                            </p>

                            <div className="interviewField">
                                <label>Subject</label>
                                <div className="subjectChipsGrid">
                                    {SUBJECTS.map((subj) => (
                                        <button
                                            type="button"
                                            key={subj}
                                            className={`subjectChip ${subject === subj ? "selected" : ""}`}
                                            onClick={() => setSubject(subj)}
                                        >
                                            {subj}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="interviewFormRow">
                                <div className="interviewField">
                                    <label>Difficulty</label>
                                    <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
                                        <option value="Easy">Easy</option>
                                        <option value="Medium">Medium</option>
                                        <option value="Hard">Hard</option>
                                    </select>
                                </div>

                                <div className="interviewField">
                                    <label>Questions</label>
                                    <select value={totalQuestions} onChange={(e) => setTotalQuestions(e.target.value)}>
                                        <option value={3}>3 Questions</option>
                                        <option value={5}>5 Questions</option>
                                        <option value={7}>7 Questions</option>
                                    </select>
                                </div>
                            </div>

                            <button type="submit" className="primaryActionBtn" disabled={starting}>
                                <i className={starting ? "fa-solid fa-spinner fa-spin" : "fa-solid fa-play"}></i>
                                {starting ? "Preparing First Question..." : "Start Interview"}
                            </button>
                        </form>

                        <div className="interviewHistoryPanel">
                            <h3>Past Interview Sessions ({sessions.length})</h3>
                            {sessions.length === 0 ? (
                                <p className="mutedInfoText">No mock interviews completed yet.</p>
                            ) : (
                                <div className="interviewHistoryList">
                                    {sessions.map((sess) => (
                                        <div
                                            key={sess._id}
                                            className="interviewHistoryItem"
                                            onClick={() => {
                                                setActiveSession(sess);
                                                setLatestFeedback(null);
                                            }}
                                        >
                                            <div>
                                                <strong>{sess.subject}</strong>
                                                <span>
                                                    {sess.difficulty} &bull; {sess.status === "completed" ? `Score: ${sess.report?.overallScore ?? 0}%` : "In Progress"}
                                                </span>
                                            </div>
                                            <button
                                                type="button"
                                                className="iconActionBtn deleteBtn"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleDeleteSession(sess._id);
                                                }}
                                                title="Delete interview session"
                                            >
                                                <i className="fa-solid fa-trash"></i>
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                ) : activeSession.status === "in_progress" && currentTurn ? (
                    <div className="interviewActiveLayout">
                        <div className="interviewProgressBar">
                            <div>
                                <strong>{activeSession.subject}</strong> &bull; {activeSession.difficulty}
                            </div>
                            <span>Question {currentTurn.questionNumber} of {activeSession.totalQuestions}</span>
                            {answeredTurnsCount > 0 && (
                                <button
                                    type="button"
                                    className="secondaryActionBtn"
                                    onClick={handleFinishEarly}
                                    disabled={finishing || submitting}
                                >
                                    {finishing ? "Generating Report..." : "Finish & View Report"}
                                </button>
                            )}
                        </div>

                        <div className="interviewQuestionCard">
                            <div className="interviewQHeader">
                                <span className="modeBadge">Interviewer Question #{currentTurn.questionNumber}</span>
                                <button
                                    type="button"
                                    className="speakBtn"
                                    disabled={!ttsSupported}
                                    onClick={() => handleSpeakBlock(`q-${currentTurn.questionNumber}`, currentTurn.question)}
                                >
                                    <i className={speakingKey === `q-${currentTurn.questionNumber}` ? "fa-solid fa-stop" : "fa-solid fa-volume-high"}></i>
                                    {speakingKey === `q-${currentTurn.questionNumber}` ? "Stop" : "Listen"}
                                </button>
                            </div>
                            <p className="interviewQuestionText">{currentTurn.question}</p>

                            <textarea
                                className="interviewAnswerBox"
                                rows={5}
                                placeholder="Type or speak your interview answer clearly (explain your reasoning, trade-offs, and edge cases)..."
                                value={answerInput}
                                onChange={(e) => setAnswerInput(e.target.value)}
                            />

                            <div className="interviewActionRow">
                                <button
                                    type="button"
                                    className={`secondaryActionBtn ${isListening ? "listeningBtn" : ""}`}
                                    onClick={toggleVoiceAnswer}
                                    title={speechSupported ? "Speak your answer" : "Speech input unsupported in this browser"}
                                >
                                    <i className="fa-solid fa-microphone"></i>
                                    {isListening ? "Listening..." : (speechSupported ? "Speak Answer" : "Voice Unavailable")}
                                </button>

                                <button
                                    type="button"
                                    className="primaryActionBtn"
                                    onClick={handleSubmitAnswer}
                                    disabled={submitting || !answerInput.trim()}
                                >
                                    <i className={submitting ? "fa-solid fa-spinner fa-spin" : "fa-solid fa-paper-plane"}></i>
                                    {submitting ? "Evaluating Answer..." : "Submit Answer"}
                                </button>
                            </div>
                        </div>

                        {latestFeedback && (
                            <div className="evaluationFeedbackCard">
                                <div className="evalHeaderRow">
                                    <h4>Previous Answer Feedback (Q{latestFeedback.questionNumber})</h4>
                                    <div className="evalScores">
                                        <span className="scoreChip">Correctness: {latestFeedback.correctnessScore}/10</span>
                                        <span className="scoreChip">Clarity: {latestFeedback.clarityScore}/10</span>
                                    </div>
                                </div>
                                <p>{latestFeedback.evaluationSummary}</p>

                                {Array.isArray(latestFeedback.missingConcepts) && latestFeedback.missingConcepts.length > 0 && (
                                    <div className="evalSubBlock">
                                        <strong>Missing Concepts:</strong>
                                        <div className="missingChips">
                                            {latestFeedback.missingConcepts.map((mc, idx) => (
                                                <span key={idx} className="missingConceptTag">{mc}</span>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {latestFeedback.improvedAnswer && (
                                    <div className="evalSubBlock">
                                        <strong>Improved Model Answer:</strong>
                                        <p className="improvedAnsText">{latestFeedback.improvedAnswer}</p>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="interviewReportCard">
                        <div className="reportTopBanner">
                            <div>
                                <h3>Final Interview Performance Report</h3>
                                <p>{activeSession.subject} &bull; {activeSession.difficulty}</p>
                            </div>
                            <div className="reportOverallScore">
                                {activeSession.report?.overallScore ?? 0}%
                                <span>Overall Score</span>
                            </div>
                        </div>

                        <div className="reportMetricsRow">
                            <div className="reportMetricBox">
                                <span>Avg Correctness</span>
                                <strong>{activeSession.report?.avgCorrectness ?? 0} / 10</strong>
                            </div>
                            <div className="reportMetricBox">
                                <span>Avg Clarity</span>
                                <strong>{activeSession.report?.avgClarity ?? 0} / 10</strong>
                            </div>
                            <div className="reportMetricBox">
                                <span>Questions Answered</span>
                                <strong>{answeredTurnsCount}</strong>
                            </div>
                        </div>

                        {activeSession.report?.summary && (
                            <div className="reportSection">
                                <h4>Interviewer Summary</h4>
                                <p>{activeSession.report.summary}</p>
                            </div>
                        )}

                        <div className="reportTwoCol">
                            <div className="reportSection">
                                <h4><i className="fa-solid fa-circle-check" style={{ color: "#22c55e" }}></i> Strengths</h4>
                                <ul>
                                    {(activeSession.report?.strengths || []).map((s, idx) => (
                                        <li key={idx}>{s}</li>
                                    ))}
                                </ul>
                            </div>
                            <div className="reportSection">
                                <h4><i className="fa-solid fa-triangle-exclamation" style={{ color: "#eab308" }}></i> Areas to Improve</h4>
                                <ul>
                                    {(activeSession.report?.weakAreas || []).map((w, idx) => (
                                        <li key={idx}>{w}</li>
                                    ))}
                                </ul>
                            </div>
                        </div>

                        <div className="reportTurnsList">
                            <h4>Question-by-Question Breakdown</h4>
                            {(activeSession.turns || []).filter((t) => t.userAnswer).map((turn, idx) => (
                                <div key={idx} className="reportTurnItem">
                                    <div className="evalHeaderRow">
                                        <strong>Q{turn.questionNumber}. {turn.question}</strong>
                                        <div className="evalScores">
                                            <span className="scoreChip">Correctness {turn.correctnessScore}/10</span>
                                            <span className="scoreChip">Clarity {turn.clarityScore}/10</span>
                                        </div>
                                    </div>
                                    <p className="turnAnsLine"><strong>Your Answer:</strong> {turn.userAnswer}</p>
                                    <p>{turn.evaluationSummary}</p>
                                    {turn.improvedAnswer && (
                                        <p className="improvedAnsText"><strong>Improved Answer:</strong> {turn.improvedAnswer}</p>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export default InterviewPractice;
