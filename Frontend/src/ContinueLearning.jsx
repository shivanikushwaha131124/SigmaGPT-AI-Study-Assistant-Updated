import { useState, useEffect, useContext, useCallback } from "react";
import { MyContext } from "./MyContext.jsx";
import { API_BASE_URL, getAuthHeaders, parseApiResponse } from "./api.js";
import "./SavedAnswersView.css";
import "./ContinueLearning.css";

function ContinueLearning({ onStartAdaptiveQuiz, onStartTopicQuiz }) {
    const { setActiveView, analyticsVersion } = useContext(MyContext);

    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const loadContinueLearning = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const res = await fetch(`${API_BASE_URL}/api/analytics/continue-learning`, {
                headers: getAuthHeaders()
            });
            const json = await parseApiResponse(res);
            if (!res.ok) {
                setError(json.error || "Failed to load personalized learning feed");
            } else {
                setData(json);
            }
        } catch {
            setError("Backend server is unavailable. Unable to load Continue Learning.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadContinueLearning();
    }, [loadContinueLearning, analyticsVersion]);

    const handleNavigateActivity = (activity) => {
        if (activity.targetView === "adaptive_quiz") {
            onStartAdaptiveQuiz?.(activity.focusTopic || "");
        } else if (activity.targetView === "quiz") {
            onStartTopicQuiz?.(activity.focusTopic || "");
        } else {
            setActiveView(activity.targetView || "chat");
        }
    };

    return (
        <div className="featureView">
            <div className="featureHeader">
                <div className="featureHeaderLeft">
                    <button className="backDashBtn" onClick={() => setActiveView("chat")}>
                        <i className="fa-solid fa-arrow-left"></i> Back to Chat
                    </button>
                    <h2><i className="fa-solid fa-compass" style={{ color: "#339cff" }}></i> Continue Learning</h2>
                </div>
                <div className="featureHeaderRight">
                    <button className="secondaryActionBtn" onClick={loadContinueLearning} disabled={loading}>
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

            <div className="continueWorkspace">
                {loading && !data ? (
                    <div className="featureEmptyState">
                        <i className="fa-solid fa-spinner fa-spin"></i>
                        <h3>Loading Your Learning History...</h3>
                    </div>
                ) : !data?.hasHistory ? (
                    <div className="featureEmptyState">
                        <i className="fa-solid fa-route"></i>
                        <h3>Start Your Learning Trail</h3>
                        <p>
                            Once you take a quiz, generate topic notes, create flashcards, build a study plan,
                            or practice an interview, your real pending revisions, weak topics, and next steps will appear here.
                        </p>
                        <div className="onboardingActionsRow">
                            <button className="primaryActionBtn" onClick={() => setActiveView("notes")}>
                                Generate Topic Notes
                            </button>
                            <button className="secondaryActionBtn" onClick={() => onStartTopicQuiz?.("")}>
                                Take a Quiz
                            </button>
                            <button className="secondaryActionBtn" onClick={() => setActiveView("interview")}>
                                Try Interview Practice
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        {Array.isArray(data.recommendedPracticeActivities) && data.recommendedPracticeActivities.length > 0 && (
                            <div className="continueSection">
                                <h3><i className="fa-solid fa-bolt" style={{ color: "#339cff" }}></i> Recommended Practice Activities</h3>
                                <div className="recActivitiesGrid">
                                    {data.recommendedPracticeActivities.map((act) => (
                                        <div key={act.id} className="recActivityCard">
                                            <div>
                                                <strong>{act.title}</strong>
                                                <p>{act.description}</p>
                                            </div>
                                            <button className="primaryActionBtn" onClick={() => handleNavigateActivity(act)}>
                                                {act.actionLabel} <i className="fa-solid fa-arrow-right"></i>
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="continueTwoCol">
                            <div className="continueSection">
                                <h3><i className="fa-solid fa-triangle-exclamation" style={{ color: "#ef4444" }}></i> Weak Topics Needing Focus</h3>
                                {(data.weakTopics || []).length === 0 ? (
                                    <p className="mutedInfoText">No weak topics (&lt;50% accuracy) detected from your quizzes.</p>
                                ) : (
                                    <div className="continueItemsList">
                                        {data.weakTopics.map((wt) => (
                                            <div key={wt.topic} className="continueListCard weakItemCard">
                                                <div>
                                                    <strong>{wt.topic}</strong>
                                                    <span>Accuracy: {wt.accuracy}% ({wt.correctAnswers}/{wt.totalQuestions})</span>
                                                </div>
                                                <button
                                                    className="practiceTopicBtn"
                                                    onClick={() => onStartAdaptiveQuiz?.(wt.topic)}
                                                >
                                                    Practice
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="continueSection">
                                <h3><i className="fa-solid fa-clock-rotate-left" style={{ color: "#eab308" }}></i> Pending Revisions</h3>
                                <div className="pendingStatsLine">
                                    <span>Due Flashcards: <strong>{data.pendingRevisions?.dueFlashcardsCount ?? 0}</strong></span>
                                    <span>Pending Study Tasks: <strong>{data.pendingRevisions?.pendingStudyTasksCount ?? 0}</strong></span>
                                </div>

                                {(data.pendingRevisions?.dueFlashcards || []).slice(0, 3).map((fc) => (
                                    <div key={fc._id} className="continueListCard">
                                        <div>
                                            <strong>Flashcard: {fc.question}</strong>
                                            <span>{fc.topic} &bull; Due now</span>
                                        </div>
                                        <button className="practiceTopicBtn" onClick={() => setActiveView("flashcards")}>
                                            Review
                                        </button>
                                    </div>
                                ))}

                                {(data.pendingRevisions?.pendingStudyTasks || []).slice(0, 3).map((task) => (
                                    <div key={task.taskId} className="continueListCard">
                                        <div>
                                            <strong>Task: {task.title}</strong>
                                            <span>{task.planTitle} ({task.dayLabel})</span>
                                        </div>
                                        <button className="practiceTopicBtn" onClick={() => setActiveView("study")}>
                                            Open Plan
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="continueTwoCol">
                            <div className="continueSection">
                                <h3><i className="fa-solid fa-forward-step" style={{ color: "#22c55e" }}></i> Suggested Next Topics</h3>
                                {(data.suggestedNextTopics || []).length === 0 ? (
                                    <p className="mutedInfoText">All active topics are up to date!</p>
                                ) : (
                                    <div className="continueItemsList">
                                        {data.suggestedNextTopics.map((sug, idx) => (
                                            <div key={idx} className="continueListCard">
                                                <div>
                                                    <strong>{sug.topic}</strong>
                                                    <span>{sug.reason}</span>
                                                </div>
                                                <button className="practiceTopicBtn" onClick={() => handleNavigateActivity(sug)}>
                                                    Go
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="continueSection">
                                <h3><i className="fa-solid fa-history" style={{ color: "#339cff" }}></i> Previously Studied Topics</h3>
                                {(data.previouslyStudiedTopics || []).length === 0 ? (
                                    <p className="mutedInfoText">No studied topics recorded yet.</p>
                                ) : (
                                    <div className="continueItemsList">
                                        {data.previouslyStudiedTopics.map((item, idx) => (
                                            <div key={idx} className="continueListCard">
                                                <div>
                                                    <strong>{item.topic}</strong>
                                                    <span>{item.source} &bull; {item.detail}</span>
                                                </div>
                                                <span className="studiedDate">
                                                    {new Date(item.lastStudiedAt).toLocaleDateString()}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}

export default ContinueLearning;
