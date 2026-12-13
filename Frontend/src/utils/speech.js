export const isSpeechRecognitionSupported = () => {
    return typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
};

export const isSpeechSynthesisSupported = () => {
    return typeof window !== "undefined" && "speechSynthesis" in window;
};

export const stripMarkdownForSpeech = (text) => {
    return String(text || "")
        .replace(/```[\s\S]*?```/g, " code snippet omitted. ")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/[#*_~>]/g, " ")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
};

export const speakText = (text, { onStart, onEnd, onError } = {}) => {
    if (!isSpeechSynthesisSupported()) {
        onError?.("Text-to-speech is not supported in this browser.");
        return false;
    }

    const cleaned = stripMarkdownForSpeech(text);
    if (!cleaned) return false;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.rate = 1;
    utterance.onstart = () => onStart?.();
    utterance.onend = () => onEnd?.();
    utterance.onerror = () => onError?.("Unable to play voice output.");
    window.speechSynthesis.speak(utterance);
    return true;
};

export const stopSpeaking = () => {
    if (isSpeechSynthesisSupported()) {
        window.speechSynthesis.cancel();
    }
};

export const startVoiceRecognition = ({ onResult, onStart, onEnd, onError, lang = "en-US" } = {}) => {
    if (!isSpeechRecognitionSupported()) {
        onError?.("Voice input is unavailable in this browser. You can type your response instead (Chrome or Edge recommended for speech input).");
        return null;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.lang = lang;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => onStart?.();
    recognition.onend = () => onEnd?.();
    recognition.onerror = (event) => {
        if (event?.error === "not-allowed") {
            onError?.("Microphone permission denied. Please allow microphone access or type your input.");
        } else {
            onError?.("Voice recognition unavailable right now. Please type your input.");
        }
    };
    recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || "";
        if (transcript) {
            onResult?.(transcript);
        }
    };

    recognition.start();
    return recognition;
};
