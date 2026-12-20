
import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import { signInWithEmail } from "../services/auth";

function Login() {
    const navigate = useNavigate();
    const location = useLocation();
    const requestedPath = (location.state as { from?: unknown } | null)?.from;
    // Only follow plain in-app paths; never an external or protocol-relative URL.
    const destination =
        typeof requestedPath === "string" &&
        requestedPath.startsWith("/") &&
        !requestedPath.startsWith("//") &&
        !requestedPath.startsWith("/login")
            ? requestedPath
            : "/";

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError("");
        setLoading(true);

        try {
            await signInWithEmail(email, password);
            navigate(destination, { replace: true });
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Unable to sign in.",
            );
        } finally {
            setLoading(false);
        }
    }

    return (
        <AuthLayout
            eyebrow="WELCOME BACK"
            title="Sign in to Evently"
            description="Access your account and continue discovering experiences."
        >
            <form className="auth-form" onSubmit={handleSubmit}>
                <label htmlFor="login-email">Email address</label>
                <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                />

                <div className="auth-label-row">
                    <label htmlFor="login-password">Password</label>
                    <Link to="/forgot-password">Forgot password?</Link>
                </div>

                <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                />

                {error && (
                    <div className="auth-error" role="alert">
                        {error}
                    </div>
                )}

                <button className="auth-submit" type="submit" disabled={loading}>
                    {loading ? "Signing in..." : "Sign in"}
                </button>
            </form>

            <div className="auth-switch">
                Don't have an account? <Link to="/signup">Create account</Link>
            </div>
        </AuthLayout>
    );
}

export default Login;
