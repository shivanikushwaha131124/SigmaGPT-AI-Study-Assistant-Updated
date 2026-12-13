import './App.css';
import Sidebar from "./Sidebar.jsx";
import ChatWindow from "./ChatWindow.jsx";
import AuthPage from "./AuthPage.jsx";
import { MyContext } from "./MyContext.jsx";
import { API_BASE_URL, getAuthHeaders } from "./api.js";
import { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { v1 as uuidv1 } from "uuid";

const QuizModal = lazy(() => import("./QuizModal.jsx"));
const SavedAnswersView = lazy(() => import("./SavedAnswersView.jsx"));
const StudyPlanner = lazy(() => import("./StudyPlanner.jsx"));
const MotivationCorner = lazy(() => import("./MotivationCorner.jsx"));
const TopicNotesView = lazy(() => import("./TopicNotesView.jsx"));
const FlashcardsView = lazy(() => import("./FlashcardsView.jsx"));
const LearningDashboard = lazy(() => import("./LearningDashboard.jsx"));
const InterviewPractice = lazy(() => import("./InterviewPractice.jsx"));
const CodeReviewer = lazy(() => import("./CodeReviewer.jsx"));
const StudyLibrary = lazy(() => import("./StudyLibrary.jsx"));
const ContinueLearning = lazy(() => import("./ContinueLearning.jsx"));

function App() {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem("sigmagpt_user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      localStorage.removeItem("sigmagpt_user");
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem("sigmagpt_token") || null);
  const [theme, setTheme] = useState(() => localStorage.getItem("sigmagpt_theme") || "dark");
  const [answerMode, setAnswerMode] = useState("beginner");
  const [aiPersona, setAiPersona] = useState("default");
  const [isThreadImportant, setIsThreadImportant] = useState(false);
  const [activePdfName, setActivePdfName] = useState("");
  const [activeImageContext, setActiveImageContext] = useState(null);
  const [isQuizOpen, setIsQuizOpen] = useState(false);
  const [quizConfig, setQuizConfig] = useState({ mode: "standard", focusTopic: "" });
  const [activeView, setActiveView] = useState("chat");
  const [savedAnswers, setSavedAnswers] = useState([]);

  const [prompt, setPrompt] = useState("");
  const [reply, setReply] = useState(null);
  const [currThreadId, setCurrThreadId] = useState(uuidv1());
  const [prevChats, setPrevChats] = useState([]);
  const [newChat, setNewChat] = useState(true);
  const [allThreads, setAllThreads] = useState([]);
  const [threadsVersion, setThreadsVersion] = useState(0);
  const [analyticsVersion, setAnalyticsVersion] = useState(0);

  const triggerThreadsRefresh = useCallback(() => {
    setThreadsVersion((v) => v + 1);
  }, []);

  const triggerAnalyticsRefresh = useCallback(() => {
    setAnalyticsVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("sigmagpt_theme", theme);
  }, [theme]);

  const fetchSavedAnswers = useCallback(async () => {
    if (!token) {
      setSavedAnswers([]);
      return;
    }
    try {
      const response = await fetch(`${API_BASE_URL}/api/saved-answers`, {
        headers: getAuthHeaders()
      });
      if (!response.ok) return;
      const data = await response.json();
      setSavedAnswers(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Failed to fetch saved answers:", err);
    }
  }, [token]);

  useEffect(() => {
    fetchSavedAnswers();
  }, [fetchSavedAnswers]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  const openQuizModal = (mode = "standard", focusTopic = "") => {
    setQuizConfig({ mode, focusTopic });
    setIsQuizOpen(true);
  };

  const openThreadById = async (targetThreadId) => {
    setActiveView("chat");
    setCurrThreadId(targetThreadId);
    try {
      const response = await fetch(`${API_BASE_URL}/api/thread/${targetThreadId}`, {
        headers: getAuthHeaders()
      });
      if (!response.ok) return;
      const res = await response.json();
      setPrevChats(res.messages || []);
      setActivePdfName(res.pdfName || "");
      setActiveImageContext(res.imageContext || null);
      setAiPersona(res.persona || "default");
      setIsThreadImportant(Boolean(res.isImportant));
      setNewChat(false);
      setReply(null);
    } catch (err) {
      console.error("Failed to open thread:", err);
    }
  };

  const handleAuthSuccess = (loggedInUser, authToken) => {
    setUser(loggedInUser);
    setToken(authToken);
    setCurrThreadId(uuidv1());
    setPrevChats([]);
    setNewChat(true);
    setActivePdfName("");
    setActiveImageContext(null);
    setAiPersona("default");
    setIsThreadImportant(false);
    setActiveView("chat");
  };

  const handleLogout = useCallback(() => {
    localStorage.removeItem("sigmagpt_token");
    localStorage.removeItem("sigmagpt_user");
    setUser(null);
    setToken(null);
    setAllThreads([]);
    setPrevChats([]);
    setSavedAnswers([]);
    setNewChat(true);
    setActivePdfName("");
    setActiveImageContext(null);
    setAiPersona("default");
    setIsThreadImportant(false);
    setActiveView("chat");
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetch(`${API_BASE_URL}/api/auth/me`, { headers: getAuthHeaders() })
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 401) {
          handleLogout();
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (data?.user && !cancelled) {
            setUser(data.user);
            localStorage.setItem("sigmagpt_user", JSON.stringify(data.user));
          }
        }
      })
      .catch(() => {
        // Keep cached session if backend is temporarily unreachable
      });

    const onUnauthorized = () => handleLogout();
    window.addEventListener("sigmagpt:unauthorized", onUnauthorized);
    return () => {
      cancelled = true;
      window.removeEventListener("sigmagpt:unauthorized", onUnauthorized);
    };
  }, [token, handleLogout]);

  const providerValues = {
    user,
    token,
    theme,
    toggleTheme,
    answerMode, setAnswerMode,
    aiPersona, setAiPersona,
    isThreadImportant, setIsThreadImportant,
    activePdfName, setActivePdfName,
    activeImageContext, setActiveImageContext,
    isQuizOpen, setIsQuizOpen,
    openQuizModal,
    openThreadById,
    activeView, setActiveView,
    savedAnswers, setSavedAnswers,
    fetchSavedAnswers,
    handleLogout,
    prompt, setPrompt,
    reply, setReply,
    currThreadId, setCurrThreadId,
    newChat, setNewChat,
    prevChats, setPrevChats,
    allThreads, setAllThreads,
    threadsVersion, triggerThreadsRefresh,
    analyticsVersion, triggerAnalyticsRefresh
  };

  if (!token || !user) {
    return <AuthPage onAuthSuccess={handleAuthSuccess} />;
  }

  return (
    <div className='app'>
      <MyContext.Provider value={providerValues}>
        <Sidebar />
        {activeView === "chat" && <ChatWindow />}
        <Suspense fallback={<div className="lazyViewFallback">Loading view...</div>}>
          {activeView === "continue" && (
            <ContinueLearning
              onStartAdaptiveQuiz={(topic) => openQuizModal("adaptive", topic)}
              onStartTopicQuiz={(topic) => openQuizModal("standard", topic)}
            />
          )}
          {activeView === "library" && <StudyLibrary onOpenThread={openThreadById} />}
          {activeView === "interview" && <InterviewPractice />}
          {activeView === "codeReview" && <CodeReviewer />}
          {activeView === "dashboard" && (
            <LearningDashboard onStartAdaptiveQuiz={(topic) => openQuizModal("adaptive", topic)} />
          )}
          {activeView === "notes" && <TopicNotesView />}
          {activeView === "flashcards" && <FlashcardsView />}
          {activeView === "saved" && <SavedAnswersView />}
          {activeView === "study" && <StudyPlanner />}
          {activeView === "motivation" && <MotivationCorner />}
          {isQuizOpen && (
            <QuizModal
              initialMode={quizConfig.mode}
              initialTopic={quizConfig.focusTopic}
              onClose={() => setIsQuizOpen(false)}
            />
          )}
        </Suspense>
      </MyContext.Provider>
    </div>
  );
}

export default App;
