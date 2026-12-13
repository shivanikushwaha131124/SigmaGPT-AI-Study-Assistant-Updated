export const classifyAccuracy = (accuracy) => {
    if (accuracy >= 80) return "Strong";
    if (accuracy >= 50) return "Average";
    return "Weak";
};

export const recommendDifficulty = (accuracy) => {
    if (accuracy < 50) return "easy";
    if (accuracy < 80) return "medium";
    return "hard";
};

export const computeTopicStats = (attempts = []) => {
    const topicMap = new Map();
    const askedQuestionsMap = new Map();

    let totalQuestionsAnswered = 0;
    let totalCorrectAnswers = 0;

    // Process chronological oldest -> newest so recentResults captures latest performance cleanly
    const chronoAttempts = [...attempts].sort(
        (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
    );

    const pickDisplayLabel = (existingLabel, candidateLabel) => {
        if (!existingLabel) return candidateLabel;
        // Prefer mixed/title-case over all-lowercase
        if (existingLabel === existingLabel.toLowerCase() && candidateLabel !== candidateLabel.toLowerCase()) {
            return candidateLabel;
        }
        return existingLabel;
    };

    for (const attempt of chronoAttempts) {
        const attemptTopic = (attempt.topic || "General").trim() || "General";
        const questions = Array.isArray(attempt.questions) ? attempt.questions : [];

        if (questions.length === 0) {
            const total = Number(attempt.totalQuestions) || 0;
            const correct = Number(attempt.correctCount) || 0;
            totalQuestionsAnswered += total;
            totalCorrectAnswers += correct;

            const key = attemptTopic.toLowerCase();
            const existing = topicMap.get(key) || {
                topic: attemptTopic,
                totalQuestions: 0,
                correctAnswers: 0,
                attemptsCount: 0,
                recentResults: [],
                lastPracticedAt: attempt.createdAt
            };
            existing.topic = pickDisplayLabel(existing.topic, attemptTopic);
            existing.totalQuestions += total;
            existing.correctAnswers += correct;
            existing.attemptsCount += 1;
            if (new Date(attempt.createdAt) > new Date(existing.lastPracticedAt || 0)) {
                existing.lastPracticedAt = attempt.createdAt;
            }
            topicMap.set(key, existing);
            continue;
        }

        const topicsSeenInAttempt = new Set();

        for (const q of questions) {
            if (q.question) {
                const cleanQ = q.question.trim();
                const qKey = cleanQ.toLowerCase();
                if (!askedQuestionsMap.has(qKey)) {
                    askedQuestionsMap.set(qKey, cleanQ);
                }
            }
            const qTopic = (q.topic || attemptTopic).trim() || attemptTopic;
            const key = qTopic.toLowerCase();
            topicsSeenInAttempt.add(key);

            totalQuestionsAnswered += 1;
            if (q.isCorrect) totalCorrectAnswers += 1;

            const existing = topicMap.get(key) || {
                topic: qTopic,
                totalQuestions: 0,
                correctAnswers: 0,
                attemptsCount: 0,
                recentResults: [],
                lastPracticedAt: attempt.createdAt
            };
            existing.topic = pickDisplayLabel(existing.topic, qTopic);
            existing.totalQuestions += 1;
            if (q.isCorrect) existing.correctAnswers += 1;
            existing.recentResults.push(Boolean(q.isCorrect));
            if (existing.recentResults.length > 5) {
                existing.recentResults.shift();
            }
            if (new Date(attempt.createdAt) > new Date(existing.lastPracticedAt || 0)) {
                existing.lastPracticedAt = attempt.createdAt;
            }
            topicMap.set(key, existing);
        }

        for (const seenKey of topicsSeenInAttempt) {
            const entry = topicMap.get(seenKey);
            if (entry) entry.attemptsCount += 1;
        }
    }

    const topicBreakdown = Array.from(topicMap.values())
        .map((item) => {
            const accuracy = item.totalQuestions > 0
                ? Math.round((item.correctAnswers / item.totalQuestions) * 100)
                : 0;
            const recentCount = item.recentResults.length;
            const recentAccuracy = recentCount > 0
                ? Math.round((item.recentResults.filter(Boolean).length / recentCount) * 100)
                : accuracy;
            return {
                topic: item.topic,
                totalQuestions: item.totalQuestions,
                correctAnswers: item.correctAnswers,
                incorrectAnswers: item.totalQuestions - item.correctAnswers,
                accuracy,
                recentAccuracy,
                attemptsCount: item.attemptsCount,
                lastPracticedAt: item.lastPracticedAt,
                category: classifyAccuracy(accuracy),
                recommendedDifficulty: recommendDifficulty(recentCount >= 3 ? recentAccuracy : accuracy)
            };
        })
        .sort((a, b) => a.accuracy - b.accuracy || b.totalQuestions - a.totalQuestions);

    const overallAccuracy = totalQuestionsAnswered > 0
        ? Math.round((totalCorrectAnswers / totalQuestionsAnswered) * 100)
        : 0;

    return {
        totalQuizzes: attempts.length,
        totalQuestionsAnswered,
        totalCorrectAnswers,
        overallAccuracy,
        topicBreakdown,
        weakTopics: topicBreakdown.filter((t) => t.category === "Weak"),
        averageTopics: topicBreakdown.filter((t) => t.category === "Average"),
        strongTopics: topicBreakdown.filter((t) => t.category === "Strong"),
        askedQuestions: Array.from(askedQuestionsMap.values()).slice(-35)
    };
};

export const computeDashboardMetrics = ({
    attempts = [],
    flashcards = [],
    studyPlans = [],
    topicNotes = [],
    savedAnswers = [],
    interviews = [],
    codeReviews = []
}) => {
    const quizStats = computeTopicStats(attempts);
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    // Chronological trend of up to last 12 quiz attempts
    const sortedChrono = [...attempts].sort(
        (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
    );
    const accuracyTrend = sortedChrono.slice(-12).map((a, idx) => ({
        attemptNumber: idx + 1,
        topic: a.topic || "General",
        accuracy: Number(a.accuracy) || 0,
        difficulty: a.difficulty || "medium",
        isAdaptive: Boolean(a.isAdaptive),
        date: a.createdAt
    }));

    const recentAttempts = [...attempts]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 8)
        .map((a) => ({
            _id: a._id,
            topic: a.topic || "General",
            difficulty: a.difficulty || "medium",
            isAdaptive: Boolean(a.isAdaptive),
            totalQuestions: a.totalQuestions,
            correctCount: a.correctCount,
            accuracy: a.accuracy,
            createdAt: a.createdAt,
            questions: a.questions || []
        }));

    // Flashcard metrics
    let dueFlashcardsCount = 0;
    let reviewedTodayCount = 0;
    let totalReviews = 0;
    const recentRevisions = [];

    for (const card of flashcards) {
        if (!card.nextReviewAt || new Date(card.nextReviewAt) <= now) {
            dueFlashcardsCount += 1;
        }
        if (card.lastReviewedAt && new Date(card.lastReviewedAt) >= startOfToday) {
            reviewedTodayCount += 1;
        }
        const history = Array.isArray(card.revisionHistory) ? card.revisionHistory : [];
        totalReviews += history.length;
        for (const rev of history) {
            recentRevisions.push({
                cardId: card._id,
                topic: card.topic || "General",
                question: card.question,
                rating: rev.rating,
                intervalDays: rev.intervalDays,
                reviewedAt: rev.reviewedAt
            });
        }
    }

    recentRevisions.sort((a, b) => new Date(b.reviewedAt) - new Date(a.reviewedAt));

    // Study plan metrics
    let totalStudyTasks = 0;
    let completedStudyTasks = 0;
    const studyProgress = studyPlans.map((plan) => {
        let planTotal = 0;
        let planCompleted = 0;
        for (const day of plan.days || []) {
            for (const task of day.tasks || []) {
                planTotal += 1;
                if (task.completed) planCompleted += 1;
            }
        }
        totalStudyTasks += planTotal;
        completedStudyTasks += planCompleted;
        return {
            _id: plan._id,
            title: plan.title,
            subject: plan.subject,
            deadline: plan.deadline,
            totalTasks: planTotal,
            completedTasks: planCompleted,
            completionRate: planTotal > 0 ? Math.round((planCompleted / planTotal) * 100) : 0
        };
    });

    const studyCompletionRate = totalStudyTasks > 0
        ? Math.round((completedStudyTasks / totalStudyTasks) * 100)
        : 0;

    // Phase 3 Interview Practice & Static Code Review metrics (100% real user records)
    const completedInterviewsList = interviews.filter((iv) => iv.status === "completed");
    const avgInterviewScore = completedInterviewsList.length > 0
        ? Math.round(
            completedInterviewsList.reduce((sum, iv) => sum + (Number(iv.report?.overallScore) || 0), 0) /
            completedInterviewsList.length
        )
        : 0;

    const recentInterviews = [...interviews]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 5)
        .map((iv) => ({
            _id: iv._id,
            subject: iv.subject,
            difficulty: iv.difficulty,
            status: iv.status,
            overallScore: iv.report?.overallScore ?? null,
            createdAt: iv.createdAt
        }));

    const recentCodeReviews = [...codeReviews]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 5)
        .map((cr) => ({
            _id: cr._id,
            title: cr.title,
            language: cr.language,
            bugsCount: Array.isArray(cr.bugs) ? cr.bugs.length : 0,
            createdAt: cr.createdAt
        }));

    return {
        summary: {
            overallAccuracy: quizStats.overallAccuracy,
            totalQuizzes: quizStats.totalQuizzes,
            totalQuestionsAnswered: quizStats.totalQuestionsAnswered,
            weakTopicCount: quizStats.weakTopics.length,
            averageTopicCount: quizStats.averageTopics.length,
            strongTopicCount: quizStats.strongTopics.length,
            totalFlashcards: flashcards.length,
            dueFlashcardsCount,
            reviewedTodayCount,
            totalStudyPlans: studyPlans.length,
            totalStudyTasks,
            completedStudyTasks,
            studyCompletionRate,
            savedNotesCount: topicNotes.length,
            savedAnswersCount: savedAnswers.length,
            totalInterviews: interviews.length,
            completedInterviews: completedInterviewsList.length,
            avgInterviewScore,
            totalCodeReviews: codeReviews.length
        },
        topicBreakdown: quizStats.topicBreakdown,
        weakTopics: quizStats.weakTopics,
        averageTopics: quizStats.averageTopics,
        strongTopics: quizStats.strongTopics,
        accuracyTrend,
        recentAttempts,
        studyProgress,
        recentInterviews,
        recentCodeReviews,
        flashcardStats: {
            total: flashcards.length,
            dueToday: dueFlashcardsCount,
            reviewedToday: reviewedTodayCount,
            totalReviews,
            recentRevisions: recentRevisions.slice(0, 10)
        }
    };
};

export const computeContinueLearning = ({
    attempts = [],
    flashcards = [],
    studyPlans = [],
    topicNotes = [],
    threads = [],
    interviews = []
}) => {
    const quizStats = computeTopicStats(attempts);
    const now = new Date();

    // 1. Previously studied topics derived strictly from real user history
    const studiedMap = new Map();
    const recordStudied = (topic, source, dateVal, detail = "") => {
        const clean = String(topic || "").trim();
        if (!clean) return;
        const key = clean.toLowerCase();
        const ts = dateVal ? new Date(dateVal).getTime() : 0;
        const existing = studiedMap.get(key);
        if (!existing || ts > new Date(existing.lastStudiedAt || 0).getTime()) {
            studiedMap.set(key, {
                topic: clean,
                source,
                detail,
                lastStudiedAt: dateVal || new Date()
            });
        }
    };

    for (const tb of quizStats.topicBreakdown) {
        recordStudied(tb.topic, "Quiz", tb.lastPracticedAt, `${tb.accuracy}% accuracy (${tb.totalQuestions} Qs)`);
    }
    for (const note of topicNotes) {
        for (const t of note.topics || []) {
            recordStudied(t.topicTitle, "Topic Notes", note.createdAt, note.title);
        }
    }
    for (const plan of studyPlans) {
        recordStudied(plan.subject, "Study Plan", plan.updatedAt || plan.createdAt, plan.title);
    }
    for (const iv of interviews) {
        recordStudied(iv.subject, "Interview Practice", iv.completedAt || iv.createdAt, `${iv.difficulty} (${iv.status})`);
    }
    for (const th of threads) {
        if (th.pdfName) {
            recordStudied(th.pdfName, "Uploaded PDF", th.updatedAt || th.createdAt, th.title);
        }
    }

    const previouslyStudiedTopics = Array.from(studiedMap.values())
        .sort((a, b) => new Date(b.lastStudiedAt) - new Date(a.lastStudiedAt))
        .slice(0, 12);

    // 2. Pending revisions (due flashcards + incomplete study plan tasks)
    const dueFlashcards = flashcards
        .filter((c) => !c.nextReviewAt || new Date(c.nextReviewAt) <= now)
        .map((c) => ({
            _id: c._id,
            topic: c.topic || "General",
            question: c.question,
            difficulty: c.difficulty,
            nextReviewAt: c.nextReviewAt
        }));

    const pendingStudyTasks = [];
    for (const plan of studyPlans) {
        for (const day of plan.days || []) {
            for (const task of day.tasks || []) {
                if (!task.completed) {
                    pendingStudyTasks.push({
                        planId: plan._id,
                        planTitle: plan.title,
                        subject: plan.subject,
                        dayLabel: day.dateLabel,
                        taskId: task.taskId,
                        title: task.title,
                        topic: task.topic || plan.subject,
                        durationMinutes: task.durationMinutes || 45
                    });
                }
            }
        }
    }

    // 3. Suggested next topics strictly from real user artifacts (no fake recommendations)
    const quizzedTopicKeys = new Set(quizStats.topicBreakdown.map((t) => t.topic.toLowerCase()));
    const suggestionsMap = new Map();
    const addSuggestion = (topic, reason, targetView, focusTopic = "") => {
        const clean = String(topic || "").trim();
        if (!clean) return;
        const key = clean.toLowerCase();
        if (!suggestionsMap.has(key)) {
            suggestionsMap.set(key, { topic: clean, reason, targetView, focusTopic: focusTopic || clean });
        }
    };

    for (const w of quizStats.weakTopics) {
        addSuggestion(
            w.topic,
            `Quiz accuracy is ${w.accuracy}% — reinforce fundamentals with an adaptive ${w.recommendedDifficulty} quiz`,
            "adaptive_quiz",
            w.topic
        );
    }

    for (const task of pendingStudyTasks.slice(0, 5)) {
        addSuggestion(
            task.topic,
            `Upcoming task in "${task.planTitle}": ${task.title}`,
            "study",
            task.topic
        );
    }

    for (const note of topicNotes) {
        for (const t of note.topics || []) {
            if (!quizzedTopicKeys.has((t.topicTitle || "").toLowerCase())) {
                addSuggestion(
                    t.topicTitle,
                    `Saved in Topic Notes ("${note.title}") — not quizzed yet`,
                    "quiz",
                    t.topicTitle
                );
            }
        }
    }

    for (const iv of interviews) {
        if (iv.status === "completed" && Array.isArray(iv.report?.weakAreas)) {
            for (const area of iv.report.weakAreas.slice(0, 2)) {
                addSuggestion(
                    area,
                    `Flagged as an improvement area in your ${iv.subject} interview`,
                    "interview",
                    iv.subject
                );
            }
        }
    }

    const suggestedNextTopics = Array.from(suggestionsMap.values()).slice(0, 8);

    // 4. Recommended practice activities strictly grounded in real user state
    const recommendedPracticeActivities = [];

    if (dueFlashcards.length > 0) {
        recommendedPracticeActivities.push({
            id: "review-flashcards",
            title: `Review ${dueFlashcards.length} Due Flashcard${dueFlashcards.length === 1 ? "" : "s"}`,
            description: `Topics queued: ${Array.from(new Set(dueFlashcards.map((d) => d.topic))).slice(0, 3).join(", ")}`,
            actionLabel: "Start Revision Queue",
            targetView: "flashcards"
        });
    }

    if (quizStats.weakTopics.length > 0) {
        const weakest = quizStats.weakTopics[0];
        recommendedPracticeActivities.push({
            id: "adaptive-weak-quiz",
            title: `Practice Weak Topic: ${weakest.topic}`,
            description: `Current accuracy: ${weakest.accuracy}%. Start a targeted ${weakest.recommendedDifficulty} adaptive quiz.`,
            actionLabel: "Start Adaptive Quiz",
            targetView: "adaptive_quiz",
            focusTopic: weakest.topic
        });
    }

    if (pendingStudyTasks.length > 0) {
        recommendedPracticeActivities.push({
            id: "continue-study-plan",
            title: `Complete ${pendingStudyTasks.length} Pending Study Task${pendingStudyTasks.length === 1 ? "" : "s"}`,
            description: `Next up: ${pendingStudyTasks[0].title} (${pendingStudyTasks[0].planTitle})`,
            actionLabel: "Open Study Planner",
            targetView: "study"
        });
    }

    const unquizzedNote = topicNotes.find((n) =>
        (n.topics || []).some((t) => !quizzedTopicKeys.has((t.topicTitle || "").toLowerCase()))
    );
    if (unquizzedNote) {
        const targetTopic = unquizzedNote.topics.find((t) => !quizzedTopicKeys.has((t.topicTitle || "").toLowerCase()))?.topicTitle;
        recommendedPracticeActivities.push({
            id: "quiz-from-notes",
            title: `Test Yourself on "${targetTopic || unquizzedNote.title}"`,
            description: "Turn your saved topic notes into a quick diagnostic quiz.",
            actionLabel: "Take Topic Quiz",
            targetView: "quiz",
            focusTopic: targetTopic || unquizzedNote.subject || unquizzedNote.title
        });
    }

    const inProgressInterview = interviews.find((iv) => iv.status === "in_progress");
    if (inProgressInterview) {
        recommendedPracticeActivities.push({
            id: "resume-interview",
            title: `Resume ${inProgressInterview.subject} Interview`,
            description: `${inProgressInterview.turns?.length || 0}/${inProgressInterview.totalQuestions} questions started (${inProgressInterview.difficulty}).`,
            actionLabel: "Continue Interview",
            targetView: "interview"
        });
    }

    return {
        hasHistory:
            previouslyStudiedTopics.length > 0 ||
            dueFlashcards.length > 0 ||
            pendingStudyTasks.length > 0 ||
            attempts.length > 0,
        previouslyStudiedTopics,
        pendingRevisions: {
            dueFlashcardsCount: dueFlashcards.length,
            dueFlashcards: dueFlashcards.slice(0, 12),
            pendingStudyTasksCount: pendingStudyTasks.length,
            pendingStudyTasks: pendingStudyTasks.slice(0, 12)
        },
        weakTopics: quizStats.weakTopics,
        averageTopics: quizStats.averageTopics,
        suggestedNextTopics,
        recommendedPracticeActivities
    };
};

