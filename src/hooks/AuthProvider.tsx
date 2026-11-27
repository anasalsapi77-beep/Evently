
import {
    createContext,
    useContext,
    useEffect,
    useState,
    type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "../services/supabase";

type AuthContextValue = {
    session: Session | null;
    user: User | null;
    loading: boolean;
    recoveryMode: boolean;
    clearRecoveryMode: () => void;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [session, setSession] = useState<Session | null>(null);
    const [loading, setLoading] = useState(true);
    const [recoveryMode, setRecoveryMode] = useState(false);

    useEffect(() => {
        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((event, nextSession) => {
            setSession(nextSession);
            setLoading(false);

            if (event === "PASSWORD_RECOVERY") {
                setRecoveryMode(true);
            }

            if (event === "SIGNED_OUT") {
                setRecoveryMode(false);
            }
        });

        return () => {
            subscription.unsubscribe();
        };
    }, []);

    const value: AuthContextValue = {
        session,
        user: session?.user ?? null,
        loading,
        recoveryMode,
        clearRecoveryMode: () => setRecoveryMode(false),
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);

    if (!context) {
        throw new Error("useAuth must be used inside AuthProvider");
    }

    return context;
}
