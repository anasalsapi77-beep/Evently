
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import { signUpWithEmail } from "../services/auth";

function SignUp() {
    const navigate = useNavigate();

    const [fullName, setFullName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError("");
        setMessage("");

        if (password.length < 8) {
            setError("Password must contain at least 8 characters.");
            return;
        }

        if (password !== confirmPassword) {
            setError("Passwords do not match.");
            return;
        }

        setLoading(true);

        try {
            const result = await signUpWithEmail(fullName, email, password);

            if (result.session) {
                navigate("/", { replace: true });
            } else {
                setMessage(
                    "Your account was created. Check your email for a confirmation link before signing in.",
                );
            }
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Unable to create your account.",
            );
        } finally {
            setLoading(false);
        }
    }

    return (
        <AuthLayout
            eyebrow="JOIN THE COMMUNITY"
            title="Create your account"
            description="Sign up to discover events and keep track of your tickets."
        >
            <form className="auth-form" onSubmit={handleSubmit}>
                <label htmlFor="signup-name">Full name</label>
                <input
                    id="signup-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Your full name"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    required
                />

                <label htmlFor="signup-email">Email address</label>
                <input
                    id="signup-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                />

                <label htmlFor="signup-password">Password</label>
                <input
                    id="signup-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    minLength={8}
                    required
                />

                <label htmlFor="signup-confirm">Confirm password</label>
                <input
                    id="signup-confirm"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Enter your password again"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    minLength={8}
                    required
                />

                {error && (
                    <div className="auth-error" role="alert">
                        {error}
                    </div>
                )}

                {message && (
                    <div className="auth-success" role="status">
                        {message}
                    </div>
                )}

                <button className="auth-submit" type="submit" disabled={loading}>
                    {loading ? "Creating account..." : "Create account"}
                </button>
            </form>

            <div className="auth-switch">
                Already have an account? <Link to="/login">Sign in</Link>
            </div>
        </AuthLayout>
    );
}

export default SignUp;
