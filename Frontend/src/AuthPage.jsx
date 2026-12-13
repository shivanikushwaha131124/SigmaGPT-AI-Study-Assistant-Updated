import { useState } from "react";
import { API_BASE_URL, parseApiResponse } from "./api.js";
import "./AuthPage.css";

function AuthPage({ onAuthSuccess }) {
    const [isSignup, setIsSignup] = useState(false);
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setLoading(true);

        const endpoint = isSignup ? "/api/auth/signup" : "/api/auth/login";
        const payload = isSignup ? { name, email, password } : { email, password };

        try {
            const response = await fetch(`${API_BASE_URL}${endpoint}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            const data = await parseApiResponse(response);

            if (!response.ok) {
                setError(data.error || `Authentication failed (HTTP ${response.status})`);
                return;
            }

            if (!data.token || !data.user) {
                setError("Authentication succeeded but session data was incomplete. Please try again.");
                return;
            }

            localStorage.setItem("sigmagpt_token", data.token);
            localStorage.setItem("sigmagpt_user", JSON.stringify(data.user));
            onAuthSuccess(data.user, data.token);
        } catch {
            setError("Unable to reach the backend server. Please check your connection or try again later.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="authContainer">
            <div className="authCard">
                <div className="authHeader">
                    <h1>SigmaGPT</h1>
                    <p>{isSignup ? "Create your account to start chatting" : "Welcome back! Sign in to continue"}</p>
                </div>

                {error && <div className="authError">{error}</div>}

                <form onSubmit={handleSubmit} className="authForm">
                    {isSignup && (
                        <div className="authField">
                            <label>Full Name</label>
                            <input
                                type="text"
                                placeholder="Enter your name"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                required
                            />
                        </div>
                    )}

                    <div className="authField">
                        <label>Email</label>
                        <input
                            type="email"
                            placeholder="Enter your email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                        />
                    </div>

                    <div className="authField">
                        <label>Password</label>
                        <input
                            type="password"
                            placeholder="Minimum 6 characters"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            minLength={6}
                            required
                        />
                    </div>

                    <button type="submit" className="authSubmitBtn" disabled={loading}>
                        {loading ? "Please wait..." : isSignup ? "Sign Up" : "Log In"}
                    </button>
                </form>

                <div className="authSwitch">
                    {isSignup ? "Already have an account?" : "Don't have an account?"}{" "}
                    <span onClick={() => { setIsSignup(!isSignup); setError(""); }}>
                        {isSignup ? "Log In" : "Sign Up"}
                    </span>
                </div>
            </div>
        </div>
    );
}

export default AuthPage;
