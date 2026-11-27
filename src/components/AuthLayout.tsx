
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Ticket, Sparkles, CalendarDays, BookmarkCheck } from "lucide-react";

type AuthLayoutProps = {
    eyebrow: string;
    title: string;
    description: string;
    children: ReactNode;
};

function AuthLayout({
    eyebrow,
    title,
    description,
    children,
}: AuthLayoutProps) {
    return (
        <main className="auth-page">
            <aside className="auth-visual">
                <Link to="/" className="auth-brand">
                    <span><Ticket size={23} /></span>
                    evently<span className="auth-brand-dot">.</span>
                </Link>

                <div className="auth-visual-content">
                    <span className="auth-visual-kicker">
                        <Sparkles size={15} /> YOUR NEXT EXPERIENCE STARTS HERE
                    </span>

                    <h1>
                        Life is better
                        <br />
                        when you
                        <br />
                        <span>experience more.</span>
                    </h1>

                    <p>
                        Discover unforgettable events, meet people who share your
                        interests, and make memories worth keeping.
                    </p>
                    <div className="auth-visual-features" aria-label="Evently features">
                        <div className="auth-visual-feature">
                            <span><CalendarDays size={17} /></span>
                            <div><strong>Explore experiences</strong><small>Find events that fit your interests</small></div>
                        </div>
                        <div className="auth-visual-feature">
                            <span><BookmarkCheck size={17} /></span>
                            <div><strong>Keep it all together</strong><small>Manage bookings and ticket details</small></div>
                        </div>
                    </div>
                </div>

                <div className="auth-visual-footer">
                    Discover experiences. Create memories.
                </div>
            </aside>

            <section className="auth-main">
                <div className="auth-form-wrap">
                    <Link to="/" className="auth-mobile-brand">
                        <Ticket size={21} /> evently<span>.</span>
                    </Link>

                    <span className="auth-eyebrow">{eyebrow}</span>
                    <h2>{title}</h2>
                    <p className="auth-description">{description}</p>

                    {children}

                    <p className="auth-back-home">
                        <Link to="/">← Back to Evently</Link>
                    </p>
                </div>
            </section>
        </main>
    );
}

export default AuthLayout;
