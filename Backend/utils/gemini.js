import "dotenv/config";
import crypto from "crypto";
import { GoogleGenAI } from "@google/genai";

const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";
const SECONDARY_GEMINI_MODEL = "gemini-3.5-flash-lite";
const RETIRED_MODEL_PATTERN = /^(models\/)?(gemini-1\.|gemini-2\.|gemini-pro($|-))/i;

const getCandidateModels = () => {
    const configured = (process.env.GEMINI_MODEL || "").trim().replace(/^models\//, "");
    const candidates = [];
    if (configured && !RETIRED_MODEL_PATTERN.test(configured)) {
        candidates.push(configured);
    }
    candidates.push(DEFAULT_GEMINI_MODEL, SECONDARY_GEMINI_MODEL);
    return [...new Set(candidates)];
};

const getAiClient = () => {
    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY is not set. Please add a valid Gemini API key in Settings > Secrets.");
    }
    return new GoogleGenAI({
        apiKey,
        httpOptions: {
            headers: {
                "User-Agent": "aistudio-build"
            }
        }
    });
};

const extractCleanErrorMessage = (err) => {
    const raw = String(err?.message || "").trim();
    if (!raw) return "";
    if (raw.startsWith("{")) {
        try {
            const parsed = JSON.parse(raw);
            if (parsed?.error?.message) return String(parsed.error.message);
            if (parsed?.message) return String(parsed.message);
        } catch {
            // Fall through to raw string
        }
    }
    return raw;
};

const isAuthError = (err) => {
    const raw = String(err?.message || "");
    return /API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(raw) || err?.status === 401 || err?.status === 403;
};

const isModelUnavailableError = (err) => {
    const raw = String(err?.message || "");
    return err?.status === 404 || /NOT_FOUND|404|no longer available|not supported for generateContent/i.test(raw);
};

const isTransientGeminiError = (err) => {
    const raw = String(err?.message || "");
    return (
        [429, 500, 502, 503, 504].includes(err?.status) ||
        /UNAVAILABLE|high demand|overloaded|503|500|502|504|RESOURCE_EXHAUSTED|429|ECONNRESET|ETIMEDOUT|fetch failed/i.test(raw)
    );
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const formatGeminiError = (err, fallbackMsg) => {
    const raw = String(err?.message || "");
    const cleanMsg = extractCleanErrorMessage(err);

    if (isAuthError(err)) {
        return new Error("Gemini API key is invalid or unauthorized. Please check or update GEMINI_API_KEY in Settings > Secrets.");
    }
    if (/UNAVAILABLE|high demand|overloaded|503/i.test(raw) || err?.status === 503) {
        return new Error("The AI model is temporarily busy due to high demand. We automatically retried with backup models, so please wait a few seconds and try again.");
    }
    if (/RESOURCE_EXHAUSTED|429/i.test(raw) || err?.status === 429) {
        return new Error("Gemini API quota or rate limit reached. Please wait a moment and try again.");
    }
    return new Error(cleanMsg || fallbackMsg);
};

const safeParseGeminiJson = (rawText, errorMsg = "The AI returned an unexpected response format. Please try again.") => {
    const raw = String(rawText || "").trim();
    if (!raw) {
        throw new Error(errorMsg);
    }
    const stripped = raw
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();

    try {
        return JSON.parse(stripped);
    } catch {
        const firstBrace = stripped.indexOf("{");
        const lastBrace = stripped.lastIndexOf("}");
        if (firstBrace !== -1 && lastBrace > firstBrace) {
            try {
                return JSON.parse(stripped.slice(firstBrace, lastBrace + 1));
            } catch {
                // Fall through to error
            }
        }
        throw new Error(errorMsg);
    }
};

const callGemini = async ({ contents, systemInstruction, responseMimeType }, fallbackErrorMsg) => {
    const ai = getAiClient();
    const config = {
        systemInstruction
    };
    if (responseMimeType) {
        config.responseMimeType = responseMimeType;
    }

    const candidateModels = getCandidateModels();
    const retryDelaysMs = process.env.VERCEL ? [0, 350] : [0, 500, 1100];
    let lastError = null;

    for (let round = 0; round < retryDelaysMs.length; round++) {
        if (retryDelaysMs[round] > 0) {
            await sleep(retryDelaysMs[round] + Math.floor(Math.random() * 200));
        }

        let hadTransientErrorThisRound = false;

        for (const model of candidateModels) {
            try {
                const response = await ai.models.generateContent({
                    model,
                    contents,
                    config
                });

                const text = response?.text;
                if (!text) {
                    throw new Error(fallbackErrorMsg);
                }
                return text;
            } catch (err) {
                lastError = err;

                if (isAuthError(err)) {
                    throw formatGeminiError(err, fallbackErrorMsg);
                }

                if (isModelUnavailableError(err)) {
                    continue;
                }

                if (isTransientGeminiError(err)) {
                    hadTransientErrorThisRound = true;
                    continue;
                }

                throw formatGeminiError(err, fallbackErrorMsg);
            }
        }

        if (!hadTransientErrorThisRound) {
            break;
        }
    }

    throw formatGeminiError(lastError, fallbackErrorMsg);
};

export const AI_PERSONAS = {
    default: {
        label: "SigmaGPT Tutor",
        instruction: ""
    },
    java_mentor: {
        label: "Java Mentor",
        instruction: "Persona: You are a senior Java Mentor. Emphasize clean OOP design, JVM internals, Java Collections, Streams, concurrency, exception handling, and Spring/enterprise best practices with clear idiomatic Java examples."
    },
    dsa_interviewer: {
        label: "DSA Interviewer",
        instruction: "Persona: You are a FAANG-style DSA Interviewer. Focus on problem-solving patterns (two pointers, sliding window, DP, graphs, trees), constraints analysis, edge cases, brute-force vs optimal trade-offs, and Big-O time/space complexity."
    },
    exam_coach: {
        label: "Exam Preparation Coach",
        instruction: "Persona: You are an Exam Preparation Coach. Structure answers with high-yield bullet points, crisp definitions, memory hooks/mnemonics, common exam pitfalls, and marking-scheme clarity."
    },
    system_design: {
        label: "System Design Mentor",
        instruction: "Persona: You are a Principal System Design Mentor. Approach problems through requirements clarification, capacity estimation, API/data modeling, caching, load balancing, sharding, consistency vs availability trade-offs, and failure handling."
    },
    code_reviewer: {
        label: "Code Reviewer",
        instruction: "Persona: You are a meticulous Code Reviewer. Evaluate readability, modularity, edge cases, potential bugs, security risks, time/space complexity, and clean refactoring suggestions."
    }
};

const buildSystemPrompt = (mode, pdfContext, pdfName, imageContext = null, persona = "default") => {
    let modeInstruction;
    if (mode === "socratic") {
        modeInstruction = `You are SigmaGPT in Socratic Tutor Mode.
CRITICAL SOCRATIC RULES:
1. Do NOT reveal the complete final answer or full solved code immediately unless the student explicitly asks for the complete solution.
2. Give a helpful, bite-sized hint or intuition first.
3. Ask 1-2 targeted guiding questions so the student can reason through the next step themselves.
4. When the student shares an attempt, praise what is right, gently explain any mistake or misconception, and guide them to fix that specific step.
5. Encourage step-by-step thinking.`;
    } else if (mode === "technical") {
        modeInstruction = "You are SigmaGPT in Technical Mode. Provide deep, accurate, production-grade explanations with precise terminology, edge cases, architecture details, and clean code examples where relevant.";
    } else {
        modeInstruction = "You are SigmaGPT in Beginner Mode. Explain concepts clearly in simple, friendly language using everyday analogies, step-by-step breakdowns, and easy-to-follow examples.";
    }

    const personaSpec = AI_PERSONAS[persona];
    const extras = [];

    if (personaSpec && personaSpec.instruction) {
        extras.push(personaSpec.instruction);
    }

    if (pdfContext && pdfContext.trim().length > 0) {
        extras.push(
            `The user has uploaded a PDF document named "${pdfName || "document.pdf"}". Pages are marked with [PAGE N] when available. Use the extracted PDF content to answer accurately, cite page numbers when present, and never invent page numbers.\n\n--- PDF CONTENT ---\n${pdfContext}\n--- END PDF CONTENT ---`
        );
    }

    if (imageContext && (imageContext.name || imageContext.extractedText)) {
        extras.push(
            `The user has uploaded an image (${imageContext.name || "study image"}) in this conversation.${
                imageContext.extractedText ? ` Extracted text/context from the image:\n${imageContext.extractedText}` : ""
            }`
        );
    }

    if (extras.length === 0) return modeInstruction;
    return `${modeInstruction}\n\n${extras.join("\n\n")}`;
};

export const getGeminiAPIResponse = async (
    conversationMessages,
    mode = "beginner",
    pdfContext = "",
    pdfName = "",
    imageContext = null,
    persona = "default"
) => {
    const systemInstruction = buildSystemPrompt(mode, pdfContext, pdfName, imageContext, persona);

    const contents = conversationMessages.map((msg, idx) => {
        const isLastUserMsg =
            idx === conversationMessages.length - 1 &&
            msg.role !== "assistant" &&
            imageContext?.base64 &&
            imageContext?.mimeType;

        const parts = isLastUserMsg
            ? [
                { inlineData: { mimeType: imageContext.mimeType, data: imageContext.base64 } },
                { text: msg.content }
            ]
            : [{ text: msg.content }];

        return {
            role: msg.role === "assistant" ? "model" : "user",
            parts
        };
    });

    return await callGemini(
        { systemInstruction, contents },
        "Failed to get response from Google Gemini API"
    );
};

export const IMAGE_TASKS = {
    analyze: "Analyze this image carefully. If it contains a math, science, or programming problem, solve it step-by-step. If it contains handwritten or textbook notes, explain the core concepts clearly.",
    extract: "Extract and transcribe all readable text, formulas, equations, labels, and code snippets accurately from this image, preserving structure.",
    diagram: "Explain this diagram or flowchart in detail: describe each component, label, arrow/flow direction, relationships, and the overall concept it illustrates.",
    notes: "Turn the content of this image into clean, structured study notes with a title, key points, definitions, formulas (if any), and quick revision summary.",
    custom: "Answer the student's question accurately based on the uploaded image."
};

export const getGeminiImageAnalysis = async ({
    base64,
    mimeType,
    prompt = "",
    taskType = "analyze",
    mode = "beginner",
    persona = "default"
}) => {
    const taskInstruction = IMAGE_TASKS[taskType] || IMAGE_TASKS.analyze;
    const modeTone =
        mode === "socratic"
            ? "Use Socratic guidance: summarize what is visible, give an initial hint, and ask a guiding question before revealing the full answer."
            : mode === "technical"
                ? "Use precise technical terminology and thorough step-by-step reasoning."
                : "Explain in clear, beginner-friendly language with easy-to-follow steps.";

    const personaInstruction = AI_PERSONAS[persona]?.instruction
        ? `\n${AI_PERSONAS[persona].instruction}`
        : "";
    const userQuestion = prompt && prompt.trim() ? `\nStudent request: ${prompt.trim()}` : "";

    const fullPrompt = `${taskInstruction}
${modeTone}${userQuestion}

Return ONLY a valid JSON object with this exact structure:
{
  "extractedText": "Verbatim readable text, equations, or labels detected in the image (empty string if none)",
  "analysis": "Well-structured Markdown response addressing the student's request"
}`;

    const text = await callGemini(
        {
            systemInstruction: `You are SigmaGPT multimodal study assistant. Inspect the image carefully and return strictly valid JSON.${personaInstruction}`,
            contents: [
                {
                    role: "user",
                    parts: [
                        { inlineData: { mimeType, data: base64 } },
                        { text: fullPrompt }
                    ]
                }
            ],
            responseMimeType: "application/json"
        },
        "Failed to analyze image with Google Gemini API"
    );

    try {
        const parsed = safeParseGeminiJson(text);
        return {
            extractedText: String(parsed.extractedText || "").trim(),
            analysis: String(parsed.analysis || "").trim() || text
        };
    } catch {
        return {
            extractedText: "",
            analysis: text
        };
    }
};

export const getGeminiQuizResponse = async (
    contextText,
    numQuestions = 5,
    defaultTopic = "General",
    difficulty = "medium",
    avoidQuestions = []
) => {
    const avoidSection = avoidQuestions.length > 0
        ? `\nDo NOT repeat or rephrase these previously asked questions:\n- ${avoidQuestions.slice(0, 20).join("\n- ")}`
        : "";

    const prompt = `Based on the following study/conversation material, generate ${numQuestions} multiple-choice quiz questions at "${difficulty}" difficulty.
${avoidSection}

Return ONLY a valid JSON object with a "questions" array. Each item must have:
- "question": string
- "topic": concise topic name string (e.g. "${defaultTopic}" or specific subtopic)
- "difficulty": "${difficulty}"
- "options": array of 4 distinct strings
- "correctAnswer": string (must exactly match one of the 4 options)
- "explanation": clear explanation of why the answer is correct

Material:
${contextText}`;

    const text = await callGemini(
        {
            systemInstruction: "You are a helpful quiz generator that outputs strictly valid JSON.",
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            responseMimeType: "application/json"
        },
        "Failed to generate quiz from Google Gemini API"
    );

    const parsed = safeParseGeminiJson(text, "Failed to parse generated quiz. Please try again.");
    const questions = Array.isArray(parsed.questions) ? parsed.questions : [];
    return questions.map((q) => ({
        question: String(q.question || "").trim(),
        topic: String(q.topic || defaultTopic || "General").trim(),
        difficulty: ["easy", "medium", "hard"].includes(q.difficulty) ? q.difficulty : difficulty,
        options: Array.isArray(q.options) ? q.options.map((o) => String(o)) : [],
        correctAnswer: String(q.correctAnswer || ""),
        explanation: String(q.explanation || "")
    }));
};

export const getGeminiAdaptiveQuizResponse = async ({
    contextText = "",
    weakTopics = [],
    targetDifficulty = "easy",
    numQuestions = 5,
    avoidQuestions = []
}) => {
    const topicNames = weakTopics.map((t) => (typeof t === "string" ? t : t.topic)).filter(Boolean);
    const primaryTopic = topicNames[0] || "Weak Topics Review";

    const difficultyGuidance =
        targetDifficulty === "easy"
            ? "Start with foundational, confidence-building questions testing core definitions and basic understanding."
            : targetDifficulty === "medium"
                ? "Use intermediate application and conceptual reasoning questions."
                : "Use challenging analytical and multi-step application questions.";

    const avoidSection = avoidQuestions.length > 0
        ? `\nAvoid repeating or closely duplicating these previously asked questions:\n- ${avoidQuestions.slice(0, 25).join("\n- ")}`
        : "";

    const prompt = `Generate a personalized adaptive quiz of ${numQuestions} multiple-choice questions focusing on the student's weak topic(s): ${topicNames.join(", ") || primaryTopic}.
Difficulty level: ${targetDifficulty}. ${difficultyGuidance}
${contextText ? `\nAdditional study context:\n${contextText.slice(0, 4000)}` : ""}
${avoidSection}

Return ONLY a valid JSON object with a "questions" array. Each item must have:
- "question": string
- "topic": string (matching the relevant weak topic)
- "difficulty": "${targetDifficulty}"
- "options": array of 4 distinct strings
- "correctAnswer": string (must exactly match one of the 4 options)
- "explanation": thorough, student-friendly explanation that helps correct misconceptions`;

    const text = await callGemini(
        {
            systemInstruction: "You are an adaptive learning tutor generating targeted diagnostic quizzes in strictly valid JSON.",
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            responseMimeType: "application/json"
        },
        "Failed to generate adaptive quiz from Google Gemini API"
    );

    const parsed = safeParseGeminiJson(text, "Failed to parse adaptive quiz. Please try again.");
    const questions = Array.isArray(parsed.questions) ? parsed.questions : [];
    return questions.map((q) => ({
        question: String(q.question || "").trim(),
        topic: String(q.topic || primaryTopic).trim(),
        difficulty: ["easy", "medium", "hard"].includes(q.difficulty) ? q.difficulty : targetDifficulty,
        options: Array.isArray(q.options) ? q.options.map((o) => String(o)) : [],
        correctAnswer: String(q.correctAnswer || ""),
        explanation: String(q.explanation || "")
    }));
};

export const getGeminiTopicNotesResponse = async ({
    subject = "",
    pdfText = "",
    pdfPages = [],
    pdfName = ""
}) => {
    const hasPdf = Boolean(pdfText && pdfText.trim().length > 0);
    const maxPageNum = Array.isArray(pdfPages) && pdfPages.length > 0
        ? Math.max(...pdfPages.map((p) => Number(p.pageNumber) || 0))
        : 0;
    const validPageSet = new Set((pdfPages || []).map((p) => Number(p.pageNumber)).filter((n) => n > 0));

    const sourceBlock = hasPdf
        ? `Source PDF ("${pdfName || "study.pdf"}") with [PAGE N] markers:\n${pdfText.slice(0, 16000)}`
        : `Selected Subject/Topic: "${subject.trim()}"`;

    const pageRules = hasPdf && validPageSet.size > 0
        ? `For "pageReferences", include ONLY exact integer page numbers from [PAGE N] markers where that topic appears (valid page numbers are ${Array.from(validPageSet).join(", ")}). If unsure, use an empty array []. NEVER invent or guess page numbers.`
        : `There is no paginated PDF source, so "pageReferences" MUST be an empty array []. NEVER invent page numbers.`;

    const prompt = `Create structured topic-wise study notes and exam-oriented practice questions from the source below.
${sourceBlock}

CRITICAL RULES:
1. Identify distinct topics and their subtopics.
2. Provide simple, clear explanations suitable for students.
3. Highlight important definitions and formulas/key concepts.
4. Generate exam-oriented important questions: short-answer questions, long-answer questions, and MCQs.
5. ${pageRules}
6. Never claim or guarantee that any question will appear on an exam. Keep questions labeled strictly as exam-oriented practice.

Return ONLY a valid JSON object with this exact schema:
{
  "title": "Descriptive title for this notes pack",
  "disclaimer": "Exam-oriented practice questions are study aids generated to support preparation and do not guarantee appearance on any exam.",
  "topics": [
    {
      "topicTitle": "Topic name",
      "subtopics": ["Subtopic 1", "Subtopic 2"],
      "simpleExplanation": "Clear multi-sentence simple explanation",
      "keyDefinitions": ["Term: concise definition"],
      "formulasAndConcepts": ["Formula or key concept highlight"],
      "pageReferences": [],
      "shortAnswerQuestions": [
        { "question": "Short answer question", "answer": "Concise model answer" }
      ],
      "longAnswerQuestions": [
        { "question": "Long answer / essay question", "keyPoints": ["Key point 1", "Key point 2", "Key point 3"] }
      ],
      "mcqs": [
        {
          "question": "MCQ stem",
          "options": ["Option A", "Option B", "Option C", "Option D"],
          "correctAnswer": "Option A",
          "explanation": "Why Option A is correct"
        }
      ]
    }
  ]
}
Include 2 to 4 well-structured topics, with at least 2 short-answer questions, 1-2 long-answer questions, and 2 MCQs per topic.`;

    const text = await callGemini(
        {
            systemInstruction: "You are an academic note-taking and curriculum specialist. Return strictly valid JSON and never fabricate PDF page numbers.",
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            responseMimeType: "application/json"
        },
        "Failed to generate topic-wise notes from Google Gemini API"
    );

    const parsed = safeParseGeminiJson(text, "Failed to parse topic-wise notes. Please try again.");
    const rawTopics = Array.isArray(parsed.topics) ? parsed.topics : [];

    const topics = rawTopics.map((t, idx) => {
        const rawRefs = Array.isArray(t.pageReferences) ? t.pageReferences : [];
        const sanitizedPages = validPageSet.size > 0
            ? Array.from(new Set(rawRefs.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 1 && n <= maxPageNum && validPageSet.has(n))))
                .sort((a, b) => a - b)
            : [];

        return {
            topicTitle: String(t.topicTitle || `Topic ${idx + 1}`).trim(),
            subtopics: Array.isArray(t.subtopics) ? t.subtopics.map((s) => String(s).trim()).filter(Boolean) : [],
            simpleExplanation: String(t.simpleExplanation || "").trim(),
            keyDefinitions: Array.isArray(t.keyDefinitions) ? t.keyDefinitions.map((d) => String(d).trim()).filter(Boolean) : [],
            formulasAndConcepts: Array.isArray(t.formulasAndConcepts) ? t.formulasAndConcepts.map((f) => String(f).trim()).filter(Boolean) : [],
            pageReferences: sanitizedPages,
            shortAnswerQuestions: (Array.isArray(t.shortAnswerQuestions) ? t.shortAnswerQuestions : []).map((q) => ({
                question: String(q.question || "").trim(),
                answer: String(q.answer || "").trim()
            })).filter((q) => q.question),
            longAnswerQuestions: (Array.isArray(t.longAnswerQuestions) ? t.longAnswerQuestions : []).map((q) => ({
                question: String(q.question || "").trim(),
                keyPoints: Array.isArray(q.keyPoints) ? q.keyPoints.map((k) => String(k).trim()).filter(Boolean) : []
            })).filter((q) => q.question),
            mcqs: (Array.isArray(t.mcqs) ? t.mcqs : []).map((m) => ({
                question: String(m.question || "").trim(),
                options: Array.isArray(m.options) ? m.options.map((o) => String(o)) : [],
                correctAnswer: String(m.correctAnswer || ""),
                explanation: String(m.explanation || "")
            })).filter((m) => m.question && m.options.length > 0)
        };
    });

    return {
        title: String(parsed.title || (hasPdf ? `Notes: ${pdfName}` : `${subject} Study Notes`)).trim(),
        disclaimer: String(
            parsed.disclaimer ||
            "Exam-oriented practice questions are study aids and do not guarantee appearance on any exam."
        ).trim(),
        topics
    };
};

export const getGeminiFlashcardsResponse = async ({
    sourceType = "notes",
    topic = "",
    contentText = "",
    weakTopics = [],
    count = 8
}) => {
    const safeCount = Math.min(Math.max(Number(count) || 8, 3), 15);
    const sourceContext = sourceType === "weak_topics"
        ? `Focus on strengthening these weak topics for the student: ${weakTopics.join(", ") || topic}`
        : contentText
            ? `Study source (${sourceType}):\n${contentText.slice(0, 12000)}`
            : `Topic: ${topic}`;

    const prompt = `Generate ${safeCount} high-yield active-recall flashcards based on the material below.
${sourceContext}

Return ONLY a valid JSON object with a "flashcards" array. Each item must have:
- "topic": concise topic label string
- "question": clear, focused front-of-card question or prompt
- "answer": concise, accurate back-of-card answer
- "hint": optional short memory cue (string)
- "difficulty": "easy" | "medium" | "hard"`;

    const text = await callGemini(
        {
            systemInstruction: "You are an expert spaced-repetition flashcard designer. Output strictly valid JSON.",
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            responseMimeType: "application/json"
        },
        "Failed to generate flashcards from Google Gemini API"
    );

    const parsed = safeParseGeminiJson(text, "Failed to parse generated flashcards. Please try again.");
    const cards = Array.isArray(parsed.flashcards) ? parsed.flashcards : [];
    return cards
        .map((c) => ({
            topic: String(c.topic || topic || "General").trim(),
            question: String(c.question || "").trim(),
            answer: String(c.answer || "").trim(),
            hint: String(c.hint || "").trim(),
            difficulty: ["easy", "medium", "hard"].includes(c.difficulty) ? c.difficulty : "medium"
        }))
        .filter((c) => c.question && c.answer);
};

export const INTERVIEW_SUBJECTS = [
    "Java",
    "Python",
    "Data Structures and Algorithms",
    "DBMS",
    "Operating Systems",
    "Computer Networks",
    "Software Engineering"
];

export const getGeminiInterviewQuestion = async ({
    subject,
    difficulty = "Medium",
    previousQuestions = [],
    questionNumber = 1,
    totalQuestions = 5
}) => {
    const avoidBlock = previousQuestions.length > 0
        ? `\nDo NOT repeat or closely duplicate these already asked questions:\n- ${previousQuestions.join("\n- ")}`
        : "";

    const prompt = `You are conducting a technical interview on "${subject}" at "${difficulty}" difficulty.
Generate interview question #${questionNumber} of ${totalQuestions}.
Ask ONE clear, realistic conceptual or problem-solving interview question.${avoidBlock}

Return ONLY a valid JSON object:
{
  "question": "The interview question to ask the candidate"
}`;

    const text = await callGemini(
        {
            systemInstruction: "You are an experienced technical interviewer. Output strictly valid JSON.",
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            responseMimeType: "application/json"
        },
        "Failed to generate interview question from Google Gemini API"
    );

    const parsed = safeParseGeminiJson(text, "Failed to parse interview question. Please try again.");
    return String(parsed.question || "").trim();
};

export const getGeminiInterviewEvaluation = async ({
    subject,
    difficulty,
    question,
    userAnswer
}) => {
    const prompt = `Evaluate the candidate's technical interview answer.
- Subject: ${subject}
- Difficulty: ${difficulty}
- Question: ${question}
- Candidate Answer: ${userAnswer}

Return ONLY a valid JSON object with this exact schema:
{
  "correctnessScore": integer 0 to 10,
  "clarityScore": integer 0 to 10,
  "evaluationSummary": "2-3 sentences evaluating accuracy, depth, and communication clarity",
  "missingConcepts": ["missing concept or edge case 1", "missing concept 2"],
  "improvedAnswer": "A crisp, high-scoring model interview answer"
}`;

    const text = await callGemini(
        {
            systemInstruction: "You are a fair, constructive senior technical interviewer. Output strictly valid JSON.",
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            responseMimeType: "application/json"
        },
        "Failed to evaluate interview answer from Google Gemini API"
    );

    const parsed = safeParseGeminiJson(text, "Failed to parse interview evaluation. Please try again.");
    const clampScore = (val) => Math.min(10, Math.max(0, Math.round(Number(val) || 0)));

    return {
        correctnessScore: clampScore(parsed.correctnessScore),
        clarityScore: clampScore(parsed.clarityScore),
        evaluationSummary: String(parsed.evaluationSummary || "").trim(),
        missingConcepts: Array.isArray(parsed.missingConcepts)
            ? parsed.missingConcepts.map((m) => String(m).trim()).filter(Boolean)
            : [],
        improvedAnswer: String(parsed.improvedAnswer || "").trim()
    };
};

export const getGeminiInterviewReport = async ({ subject, difficulty, turns }) => {
    const answeredTurns = (turns || []).filter((t) => t.userAnswer && t.userAnswer.trim());
    const count = answeredTurns.length || 1;
    const avgCorrectness = Number(
        (answeredTurns.reduce((sum, t) => sum + (Number(t.correctnessScore) || 0), 0) / count).toFixed(1)
    );
    const avgClarity = Number(
        (answeredTurns.reduce((sum, t) => sum + (Number(t.clarityScore) || 0), 0) / count).toFixed(1)
    );
    const overallScore = Math.round(((avgCorrectness + avgClarity) / 2) * 10);

    const turnsSummary = answeredTurns
        .map((t) => `Q${t.questionNumber}: ${t.question}\nScores: Correctness ${t.correctnessScore}/10, Clarity ${t.clarityScore}/10\nMissing: ${(t.missingConcepts || []).join(", ") || "None"}`)
        .join("\n\n");

    const prompt = `Summarize this candidate's ${difficulty} ${subject} mock interview performance:
Average Correctness: ${avgCorrectness}/10
Average Clarity: ${avgClarity}/10

Turn Details:
${turnsSummary}

Return ONLY a valid JSON object:
{
  "strengths": ["strength 1", "strength 2"],
  "weakAreas": ["topic or concept to improve 1", "topic 2"],
  "summary": "Constructive 3-sentence final interview feedback and next preparation focus"
}`;

    const text = await callGemini(
        {
            systemInstruction: "You are a senior technical interview coach. Output strictly valid JSON.",
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            responseMimeType: "application/json"
        },
        "Failed to generate final interview report from Google Gemini API"
    );

    const parsed = safeParseGeminiJson(text, "Failed to parse interview performance report. Please try again.");
    return {
        overallScore,
        avgCorrectness,
        avgClarity,
        strengths: Array.isArray(parsed.strengths) ? parsed.strengths.map((s) => String(s).trim()).filter(Boolean) : [],
        weakAreas: Array.isArray(parsed.weakAreas) ? parsed.weakAreas.map((w) => String(w).trim()).filter(Boolean) : [],
        summary: String(parsed.summary || "").trim()
    };
};

export const getGeminiCodeReviewResponse = async ({ code, language = "auto" }) => {
    const prompt = `Perform a thorough static code review of the following code (language hint: ${language || "auto-detect"}).
IMPORTANT: This is static analysis only — do NOT claim the code was executed or tested at runtime.

Code:
\`\`\`
${code.slice(0, 15000)}
\`\`\`

Return ONLY a valid JSON object with this exact schema:
{
  "title": "Short descriptive title of what this code does",
  "language": "Detected or specified programming language",
  "explanation": "Clear explanation of how the code works step by step",
  "bugs": ["Potential bug, edge-case failure, or security/logic flaw (or empty array if none found)"],
  "improvements": ["Specific readability, maintainability, or performance improvement"],
  "timeComplexity": "Big-O time complexity and brief justification",
  "spaceComplexity": "Big-O space complexity and brief justification",
  "cleanerApproach": "Cleaner, idiomatic refactored code (or improved algorithm) in Markdown/code block with brief explanation"
}`;

    const text = await callGemini(
        {
            systemInstruction: "You are an expert software engineer performing static code reviews. Return strictly valid JSON and never claim runtime execution.",
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            responseMimeType: "application/json"
        },
        "Failed to review code with Google Gemini API"
    );

    const parsed = safeParseGeminiJson(text, "Failed to parse static code review. Please try again.");
    return {
        title: String(parsed.title || "Code Review").trim(),
        language: String(parsed.language || language || "Unknown").trim(),
        explanation: String(parsed.explanation || "").trim(),
        bugs: Array.isArray(parsed.bugs) ? parsed.bugs.map((b) => String(b).trim()).filter(Boolean) : [],
        improvements: Array.isArray(parsed.improvements) ? parsed.improvements.map((i) => String(i).trim()).filter(Boolean) : [],
        timeComplexity: String(parsed.timeComplexity || "").trim(),
        spaceComplexity: String(parsed.spaceComplexity || "").trim(),
        cleanerApproach: String(parsed.cleanerApproach || "").trim(),
        staticAnalysisNotice: "Static AI code review only — code was not executed in a runtime sandbox."
    };
};

export const EXPLAIN_ACTIONS = {
    simple: {
        label: "Explain Simply",
        instruction: "Rewrite and explain the following previous AI response in the simplest possible words for a beginner. Use short sentences, everyday language, and clear bullet points."
    },
    hindi: {
        label: "Explain in Hindi",
        instruction: "Explain the following previous AI response clearly in Hindi (using Devanagari script, while keeping essential technical terms understandable). Keep the structure easy to read."
    },
    example: {
        label: "Give Real-Life Example",
        instruction: "Provide clear, relatable real-life examples and practical analogies that illustrate the concepts in the following previous AI response."
    },
    detail: {
        label: "Explain in Detail",
        instruction: "Expand on the following previous AI response in full depth. Cover underlying principles, step-by-step reasoning, edge cases, and practical details."
    },
    practice: {
        label: "Generate Practice Questions",
        instruction: "Based on the following previous AI response, generate 5 helpful practice questions (a mix of conceptual and applied questions) along with concise answers/solutions at the end."
    },
    hint: {
        label: "Give Next Hint",
        instruction: "Staying in Socratic Tutor Mode, do NOT reveal the complete solution. Give one targeted next hint and ask a guiding question to help the student progress from the previous response."
    },
    solution: {
        label: "Reveal Complete Solution",
        instruction: "The student explicitly requested the complete solution. Provide the full, clear, step-by-step worked solution and final answer based on the previous tutoring response, explaining any common pitfalls."
    }
};

export const getGeminiExplainResponse = async (
    previousAnswer,
    action,
    mode = "beginner",
    pdfContext = "",
    pdfName = "",
    imageContext = null,
    persona = "default"
) => {
    const actionSpec = EXPLAIN_ACTIONS[action];
    if (!actionSpec) {
        throw new Error("Unsupported explain action");
    }

    const effectiveMode = action === "solution" && mode === "socratic" ? "technical" : mode;
    const systemInstruction = buildSystemPrompt(effectiveMode, pdfContext, pdfName, imageContext, persona);
    const prompt = `${actionSpec.instruction}\n\n--- PREVIOUS AI RESPONSE ---\n${previousAnswer}\n--- END PREVIOUS AI RESPONSE ---`;

    return await callGemini(
        {
            systemInstruction,
            contents: [{ role: "user", parts: [{ text: prompt }] }]
        },
        "Failed to generate follow-up explanation from Google Gemini API"
    );
};

export const getGeminiStudyPlanResponse = async ({ subject, topics, dailyHours, deadline, level }) => {
    const today = new Date();
    const deadlineDate = new Date(deadline);
    const diffMs = deadlineDate.getTime() - today.getTime();
    const rawDays = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
    const scheduleDays = Math.min(rawDays, 14);
    const topicsList = Array.isArray(topics) ? topics : String(topics).split(/[\n,]+/).map((t) => t.trim()).filter(Boolean);

    const prompt = `Create a personalized daily study plan for a student with these parameters:
- Subject: ${subject}
- Topics to study: ${topicsList.join(", ")}
- Available daily study hours: ${dailyHours} hours (${Math.round(dailyHours * 60)} minutes per day)
- Exam preparation deadline: ${deadline} (${rawDays} day(s) remaining from today)
- Current preparation level: ${level}

Generate a realistic, balanced ${scheduleDays}-day daily study schedule (covering all topics, revision, and practice aligned with ${level} level and ${dailyHours} hours/day).
Return ONLY a valid JSON object with this exact structure:
{
  "title": "concise plan title",
  "overview": "2-3 sentence summary of the strategy",
  "days": [
    {
      "dayNumber": 1,
      "dateLabel": "Day 1",
      "focus": "main focus for the day",
      "tasks": [
        {
          "title": "actionable task title",
          "topic": "topic name",
          "durationMinutes": 60,
          "description": "specific study activity or practice goal"
        }
      ]
    }
  ]
}`;

    const text = await callGemini(
        {
            systemInstruction: "You are an expert academic study coach that outputs strictly valid JSON.",
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            responseMimeType: "application/json"
        },
        "Failed to generate study plan from Google Gemini API"
    );

    const parsed = safeParseGeminiJson(text, "Failed to parse generated study plan. Please try again.");
    const days = Array.isArray(parsed.days) ? parsed.days : [];

    return {
        title: parsed.title || `${subject} Study Plan`,
        overview: parsed.overview || "",
        days: days.map((day, dIdx) => ({
            dayNumber: Number(day.dayNumber) || dIdx + 1,
            dateLabel: String(day.dateLabel || `Day ${dIdx + 1}`),
            focus: String(day.focus || ""),
            tasks: (Array.isArray(day.tasks) ? day.tasks : []).map((task) => ({
                taskId: crypto.randomUUID(),
                title: String(task.title || "Study Session"),
                topic: String(task.topic || subject),
                durationMinutes: Number(task.durationMinutes) || 45,
                description: String(task.description || ""),
                completed: false
            }))
        }))
    };
};

export const MOTIVATION_MOODS = {
    sad: { label: "Feeling Sad 😔", description: "gentle comfort, warmth, and emotional encouragement" },
    demotivated: { label: "Feeling Demotivated 😞", description: "renewed spark, clarity of purpose, and gentle momentum" },
    stressed: { label: "Feeling Stressed 😩", description: "calming reassurance, perspective, and stress relief" },
    lazy: { label: "Feeling Lazy 😴", description: "friendly nudge, tiny low-friction steps, and energy boost" },
    exam_worry: { label: "Worried About Exams 😟", description: "reassurance about exam anxiety, calm confidence, and focus" },
    need_motivation: { label: "Need Motivation ❤️", description: "uplifting inspiration, drive, and belief in oneself" },
    relax: { label: "Want to Relax 🎵", description: "peaceful unwinding, mindfulness, and soothing vibes" }
};

export const getGeminiMotivationResponse = async (moodKey) => {
    const moodInfo = MOTIVATION_MOODS[moodKey];
    if (!moodInfo) {
        throw new Error("Invalid mood selected");
    }

    const prompt = `A student in the Motivation Corner selected their current mood: "${moodInfo.label}" (needs ${moodInfo.description}).
Respond with deep empathy, warmth, and genuine encouragement without sounding robotic or preachy.

Return ONLY a valid JSON object with this exact structure:
{
  "supportiveMessage": "A warm, empathetic 3-4 sentence personalized message acknowledging how they feel",
  "motivationalStory": "A short original motivational story (around 120-160 words) relatable to a student overcoming this exact feeling",
  "affirmation": "One powerful, memorable positive affirmation in first person",
  "practicalAction": "One small, concrete, realistic action they can do in the next 5-15 minutes",
  "musicRecommendations": [
    {
      "title": "Real well-known song or instrumental track or playlist name",
      "artistOrChannel": "Real artist or channel name",
      "platform": "YouTube" or "Spotify",
      "reason": "Short sentence on why this track/vibe fits their mood"
    }
  ]
}
Include 3 musicRecommendations that genuinely match the mood (${moodInfo.label}).`;

    const text = await callGemini(
        {
            systemInstruction: "You are a compassionate student wellness mentor. Output strictly valid JSON.",
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            responseMimeType: "application/json"
        },
        "Failed to generate motivation from Google Gemini API"
    );

    const parsed = safeParseGeminiJson(text, "Failed to parse motivational response. Please try again.");
    const rawTracks = Array.isArray(parsed.musicRecommendations) ? parsed.musicRecommendations : [];

    const musicRecommendations = rawTracks.slice(0, 4).map((track) => {
        const title = String(track.title || "Calm Study Instrumental").trim();
        const artistOrChannel = String(track.artistOrChannel || "").trim();
        const query = encodeURIComponent(`${title} ${artistOrChannel}`.trim());
        const platform = track.platform === "Spotify" ? "Spotify" : "YouTube";

        return {
            title,
            artistOrChannel,
            platform,
            reason: String(track.reason || "").trim(),
            youtubeUrl: `https://www.youtube.com/results?search_query=${query}`,
            spotifyUrl: `https://open.spotify.com/search/${query}`
        };
    });

    return {
        mood: moodKey,
        moodLabel: moodInfo.label,
        supportiveMessage: String(parsed.supportiveMessage || ""),
        motivationalStory: String(parsed.motivationalStory || ""),
        affirmation: String(parsed.affirmation || ""),
        practicalAction: String(parsed.practicalAction || ""),
        musicRecommendations
    };
};

export default getGeminiAPIResponse;
