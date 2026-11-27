import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate } from "react-router-dom";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { useAuth } from "../hooks/AuthProvider";
import { supabase } from "../services/supabase";

type AccessState = "checking" | "allowed" | "denied";

function RequireOrganizer({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [access, setAccess] = useState<AccessState>("checking");
  const [upgrading, setUpgrading] = useState(false);
  const [upgradeError, setUpgradeError] = useState("");

  useEffect(() => {
    let active = true;

    async function checkRole() {
      if (!user) {
        setAccess("denied");
        return;
      }

      setAccess("checking");
      const { data, error } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();

      if (!active) return;
      setAccess(
        !error && (data?.role === "organizer" || data?.role === "admin")
          ? "allowed"
          : "denied",
      );
    }

    if (!authLoading) void checkRole();

    return () => {
      active = false;
    };
  }, [user, authLoading]);

  async function activateOrganizerAccess() {
    if (!user || upgrading) return;

    setUpgrading(true);
    setUpgradeError("");

    try {
      const { error } = await supabase.rpc("become_organizer");
      if (error) throw error;

      const { data, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      if (profileError) throw profileError;
      if (data.role !== "organizer" && data.role !== "admin") {
        throw new Error("Organizer access could not be verified. Please try again.");
      }

      setAccess("allowed");
    } catch (err) {
      setUpgradeError(
        err instanceof Error
          ? err.message
          : "Unable to activate organizer access. Please try again.",
      );
    } finally {
      setUpgrading(false);
    }
  }

  if (authLoading || access === "checking") {
    return <div className="auth-loading">Checking organizer access...</div>;
  }

  if (!user) return <Navigate to="/login" replace />;

  if (access !== "allowed") {
    return (
      <main className="not-found organizer-access-page">
        <span>403</span>
        <h1>Organizer access required</h1>
        <p>Activate organizer tools to create events and manage your bookings.</p>
        {upgradeError && <div className="auth-error" role="alert">{upgradeError}</div>}
        <div className="organizer-access-actions">
          <button type="button" onClick={() => void activateOrganizerAccess()} disabled={upgrading}>
            <ShieldCheck size={17} />
            {upgrading ? "Activating..." : "Become an organizer"}
            {!upgrading && <ArrowRight size={16} />}
          </button>
          <Link to="/profile">View my profile</Link>
          <Link to="/">Back to home</Link>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}

export default RequireOrganizer;
