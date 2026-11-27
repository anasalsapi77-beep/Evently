
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
    ArrowLeft,
    Camera,
    LogOut,
    Save,
    UserRound,
    ShieldCheck,
    CalendarDays,
} from "lucide-react";

import { useAuth } from "../hooks/AuthProvider";
import { signOut } from "../services/auth";
import StripeConnectSettings from "../components/StripeConnectSettings";
import {
    getMyProfile,
    updateMyProfile,
    type Profile,
} from "../services/profile";

function ProfilePage() {
    const { user } = useAuth();
    const navigate = useNavigate();

    const [profile, setProfile] = useState<Profile | null>(null);
    const [fullName, setFullName] = useState("");
    const [avatarUrl, setAvatarUrl] = useState("");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    useEffect(() => {
        if (!user) return;

        let active = true;

        async function loadProfile() {
            try {
                const result = await getMyProfile(user!.id);

                if (!active) return;

                setProfile(result);
                setFullName(result.full_name);
                setAvatarUrl(result.avatar_url ?? "");
            } catch (err) {
                if (!active) return;

                setError(
                    err instanceof Error
                        ? err.message
                        : "Unable to load your profile.",
                );
            } finally {
                if (active) setLoading(false);
            }
        }

        loadProfile();

        return () => {
            active = false;
        };
    }, [user]);

    async function handleSave(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        if (!user) return;

        setError("");
        setMessage("");

        if (!fullName.trim()) {
            setError("Please enter your full name.");
            return;
        }

        if (avatarUrl.trim()) {
            try {
                const parsedUrl = new URL(avatarUrl.trim());

                if (!["http:", "https:"].includes(parsedUrl.protocol)) {
                    throw new Error("Invalid URL");
                }
            } catch {
                setError("Please enter a valid image URL.");
                return;
            }
        }

        setSaving(true);

        try {
            const updated = await updateMyProfile(
                user.id,
                fullName,
                avatarUrl,
            );

            setProfile(updated);
            setFullName(updated.full_name);
            setAvatarUrl(updated.avatar_url ?? "");
            setMessage("Your profile has been saved successfully.");
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to save your profile.",
            );
        } finally {
            setSaving(false);
        }
    }

    async function handleLogout() {
        setError("");

        try {
            await signOut();
            navigate("/login", { replace: true });
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Unable to sign out.",
            );
        }
    }

    if (loading) {
        return (
            <div className="auth-loading">
                Loading your profile...
            </div>
        );
    }

    return (
        <main className="profile-page">
            <header className="profile-header">
                <Link to="/" className="profile-brand">
                    <span><UserRound size={21} /></span>
                    evently<span>.</span>
                </Link>

                <button className="profile-back" onClick={() => navigate("/")}>
                    <ArrowLeft size={17} />
                    Home
                </button>
            </header>

            <section className="profile-container">
                <div className="profile-heading">
                    <span className="section-kicker">YOUR ACCOUNT</span>
                    <h1>My profile</h1>
                    <p>Manage your personal information and account details.</p>
                </div>

                <div className="profile-card">
                    <div className="profile-card-heading">
                        <div className="profile-avatar">
                            {avatarUrl ? (
                                <img
                                    src={avatarUrl}
                                    alt="Profile avatar"
                                    onError={(event) => {
                                        event.currentTarget.style.display = "none";
                                    }}
                                />
                            ) : (
                                <UserRound size={30} />
                            )}
                        </div>

                        <div>
                            <h2>{fullName || "Your profile"}</h2>
                            <p>{user?.email}</p>
                            <span className="profile-role">
                                {profile?.role ?? "user"}
                            </span>
                        </div>
                    </div>

                    <form className="profile-form" onSubmit={handleSave}>
                        <div className="profile-form-title">
                            <h3>Personal information</h3>
                            <p>Update the details associated with your account.</p>
                        </div>

                        <label htmlFor="profile-name">Full name</label>
                        <input
                            id="profile-name"
                            type="text"
                            value={fullName}
                            onChange={(event) => setFullName(event.target.value)}
                            placeholder="Your full name"
                            maxLength={100}
                            required
                        />

                        <label htmlFor="profile-avatar">
                            <Camera size={15} />
                            Profile image URL
                        </label>
                        <input
                            id="profile-avatar"
                            type="url"
                            value={avatarUrl}
                            onChange={(event) => setAvatarUrl(event.target.value)}
                            placeholder="https://example.com/image.jpg"
                        />

                        <p className="profile-note">
                            Image URLs must use HTTPS or HTTP. Image hosting can be added later.
                        </p>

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

                        <button
                            className="auth-submit profile-save"
                            type="submit"
                            disabled={saving}
                        >
                            <Save size={17} />
                            {saving ? "Saving..." : "Save changes"}
                        </button>
                    </form>

                    {(profile?.role === "organizer" || profile?.role === "admin") && <StripeConnectSettings />}

                    {profile?.role === "organizer" && (
                        <Link to="/organizer-dashboard" className="profile-dashboard-link"><CalendarDays size={17} /> Open organizer dashboard</Link>
                    )}
                    {profile?.role === "admin" && (
                        <Link to="/admin" className="profile-dashboard-link"><ShieldCheck size={17} /> Open admin dashboard</Link>
                    )}

                    <div className="profile-account-footer">
                        <div>
                            <strong>Account security</strong>
                            <p>Your account role is managed securely by the system.</p>
                        </div>

                        <button
                            type="button"
                            className="profile-logout"
                            onClick={handleLogout}
                        >
                            <LogOut size={16} />
                            Sign out
                        </button>
                    </div>
                </div>
            </section>
        </main>
    );
}

export default ProfilePage;
