import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { sendBookingEmail } from "../_shared/email.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const APP_BASE_URL = (Deno.env.get("APP_BASE_URL") ?? "").replace(/\/$/, "");
const ALLOWED_ORIGINS = (Deno.env.get("APP_ALLOWED_ORIGINS") ?? "")
  .split(",").map((value) => value.trim()).filter(Boolean);

function allowedOrigin(origin: string | null) {
  if (!origin) return "";
  return origin === APP_BASE_URL || ALLOWED_ORIGINS.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin)
    ? origin
    : "";
}
const SUPABASE_PUBLISHABLE_KEY = (() => {
  const raw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  if (raw) {
    try {
      const values = JSON.parse(raw) as Record<string, unknown>;
      if (typeof values.default === "string") return values.default;
    } catch { /* Use the legacy fallback below. */ }
  }
  return Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || Deno.env.get("SUPABASE_ANON_KEY") || "";
})();
const SUPABASE_SECRET_KEY = (() => {
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) {
    try {
      const values = JSON.parse(raw) as Record<string, unknown>;
      if (typeof values.default === "string") return values.default;
    } catch { /* Use the legacy fallback below. */ }
  }
  return Deno.env.get("SUPABASE_SECRET_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
})();

function json(body: unknown, status = 200, origin?: string | null) {
  const allowed = allowedOrigin(origin ?? null);
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...(allowed ? {
        "Access-Control-Allow-Origin": allowed,
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Vary": "Origin",
      } : {}),
    },
  });
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") {
    const allowed = allowedOrigin(origin);
    return new Response("ok", {
      status: allowed ? 200 : 403,
      headers: allowed ? {
        "Access-Control-Allow-Origin": allowed,
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Max-Age": "86400",
        "Vary": "Origin",
      } : { "Cache-Control": "no-store" },
    });
  }
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !SUPABASE_SECRET_KEY) {
    return json({ error: "Email function is not configured." }, 503, origin);
  }
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "Authentication required." }, 401, origin);

  const userClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json({ error: "Your session is invalid. Please sign in again." }, 401, origin);

  const body = await request.json().catch(() => ({})) as { bookingId?: unknown };
  const bookingId = typeof body.bookingId === "string" ? body.bookingId : "";
  if (!bookingId) return json({ error: "Booking id is required." }, 400, origin);

  const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: booking, error: bookingError } = await admin.from("bookings")
    .select("id, user_id, status")
    .eq("id", bookingId)
    .maybeSingle();
  if (bookingError) return json({ error: "Unable to verify this booking." }, 500, origin);
  if (!booking || booking.user_id !== userData.user.id) return json({ error: "Booking not found." }, 404, origin);
  if (booking.status !== "confirmed") return json({ error: "Only confirmed bookings can receive a ticket email." }, 409, origin);

  try {
    const result = await sendBookingEmail(admin, bookingId, "ticket_confirmed");
    return json({ sent: result.sent, skipped: result.skipped ?? false }, 200, origin);
  } catch (error) {
    console.error("Booking email delivery failed:", error);
    return json({ error: "The booking is confirmed, but the ticket email could not be sent. You can still view the ticket in My bookings." }, 502, origin);
  }
});
