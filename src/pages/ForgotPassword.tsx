
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import { requestPasswordReset } from "../services/auth";

function ForgotPassword() {
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError("");
        setMessage("");
        setLoading(true);

        try {
            await requestPasswordReset(email);
            setMessage(
                "If an account exists for this email, a password reset link will be sent. Please check your inbox.",
            );
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Unable to send reset email.",
            );
        } finally {
            setLoading(false);
        }
    }

    return (
        <AuthLayout
            eyebrow="ACCOUNT RECOVERY"
            title="Forgot your password?"
            description="Enter your email and we'll send you a link to reset your password."
        >
            <form className="auth-form" onSubmit={handleSubmit}>
                <label htmlFor="reset-email">Email address</label>
                <input
                    id="reset-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                />

                {error && (
                    <div className="auth-error" role="alert">{error}</div>
                )}

                {message && (
                    <div className="auth-success" role="status">{message}</div>
                )}

                <button className="auth-submit" type="submit" disabled={loading}>
                    {loading ? "Sending..." : "Send reset link"}
                </button>
            </form>

            <div className="auth-switch">
                Remember your password? <Link to="/login">Sign in</Link>
            </div>
        </AuthLayout>
    );
}

export default ForgotPassword;
