import crypto from "crypto";

// In-memory fallback store used when MongoDB is not configured or offline
const users = new Map(); // id -> user
const threads = new Map(); // threadId -> thread
const savedAnswers = new Map(); // id -> savedAnswer
const studyPlans = new Map(); // id -> studyPlan
const favoriteMotivations = new Map(); // id -> favoriteMotivation
const topicNotes = new Map(); // id -> topicNote
const quizAttempts = new Map(); // id -> quizAttempt
const flashcards = new Map(); // id -> flashcard
const interviewSessions = new Map(); // id -> interviewSession
const codeReviews = new Map(); // id -> codeReview

export const memoryUsers = {
    findOneByEmail(email) {
        const normalized = email.toLowerCase().trim();
        for (const user of users.values()) {
            if (user.email === normalized) return user;
        }
        return null;
    },

    findById(id) {
        return users.get(String(id)) || null;
    },

    create({ name, email, password }) {
        const _id = crypto.randomUUID();
        const user = {
            _id,
            name: name.trim(),
            email: email.toLowerCase().trim(),
            password,
            createdAt: new Date()
        };
        users.set(_id, user);
        return user;
    }
};

export const memoryThreads = {
    findByUser(userId) {
        const uid = String(userId);
        return Array.from(threads.values())
            .filter((t) => String(t.userId) === uid)
            .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
            .map(({ threadId, title, persona, isImportant, pdfName, imageContext, createdAt, updatedAt }) => ({
                threadId,
                title,
                persona: persona || "default",
                isImportant: Boolean(isImportant),
                pdfName: pdfName || "",
                imageName: imageContext?.name || "",
                createdAt,
                updatedAt
            }));
    },

    findFullByUser(userId) {
        const uid = String(userId);
        return Array.from(threads.values())
            .filter((t) => String(t.userId) === uid)
            .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    },

    findOne(threadId, userId) {
        const thread = threads.get(threadId);
        if (!thread || String(thread.userId) !== String(userId)) return null;
        return thread;
    },

    create({
        userId,
        threadId,
        title = "New Chat",
        persona = "default",
        isImportant = false,
        pdfName = "",
        pdfContext = "",
        pdfPages = [],
        imageContext = null,
        messages = []
    }) {
        const now = new Date();
        const thread = {
            userId: String(userId),
            threadId,
            title,
            persona,
            isImportant: Boolean(isImportant),
            pdfName,
            pdfContext,
            pdfPages: Array.isArray(pdfPages) ? pdfPages : [],
            imageContext,
            messages: [...messages],
            createdAt: now,
            updatedAt: now
        };
        threads.set(threadId, thread);
        return thread;
    },

    updateTitle(threadId, userId, title) {
        const thread = this.findOne(threadId, userId);
        if (!thread) return null;
        thread.title = title.trim();
        thread.updatedAt = new Date();
        return thread;
    },

    updateImportant(threadId, userId, isImportant) {
        const thread = this.findOne(threadId, userId);
        if (!thread) return null;
        thread.isImportant = Boolean(isImportant);
        thread.updatedAt = new Date();
        return thread;
    },

    deleteOne(threadId, userId) {
        const thread = this.findOne(threadId, userId);
        if (!thread) return null;
        threads.delete(threadId);
        return thread;
    }
};

export const memorySavedAnswers = {
    findByUser(userId) {
        const uid = String(userId);
        return Array.from(savedAnswers.values())
            .filter((item) => String(item.userId) === uid)
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    },

    create({ userId, threadId = "", title, question = "", content, mode = "beginner" }) {
        const _id = crypto.randomUUID();
        const item = {
            _id,
            userId: String(userId),
            threadId,
            title,
            question,
            content,
            mode,
            createdAt: new Date()
        };
        savedAnswers.set(_id, item);
        return item;
    },

    deleteOne(id, userId) {
        const item = savedAnswers.get(String(id));
        if (!item || String(item.userId) !== String(userId)) return null;
        savedAnswers.delete(String(id));
        return item;
    }
};

export const memoryStudyPlans = {
    findByUser(userId) {
        const uid = String(userId);
        return Array.from(studyPlans.values())
            .filter((p) => String(p.userId) === uid)
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    },

    create(planData) {
        const _id = crypto.randomUUID();
        const now = new Date();
        const plan = {
            _id,
            ...planData,
            userId: String(planData.userId),
            createdAt: now,
            updatedAt: now
        };
        studyPlans.set(_id, plan);
        return plan;
    },

    toggleTask(planId, taskId, userId, completed) {
        const plan = studyPlans.get(String(planId));
        if (!plan || String(plan.userId) !== String(userId)) return null;

        let found = false;
        for (const day of plan.days) {
            for (const task of day.tasks) {
                if (task.taskId === taskId) {
                    task.completed = typeof completed === "boolean" ? completed : !task.completed;
                    found = true;
                    break;
                }
            }
            if (found) break;
        }
        if (!found) return null;
        plan.updatedAt = new Date();
        return plan;
    },

    deleteOne(planId, userId) {
        const plan = studyPlans.get(String(planId));
        if (!plan || String(plan.userId) !== String(userId)) return null;
        studyPlans.delete(String(planId));
        return plan;
    }
};

export const memoryFavoriteMotivations = {
    findByUser(userId) {
        const uid = String(userId);
        return Array.from(favoriteMotivations.values())
            .filter((item) => String(item.userId) === uid)
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    },

    create(data) {
        const _id = crypto.randomUUID();
        const item = {
            _id,
            ...data,
            userId: String(data.userId),
            createdAt: new Date()
        };
        favoriteMotivations.set(_id, item);
        return item;
    },

    deleteOne(id, userId) {
        const item = favoriteMotivations.get(String(id));
        if (!item || String(item.userId) !== String(userId)) return null;
        favoriteMotivations.delete(String(id));
        return item;
    }
};

export const memoryTopicNotes = {
    findByUser(userId) {
        const uid = String(userId);
        return Array.from(topicNotes.values())
            .filter((item) => String(item.userId) === uid)
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    },

    findOne(id, userId) {
        const item = topicNotes.get(String(id));
        if (!item || String(item.userId) !== String(userId)) return null;
        return item;
    },

    create(data) {
        const _id = crypto.randomUUID();
        const item = {
            _id,
            ...data,
            userId: String(data.userId),
            createdAt: new Date()
        };
        topicNotes.set(_id, item);
        return item;
    },

    deleteOne(id, userId) {
        const item = topicNotes.get(String(id));
        if (!item || String(item.userId) !== String(userId)) return null;
        topicNotes.delete(String(id));
        return item;
    }
};

export const memoryQuizAttempts = {
    findByUser(userId) {
        const uid = String(userId);
        return Array.from(quizAttempts.values())
            .filter((item) => String(item.userId) === uid)
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    },

    create(data) {
        const _id = crypto.randomUUID();
        const item = {
            _id,
            ...data,
            userId: String(data.userId),
            createdAt: new Date()
        };
        quizAttempts.set(_id, item);
        return item;
    }
};

export const memoryFlashcards = {
    findByUser(userId, { dueOnly = false } = {}) {
        const uid = String(userId);
        const now = new Date();
        return Array.from(flashcards.values())
            .filter((item) => {
                if (String(item.userId) !== uid) return false;
                if (dueOnly) {
                    return new Date(item.nextReviewAt) <= now;
                }
                return true;
            })
            .sort((a, b) => new Date(a.nextReviewAt) - new Date(b.nextReviewAt));
    },

    findOne(id, userId) {
        const item = flashcards.get(String(id));
        if (!item || String(item.userId) !== String(userId)) return null;
        return item;
    },

    createMany(items) {
        const created = [];
        for (const data of items) {
            const _id = crypto.randomUUID();
            const item = {
                _id,
                easeFactor: 2.5,
                intervalDays: 0,
                repetitions: 0,
                nextReviewAt: new Date(),
                lastReviewedAt: null,
                revisionHistory: [],
                ...data,
                userId: String(data.userId),
                createdAt: new Date()
            };
            flashcards.set(_id, item);
            created.push(item);
        }
        return created;
    },

    updateReview(id, userId, updates) {
        const item = flashcards.get(String(id));
        if (!item || String(item.userId) !== String(userId)) return null;
        Object.assign(item, updates);
        return item;
    },

    deleteOne(id, userId) {
        const item = flashcards.get(String(id));
        if (!item || String(item.userId) !== String(userId)) return null;
        flashcards.delete(String(id));
        return item;
    }
};

export const memoryInterviewSessions = {
    findByUser(userId) {
        const uid = String(userId);
        return Array.from(interviewSessions.values())
            .filter((s) => String(s.userId) === uid)
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    },

    findOne(id, userId) {
        const session = interviewSessions.get(String(id));
        if (!session || String(session.userId) !== String(userId)) return null;
        return session;
    },

    create(data) {
        const _id = crypto.randomUUID();
        const session = {
            _id,
            ...data,
            userId: String(data.userId),
            createdAt: new Date()
        };
        interviewSessions.set(_id, session);
        return session;
    },

    deleteOne(id, userId) {
        const session = interviewSessions.get(String(id));
        if (!session || String(session.userId) !== String(userId)) return null;
        interviewSessions.delete(String(id));
        return session;
    }
};

export const memoryCodeReviews = {
    findByUser(userId) {
        const uid = String(userId);
        return Array.from(codeReviews.values())
            .filter((r) => String(r.userId) === uid)
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    },

    findOne(id, userId) {
        const item = codeReviews.get(String(id));
        if (!item || String(item.userId) !== String(userId)) return null;
        return item;
    },

    create(data) {
        const _id = crypto.randomUUID();
        const item = {
            _id,
            ...data,
            userId: String(data.userId),
            createdAt: new Date()
        };
        codeReviews.set(_id, item);
        return item;
    },

    deleteOne(id, userId) {
        const item = codeReviews.get(String(id));
        if (!item || String(item.userId) !== String(userId)) return null;
        codeReviews.delete(String(id));
        return item;
    }
};

