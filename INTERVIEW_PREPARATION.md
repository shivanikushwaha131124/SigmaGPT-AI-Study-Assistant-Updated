# SigmaGPT — Complete Technical & Placement Interview Preparation Guide

This guide helps you explain **SigmaGPT** confidently in campus placements, fresher SDE interviews, and project vivas—with simple, honest explanations grounded strictly in the code we built.

---

## 1. Quick Elevator Pitches

### 30-Second Pitch
> "SigmaGPT is a full-stack Personalized AI Learning Platform built with the MERN stack and Google's `@google/genai` SDK. Instead of acting like a plain chatbot, it lets students upload PDFs with page-number citations, analyze handwritten notes or diagrams via multimodal prompts, practice with a Socratic Tutor that gives hints before answers, take server-graded adaptive quizzes targeting weak topics, revise with SM-2 spaced-repetition flashcards, and track real progress on an analytics dashboard."

### 1-Minute Pitch
> "I built SigmaGPT to solve the biggest problem with generic AI chats: students copy answers without retaining concepts or knowing their weak areas. On the backend, I built a Node.js and Express 5 REST API with 10 MongoDB Atlas models scoped per JWT-authenticated user. Students can chat in Beginner, Technical, or Socratic Tutor modes with selectable personas, upload PDFs parsed page-by-page using `pdf-parse`, and upload images validated by magic bytes. When they take quizzes, I seal the questions in an AES-256-GCM token so answers stay hidden and grading happens strictly on the server. Those quiz results classify topics into Weak, Average, and Strong, powering adaptive quizzes and SM-2 spaced-repetition flashcards—alongside an AI Mock Interview mode, Static Code Reviewer, Study Planner, and Personal Study Library."

### 2-Minute Detailed Pitch
> "SigmaGPT uses a decoupled architecture deployed across two Vercel projects—a React 19 + Vite frontend SPA and an Express 5 serverless backend connected to MongoDB Atlas and Google Gemini.
>
> For security and reliability, authentication uses `bcryptjs` and 7-day JWTs with IP rate limiting, strict CORS allowlists, and fail-closed production checks if MongoDB or `JWT_SECRET` is missing. To make Gemini reliable under 503 spikes, I built a multi-model retry wrapper (`gemini-4-hydrogen` falling back to `gemini-3.5-flash-lite`) with JSON fence sanitization.
>
> For personalized learning, `pdfParser.js` extracts up to 50 pages tagged `[PAGE N]` and selects relevant pages by keyword scoring without hallucinating citations. `analytics.js` aggregates quiz attempts case-insensitively to track both overall and recent accuracy, feeding Adaptive Quizzes and Continue Learning recommendations. Flashcards implement an SM-2 spaced-repetition schedule (`Hard`, `Medium`, `Easy`), while Interview Practice evaluates correctness and clarity turn-by-turn and Code Review provides static Big-O and bug analysis without falsely claiming code execution."

---

## 2. Architecture Walkthrough (Explain on a Whiteboard)

1. **Client (`Frontend/src/`)**:
   - React 19 SPA using `MyContext.jsx` for shared user/thread/mode/refresh state (`threadsVersion`, `analyticsVersion`).
   - `api.js` resolves `VITE_API_URL` dynamically, attaches `Authorization: Bearer <token>`, parses responses safely (even if backend returns HTML error pages), and dispatches `sigmagpt:unauthorized` on HTTP `401` for automatic logout.
2. **API Gateway (`Backend/server.js`)**:
   - Configures strict CORS allowlist, `express.json({ limit: "2mb" })`, `mongoose.set("bufferCommands", false)`, and lazy connection pooling (`connectDB()`).
   - Mounts 12 modular Express routers under `/api/*`, enforcing `protect` JWT middleware on all private endpoints.
3. **AI & Processing Layer (`Backend/utils/`)**:
   - `gemini.js`: Single source of truth for `@google/genai` calls, 11 prompt builders, Socratic/Persona system prompts, `safeParseGeminiJson()`, and transient 503/429 retry logic.
   - `pdfParser.js`: Page-by-page PDF extraction (`extractPdfWithPages`) + keyword-based relevant page ranking (`selectRelevantPdfContext`).
   - `analytics.js`: Pure computation functions (`computeTopicStats`, `computeDashboardMetrics`, `computeContinueLearning`).
4. **Database (`Backend/models/`)**:
   - 11 Mongoose 9 schemas (`User`, `AuthRateLimit` TTL buckets, plus 10 user-scoped collections: `Thread`, `TopicNote`, `QuizAttempt`, `Flashcard`, `StudyPlan`, `SavedAnswer`, `FavoriteMotivation`, `InterviewSession`, `CodeReview`) with all user collections indexed by `userId`.

---

## 3. Core Algorithms & Engineering Highlights

### A. SM-2 Spaced Repetition (`Backend/routes/flashcards.js`)
- Each flashcard starts with `easeFactor = 2.5`, `repetitions = 0`, `intervalDays = 0`.
- When rated:
  - **`hard`**: Resets `repetitions = 0`, `intervalDays = 1`, lowers `easeFactor = max(1.3, easeFactor - 0.2)`. In the UI, `"Hard"` cards also re-enter the current study session queue up to 2 times.
  - **`medium`**: `repetitions += 1`; interval `1` day (rep 1), `3` days (rep 2), then `round(intervalDays * easeFactor)`.
  - **`easy`**: `repetitions += 1`; interval `3` days (rep 1), `6` days (rep 2), then `round(intervalDays * (easeFactor + 0.15))`, `easeFactor = min(3.0, easeFactor + 0.1)`.
- `nextReviewAt` is calculated from `now + intervalDays * 24h`, and `GET /api/flashcards?due=true` queries `nextReviewAt <= now`.

### B. Weak-Topic Detection & Adaptive Difficulty (`Backend/utils/analytics.js`)
- Groups questions case-insensitively (`topic.toLowerCase()`), keeping a mixed-case display label.
- Computes `accuracy` (lifetime) and `recentAccuracy` (sliding window of last 5 questions).
- Classifies into **Weak (`<50%`)**, **Average (`50–79%`)**, **Strong (`>=80%`)**.
- Recommends next quiz difficulty (`easy` / `medium` / `hard`) based on `recentAccuracy` when `>= 3` recent questions exist.

### C. Tamper-Proof Quiz Grading (`Backend/routes/quiz.js`)
- Quiz questions are sanitized, then `correctAnswer` and `explanation` are stripped before sending to React.
- Full questions are encrypted with **AES-256-GCM** (random 12-byte IV + auth tag, key = `SHA-256(JWT_SECRET)`) into `quizToken` with a 24-hour TTL and bound `userId`.
- `POST /api/quiz/submit` unseals `quizToken`, grades answers purely on the server, and stores `QuizAttempt`.

### D. Keyword-Scored PDF Page Context (`Backend/utils/pdfParser.js`)
- Extracts up to 50 pages tagged `[PAGE N]`.
- `selectRelevantPdfContext()` tokenizes the user's question, filters stopwords, scores every page by keyword matches, picks top-scoring pages within `18,000` chars (plus Page 1 for intro context), and sorts them back in ascending page order.

### E. Large Image Storage Optimization (`Backend/routes/chat.js`)
- Sends full-resolution `base64` (up to 5 MB) to Gemini on upload for accurate OCR/diagram reading.
- Only persists raw `base64` inside MongoDB `Thread` if `base64.length <= 350,000` (~260 KB). Larger images store `extractedText` + initial analysis in `messages[]` and set `omittedLargeBinary: true`, protecting MongoDB's **16 MB BSON document limit**.

---

## 4. Important Code Files Map (Know Where Everything Lives)

| Question Area | File(s) to Mention |
| :--- | :--- |
| Server bootstrap, CORS, DB guard | `Backend/server.js` |
| Auth & rate limiting | `Backend/middleware/auth.js`, `Backend/routes/auth.js` |
| Gemini SDK, personas, Socratic, retry | `Backend/utils/gemini.js` |
| PDF parsing & page selection | `Backend/utils/pdfParser.js` |
| Chat, PDF/Image upload | `Backend/routes/chat.js`, `Frontend/src/ChatWindow.jsx` |
| Sealed quizzes & adaptive generation | `Backend/routes/quiz.js`, `Frontend/src/QuizModal.jsx` |
| Weakness detection & analytics | `Backend/utils/analytics.js`, `Backend/routes/analytics.js` |
| SM-2 flashcards | `Backend/routes/flashcards.js`, `Frontend/src/FlashcardsView.jsx` |
| Topic notes & page-ref validation | `Backend/routes/notes.js`, `Frontend/src/TopicNotesView.jsx` |
| Interview practice | `Backend/routes/interview.js`, `Frontend/src/InterviewPractice.jsx` |
| Static code review & file checks | `Backend/routes/codeReview.js`, `Frontend/src/CodeReviewer.jsx` |
| Speech-to-Text & TTS | `Frontend/src/utils/speech.js` |

---

## 5. 45+ Interview Questions & Beginner-Friendly Answers

### Section A: Project Architecture & Design (Q1–Q8)

**Q1. Why did you choose the MERN stack for SigmaGPT?**
> MongoDB stores flexible nested structures naturally—like chat `messages[]`, `pdfPages[]`, `TopicNote` subtopics, and `InterviewSession` turns—without complex multi-table joins. Express 5 + Node.js handles multipart uploads and async Gemini API calls cleanly, and React 19 + Vite gives a fast multi-view SPA.

**Q2. Why did you deploy Frontend and Backend as two separate Vercel projects?**
> Separating `Frontend/` (static Vite CDN assets) and `Backend/` (`@vercel/node` serverless Express API) keeps server secrets (`GEMINI_API_KEY`, `MONGODB_URI`, `JWT_SECRET`) completely isolated from the browser bundle, enables independent deployments, and lets `Frontend/vercel.json` handle SPA history rewrites while `Backend/vercel.json` routes API calls to `server.js`.

**Q3. How does your React frontend switch between Chat, Notes, Flashcards, Dashboard, Interview, and Code Reviewer without React Router?**
> `App.jsx` manages an `activeView` state inside `MyContext` (`chat`, `continue`, `library`, `interview`, `codeReview`, `dashboard`, `notes`, `flashcards`, `saved`, `study`, `motivation`). Updating `activeView` renders the matching view immediately without extra URL-routing complexity inside embedded previews.

**Q4. How do you keep the Dashboard and Sidebar automatically in sync after actions?**
> `App.jsx` provides `threadsVersion` and `analyticsVersion` counters in `MyContext`. Uploading a PDF/image or completing a quiz/flashcard review increments the counter, triggering `useEffect` hooks in `Sidebar.jsx` and `LearningDashboard.jsx` to re-fetch fresh data.

**Q5. Why did you set `mongoose.set("bufferCommands", false)` in `Backend/server.js`?**
> By default, Mongoose queues database queries in memory for 10 seconds when disconnected, causing serverless functions to hang and time out. Disabling `bufferCommands` makes disconnected queries fail immediately so our middleware can return a clean HTTP `503`.

**Q6. What happens if MongoDB is disconnected in local development vs. production?**
> In local dev (`!VERCEL && NODE_ENV !== "production"`), if `MONGODB_URI` is unset, routes fall back to `Backend/utils/memoryStore.js` so contributors can test quickly. In production, `server.js` fails closed with HTTP `503` so users never lose data in ephemeral serverless RAM.

**Q7. How did you handle `pdf-parse` compatibility on Node.js 22?**
> Newer Node/pdf-parse internals expect a `Uint8Array` rather than a raw pooled Node `Buffer` (which can share a larger underlying `ArrayBuffer` offset). Converting `new Uint8Array(buffer)` in `pdfParser.js` ensures clean PDF parsing without offset corruption.

**Q8. How did you prevent MongoDB's 16 MB BSON document limit when users upload images?**
> In `Backend/routes/chat.js`, the full-resolution image is sent to Gemini immediately on upload to extract `extractedText` and generate the initial analysis. When saving to MongoDB `Thread`, raw `base64` is stored only if `base64.length <= 350000` (~260 KB); larger images omit raw `base64` and rely on `extractedText` + saved chat history for follow-ups.

---

### Section B: AI, Gemini API & Prompt Engineering (Q9–Q17)

**Q9. Which AI SDK and models does SigmaGPT use?**
> It uses the official `@google/genai` TypeScript/JS SDK (`ai.models.generateContent`). By default it tries `gemini-4-hydrogen` and automatically falls back to `gemini-3.5-flash-lite` if unavailable or overloaded, while rejecting retired `gemini-1.*` / `gemini-2.*` model strings.

**Q10. How do you handle Gemini `503 UNAVAILABLE` or `429` rate-limit errors?**
> `callGemini()` in `Backend/utils/gemini.js` iterates over candidate models across bounded retry rounds (`[0, 350]ms` on Vercel to stay inside serverless timeouts, `[0, 500, 1100]ms` locally) with jitter. Auth errors (`401`/`403`) fail fast without useless retries, and users see clean, non-technical error messages.

**Q11. How do you guarantee Gemini returns valid JSON for quizzes, notes, study plans, and code reviews?**
> I pass `responseMimeType: "application/json"` in the Gemini `config`, define the exact schema in the prompt, and parse responses through `safeParseGeminiJson()` which strips markdown ```` ```json ```` fences and extracts the outermost `{ ... }` JSON block, plus field-level sanitization before saving.

**Q12. How does Socratic Tutor Mode work without breaking normal Q&A?**
> `buildSystemPrompt()` switches instructions when `mode === "socratic"`, forbidding Gemini from revealing the full final answer immediately and requiring a hint + 1–2 guiding questions. In `Chat.jsx`, two dedicated buttons—**Give Next Hint** and **Reveal Complete Solution**—call `/api/chat/explain`; selecting **Reveal Complete Solution** temporarily switches the effective mode to `technical` for that single response.

**Q13. How are AI Personas implemented?**
> `AI_PERSONAS` maps 6 persona keys (`default`, `java_mentor`, `dsa_interviewer`, `exam_coach`, `system_design`, `code_reviewer`) to specialized system-instruction blocks. The selected persona is persisted on the `Thread` document and injected into chat, explain actions, and image analysis prompts.

**Q14. How do you prevent Gemini from inventing fake PDF page numbers?**
> First, `pdfParser.js` inserts explicit `[PAGE N]` markers per extracted page. Second, the prompt explicitly forbids guessing. Third—and most importantly—in `getGeminiTopicNotesResponse()`, server-side code filters `pageReferences` against `validPageSet` (the actual integer pages extracted from that PDF), stripping any out-of-range or hallucinated number.

**Q15. Why does `ChatWindow` send only the last 12 messages (`thread.messages.slice(-12)`) to Gemini?**
> Sending unbounded chat history inflates token latency, cost, and context-window overflow risk. A 12-message sliding window preserves recent conversational context while leaving room in the prompt for the system instruction, persona, image context, and up to `18,000` characters of matched PDF pages.

**Q16. How does Multimodal Image Q&A work?**
> Users upload PNG/JPEG/WEBP/GIF files (max 5 MB). After magic-byte validation, the backend passes `{ inlineData: { mimeType, data: base64 } }` plus the chosen task prompt (`analyze`, `extract`, `diagram`, `notes`, `custom`) to Gemini and parses back both verbatim `extractedText` and Markdown `analysis`.

**Q17. How do you prevent the AI Code Reviewer from hallucinating code execution output?**
> Both the prompt (`systemInstruction` + user prompt) and the stored `CodeReview` schema enforce a `staticAnalysisNotice` (*"Static AI code review only — code was not executed in a runtime sandbox."*) displayed prominently in `CodeReviewer.jsx`.

---

### Section C: Security, Authentication & Validation (Q18–Q26)

**Q18. How does authentication work from Signup to protected API calls?**
> On signup, passwords (min 6 chars) are hashed with `bcryptjs` (`10` salt rounds) and stored in MongoDB `User`. Login verifies via `bcrypt.compare()` and signs a 7-day JWT containing `{ userId }`. The client stores the JWT, sends `Authorization: Bearer <token>`, validates it on app startup via `GET /api/auth/me`, and clears state on `401`.

**Q19. What prevents one user from reading or deleting another user's notes, chats, or quizzes?**
> `protect` middleware extracts `req.userId` exclusively from the verified JWT (never trusting `req.body.userId`), and every Mongoose query (`find`, `findOne`, `findOneAndDelete`) includes `{ userId: req.userId }`.

**Q20. What happens if someone forgets to set `JWT_SECRET` in production?**
> `Backend/middleware/auth.js` checks `VERCEL || NODE_ENV === "production"`. If `JWT_SECRET` is empty in production, `getJwtSecret()` throws and requests fail closed with HTTP `503` instead of using a predictable fallback secret.

**Q21. Why did you add a custom `quizToken` instead of grading quizzes in React?**
> If `correctAnswer` were sent to React when the quiz loads, any user could open DevTools Network tab to read all answers or `POST` a fake `score: 100%` to `/submit`. Instead, I strip `correctAnswer` and `explanation` from the API response, encrypt the authoritative answer key inside an **AES-256-GCM** `quizToken` bound to `userId` and a 24-hour expiry, and grade strictly on the server.

**Q22. Why is MIME-type checking alone not enough for uploaded files?**
> A client can rename an `.exe` or corrupt file to `photo.png` or `notes.pdf` so `file.mimetype` says `image/png`. Therefore, `chat.js` checks **magic bytes** (`89 50 4E 47` for PNG, `FF D8 FF` for JPEG, etc.), `pdfParser.js` checks `%PDF-`, and `codeReview.js` validates allowed extensions, blocks `.env`/`.pem`/`.key` dotfiles, checks for `0x00` NUL bytes, and strictly decodes UTF-8 (`TextDecoder("utf-8", { fatal: true })`).

**Q23. How do you protect against brute-force login/signup attacks?**
> `Backend/routes/auth.js` implements an IP rate limiter (`authRateLimiter`) allowing max `25` requests per `15` minutes per IP before returning HTTP `429`. When MongoDB is connected, counts are updated atomically in `AuthRateLimit` (`Backend/models/AuthRateLimit.js`) with a MongoDB TTL expiry index so limits persist across Vercel serverless instances, falling back to an in-memory map in offline dev.

**Q24. How do you prevent XSS when rendering AI Markdown and Motivation links?**
> React renders content through `react-markdown` without `dangerouslySetInnerHTML`. Additionally, `Backend/routes/motivation.js` runs `isAllowedMusicUrl()` to allow only `https://` URLs pointing to YouTube or Spotify hostnames before saving favorites.

**Q25. How is CORS configured?**
> `Backend/server.js` checks request origins against an allowlist (`FRONTEND_URL` env var + Vercel frontend origin + `.run.app`, plus `localhost`/`127.0.0.1` only when `NODE_ENV !== "production"`), rather than exposing wildcard `*` CORS.

**Q26. Why are `ObjectId.isValid(id)` checks placed before `findOneAndDelete`?**
> Passing a malformed ID string to Mongoose causes a `CastError` (HTTP `500`). Checking `mongoose.Types.ObjectId.isValid(id)` upfront returns a clean HTTP `400` client error.

---

### Section D: Algorithms, Analytics & Study Workflows (Q27–Q34)

**Q27. Explain how Weak Topic Detection works.**
> `computeTopicStats()` iterates chronologically over `QuizAttempt.questions[]`, normalizing topic names case-insensitively. Each topic's overall accuracy classifies it as **Weak** (`<50%`), **Average** (`50–79%`), or **Strong** (`>=80%`), while a 5-question sliding window computes `recentAccuracy` to recommend the next difficulty (`easy` / `medium` / `hard`).

**Q28. How does Adaptive Quiz Generation differ from a Standard Quiz?**
> Standard quiz uses the current thread's chat/PDF or a typed topic at user-selected difficulty. Adaptive quiz (`POST /api/quiz/adaptive`) automatically picks up to 3 weak topics, chooses difficulty from `recommendedDifficulty`, injects matching saved `TopicNote` summaries and up to 5 recent wrong answers on those topics, and filters out previously asked questions.

**Q29. Explain the Flashcard Spaced Repetition algorithm you implemented.**
> It adapts the SM-2 algorithm (`Backend/routes/flashcards.js`): `Hard` resets repetitions to `0`, schedules `+1` day, lowers `easeFactor` by `0.2`, and triggers up to 2 in-session retries in `FlashcardsView.jsx`; `Medium` schedules `1 -> 3 -> interval * easeFactor` days; `Easy` schedules `3 -> 6 -> interval * (easeFactor + 0.15)` days and boosts `easeFactor` up to `3.0`.

**Q30. Why did you wrap `FlashcardsView` and `StudyPlanner` fetch callbacks cleanly with refs/guards?**
> During development, putting `selectedNoteId` or `selectedPlanId` inside `useCallback` dependencies caused unnecessary refetch loops whenever the selection changed. Reading/selecting cleanly without feedback loops prevents infinite re-renders.

**Q31. How does `Continue Learning` avoid showing fake/hardcoded suggestions?**
> `computeContinueLearning()` builds its feed solely from MongoDB collections (`QuizAttempt`, `Flashcard`, `StudyPlan`, `TopicNote`, `Thread`, `InterviewSession`)—reporting `hasHistory: false` for brand-new users instead of fabricating progress.

**Q32. How is the Interview Practice final score calculated?**
> Every evaluated turn stores `correctnessScore` (`0–10`) and `clarityScore` (`0–10`). `getGeminiInterviewReport()` averages both across answered turns and computes `overallScore = Math.round(((avgCorrectness + avgClarity) / 2) * 10)` on a 0–100% scale, while Gemini summarizes strengths and weak areas.

**Q33. How does Voice Input and Output work across browsers?**
> `Frontend/src/utils/speech.js` wraps browser `SpeechRecognition` / `webkitSpeechRecognition` for dictation and `window.speechSynthesis` for read-aloud. Before speaking, `stripMarkdownForSpeech()` removes code blocks (`"code snippet omitted."`) and markdown symbols (`#`, `*`, `` ` ``). If unsupported (e.g., Firefox speech input), it displays a clear text-input fallback message.

**Q34. What does `My Personal Study Library` (`GET /api/library`) do?**
> It runs 5 parallel `Promise.all` MongoDB queries (`Thread`, `TopicNote`, `SavedAnswer`, `Flashcard`, `StudyPlan`) filtered by `userId` and returns organized tabs—including threads starred with `isImportant: true`—so students can search, open, or delete any study artifact in one place.

---

### Section E: React, Express, MongoDB & JavaScript Fundamentals (Q35–Q42)

**Q35. How does `useContext` help in this React app?**
> `MyContext` avoids prop-drilling shared state (`user`, `token`, `currThreadId`, `answerMode`, `aiPersona`, `activeView`, `threadsVersion`, `analyticsVersion`) across 15+ sibling components.

**Q36. Why did you use `multer.memoryStorage()` instead of `multer.diskStorage()`?**
> Vercel Serverless Functions have an ephemeral/read-only filesystem. Storing uploaded buffers in RAM (`memoryStorage`) lets `pdf-parse` and Gemini process files directly without writing temporary files to disk.

**Q37. How does `select()` optimize `GET /api/thread` and `GET /api/library`?**
> `Thread` documents can hold large `pdfContext`, `pdfPages[]`, and `messages[]` arrays. Using Mongoose `.select("threadId title persona isImportant pdfName ...")` avoids transferring megabytes of unused text when loading the sidebar list.

**Q38. Why use `Promise.all` in `analytics.js` and `library.js`?**
> Fetching 5–7 independent user collections sequentially adds round-trip latency (`7 * RTT`). `Promise.all([...])` executes all MongoDB queries concurrently, cutting dashboard load time dramatically.

**Q39. Why use `bcryptjs` instead of storing plain passwords or fast hashes like SHA-256?**
> SHA-256 is too fast and vulnerable to GPU brute-forcing and rainbow tables. `bcryptjs` automatically embeds a unique salt and uses an intentionally slow adaptive cost factor (`10` rounds).

**Q40. Explain the difference between `400`, `401`, `404`, `429`, and `503` status codes used in SigmaGPT.**
> `400` = invalid client input (bad file extension, missing prompt, forged quiz token); `401` = missing/expired JWT or wrong login credentials; `404` = resource not found or owned by another user; `429` = auth rate limit exceeded; `503` = production database or `JWT_SECRET` unavailable.

**Q41. Why store `localStorage` user parsing inside `try/catch` in `App.jsx`?**
> If `localStorage.getItem("sigmagpt_user")` becomes corrupted, an unguarded `JSON.parse()` crashes the entire React tree on startup. Wrapping it in `try/catch` safely clears bad data and falls back to `AuthPage`.

**Q42. Why is `"type": "module"` used in both `Backend/package.json` and `Frontend/package.json`?**
> It enables native ES Modules (`import`/`export`) consistently across Node.js backend and Vite React frontend, using `createRequire(import.meta.url)` only where CommonJS packages like `pdf-parse` require it.

---

## 6. Tricky Cross-Examination Follow-Up Questions (With Honest Answers!)

> **Interviewers love testing whether you exaggerate buzzwords like "AI Agents" or "RAG". These honest answers will earn huge respect.**

**Tricky Q1: "Is this an Autonomous AI Agent? Does it use LangChain or tool-calling?"**
> **Honest Answer:** "No—it is **not** an autonomous AI agent, and I deliberately avoided over-engineering it with agent loops or LangChain. Features like Interview Practice and Adaptive Quizzes are deterministic Express workflows calling `@google/genai` `generateContent` step-by-step, where my backend controls state transitions, validation, encryption, and MongoDB persistence."

**Tricky Q2: "Are you using Vector Embeddings and RAG for PDF Q&A?"**
> **Honest Answer:** "No vector database or embeddings are used right now. Instead, `pdfParser.js` extracts up to 50 pages tagged with `[PAGE N]`, and `selectRelevantPdfContext()` scores pages by keyword overlap against the user's question (fitting within 18,000 characters). For typical lecture PDFs under 50 pages, this gives exact page citations with zero embedding latency or extra DB cost. If scaling to 500-page textbooks, I would add chunk embeddings in MongoDB Atlas Vector Search or pgvector."

**Tricky Q3: "What happens if a user uploads a 500-page scanned textbook PDF?"**
> **Honest Answer:** "Two constraints apply: first, `pdf-parse` only extracts embedded text (scanned images won't yield text unless uploaded as images via the multimodal image pipeline). Second, extraction caps at 50 pages (`2,500` chars/page) and returns `wasTruncated: true` so the UI clearly warns the student instead of silently failing."

**Tricky Q4: "Does your AI Code Reviewer actually compile or run the user's code?"**
> **Honest Answer:** "No. Executing arbitrary untrusted code inside a Node.js/Vercel serverless environment without isolated containers (like Firecracker/Docker sandboxes) is a critical RCE security risk. My reviewer performs **static AI analysis** only and explicitly labels every report with `Static AI code review only — code was not executed`."

**Tricky Q5: "How does your `authRateLimiter` behave across multiple serverless instances on Vercel?"**
> **Honest Answer:** "In production, MongoDB is already connected and required, so `authRateLimiter` stores fixed 15-minute IP window counters atomically in `AuthRateLimit` using `findOneAndUpdate` `$inc` (`{ upsert: true, returnDocument: "after" }`) and a MongoDB TTL index (`expireAfterSeconds: 0`). That shares limits across all Vercel serverless instances without adding an external service, and falls back to in-memory tracking only in offline local dev. At very high scale, I would still add Upstash/Redis at the edge so abusive bursts don't hit MongoDB."

**Tricky Q6: "If a user uploads a 4 MB image, you omit raw `base64` from MongoDB. Doesn't that break follow-up questions about the image?"**
> **Honest Answer:** "During upload, Gemini inspects the **full 4 MB image** and returns both verbatim `extractedText` (equations, code, handwritten notes) and a detailed Markdown `analysis`, both stored on the thread. Follow-up questions still receive `imageContext.extractedText` and the initial visual analysis in `messages[]`. Only images under ~260 KB retain raw `base64` for re-attaching `inlineData`. That's an intentional trade-off to guarantee we never hit MongoDB's 16 MB BSON limit; for full raw-image retention at scale, I'd store blobs in S3/R2 instead of BSON."

**Tricky Q7: "Why store JWT in `localStorage` instead of an `HttpOnly` cookie?"**
> **Honest Answer:** "Because the frontend and backend live on separate `.vercel.app` origins, cross-site cookies run into modern browser third-party cookie blocking (`Partitioned`/`SameSite=None` friction). `Authorization: Bearer` headers work reliably across decoupled origins, and we mitigate XSS risk by avoiding `dangerouslySetInnerHTML`, validating URLs, and verifying tokens via `/api/auth/me`."
