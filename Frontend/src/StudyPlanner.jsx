import { useContext, useState, useEffect, useCallback } from "react";
import { MyContext } from "./MyContext.jsx";
import { API_BASE_URL, getAuthHeaders, parseApiResponse } from "./api.js";
import "./StudyPlanner.css";

function StudyPlanner() {
    const { setActiveView, theme, toggleTheme } = useContext(MyContext);

    const todayStr = new Date().toISOString().split("T")[0];
    const defaultDeadline = new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0];

    const [subject, setSubject] = useState("");
    const [topics, setTopics] = useState("");
    const [dailyHours, setDailyHours] = useState("2");
    const [deadline, setDeadline] = useState(defaultDeadline);
    const [level, setLevel] = useState("Beginner");

    const [generating, setGenerating] = useState(false);
    const [saving, setSaving] = useState(false);
    const [draftPlan, setDraftPlan] = useState(null);
    const [savedPlans, setSavedPlans] = useState([]);
    const [selectedPlanId, setSelectedPlanId] = useState(null);
    const [errorMsg, setErrorMsg] = useState("");

    const fetchSavedPlans = useCallback(async () => {
        try {
            const response = await fetch(`${API_BASE_URL}/api/study-plans`, {
                headers: getAuthHeaders()
            });
            if (!response.ok) return;
            const data = await response.json();
            const list = Array.isArray(data) ? data : [];
            setSavedPlans(list);
            if (list.length > 0) {
                setSelectedPlanId((prev) => prev || list[0]._id);
            }
        } catch (err) {
            console.error("Failed to fetch study plans:", err);
        }
    }, []);

    useEffect(() => {
        fetchSavedPlans();
    }, [fetchSavedPlans]);

    const handleGenerate = async (e) => {
        e.preventDefault();
        setErrorMsg("");
        setGenerating(true);

        try {
            const response = await fetch(`${API_BASE_URL}/api/study-plans/generate`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify({
                    subject: subject.trim(),
                    topics: topics.trim(),
                    dailyHours: Number(dailyHours),
                    deadline,
                    level
                })
            });
            const data = await parseApiResponse(response);
            if (!response.ok) {
                setErrorMsg(data.error || "Failed to generate study plan");
            } else {
                setDraftPlan(data.plan);
            }
        } catch {
            setErrorMsg("Backend server is unavailable. Unable to generate study plan.");
        } finally {
            setGenerating(false);
        }
    };

    const handleSavePlan = async () => {
        if (!draftPlan || saving) return;
        setSaving(true);
        setErrorMsg("");

        try {
            const response = await fetch(`${API_BASE_URL}/api/study-plans`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify(draftPlan)
            });
            const saved = await parseApiResponse(response);
            if (!response.ok) {
                setErrorMsg(saved.error || "Failed to save study plan");
            } else {
                setSavedPlans((prev) => [saved, ...prev]);
                setSelectedPlanId(saved._id);
                setDraftPlan(null);
            }
        } catch {
            setErrorMsg("Backend server is unavailable. Failed to save study plan.");
        } finally {
            setSaving(false);
        }
    };

    const handleToggleTask = async (planId, taskId, currentCompleted) => {
        setErrorMsg("");
        try {
            const response = await fetch(`${API_BASE_URL}/api/study-plans/${planId}/tasks/${taskId}`, {
                method: "PATCH",
                headers: getAuthHeaders(),
                body: JSON.stringify({ completed: !currentCompleted })
            });
            const updated = await parseApiResponse(response);
            if (!response.ok) {
                setErrorMsg(updated.error || "Failed to update task");
                return;
            }
            setSavedPlans((prev) => prev.map((p) => (p._id === planId ? updated : p)));
        } catch {
            setErrorMsg("Backend server is unavailable. Unable to update task progress.");
        }
    };

    const handleDeletePlan = async (planId) => {
        setErrorMsg("");
        try {
            const response = await fetch(`${API_BASE_URL}/api/study-plans/${planId}`, {
                method: "DELETE",
                headers: getAuthHeaders()
            });
            if (!response.ok) {
                const data = await parseApiResponse(response);
                setErrorMsg(data.error || "Failed to delete plan");
                return;
            }
            setSavedPlans((prev) => {
                const remaining = prev.filter((p) => p._id !== planId);
                if (selectedPlanId === planId) {
                    setSelectedPlanId(remaining[0]?._id || null);
                }
                return remaining;
            });
        } catch {
            setErrorMsg("Backend server is unavailable. Unable to delete study plan.");
        }
    };

    const computeProgress = (plan) => {
        if (!plan?.days) return { completed: 0, total: 0, percent: 0 };
        let completed = 0;
        let total = 0;
        for (const day of plan.days) {
            for (const task of day.tasks || []) {
                total++;
                if (task.completed) completed++;
            }
        }
        const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
        return { completed, total, percent };
    };

    const activeSavedPlan = savedPlans.find((p) => p._id === selectedPlanId) || null;
    const activeProgress = computeProgress(activeSavedPlan);

    return (
        <div className="featureView">
            <div className="featureHeader">
                <div className="featureHeaderLeft">
                    <button className="backDashBtn" onClick={() => setActiveView("chat")}>
                        <i className="fa-solid fa-arrow-left"></i> Back to Chat
                    </button>
                    <h2><i className="fa-solid fa-calendar-check"></i> Study Plan Generator</h2>
                </div>
                <div className="featureHeaderRight">
                    <button className="navIconBtn" onClick={toggleTheme} title="Toggle Dark/Light Mode">
                        <i className={theme === "dark" ? "fa-solid fa-sun" : "fa-solid fa-moon"}></i>
                    </button>
                </div>
            </div>

            {errorMsg && (
                <div className="featureErrorBanner">
                    <span>{errorMsg}</span>
                    <i className="fa-solid fa-xmark" onClick={() => setErrorMsg("")}></i>
                </div>
            )}

            <div className="studyLayout">
                <div className="studyFormPanel">
                    <h3>Create Personalized Plan</h3>
                    <form onSubmit={handleGenerate} className="studyForm">
                        <div className="studyField">
                            <label>Subject</label>
                            <input
                                type="text"
                                placeholder="e.g., Data Structures, Organic Chemistry"
                                value={subject}
                                onChange={(e) => setSubject(e.target.value)}
                                required
                            />
                        </div>

                        <div className="studyField">
                            <label>Topics to Study</label>
                            <textarea
                                rows={3}
                                placeholder="Comma or line separated (e.g., Trees, Graphs, Dynamic Programming)"
                                value={topics}
                                onChange={(e) => setTopics(e.target.value)}
                                required
                            />
                        </div>

                        <div className="studyRow">
                            <div className="studyField">
                                <label>Daily Hours</label>
                                <input
                                    type="number"
                                    min="0.5"
                                    max="16"
                                    step="0.5"
                                    value={dailyHours}
                                    onChange={(e) => setDailyHours(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="studyField">
                                <label>Exam Deadline</label>
                                <input
                                    type="date"
                                    min={todayStr}
                                    value={deadline}
                                    onChange={(e) => setDeadline(e.target.value)}
                                    required
                                />
                            </div>
                        </div>

                        <div className="studyField">
                            <label>Current Preparation Level</label>
                            <select value={level} onChange={(e) => setLevel(e.target.value)}>
                                <option value="Beginner">Beginner</option>
                                <option value="Intermediate">Intermediate</option>
                                <option value="Advanced">Advanced</option>
                            </select>
                        </div>

                        <button type="submit" className="studyPrimaryBtn" disabled={generating}>
                            <i className={`fa-solid ${generating ? "fa-spinner fa-spin" : "fa-wand-magic-sparkles"}`}></i>
                            {generating ? "Generating Plan..." : "Generate Study Plan"}
                        </button>
                    </form>

                    <div className="savedPlansSidebar">
                        <h4>Saved Study Plans ({savedPlans.length})</h4>
                        {savedPlans.length === 0 ? (
                            <p className="studyMuted">No saved plans yet. Generate and save one to track daily progress.</p>
                        ) : (
                            <div className="savedPlanList">
                                {savedPlans.map((plan) => {
                                    const prog = computeProgress(plan);
                                    return (
                                        <div
                                            key={plan._id}
                                            className={`savedPlanChip ${selectedPlanId === plan._id && !draftPlan ? "selected" : ""}`}
                                            onClick={() => {
                                                setDraftPlan(null);
                                                setSelectedPlanId(plan._id);
                                            }}
                                        >
                                            <div className="savedPlanChipInfo">
                                                <strong>{plan.title}</strong>
                                                <span>{prog.completed}/{prog.total} tasks ({prog.percent}%)</span>
                                            </div>
                                            <button
                                                className="chipDeleteBtn"
                                                title="Delete Study Plan"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleDeletePlan(plan._id);
                                                }}
                                            >
                                                <i className="fa-solid fa-trash"></i>
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>

                <div className="studyContentPanel">
                    {draftPlan ? (
                        <div className="planDisplay">
                            <div className="planTopCard">
                                <div>
                                    <span className="planTag">Generated Preview</span>
                                    <h3>{draftPlan.title}</h3>
                                    <p className="planOverview">{draftPlan.overview}</p>
                                    <div className="planMetaChips">
                                        <span><i className="fa-solid fa-book"></i> {draftPlan.subject}</span>
                                        <span><i className="fa-solid fa-clock"></i> {draftPlan.dailyHours} hrs/day</span>
                                        <span><i className="fa-solid fa-calendar"></i> Due {draftPlan.deadline}</span>
                                        <span><i className="fa-solid fa-signal"></i> {draftPlan.level}</span>
                                    </div>
                                </div>
                                <div className="planPreviewActions">
                                    <button className="studyPrimaryBtn" onClick={handleSavePlan} disabled={saving}>
                                        <i className={`fa-solid ${saving ? "fa-spinner fa-spin" : "fa-bookmark"}`}></i>
                                        {saving ? "Saving..." : "Save Plan"}
                                    </button>
                                    <button className="studySecondaryBtn" onClick={() => setDraftPlan(null)}>
                                        Discard
                                    </button>
                                </div>
                            </div>

                            <div className="planDaysList">
                                {draftPlan.days.map((day) => (
                                    <div className="dayCard" key={day.dayNumber}>
                                        <div className="dayCardHeader">
                                            <strong>{day.dateLabel}</strong>
                                            <span>{day.focus}</span>
                                        </div>
                                        <div className="dayTasks">
                                            {day.tasks.map((task) => (
                                                <div className="taskRow preview" key={task.taskId}>
                                                    <div className="taskText">
                                                        <strong>{task.title}</strong>
                                                        {task.description && <p>{task.description}</p>}
                                                    </div>
                                                    <span className="taskDuration">{task.durationMinutes} min</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : activeSavedPlan ? (
                        <div className="planDisplay">
                            <div className="planTopCard">
                                <div style={{ flex: 1 }}>
                                    <h3>{activeSavedPlan.title}</h3>
                                    {activeSavedPlan.overview && (
                                        <p className="planOverview">{activeSavedPlan.overview}</p>
                                    )}
                                    <div className="planMetaChips">
                                        <span><i className="fa-solid fa-book"></i> {activeSavedPlan.subject}</span>
                                        <span><i className="fa-solid fa-clock"></i> {activeSavedPlan.dailyHours} hrs/day</span>
                                        <span><i className="fa-solid fa-calendar"></i> Due {activeSavedPlan.deadline}</span>
                                        <span><i className="fa-solid fa-signal"></i> {activeSavedPlan.level}</span>
                                    </div>

                                    <div className="progressBlock">
                                        <div className="progressHeader">
                                            <span>Study Progress</span>
                                            <strong>{activeProgress.completed} / {activeProgress.total} tasks ({activeProgress.percent}%)</strong>
                                        </div>
                                        <div className="progressTrack">
                                            <div
                                                className="progressFill"
                                                style={{ width: `${activeProgress.percent}%` }}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="planDaysList">
                                {activeSavedPlan.days.map((day) => (
                                    <div className="dayCard" key={day.dayNumber}>
                                        <div className="dayCardHeader">
                                            <strong>{day.dateLabel}</strong>
                                            <span>{day.focus}</span>
                                        </div>
                                        <div className="dayTasks">
                                            {day.tasks.map((task) => (
                                                <label
                                                    className={`taskRow interactive ${task.completed ? "completed" : ""}`}
                                                    key={task.taskId}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={Boolean(task.completed)}
                                                        onChange={() => handleToggleTask(activeSavedPlan._id, task.taskId, task.completed)}
                                                    />
                                                    <div className="taskText">
                                                        <strong>{task.title}</strong>
                                                        {task.description && <p>{task.description}</p>}
                                                    </div>
                                                    <span className="taskDuration">{task.durationMinutes} min</span>
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div className="featureEmptyState">
                            <i className="fa-solid fa-calendar-check"></i>
                            <h3>Build Your Daily Study Plan</h3>
                            <p>Fill out your subject, topics, daily study hours, deadline, and level to generate a personalized schedule with Gemini.</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

export default StudyPlanner;
