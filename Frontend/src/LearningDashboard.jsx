import { useState, useEffect, useContext, useCallback } from "react";
import { MyContext } from "./MyContext.jsx";
import { API_BASE_URL, getAuthHeaders, parseApiResponse } from "./api.js";
import "./SavedAnswersView.css";
import "./LearningDashboard.css";

function LearningDashboard({ onStartAdaptiveQuiz }) {
    const { setActiveView, analyticsVersion } = useContext(MyContext);

    const [metrics, setMetrics] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [expandedAttemptId, setExpandedAttemptId] = useState(null);

    const loadDashboard = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const res = await fetch(`${API_BASE_URL}/api/analytics/dashboard`, {
                headers: getAuthHeaders()
            });
            const data = await parseApiResponse(res);
            if (!res.ok) {
                setError(data.error || "Failed to load learning dashboard");
            } else {
                setMetrics(data);
            }
        } catch {
            setError("Backend server is unavailable. Unable to load learning analytics.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadDashboard();
    }, [loadDashboard, analyticsVersion]);

    const renderTrendChart = (trend) => {
        if (!trend || trend.length === 0) {
            return (
                <div className="emptyChartBox">
                    <i className="fa-solid fa-chart-line"></i>
                    <p>Complete your first quiz to visualize your real accuracy progress over time.</p>
                </div>
            );
        }

        const width = 560;
        const height = 180;
        const padX = 34;
        const padY = 22;
        const innerW = width - padX * 2;
        const innerH = height - padY * 2;

        const points = trend.map((pt, idx) => {
            const x = trend.length === 1
                ? padX + innerW / 2
                : padX + (idx / (trend.length - 1)) * innerW;
            const y = padY + innerH - (Math.min(100, Math.max(0, pt.accuracy)) / 100) * innerH;
            return { ...pt, x, y };
        });

        const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(" ");

        return (
            <div className="svgChartWrap">
                <svg viewBox={`0 0 ${width} ${height}`} className="accuracySvgChart" role="img" aria-label="Quiz accuracy trend">
                    {[0, 50, 80, 100].map((val) => {
                        const y = padY + innerH - (val / 100) * innerH;
                        return (
                            <g key={val}>
                                <line x1={padX} y1={y} x2={width - padX} y2={y} stroke="rgba(148,163,184,0.22)" strokeDasharray="3 3" />
                                <text x={6} y={y + 4} fill="currentColor" fontSize="10" opacity="0.65">{val}%</text>
                            </g>
                        );
                    })}
                    {points.length > 1 && (
                        <polyline
                            fill="none"
                            stroke="#339cff"
                            strokeWidth="2.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={polylinePoints}
                        />
                    )}
                    {points.map((p, idx) => (
                        <g key={idx}>
                            <circle
                                cx={p.x}
                                cy={p.y}
                                r="5"
                                fill={p.accuracy >= 80 ? "#22c55e" : p.accuracy >= 50 ? "#eab308" : "#ef4444"}
                                stroke="#0f172a"
                                strokeWidth="1.5"
                            >
                                <title>{`${p.topic}: ${p.accuracy}% (${p.difficulty})`}</title>
                            </circle>
                            <text x={p.x} y={height - 4} textAnchor="middle" fill="currentColor" fontSize="9.5" opacity="0.7">
                                #{p.attemptNumber}
                            </text>
                        </g>
                    ))}
                </svg>
            </div>
        );
    };

    const summary = metrics?.summary || {};
    const topicBreakdown = metrics?.topicBreakdown || [];
    const weakTopics = metrics?.weakTopics || [];
    const recentAttempts = metrics?.recentAttempts || [];
    const studyProgress = metrics?.studyProgress || [];

    return (
        <div className="featureView">
            <div className="featureHeader">
                <div className="featureHeaderLeft">
                    <button className="backDashBtn" onClick={() => setActiveView("chat")}>
                        <i className="fa-solid fa-arrow-left"></i> Back to Chat
                    </button>
                    <h2><i className="fa-solid fa-chart-pie" style={{ color: "#339cff" }}></i> Learning Analytics Dashboard</h2>
                </div>
                <div className="featureHeaderRight">
                    <button className="secondaryActionBtn" onClick={loadDashboard} disabled={loading}>
                        <i className={loading ? "fa-solid fa-spinner fa-spin" : "fa-solid fa-rotate"}></i> Refresh
                    </button>
                    <button
                        className="primaryActionBtn"
                        onClick={() => onStartAdaptiveQuiz?.(weakTopics[0]?.topic || "")}
                    >
                        <i className="fa-solid fa-bolt"></i> Adaptive Weak-Topic Quiz
                    </button>
                </div>
            </div>

            {error && (
                <div className="featureErrorBanner">
                    <span>{error}</span>
                    <i className="fa-solid fa-xmark" onClick={() => setError("")}></i>
                </div>
            )}

            <div className="dashboardWorkspace">
                {loading && !metrics ? (
                    <div className="featureEmptyState">
                        <i className="fa-solid fa-spinner fa-spin"></i>
                        <h3>Loading Your Analytics...</h3>
                    </div>
                ) : (
                    <>
                        <div className="kpiGrid">
                            <div className="kpiCard">
                                <span className="kpiLabel">Overall Quiz Accuracy</span>
                                <strong className="kpiValue">{summary.overallAccuracy ?? 0}%</strong>
                                <span className="kpiSub">
                                    {summary.totalQuizzes ?? 0} quiz(zes) &bull; {summary.totalQuestionsAnswered ?? 0} Qs
                                </span>
                            </div>

                            <div className="kpiCard">
                                <span className="kpiLabel">Topic Mastery Split</span>
                                <strong className="kpiValue">{summary.strongTopicCount ?? 0} Strong</strong>
                                <span className="kpiSub">
                                    {summary.averageTopicCount ?? 0} Average &bull; {summary.weakTopicCount ?? 0} Weak
                                </span>
                            </div>

                            <div className="kpiCard clickableCard" onClick={() => setActiveView("flashcards")}>
                                <span className="kpiLabel">Pending Flashcards</span>
                                <strong className="kpiValue">{summary.dueFlashcardsCount ?? 0} Due</strong>
                                <span className="kpiSub">
                                    {summary.reviewedTodayCount ?? 0} reviewed today &bull; {summary.totalFlashcards ?? 0} total
                                </span>
                            </div>

                            <div className="kpiCard clickableCard" onClick={() => setActiveView("study")}>
                                <span className="kpiLabel">Study Plan Tasks</span>
                                <strong className="kpiValue">{summary.studyCompletionRate ?? 0}%</strong>
                                <span className="kpiSub">
                                    {summary.completedStudyTasks ?? 0} / {summary.totalStudyTasks ?? 0} tasks completed
                                </span>
                            </div>
                        </div>

                        <div className="dashboardTwoCol">
                            <div className="dashPanel">
                                <div className="dashPanelHeader">
                                    <h3><i className="fa-solid fa-chart-line"></i> Quiz Accuracy Trend</h3>
                                    <span className="dashSubText">Real attempt history</span>
                                </div>
                                {renderTrendChart(metrics?.accuracyTrend)}
                            </div>

                            <div className="dashPanel">
                                <div className="dashPanelHeader">
                                    <h3><i className="fa-solid fa-calendar-check"></i> Study &amp; Revision Summary</h3>
                                </div>
                                <div className="quickResourcesList">
                                    <div className="quickResourceRow" onClick={() => setActiveView("notes")}>
                                        <span><i className="fa-solid fa-book-open"></i> Saved Topic Notes Packs</span>
                                        <strong>{summary.savedNotesCount ?? 0}</strong>
                                    </div>
                                    <div className="quickResourceRow" onClick={() => setActiveView("saved")}>
                                        <span><i className="fa-solid fa-bookmark"></i> Bookmarked Answers</span>
                                        <strong>{summary.savedAnswersCount ?? 0}</strong>
                                    </div>
                                    <div className="quickResourceRow" onClick={() => setActiveView("flashcards")}>
                                        <span><i className="fa-solid fa-clone"></i> Total Flashcard Reviews</span>
                                        <strong>{metrics?.flashcardStats?.totalReviews ?? 0}</strong>
                                    </div>
                                    <div className="quickResourceRow" onClick={() => setActiveView("interview")}>
                                        <span><i className="fa-solid fa-user-tie"></i> Mock Interviews ({summary.completedInterviews ?? 0} completed)</span>
                                        <strong>{summary.completedInterviews > 0 ? `${summary.avgInterviewScore}% avg` : (summary.totalInterviews ?? 0)}</strong>
                                    </div>
                                    <div className="quickResourceRow" onClick={() => setActiveView("codeReview")}>
                                        <span><i className="fa-solid fa-code"></i> Static AI Code Reviews</span>
                                        <strong>{summary.totalCodeReviews ?? 0}</strong>
                                    </div>
                                </div>

                                {studyProgress.length > 0 && (
                                    <div className="miniPlansList">
                                        {studyProgress.slice(0, 3).map((plan) => (
                                            <div key={plan._id} className="miniPlanBar">
                                                <div className="miniPlanTop">
                                                    <span>{plan.title}</span>
                                                    <span>{plan.completedTasks}/{plan.totalTasks} ({plan.completionRate}%)</span>
                                                </div>
                                                <div className="progressTrack">
                                                    <div className="progressFill" style={{ width: `${plan.completionRate}%` }} />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="dashPanel">
                            <div className="dashPanelHeader">
                                <h3><i className="fa-solid fa-bullseye"></i> Topic-Wise Strength &amp; Weak Topic Detection</h3>
                                <span className="dashSubText">Weak (&lt;50%) &bull; Average (50-79%) &bull; Strong (&ge;80%)</span>
                            </div>

                            {topicBreakdown.length === 0 ? (
                                <p className="mutedInfoText">
                                    No topic performance recorded yet. Take a quiz to identify weak and strong topics automatically.
                                </p>
                            ) : (
                                <div className="topicCardsGrid">
                                    {topicBreakdown.map((t) => (
                                        <div key={t.topic} className={`topicMasteryCard cat-${t.category.toLowerCase()}`}>
                                            <div className="topicMasteryTop">
                                                <strong>{t.topic}</strong>
                                                <span className={`masteryBadge mastery-${t.category.toLowerCase()}`}>
                                                    {t.category}
                                                </span>
                                            </div>
                                            <div className="topicMasteryStats">
                                                <span>
                                                    Accuracy: <strong>{t.accuracy}%</strong>
                                                    {typeof t.recentAccuracy === "number" && t.recentAccuracy !== t.accuracy && (
                                                        <> (Recent: {t.recentAccuracy}%)</>
                                                    )}
                                                </span>
                                                <span>{t.correctAnswers}/{t.totalQuestions} correct</span>
                                            </div>
                                            <div className="progressTrack">
                                                <div
                                                    className={`progressFill fill-${t.category.toLowerCase()}`}
                                                    style={{ width: `${t.accuracy}%` }}
                                                />
                                            </div>
                                            <div className="topicMasteryFooter">
                                                <span className="recDiffLabel">Next level: {t.recommendedDifficulty}</span>
                                                <button
                                                    className="practiceTopicBtn"
                                                    onClick={() => onStartAdaptiveQuiz?.(t.topic)}
                                                >
                                                    Practice <i className="fa-solid fa-arrow-right"></i>
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="dashPanel">
                            <div className="dashPanelHeader">
                                <h3><i className="fa-solid fa-clock-rotate-left"></i> Recent Quiz Attempts</h3>
                            </div>
                            {recentAttempts.length === 0 ? (
                                <p className="mutedInfoText">No quiz attempts recorded yet.</p>
                            ) : (
                                <div className="attemptsList">
                                    {recentAttempts.map((att) => {
                                        const isExpanded = expandedAttemptId === att._id;
                                        return (
                                            <div key={att._id} className="attemptRowCard">
                                                <div
                                                    className="attemptRowHeader"
                                                    onClick={() => setExpandedAttemptId(isExpanded ? null : att._id)}
                                                >
                                                    <div className="attemptTitleGroup">
                                                        <strong>{att.topic}</strong>
                                                        <span className={`diffBadge diff-${att.difficulty}`}>{att.difficulty}</span>
                                                        {att.isAdaptive && <span className="adaptiveTag">Adaptive</span>}
                                                    </div>
                                                    <div className="attemptScoreGroup">
                                                        <span className="attemptScorePill">
                                                            {att.correctCount}/{att.totalQuestions} ({att.accuracy}%)
                                                        </span>
                                                        <span className="attemptDate">
                                                            {new Date(att.createdAt).toLocaleDateString()}
                                                        </span>
                                                        <i className={`fa-solid ${isExpanded ? "fa-chevron-up" : "fa-chevron-down"}`}></i>
                                                    </div>
                                                </div>

                                                {isExpanded && Array.isArray(att.questions) && (
                                                    <div className="attemptDetailsList">
                                                        {att.questions.map((q, idx) => (
                                                            <div key={idx} className={`attemptQItem ${q.isCorrect ? "qOk" : "qBad"}`}>
                                                                <p><strong>{idx + 1}. {q.question}</strong></p>
                                                                <p className="attemptAnsLine">
                                                                    Your answer: <span>{q.userAnswer || "Not answered"}</span> &bull;{" "}
                                                                    Correct: <span>{q.correctAnswer}</span>
                                                                </p>
                                                                {!q.isCorrect && q.explanation && (
                                                                    <p className="attemptExpLine">{q.explanation}</p>
                                                                )}
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}

export default LearningDashboard;
