import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? "";
const supabasePublishableKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";

function isSupportedProjectUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" ||
      (url.protocol === "http:" &&
        (url.hostname === "localhost" || url.hostname === "127.0.0.1"))
    );
  } catch {
    return false;
  }
}

export const isSupabaseConfigured = Boolean(
  isSupportedProjectUrl(supabaseUrl) &&
    supabasePublishableKey &&
    supabaseUrl !== "https://your-project-ref.supabase.co" &&
    supabasePublishableKey !== "sb_publishable_your_key",
);

// The placeholder client is never used by the UI: App renders setup guidance
// before mounting AuthProvider or any page that can make a Supabase request.
export const supabase = createClient(
  isSupabaseConfigured ? supabaseUrl : "http://127.0.0.1:54321",
  isSupabaseConfigured ? supabasePublishableKey : "missing-supabase-publishable-key",
  {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
  },
);
