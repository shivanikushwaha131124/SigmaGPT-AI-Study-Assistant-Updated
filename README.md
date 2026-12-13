# SigmaGPT — Personalized AI Learning System (MERN + Google Gemini)

SigmaGPT is a full-stack **Personalized AI Learning Assistant** built with the **MERN stack (MongoDB, Express 5, React 19, Node.js)** and **Google Gemini (`@google/genai`)**. It goes beyond a generic chatbot by combining multi-turn tutoring (Beginner, Technical, and Socratic Tutor modes), selectable AI personas, page-cited PDF Q&A, multimodal image analysis, server-graded standard & adaptive quizzes, topic-wise weak-area detection, SM-2 spaced-repetition flashcards, topic-wise notes with exam-oriented questions, AI mock interviews, static AI code reviews, a study planner, a motivation corner, a centralized Personal Study Library, and a real-time Learning Analytics Dashboard.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Problem Statement & Solution](#2-problem-statement--solution)
3. [Complete Implemented Feature Set](#3-complete-implemented-feature-set)
4. [System Architecture](#4-system-architecture)
5. [Technology Stack & Dependencies](#5-technology-stack--dependencies)
6. [Honest AI & LLM Architecture](#6-honest-ai--llm-architecture)
7. [Complete Folder Structure](#7-complete-folder-structure)
8. [MongoDB Data Models & Schemas](#8-mongodb-data-models--schemas)
9. [REST API Reference](#9-rest-api-reference)
10. [Authentication & User Data Isolation](#10-authentication--user-data-isolation)
11. [PDF & Multimodal Image Pipelines](#11-pdf--multimodal-image-pipelines)
12. [Socratic Tutor Mode & AI Personas](#12-socratic-tutor-mode--ai-personas)
13. [Quiz Sealing, Weak-Topic Detection & Adaptive Quizzes](#13-quiz-sealing-weak-topic-detection--adaptive-quizzes)
14. [Smart Flashcards & SM-2 Spaced Repetition](#14-smart-flashcards--sm-2-spaced-repetition)
15. [Learning Analytics & Continue Learning](#15-learning-analytics--continue-learning)
16. [Interview Practice & Static Code Review](#16-interview-practice--static-code-review)
17. [Study Planner, Motivation Corner & Voice Assistant](#17-study-planner-motivation-corner--voice-assistant)
18. [Environment Variables](#18-environment-variables)
19. [Local Setup & Running](#19-local-setup--running)
20. [Build, Lint & Verification Commands](#20-build-lint--verification-commands)
21. [GitHub & Vercel Dual-Project Deployment](#21-github--vercel-dual-project-deployment)
22. [Error Handling & Resilience](#22-error-handling--resilience)
23. [Security Controls Implemented](#23-security-controls-implemented)
24. [Known Limitations & Architectural Trade-Offs](#24-known-limitations--architectural-trade-offs)
25. [Future Roadmap](#25-future-roadmap)

---

## 1. Project Overview

SigmaGPT is designed as an end-to-end study companion for computer science and college/exam learners. Every user account has isolated conversations, uploaded study materials, quiz records, flashcards, notes, study plans, mock interviews, and code reviews stored in MongoDB Atlas (with a local dev-only in-memory store when `MONGODB_URI` is omitted outside production).

**Live Deployment Topology (Dual Vercel Projects):**
- **Frontend SPA (Vite + React)**: `https://sigma-gpt-ai-study-assistant-puoc.vercel.app`
- **Backend REST API (Express 5 Serverless)**: `https://sigma-gpt-ai-study-assistant-p6or.vercel.app`

---

## 2. Problem Statement & Solution

| Student Pain Point | SigmaGPT Solution |
| :--- | :--- |
| Generic AI chats give the full answer immediately, hurting active learning | **Socratic Tutor Mode** gives hints and 1–2 guiding questions first, with explicit **Give Next Hint** and **Reveal Complete Solution** controls |
| Scattered PDFs, notes, flashcards, and chats with no progress tracking | **My Personal Study Library** + **Learning Analytics Dashboard** backed by real MongoDB records |
| Repeatedly studying already-known concepts instead of weak areas | **Topic-Wise Weakness Detection** (`<50%` Weak, `50–79%` Average, `≥80%` Strong) driving **Adaptive Quizzes** and **Continue Learning** |
| Passive reading instead of spaced recall | **Smart Flashcards** with SM-2 ease-factor scheduling (`Hard` / `Medium` / `Easy`) and daily due queue |
| Client-side quiz grading is easily spoofed | **AES-256-GCM Sealed Quiz Payloads** (`quizToken`) stripped of answers before delivery and graded strictly server-side |

---

## 3. Complete Implemented Feature Set

### Phase 1 — Core Chat, Auth, Bookmarks, Study Planner & Wellness
1. **JWT Signup / Login & Session Validation** (`AuthPage`, `Backend/routes/auth.js`)
2. **Multi-Turn AI Chat** (`ChatWindow`, `Chat`, `Backend/routes/chat.js`) with **Beginner** and **Technical** modes, conversation search, thread rename, thread delete, and Markdown `.md` export
3. **One-Click Follow-Up Explain Actions** (`Explain Simply`, `Explain in Hindi`, `Give Real-Life Example`, `Explain in Detail`, `Generate Practice Questions`)
4. **Page-Aware PDF Upload & Chat Q&A** (`Backend/utils/pdfParser.js`, up to 10 MB)
5. **Save Important Answers** (`SavedAnswersView`, `Backend/routes/savedAnswers.js`)
6. **Daily Study Plan Generator & Task Checklist** (`StudyPlanner`, `Backend/routes/studyPlan.js`)
7. **Motivation Corner ❤️** (`MotivationCorner`, `Backend/routes/motivation.js`) with 7 mood cards, empathetic stories, affirmations, 5–15 min practical actions, YouTube/Spotify search links, and Favorites saving

### Phase 2 — Personalized & Adaptive Learning
8. **Topic-Wise Notes & Exam-Oriented Questions** (`TopicNotesView`, `Backend/routes/notes.js`) — extracts topics/subtopics, simple explanations, definitions, formulas, short-answer/long-answer/MCQ practice questions, and verified `[PAGE N]` PDF references (strictly validated against extracted page numbers; includes a non-guarantee disclaimer)
9. **Multimodal Image Upload & Q&A** (`ChatWindow`, `Backend/routes/chat.js`) — validates MIME + magic bytes for PNG, JPEG, WEBP, GIF (max 5 MB) with actions: **Analyze / Solve**, **Extract Text**, **Explain Diagram**, **Make Notes**, and multimodal follow-up chat
10. **Server-Graded Quiz Tracking & Weak-Topic Detection** (`QuizModal`, `Backend/routes/quiz.js`, `Backend/utils/analytics.js`)
11. **Adaptive Quizzes** targeting weak topics, enriched with matching saved `TopicNote` context and recent wrong answers, avoiding previously asked questions
12. **Smart Flashcards with SM-2 Spaced Repetition** (`FlashcardsView`, `Backend/routes/flashcards.js`) — generate from PDFs, saved notes, weak topics, or chats, or add manually; daily revision queue (`?due=true`) and same-session `"Hard"` retry loop (up to 2 retries)
13. **Learning Analytics Dashboard** (`LearningDashboard`, `Backend/routes/analytics.js`) — SVG quiz accuracy trend chart, topic mastery cards (with overall + recent accuracy), study task progress, flashcard review counts, mock interview & code review summaries, and expandable attempt breakdowns

### Phase 3 — Socratic Tutoring, Interview Prep, Code Review, Personas, Voice & Library
14. **Socratic Tutor Mode** (`ChatWindow`, `Chat`, `Backend/utils/gemini.js`) — hints & guiding questions, plus **Give Next Hint** and **Reveal Complete Solution** action buttons
15. **AI Interview Practice Mode** (`InterviewPractice`, `Backend/routes/interview.js`) — supports **Java**, **Python**, **Data Structures and Algorithms**, **DBMS**, **Operating Systems**, **Computer Networks**, and **Software Engineering** across **Easy / Medium / Hard**; evaluates each answer for Correctness (`0–10`) & Clarity (`0–10`), identifies missing concepts, provides a model answer, and produces a final performance report
16. **Static AI Code Reviewer** (`CodeReviewer`, `Backend/routes/codeReview.js`) — paste code or upload plain-text source files (up to 200 KB) for static explanation, bug detection, improvements, Big-O time/space complexity, and refactored cleaner code (explicitly labeled as static analysis with **no runtime execution**)
17. **Personalized AI Personas** (`SigmaGPT Tutor`, `Java Mentor`, `DSA Interviewer`, `Exam Preparation Coach`, `System Design Mentor`, `Code Reviewer`), persisted per thread
18. **Voice Input & Output** (`Frontend/src/utils/speech.js`) — Web Speech API (`SpeechRecognition` & `speechSynthesis`) in Chat and Interview Practice, stripping Markdown before playback and displaying browser-compatibility fallbacks
19. **My Personal Study Library** (`StudyLibrary`, `Backend/routes/library.js`) — central tabbed hub aggregating Uploaded PDFs, Topic Notes, Saved Answers, Flashcards, Study Plans, and Starred (`isImportant`) Conversations
20. **Continue Learning Hub** (`ContinueLearning`, `Backend/routes/analytics.js`) — built strictly from real user history (no hardcoded/mock data)

---

## 4. System Architecture

```
+-------------------------------------------------------------------+
|                   React 19 + Vite 7 Frontend SPA                  |
|  AuthPage | Sidebar | ChatWindow | TopicNotes | QuizModal         |
|  Flashcards | LearningDashboard | ContinueLearning | StudyLibrary |
|  InterviewPractice | CodeReviewer | StudyPlanner | Motivation     |
+---------------------------------+---------------------------------+
                                  |
             HTTPS JSON / Multipart FormData
             Authorization: Bearer <7d JWT>
                                  |
                                  v
+-------------------------------------------------------------------+
|         Express 5 REST API (Node.js / Vercel Serverless)          |
|  CORS Allowlist + 2MB JSON Limit + JWT protect() + Rate Limiter   |
+----+-------------+--------------+---------------+-----------------+
     |             |              |               |
     v             v              v               v
[Auth & Library] [PDF/Image]  [Analytics &]   [Google Gemini SDK]
 /api/auth        pdf-parse    SM-2 Engine     @google/genai
 /api/library     magic-bytes  quiz.js seal    models.generateContent
                  validation   analytics.js    multi-model 503 retry
     |                                            |
     +--------------------+-----------------------+
                          v
+-------------------------------------------------------------------+
|           MongoDB Atlas (Mongoose 9, 11 Collections)              |
|  User | Thread | TopicNote | QuizAttempt | Flashcard | StudyPlan  |
|  SavedAnswer | FavoriteMotivation | InterviewSession | CodeReview |
|  AuthRateLimit (TTL rate buckets)                                 |
|  (Local Dev Fallback only when non-prod & MONGODB_URI omitted)    |
+-------------------------------------------------------------------+
```

---

## 5. Technology Stack & Dependencies

### Root Workspace (`package.json`)
- Node ESM workspace (`"workspaces": ["Backend", "Frontend"]`)
- `@google/genai` (`^3.9.0`)

### Backend (`Backend/package.json`)
| Package | Version | Purpose |
| :--- | :--- | :--- |
| `express` | `^5.1.0` | HTTP server & REST routing |
| `mongoose` | `^9.13.4` | MongoDB ODM & schemas (`mongodb` `7.9.1`, `bufferCommands: false`) |
| `@google/genai` | `^3.9.0` | Official Google Gemini SDK |
| `jsonwebtoken` | `^9.0.3` | 7-day JWT issuance & verification |
| `bcryptjs` | `^3.0.3` | Password hashing (`genSalt(10)`) |
| `multer` | `^2.5.0` | Memory-storage multipart uploads (PDF, Image, Code) |
| `pdf-parse` | `^1.1.1` | Per-page PDF text extraction |
| `cors` | `^2.8.5` | Strict origin CORS middleware |
| `dotenv` | `^16.5.0` | Environment variable loading |

### Frontend (`Frontend/package.json`)
| Package | Version | Purpose |
| :--- | :--- | :--- |
| `react` / `react-dom` | `^19.1.0` | UI components & Context state |
| `vite` | `^7.0.0` | Dev server (port `5173`) & static bundle build |
| `react-markdown` | `^10.1.0` | Safe Markdown rendering for AI responses |
| `rehype-highlight` + `highlight.js` | `^7.0.2` / `^11.11.1` | Syntax highlighting for code blocks |
| `react-spinners` | `^0.17.0` | Loading indicator (`ScaleLoader`) |
| `uuid` | `^11.1.0` | Client-side chat `threadId` generation |

---

## 6. Honest AI & LLM Architecture

To be completely transparent about what runs under the hood:

1. **Direct Request/Response LLM Integration (`@google/genai`)**:
   - All AI capabilities invoke `ai.models.generateContent({ model, contents, config })` inside `Backend/utils/gemini.js`.
   - Default primary model: `gemini-4-hydrogen`; automatic fallback model: `gemini-3.5-flash-lite`; optional `GEMINI_MODEL` override (ignoring retired `gemini-1.*`, `gemini-2.*`, or `gemini-pro` IDs).
   - Structured outputs use `responseMimeType: "application/json"` paired with `safeParseGeminiJson()` (which strips Markdown code fences and extracts JSON braces cleanly).
2. **NOT Autonomous AI Agents**:
   - SigmaGPT does **not** use autonomous agent loops, ReAct/tool-calling, autonomous web browsing, or multi-agent frameworks (such as LangGraph, CrewAI, or AutoGen). Features like Interview Practice and Adaptive Quizzes are **deterministic Express backend workflows** that call Gemini step-by-step and persist state in MongoDB.
3. **NOT Vector-Database RAG**:
   - Uploaded PDFs do **not** use text embeddings, cosine similarity, or a vector database (e.g., Pinecone/pgvector). Instead, `Backend/utils/pdfParser.js` extracts up to **50 pages** (`2,500` chars/page) and uses **`selectRelevantPdfContext()`** — a deterministic **keyword-scoring page selector** that ranks `[PAGE N]` blocks matching non-stopword terms from the user's message (up to `18,000` chars per request).

---

## 7. Complete Folder Structure

```
SigmaGPT/
├── .env.example                    # Safe environment variable key template
├── package.json                    # Monorepo scripts & workspace config
├── README.md                       # Complete system & deployment documentation
├── INTERVIEW_PREPARATION.md        # Placement & technical interview prep guide
├── Backend/
│   ├── package.json
│   ├── server.js                   # Express 5 entry, CORS, DB guard, API mounts, SPA fallback
│   ├── vercel.json                 # @vercel/node serverless routing
│   ├── middleware/
│   │   └── auth.js                 # JWT protect() & production JWT_SECRET guard
│   ├── models/
│   │   ├── AuthRateLimit.js        # TTL fixed-window rate-limit buckets for auth
│   │   ├── User.js
│   │   ├── Thread.js
│   │   ├── TopicNote.js
│   │   ├── QuizAttempt.js
│   │   ├── Flashcard.js
│   │   ├── StudyPlan.js
│   │   ├── SavedAnswer.js
│   │   ├── FavoriteMotivation.js
│   │   ├── InterviewSession.js
│   │   └── CodeReview.js
│   ├── routes/
│   │   ├── auth.js                 # Signup, login (rate-limited), /me
│   │   ├── chat.js                 # Threads, PDF upload, image upload, chat, explain
│   │   ├── notes.js                # Topic notes generation, PDF upload, CRUD
│   │   ├── quiz.js                 # Standard/adaptive quizzes, AES-GCM submit, history
│   │   ├── flashcards.js           # Generate, CRUD, SM-2 review scheduler
│   │   ├── analytics.js            # Dashboard metrics & Continue Learning
│   │   ├── interview.js            # Start, answer evaluation, finish report, CRUD
│   │   ├── codeReview.js           # Static code review & file validation
│   │   ├── library.js              # Aggregated Personal Study Library
│   │   ├── savedAnswers.js         # Saved AI answer bookmarks CRUD
│   │   ├── studyPlan.js            # Study plan generation, task toggle, CRUD
│   │   └── motivation.js           # Mood support generator & favorites CRUD
│   └── utils/
│       ├── gemini.js               # @google/genai client, 503/429 retry, 11 prompt builders
│       ├── pdfParser.js            # extractPdfWithPages() & selectRelevantPdfContext()
│       ├── analytics.js            # computeTopicStats(), dashboard & continue-learning logic
│       └── memoryStore.js          # Dev-only in-memory fallback Maps for all 10 models
└── Frontend/
    ├── .env.example
    ├── package.json
    ├── vite.config.js              # Dev server on 5173 with /api proxy to 3000
    ├── vercel.json                 # SPA rewrite rule
    └── src/
        ├── App.jsx                 # Root state, startup /api/auth/me check, view routing
        ├── api.js                  # API_BASE_URL resolution, auth headers, 401 handler
        ├── MyContext.jsx           # Shared React context
        ├── AuthPage.jsx / .css
        ├── Sidebar.jsx / .css
        ├── ChatWindow.jsx / .css
        ├── Chat.jsx / .css
        ├── QuizModal.jsx / .css
        ├── TopicNotesView.jsx / .css
        ├── FlashcardsView.jsx / .css
        ├── LearningDashboard.jsx / .css
        ├── ContinueLearning.jsx / .css
        ├── StudyLibrary.jsx / .css
        ├── InterviewPractice.jsx / .css
        ├── CodeReviewer.jsx / .css
        ├── SavedAnswersView.jsx / .css
        ├── StudyPlanner.jsx / .css
        ├── MotivationCorner.jsx / .css
        └── utils/
            └── speech.js           # Web Speech API wrapper + markdown stripper
```

---

## 8. MongoDB Data Models & Schemas

All 10 user-owned Mongoose collections (excluding `User` and system `AuthRateLimit`) index `userId` (`ObjectId` ref `User`) for strict per-user isolation:

| Model | File | Key Fields |
| :--- | :--- | :--- |
| **`User`** | `Backend/models/User.js` | `name`, `email` (unique, lowercase), `password` (bcrypt hash, min 6 chars before hash), `createdAt` |
| **`AuthRateLimit`** | `Backend/models/AuthRateLimit.js` | `key` (unique IP + window bucket), `count`, `expiresAt` (MongoDB TTL `expireAfterSeconds: 0`) |
| **`Thread`** | `Backend/models/Thread.js` | `userId`, `threadId` (unique), `title`, `persona`, `isImportant`, `pdfName`, `pdfContext`, `pdfPages[]` (`pageNumber`, `text`), `imageContext` (`name`, `mimeType`, `base64`, `extractedText`, `omittedLargeBinary`), `messages[]` (`role`, `content`, `imageName`, `timestamp`) |
| **`TopicNote`** | `Backend/models/TopicNote.js` | `userId`, `title`, `sourceType` (`pdf`\|`subject`), `subject`, `pdfName`, `threadId`, `disclaimer`, `topics[]` (`topicTitle`, `subtopics[]`, `simpleExplanation`, `keyDefinitions[]`, `formulasAndConcepts[]`, `pageReferences[]`, `shortAnswerQuestions[]`, `longAnswerQuestions[]`, `mcqs[]`) |
| **`QuizAttempt`** | `Backend/models/QuizAttempt.js` | `userId`, `threadId`, `topic`, `difficulty` (`easy`\|`medium`\|`hard`), `isAdaptive`, `totalQuestions`, `correctCount`, `accuracy`, `questions[]` (`question`, `topic`, `difficulty`, `options[]`, `correctAnswer`, `userAnswer`, `isCorrect`, `explanation`) |
| **`Flashcard`** | `Backend/models/Flashcard.js` | `userId`, `sourceType` (`pdf`\|`notes`\|`weak_topics`\|`chat`\|`manual`), `topic`, `question`, `answer`, `hint`, `difficulty`, `easeFactor` (default `2.5`), `intervalDays`, `repetitions`, `nextReviewAt`, `lastReviewedAt`, `revisionHistory[]` |
| **`StudyPlan`** | `Backend/models/StudyPlan.js` | `userId`, `title`, `subject`, `topics[]`, `dailyHours`, `deadline`, `level` (`Beginner`\|`Intermediate`\|`Advanced`), `overview`, `days[]` (`dayNumber`, `dateLabel`, `focus`, `tasks[]` with `taskId`, `title`, `topic`, `durationMinutes`, `description`, `completed`) |
| **`SavedAnswer`** | `Backend/models/SavedAnswer.js` | `userId`, `threadId`, `title`, `question`, `content`, `mode` (`beginner`\|`technical`\|`socratic`) |
| **`FavoriteMotivation`** | `Backend/models/FavoriteMotivation.js` | `userId`, `mood`, `moodLabel`, `supportiveMessage`, `motivationalStory`, `affirmation`, `practicalAction`, `musicRecommendations[]` |
| **`InterviewSession`** | `Backend/models/InterviewSession.js` | `userId`, `subject`, `difficulty` (`Easy`\|`Medium`\|`Hard`), `totalQuestions`, `status` (`in_progress`\|`completed`), `turns[]` (`questionNumber`, `question`, `userAnswer`, `correctnessScore`, `clarityScore`, `evaluationSummary`, `missingConcepts[]`, `improvedAnswer`, `answeredAt`), `report` (`overallScore`, `avgCorrectness`, `avgClarity`, `strengths[]`, `weakAreas[]`, `summary`) |
| **`CodeReview`** | `Backend/models/CodeReview.js` | `userId`, `title`, `language`, `code` (up to 15,000 chars persisted), `explanation`, `bugs[]`, `improvements[]`, `timeComplexity`, `spaceComplexity`, `cleanerApproach`, `staticAnalysisNotice` |

---

## 9. REST API Reference

All routes except `/api/health`, `/api/auth/signup`, and `/api/auth/login` require `Authorization: Bearer <token>`.

| Group | Method & Path | Purpose |
| :--- | :--- | :--- |
| **Health** | `GET /api/health` | Returns `{ status, service, dbConnected, geminiConfigured, jwtConfigured }` (booleans only) |
| **Auth** | `POST /api/auth/signup` | Register user (rate-limited: 25 req/15m per IP) & return 7d JWT |
| **Auth** | `POST /api/auth/login` | Verify bcrypt password (rate-limited) & return 7d JWT |
| **Auth** | `GET /api/auth/me` | Return authenticated user profile (`id`, `name`, `email`) |
| **Chat** | `GET /api/thread` | List user's threads (metadata only) |
| **Chat** | `GET /api/thread/:threadId` | Load full messages, `persona`, `isImportant`, PDF page count & image metadata |
| **Chat** | `PATCH /api/thread/:threadId` | Rename thread title |
| **Chat** | `PATCH /api/thread/:threadId/important` | Star/unstar thread for Personal Study Library |
| **Chat** | `DELETE /api/thread/:threadId` | Delete thread |
| **Chat** | `POST /api/thread/:threadId/upload-pdf` | Multipart `pdf` (max 10 MB) -> extract `[PAGE N]` pages |
| **Chat** | `POST /api/thread/:threadId/upload-image` | Multipart `image` (max 5 MB) -> MIME + magic-byte check -> Gemini multimodal |
| **Chat** | `POST /api/chat` | Send chat turn (last 12 msgs + keyword-matched PDF pages + image context + mode + persona) |
| **Chat** | `POST /api/chat/explain` | Run one-click action (`simple`, `hindi`, `example`, `detail`, `practice`, `hint`, `solution`) |
| **Notes** | `GET /api/notes` | List saved `TopicNote` packs |
| **Notes** | `POST /api/notes/generate` | Generate topic notes from `subject` or existing `threadId` PDF |
| **Notes** | `POST /api/notes/upload-pdf` | Upload PDF directly & generate topic notes with validated `pageReferences` |
| **Notes** | `POST /api/notes` / `DELETE /api/notes/:id` | Save or delete a topic notes pack |
| **Quiz** | `POST /api/quiz` | Generate standard quiz -> returns `{ quizToken, questions }` (no answers exposed) |
| **Quiz** | `POST /api/quiz/adaptive` | Generate adaptive quiz targeting weak topics + saved notes + recent mistakes |
| **Quiz** | `POST /api/quiz/submit` | Unseal AES-256-GCM `quizToken`, grade server-side, save `QuizAttempt` & return stats |
| **Quiz** | `GET /api/quiz/history` | Return all quiz attempts + computed topic breakdown |
| **Flashcards** | `GET /api/flashcards` | List flashcards (`?due=true` filters `nextReviewAt <= now`) |
| **Flashcards** | `POST /api/flashcards/generate` | Generate flashcards from `pdf`, `notes`, `weak_topics`, or `chat` |
| **Flashcards** | `POST /api/flashcards` | Save generated or manual flashcards |
| **Flashcards** | `POST /api/flashcards/:id/review` | Record `easy` / `medium` / `hard` rating & update SM-2 schedule |
| **Flashcards** | `DELETE /api/flashcards/:id` | Delete flashcard |
| **Analytics** | `GET /api/analytics/dashboard` | Real aggregated metrics (quizzes, flashcards, plans, notes, interviews, code reviews) |
| **Analytics** | `GET /api/analytics/continue-learning` | Studied topics, due flashcards, pending tasks, weak topics & action recommendations |
| **Library** | `GET /api/library` | Aggregated `Promise.all` view of PDFs, notes, saved answers, flashcards, plans & chats |
| **Interview** | `GET /api/interview`, `GET /api/interview/:id` | List or open mock interview sessions |
| **Interview** | `POST /api/interview/start` | Start interview session (`subject`, `difficulty`, `totalQuestions` 2–8) |
| **Interview** | `POST /api/interview/:id/answer` | Evaluate current answer, update scores, and generate next question or final report |
| **Interview** | `POST /api/interview/:id/finish` | Finish early after ≥1 answered turn and generate final report |
| **Interview** | `DELETE /api/interview/:id` | Delete interview session |
| **Code Review** | `GET /api/code-review` | List saved static code reviews |
| **Code Review** | `POST /api/code-review` | Review pasted `code` or uploaded `file` (max 200 KB) & persist `CodeReview` |
| **Code Review** | `DELETE /api/code-review/:id` | Delete saved code review |
| **Bookmarks** | `GET / POST / DELETE /api/saved-answers` | Manage bookmarked AI responses (`beginner`, `technical`, `socratic`) |
| **Study Plan** | `GET / POST / PATCH / DELETE /api/study-plans` | Generate AI schedule, save, toggle `/:id/tasks/:taskId`, or delete plan |
| **Motivation** | `POST /api/motivation/generate`, `GET/POST/DELETE /api/motivation/favorites` | Generate mood support + validated YouTube/Spotify URLs, save/delete favorites |

---

## 10. Authentication & User Data Isolation

- **Passwords**: Hashed using `bcryptjs` (`bcrypt.genSalt(10)`).
- **Tokens**: Signed with `JWT_SECRET` (`7d` expiration). In strict production (`VERCEL` or `NODE_ENV=production`), `JWT_SECRET` is mandatory — if missing, `getJwtSecret()` throws and auth middleware responds with HTTP `503` rather than silently using a weak secret. In local dev, an ephemeral `crypto.randomBytes(32)` fallback is generated per process.
- **Brute-Force Protection**: `authRateLimiter` limits `/api/auth/signup` and `/api/auth/login` to `25` requests per `15` minutes per IP (`HTTP 429`). When MongoDB is connected, counts are incremented atomically in the shared `AuthRateLimit` TTL collection so limits persist across serverless instances; in offline local dev, it falls back cleanly to an in-memory sliding-window map.
- **Auto-Logout & Verification**: On startup, `Frontend/src/App.jsx` calls `GET /api/auth/me` and `Frontend/src/api.js` dispatches `sigmagpt:unauthorized` on any `401` response to clear stale tokens safely.
- **User Isolation**: Every Mongoose query filters by `{ userId: req.userId }`.

---

## 11. PDF & Multimodal Image Pipelines

### PDF Processing (`Backend/utils/pdfParser.js`)
1. `multer` accepts `.pdf` up to `10 MB` in memory (`req.file.buffer`).
2. `extractPdfWithPages()` validates the `%PDF-` file header, wraps the buffer in `new Uint8Array(buffer)` (required for Node 22 compatibility), and runs `pdf-parse` with a custom `pagerender` hook that reconstructs line breaks by comparing text-item `transform[5]` Y coordinates.
3. Stores up to `MAX_STORED_PAGES = 50` pages (`2,500` chars/page) and builds `pdfContext` capped at `18,000` chars, returning `totalPages`, `extractedPagesCount`, and `wasTruncated` so the UI informs users whenever a large PDF is capped.
4. During `/chat` and `/chat/explain`, `selectRelevantPdfContext()` tokenizes the user query, removes stopwords, scores every stored `[PAGE N]` block by keyword hits, includes Page 1 if space allows, and returns the highest-scoring pages in ascending page order.
5. In `TopicNotesView`, `getGeminiTopicNotesResponse()` validates every AI-returned `pageReferences` integer against `validPageSet` (`1..maxPageNum`) so fabricated page numbers are stripped automatically.

### Image Upload & Storage Optimization (`Backend/routes/chat.js`)
1. `multer` enforces `5 MB` max and image MIME allowlist (`png`, `jpeg`, `jpg`, `webp`, `gif`).
2. `detectImageMimeFromMagicBytes()` inspects the binary header (`89 50 4E 47` PNG, `FF D8 FF` JPEG, `GIF87a`/`GIF89a`, `RIFF....WEBP`) so spoofed extensions are rejected.
3. During `POST /api/thread/:threadId/upload-image`, the **full-resolution `base64`** image is sent immediately to Gemini (`getGeminiImageAnalysis`) so handwritten text, equations, and diagrams are analyzed at full fidelity.
4. **MongoDB 16 MB BSON Limit Protection**: When persisting `Thread.imageContext` in MongoDB, raw `base64` is stored **only if `base64.length <= 350000`** (~260 KB). For larger images, `base64` is omitted (`""`) and `omittedLargeBinary: true` is recorded while keeping `extractedText` and the full initial analysis in `thread.messages`, ensuring follow-up Q&A works smoothly without risking MongoDB's 16 MB document cap.

---

## 12. Socratic Tutor Mode & AI Personas

- **3 Answer Modes**:
  - `beginner`: Friendly analogies and step-by-step breakdowns.
  - `technical`: Production-grade terminology, edge cases, and code details.
  - `socratic`: Instructs Gemini not to reveal the final answer immediately, instead giving a bite-sized hint + 1–2 guiding questions and diagnosing student mistakes. UI renders **Give Next Hint** (`action: "hint"`) and **Reveal Complete Solution** (`action: "solution"`, which switches effective mode to `technical` for that turn).
- **6 Personas (`AI_PERSONAS` in `Backend/utils/gemini.js`)**:
  - `default` (*SigmaGPT Tutor*), `java_mentor` (*Java Mentor*), `dsa_interviewer` (*DSA Interviewer*), `exam_coach` (*Exam Preparation Coach*), `system_design` (*System Design Mentor*), `code_reviewer` (*Code Reviewer*).
  - Stored on `Thread.persona` and applied to chat, explain actions, and image analysis.

---

## 13. Quiz Sealing, Weak-Topic Detection & Adaptive Quizzes

1. **Tamper-Proof Quiz Grading (`Backend/routes/quiz.js`)**:
   - Generated questions are validated (`sanitizeGeneratedQuestions`) to verify `>= 2` unique options and an exact match for `correctAnswer`.
   - Before returning questions to the browser, `correctAnswer` and `explanation` are stripped (`toPublicQuestions`) and sealed inside an **AES-256-GCM encrypted `quizToken`** (24-hour TTL, bound to `req.userId`, keyed via SHA-256 of `JWT_SECRET`).
   - `POST /api/quiz/submit` decrypts and authenticates `quizToken`, grades user answers strictly on the server, persists `QuizAttempt`, and returns updated stats.
2. **Weak-Topic Classification (`Backend/utils/analytics.js`)**:
   - Topics are grouped **case-insensitively** (`topic.toLowerCase()`), computing overall accuracy (`correctAnswers / totalQuestions * 100`) and a sliding **recent accuracy** over the last 5 questions (`recentAccuracy`):
     - `>= 80%` → **Strong** (`recommendedDifficulty`: `"hard"`)
     - `50% – 79%` → **Average** (`recommendedDifficulty`: `"medium"`)
     - `< 50%` → **Weak** (`recommendedDifficulty`: `"easy"`)
   - Difficulty recommendation uses `recentAccuracy` once `>= 3` recent questions exist on that topic.
3. **Adaptive Quiz Generation (`POST /api/quiz/adaptive`)**:
   - Targets up to 3 weak topics (falling back to average/strong or a manual `focusTopic`), enriches the Gemini prompt with relevant PDF pages, matching saved `TopicNote` blocks, and up to 5 recent wrong answers on those topics, and filters out previously asked questions.

---

## 14. Smart Flashcards & SM-2 Spaced Repetition

Implemented in `Backend/routes/flashcards.js` and `Frontend/src/FlashcardsView.jsx`:
- **Sources**: Generate via Gemini from `pdf`, `notes`, `weak_topics`, or `chat`, or create cards manually via `"Add Card Manually"`.
- **SM-2 Scheduling (`POST /api/flashcards/:id/review`)**:
  - `hard`: `repetitions = 0`, `intervalDays = 1`, `easeFactor = max(1.3, easeFactor - 0.2)` (and in UI Revision Mode, re-queues the card in the same session up to 2 times for immediate reinforcement).
  - `medium`: `repetitions += 1`, `intervalDays = 1` (rep 1), `3` (rep 2), else `round(intervalDays * easeFactor)`, `easeFactor = max(1.3, easeFactor - 0.05)`.
  - `easy`: `repetitions += 1`, `intervalDays = 3` (rep 1), `6` (rep 2), else `round(intervalDays * (easeFactor + 0.15))`, `easeFactor = min(3.0, easeFactor + 0.1)`.
  - Updates `nextReviewAt = now + intervalDays * 24h` and appends `{ rating, intervalDays, reviewedAt }` to `revisionHistory`.

---

## 15. Learning Analytics & Continue Learning

- **Dashboard (`GET /api/analytics/dashboard`)**: Computes real counts from MongoDB using `Promise.all` across `QuizAttempt`, `Flashcard`, `StudyPlan`, `TopicNote`, `SavedAnswer`, `InterviewSession`, and `CodeReview` (`overallAccuracy`, mastery split, `accuracyTrend` up to 12 attempts, due/reviewed flashcards, study plan completion rates, mock interview average score, and code review totals). No mock or hardcoded data is ever returned.
- **Continue Learning (`GET /api/analytics/continue-learning`)**: Aggregates up to 12 recently studied topics across Quizzes, Topic Notes, Study Plans, Interviews, and PDF Threads, lists due flashcards & incomplete study plan tasks, surfaces weak topics and interview `weakAreas`, and generates direct navigation action cards.
- **Live Auto-Sync**: Completing quizzes, flashcards, notes, chats, or study tasks increments `analyticsVersion` / `threadsVersion` in `MyContext` so views refresh automatically.

---

## 16. Interview Practice & Static Code Review

- **Interview Practice (`Backend/routes/interview.js`)**:
  - 7 fixed CS subjects (`Java`, `Python`, `Data Structures and Algorithms`, `DBMS`, `Operating Systems`, `Computer Networks`, `Software Engineering`), `Easy`/`Medium`/`Hard`, `2–8` questions.
  - One question generated at a time (`previousQuestions` passed to avoid repeats). Each answer receives `correctnessScore` (`0–10`), `clarityScore` (`0–10`), `evaluationSummary`, `missingConcepts[]`, and `improvedAnswer`. Final report averages scores (`overallScore = round(((avgCorrectness + avgClarity) / 2) * 10)`) with strengths and weak areas.
- **Static AI Code Review (`Backend/routes/codeReview.js`)**:
  - Accepts pasted code or file uploads up to `200 KB`.
  - Validates filenames via `validateCodeFileUpload()`: requires an allowed code/config extension (`.js`, `.jsx`, `.mjs`, `.cjs`, `.ts`, `.tsx`, `.py`, `.java`, `.cpp`, `.cc`, `.c`, `.h`, `.hpp`, `.cs`, `.go`, `.rs`, `.rb`, `.php`, `.sql`, `.kt`, `.kts`, `.swift`, `.dart`, `.sh`, `.html`, `.css`, `.json`, `.yaml`, `.yml`, `.xml`, `.txt`, `.md`) or `dockerfile`/`makefile`, explicitly blocks `.env`/`.pem`/`.key`/binary NUL-byte/invalid-UTF-8 files, and caps pasted `rawCode` at `200 KB`.
  - Explicitly states via `staticAnalysisNotice` that **code is never executed**.

---

## 17. Study Planner, Motivation Corner & Voice Assistant

- **Study Planner**: Generates up to a 14-day schedule from subject, topics, daily hours (`0.5–16`), deadline, and level; tasks have unique UUIDs toggled via `PATCH /api/study-plans/:id/tasks/:taskId`.
- **Motivation Corner**: 7 moods (`sad`, `demotivated`, `stressed`, `lazy`, `exam_worry`, `need_motivation`, `relax`); backend validates `youtubeUrl` / `spotifyUrl` against `https://` allowlisted domains (`youtube.com`, `www.youtube.com`, `youtu.be`, `open.spotify.com`) before saving favorites.
- **Voice Assistant (`Frontend/src/utils/speech.js`)**: Uses browser `SpeechRecognition` / `webkitSpeechRecognition` and `window.speechSynthesis`. Strips Markdown code blocks, links, and formatting symbols before reading responses aloud, and displays clear fallback guidance when unsupported (e.g., Firefox or denied mic permissions).

---

## 18. Environment Variables

Defined safely in `.env.example` (root) and `Frontend/.env.example`:

| Variable | Side | Required | Description |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Backend | **Yes** | Google Gemini API key (keep server-side only) |
| `GEMINI_MODEL` | Backend | Optional | Preferred Gemini model ID (defaults to `gemini-4-hydrogen` with `gemini-3.5-flash-lite` fallback) |
| `MONGODB_URI` | Backend | **Yes (Prod)** | MongoDB Atlas connection string |
| `JWT_SECRET` | Backend | **Yes (Prod)** | Strong random secret used for JWT signing & quiz AES-GCM key derivation |
| `FRONTEND_URL` | Backend | Recommended | Comma-separated allowed CORS origins (e.g., `https://sigma-gpt-ai-study-assistant-puoc.vercel.app`) |
| `PORT` | Backend | Optional | HTTP listen port for local/Node server runs (defaults to `3000`; unused on Vercel serverless) |
| `VITE_API_URL` | Frontend | **Yes (Prod)** | Public Backend base URL (empty in local dev so Vite proxies `/api`) |

> **Security Rule**: Never put `GEMINI_API_KEY`, `MONGODB_URI`, or `JWT_SECRET` into `Frontend/` or any `VITE_*` variable.

---

## 19. Local Setup & Running

### Prerequisites
- Node.js `>= 20.19.0` (tested on Node `22.x`; required by `mongoose@^9.13.4` and `mongodb@7.9.1`) and `npm` (or `bun`)
- Google Gemini API key
- MongoDB Atlas URI (optional in local dev — local dev falls back to `memoryStore.js` if omitted; required in production)

### Option A: Single-Port Production-Like Local Run (Port `3000`)
```bash
# 1. Install dependencies (root + workspaces)
npm install

# 2. Configure Backend/.env (or root .env) with GEMINI_API_KEY, MONGODB_URI, JWT_SECRET

# 3. Build Frontend SPA and start Express server on http://0.0.0.0:3000
npm run dev
```

### Option B: Split Dev Mode (Vite Hot Dev on `5173` + Express on `3000`)
```bash
# Terminal 1 — Backend API (port 3000)
node Backend/server.js

# Terminal 2 — Frontend Vite dev server (port 5173, proxies /api -> 127.0.0.1:3000)
npm --prefix Frontend run dev
```

---

## 20. Build, Lint & Verification Commands

```bash
# Build Frontend production bundle (Frontend/dist)
npm run build

# Run ESLint across Frontend
npm run lint

# Syntax-check Backend entry, routes, models & utilities
node --check Backend/server.js Backend/middleware/auth.js Backend/routes/codeReview.js Backend/routes/chat.js Backend/utils/gemini.js
```

---

## 21. GitHub & Vercel Dual-Project Deployment

SigmaGPT deploys cleanly as two linked Vercel projects from one repository:

1. **Backend Vercel Project**:
   - **Root Directory**: `Backend`
   - **Config**: `Backend/vercel.json` routes `/(.*)` to `server.js` via `@vercel/node`.
   - **Environment Variables**: `GEMINI_API_KEY`, `MONGODB_URI`, `JWT_SECRET`, `FRONTEND_URL`, and optionally `GEMINI_MODEL`.
   - Note: `server.js` only calls `app.listen(...)` when `!process.env.VERCEL`, exporting `app` cleanly for serverless execution.
2. **Frontend Vercel Project**:
   - **Root Directory**: `Frontend`
   - **Build Command**: `npm run build` (`vite build`) | **Output Directory**: `dist`
   - **Config**: `Frontend/vercel.json` rewrites `/(.*)` to `/index.html` for SPA routing.
   - **Environment Variables**: `VITE_API_URL=https://<your-backend-vercel-domain>`
3. **Package Manager, Runtime & Bundle Notes**:
   - The workspace root uses **Bun** (`bun.lock`) for fast local dependency resolution, while `Backend/` and `Frontend/` do not commit separate `package-lock.json` files—so each Vercel project (`Root Directory: Backend` or `Frontend`) installs cleanly with Vercel's default `npm install`. Ensure the Backend Vercel Project's **Node.js Version** is set to **20.x or 22.x** (`engines.node >= 20.19.0`).
   - Secondary views and `QuizModal` are code-split via `React.lazy()` + `Suspense` (`Frontend/src/App.jsx`) alongside Rollup `manualChunks` (`Frontend/vite.config.js`) to keep initial JavaScript bundles lightweight.

---

## 22. Error Handling & Resilience

- **Gemini 503 / 429 Retry & Model Fallback**: `callGemini()` retries transient errors (`429`, `500`, `502`, `503`, `504`) across candidate models (`[0, 350]ms` delays on Vercel, `[0, 500, 1100]ms` locally) and maps auth/quota/overload failures to user-friendly messages without leaking raw stack traces or keys.
- **Production Fail-Closed Guards**: In production (`VERCEL` or `NODE_ENV=production`), `/api/*` (except `/api/health`) returns HTTP `503` whenever MongoDB is disconnected—both in the pre-route middleware and on any mid-request database/network failure (`MongooseError`, `MongoNetworkError`, `MongoServerSelectionError`, buffering timeouts). Missing `JWT_SECRET` in production likewise fails closed with `503`.
- **Safe API Parsing (`Frontend/src/api.js`)**: Handles HTML error pages from sleeping/unavailable servers gracefully via `parseApiResponse()` instead of crashing on `response.json()`.

---

## 23. Security Controls Implemented

- `bcryptjs` password hashing (`10` salt rounds)
- Strict `protect` JWT middleware + `userId` ownership filtering on every query and mutation
- Production enforcement of `JWT_SECRET` (no hardcoded secret fallback in production)
- Shared MongoDB TTL bucket IP rate limiting (`AuthRateLimit`) on `/api/auth/signup` and `/api/auth/login` (with offline dev memory fallback)
- Strict CORS origin allowlist (no wildcard `*`)
- Express `2mb` JSON body limit
- Magic-byte verification for image uploads; `%PDF-` header verification for PDFs; strict extension + UTF-8 + NUL-byte + sensitive dotfile checks for code uploads
- AES-256-GCM tamper-proof `quizToken` sealing with server-only quiz grading
- Allowlist validation for external YouTube/Spotify URLs saved in `FavoriteMotivation`
- React Markdown rendering (no raw HTML injection / `dangerouslySetInnerHTML`)

---

## 24. Known Limitations & Architectural Trade-Offs

1. **No Vector Embeddings / Semantic RAG**: Chat searches stored PDF pages using keyword overlap (`selectRelevantPdfContext`), capped at 50 extracted pages (`2,500` chars/page, `18,000` chars context). Scanned/image-only PDFs without embedded text require image upload instead of PDF upload.
2. **Large Image Follow-Up Trade-Off**: Images `> ~260 KB` raw (`350,000` base64 chars) are analyzed at full resolution on upload, then raw `base64` is omitted from MongoDB to protect the 16 MB BSON document limit; follow-up Q&A on oversized images relies on `extractedText` and the initial saved analysis rather than re-sending pixels.
3. **Static Code Review Only**: No sandboxed container executes user code, so runtime output, compiler diagnostics, and benchmark timings are not performed.
4. **Browser-Dependent Voice Features**: Speech-to-Text (`SpeechRecognition`) works best in Chromium browsers (Chrome/Edge) and falls back to typing elsewhere.
5. **MongoDB-Backed Auth Rate Limiter Trade-Off**: `authRateLimiter` shares counts across Vercel serverless instances via atomic MongoDB TTL buckets (`AuthRateLimit`) when connected (and uses process memory only in offline local dev). For extreme credential-stuffing traffic at high scale, adding an edge/Redis rate limiter (e.g., Upstash) prevents rate-limit writes from hitting MongoDB.
6. **External `localStorage` JWT**: Auth tokens are stored in browser `localStorage` (`sigmagpt_token`), which works cleanly across decoupled Vercel domains without third-party cookie issues, assuming XSS hygiene via React/Markdown.

---

## 25. Future Roadmap

- Optional Redis-backed distributed rate limiting & external object storage (e.g., S3/Cloudflare R2) for large image persistence
- Chunk-level vector embeddings / hybrid retrieval for multi-hundred-page textbooks
- Exportable PDF/Anki `.apkg` flashcard decks and printable study schedules
- Automated integration test suite (Vitest + Supertest) in CI
