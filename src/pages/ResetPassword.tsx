
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import { useAuth } from "../hooks/AuthProvider";
import { updatePassword } from "../services/auth";

function ResetPassword() {
    const navigate = useNavigate();
    const { session, loading: authLoading, clearRecoveryMode } = useAuth();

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
            await updatePassword(password);
            clearRecoveryMode();
            setMessage("Your password has been updated successfully.");

            window.setTimeout(() => {
                navigate("/", { replace: true });
            }, 1200);
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Unable to update your password.",
            );
        } finally {
            setLoading(false);
        }
    }

    if (authLoading) {
        return (
            <div className="auth-loading">
                Checking your password reset session...
            </div>
        );
    }

    if (!session) {
        return (
            <AuthLayout
                eyebrow="ACCOUNT RECOVERY"
                title="Reset link unavailable"
                description="You need to open a valid password reset link from your email before choosing a new password."
            >
                <div className="auth-success">
                    Request a new password reset link to continue.
                </div>
                <Link className="auth-submit auth-submit-link" to="/forgot-password">
                    Request another reset link
                </Link>
            </AuthLayout>
        );
    }

    return (
        <AuthLayout
            eyebrow="SECURE YOUR ACCOUNT"
            title="Choose a new password"
            description="Enter your new password below. Use at least 8 characters."
        >
            <form className="auth-form" onSubmit={handleSubmit}>
                <label htmlFor="new-password">New password</label>
                <input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    minLength={8}
                    required
                />

                <label htmlFor="confirm-new-password">Confirm new password</label>
                <input
                    id="confirm-new-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Enter the new password again"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    minLength={8}
                    required
                />

                {error && (
                    <div className="auth-error" role="alert">{error}</div>
                )}

                {message && (
                    <div className="auth-success" role="status">{message}</div>
                )}

                <button className="auth-submit" type="submit" disabled={loading}>
                    {loading ? "Updating password..." : "Update password"}
                </button>
            </form>
        </AuthLayout>
    );
}

export default ResetPassword;
