import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "../hooks/AuthProvider";
import { supabase } from "../services/supabase";

type AccessState = "checking" | "allowed" | "denied";

export default function RequireAdmin({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const [access, setAccess] = useState<AccessState>("checking");

  useEffect(() => {
    let active = true;
    async function check() {
      if (!user) {
        setAccess("denied");
        return;
      }
      const { data, error } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();
      if (active) setAccess(!error && data?.role === "admin" ? "allowed" : "denied");
    }
    if (!loading) void check();
    return () => { active = false; };
  }, [user, loading]);

  if (loading || access === "checking") {
    return <div className="auth-loading" role="status">Checking administrator access...</div>;
  }
  if (!user) return <Navigate to="/login" replace />;
  if (access !== "allowed") {
    return (
      <main className="not-found">
        <ShieldAlert size={44} />
        <span>403</span>
        <h1>Administrator access required</h1>
        <p>This area is restricted to accounts that have been assigned the admin role by the project owner.</p>
        <Link className="admin-access-home" to="/">Back to Evently</Link>
      </main>
    );
  }
  return <>{children}</>;
}
