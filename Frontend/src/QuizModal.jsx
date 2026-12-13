import { useState, useContext, useEffect } from "react";
import { MyContext } from "./MyContext.jsx";
import { API_BASE_URL, getAuthHeaders, parseApiResponse } from "./api.js";
import "./QuizModal.css";

function QuizModal({ onClose, initialMode = "standard", initialTopic = "" }) {
    const { currThreadId, triggerAnalyticsRefresh } = useContext(MyContext);

    const [quizMode, setQuizMode] = useState(initialMode); // standard | adaptive
    const [topic, setTopic] = useState(initialTopic);
    const [difficulty, setDifficulty] = useState("medium");
    const [questions, setQuestions] = useState([]);
    const [quizToken, setQuizToken] = useState("");
    const [quizMeta, setQuizMeta] = useState({ topic: "General", difficulty: "medium", isAdaptive: false });
    const [selectedAnswers, setSelectedAnswers] = useState({});
    const [submittedResult, setSubmittedResult] = useState(null);
    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        setQuizMode(initialMode || "standard");
        setTopic(initialTopic || "");
    }, [initialMode, initialTopic]);

    const generateQuiz = async () => {
        setLoading(true);
        setError("");
        setSubmittedResult(null);
        setSelectedAnswers({});
        setQuizToken("");

        try {
            const endpoint = quizMode === "adaptive" ? "/api/quiz/adaptive" : "/api/quiz";
            const payload = quizMode === "adaptive"
                ? {
                    threadId: currThreadId,
                    focusTopic: topic.trim(),
                    numQuestions: 5
                }
                : {
                    threadId: currThreadId,
                    topic: topic.trim(),
                    difficulty,
                    numQuestions: 5
                };

            const response = await fetch(`${API_BASE_URL}${endpoint}`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify(payload)
            });
            const data = await parseApiResponse(response);

            if (!response.ok) {
                setError(data.error || "Failed to generate quiz");
            } else {
                setQuestions(data.questions || []);
                setQuizToken(data.quizToken || "");
                setQuizMeta({
                    topic: data.topic || topic.trim() || "General",
                    difficulty: data.difficulty || difficulty,
                    isAdaptive: Boolean(data.isAdaptive)
                });
            }
        } catch {
            setError("Backend server is unavailable. Unable to generate quiz.");
        } finally {
            setLoading(false);
        }
    };

    const handleSelect = (qIdx, option) => {
        if (submittedResult) return;
        setSelectedAnswers((prev) => ({ ...prev, [qIdx]: option }));
    };

    const handleSubmitQuiz = async () => {
        if (questions.length === 0 || !quizToken || submitting || submittedResult) return;
        setSubmitting(true);
        setError("");

        try {
            const response = await fetch(`${API_BASE_URL}/api/quiz/submit`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify({
                    quizToken,
                    answers: questions.map((_, idx) => selectedAnswers[idx] || "")
                })
            });
            const data = await parseApiResponse(response);
            if (!response.ok) {
                setError(data.error || "Failed to save quiz attempt");
            } else {
                setSubmittedResult(data);
                triggerAnalyticsRefresh?.();
            }
        } catch {
            setError("Backend server unavailable. Could not save quiz attempt.");
        } finally {
            setSubmitting(false);
        }
    };

    const displayedQuestions = submittedResult?.attempt?.questions?.length
        ? submittedResult.attempt.questions
        : questions;

    return (
        <div className="quizOverlay" onClick={onClose}>
            <div className="quizModal" onClick={(e) => e.stopPropagation()}>
                <div className="quizHeader">
                    <h2>
                        {quizMode === "adaptive" ? "Adaptive Weak-Topic Quiz" : "Automatic Quiz Generator"}
                    </h2>
                    <button className="quizCloseBtn" onClick={onClose}>
                        <i className="fa-solid fa-xmark"></i>
                    </button>
                </div>

                <div className="quizModeTabs">
                    <button
                        type="button"
                        className={quizMode === "standard" ? "activeQuizTab" : ""}
                        onClick={() => setQuizMode("standard")}
                    >
                        Standard Quiz
                    </button>
                    <button
                        type="button"
                        className={quizMode === "adaptive" ? "activeQuizTab" : ""}
                        onClick={() => setQuizMode("adaptive")}
                    >
                        <i className="fa-solid fa-bolt"></i> Adaptive Weak-Topic Mode
                    </button>
                </div>

                <div className="quizControls">
                    <input
                        type="text"
                        placeholder={
                            quizMode === "adaptive"
                                ? "Optional weak topic (leave empty to auto-target weakest topics)"
                                : "Optional topic (leave empty to use current chat / PDF)"
                        }
                        value={topic}
                        onChange={(e) => setTopic(e.target.value)}
                    />
                    {quizMode === "standard" && (
                        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
                            <option value="easy">Easy</option>
                            <option value="medium">Medium</option>
                            <option value="hard">Hard</option>
                        </select>
                    )}
                    <button onClick={generateQuiz} disabled={loading}>
                        {loading ? "Generating..." : quizMode === "adaptive" ? "Start Adaptive Quiz" : "Generate 5-Q Quiz"}
                    </button>
                </div>

                {error && <div className="quizError">{error}</div>}

                <div className="quizBody">
                    {questions.length === 0 && !loading && !error && (
                        <p className="quizHint">
                            {quizMode === "adaptive"
                                ? "Adaptive mode automatically targets your weak topics, adjusts difficulty based on your accuracy, and avoids repeating recent questions."
                                : 'Click "Generate 5-Q Quiz" to test your knowledge from this conversation, uploaded PDF, or a custom topic.'}
                        </p>
                    )}

                    {questions.length > 0 && (
                        <div className="quizMetaSummary">
                            <span>Topic: <strong>{quizMeta.topic}</strong></span>
                            <span>Difficulty: <strong>{quizMeta.difficulty}</strong></span>
                            {quizMeta.isAdaptive && <span className="adaptivePill">Adaptive</span>}
                        </div>
                    )}

                    {displayedQuestions.map((q, qIdx) => (
                        <div key={qIdx} className="quizQuestionCard">
                            <div className="quizQuestionTop">
                                <p className="quizQuestionText">
                                    {qIdx + 1}. {q.question}
                                </p>
                                {q.topic && <span className="quizTopicBadge">{q.topic}</span>}
                            </div>
                            <div className="quizOptions">
                                {q.options.map((opt, oIdx) => {
                                    const isSelected = selectedAnswers[qIdx] === opt;
                                    const isCorrect = opt === q.correctAnswer;
                                    let optClass = "quizOption";
                                    if (submittedResult) {
                                        if (isCorrect) optClass += " correct";
                                        else if (isSelected && !isCorrect) optClass += " wrong";
                                    } else if (isSelected) {
                                        optClass += " selected";
                                    }

                                    return (
                                        <button
                                            key={oIdx}
                                            className={optClass}
                                            onClick={() => handleSelect(qIdx, opt)}
                                        >
                                            {opt}
                                        </button>
                                    );
                                })}
                            </div>
                            {submittedResult && q.explanation && (
                                <p className="quizExplanation">
                                    <strong>Explanation:</strong> {q.explanation}
                                </p>
                            )}
                        </div>
                    ))}
                </div>

                {questions.length > 0 && (
                    <div className="quizFooter">
                        {!submittedResult ? (
                            <button className="quizSubmitBtn" onClick={handleSubmitQuiz} disabled={submitting}>
                                {submitting ? "Grading & Saving..." : "Submit & Save Answers"}
                            </button>
                        ) : (
                            <div className="quizSubmittedBar">
                                <div className="quizScore">
                                    Score: {submittedResult.attempt?.correctCount} / {submittedResult.attempt?.totalQuestions} ({submittedResult.attempt?.accuracy}%)
                                </div>
                                {Array.isArray(submittedResult.weakTopics) && submittedResult.weakTopics.length > 0 && (
                                    <span className="quizWeakHint">
                                        Weak topics to review: {submittedResult.weakTopics.map((w) => `${w.topic} (${w.accuracy}%)`).join(", ")}
                                    </span>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

export default QuizModal;
