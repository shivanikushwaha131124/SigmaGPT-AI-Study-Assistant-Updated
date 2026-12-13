const DEPLOYED_BACKEND_URL = "https://sigma-gpt-ai-study-assistant-p6or.vercel.app";

const isLocalhostUrl = (url) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url);

const resolveApiBaseUrl = () => {
    const envUrl = (import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "");

    if (envUrl) {
        const isBrowser = typeof window !== "undefined";
        const browserHost = isBrowser ? window.location.hostname : "";
        const isRemoteBrowser = isBrowser && browserHost !== "localhost" && browserHost !== "127.0.0.1";

        if (!(isLocalhostUrl(envUrl) && (import.meta.env.PROD || isRemoteBrowser))) {
            return envUrl;
        }
    }

    if (typeof window !== "undefined") {
        const host = window.location.hostname;
        if (host === "sigma-gpt-ai-study-assistant-puoc.vercel.app" || host.endsWith(".vercel.app")) {
            return DEPLOYED_BACKEND_URL;
        }
    }

    return "";
};

export const API_BASE_URL = resolveApiBaseUrl();

export const getAuthHeaders = (isFormData = false) => {
    const token = localStorage.getItem("sigmagpt_token");
    const headers = {};
    if (!isFormData) {
        headers["Content-Type"] = "application/json";
    }
    if (token) {
        headers["Authorization"] = `Bearer ${token}`;
    }
    return headers;
};

export const parseApiResponse = async (response) => {
    if (
        response.status === 401 &&
        typeof window !== "undefined" &&
        localStorage.getItem("sigmagpt_token")
    ) {
        window.dispatchEvent(new CustomEvent("sigmagpt:unauthorized"));
    }

    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
        return await response.json();
    }
    const text = await response.text();
    if (!response.ok) {
        return { error: `Backend service unavailable (HTTP ${response.status}). Please try again later.` };
    }
    try {
        return JSON.parse(text);
    } catch {
        return { error: "Received an unexpected non-JSON response from the server." };
    }
};
