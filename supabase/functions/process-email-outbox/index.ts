import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { sendBookingEmail } from "../_shared/email.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const EMAIL_OUTBOX_CRON_SECRET = Deno.env.get("EMAIL_OUTBOX_CRON_SECRET") ?? "";

function readDefaultSecretKey(): string {
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) {
    try {
      const values = JSON.parse(raw) as Record<string, unknown>;
      if (typeof values.default === "string") return values.default;
    } catch {
      // Continue with the single-key and legacy environment variables below.
    }
  }
  return Deno.env.get("SUPABASE_SECRET_KEY")
    || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
    || "";
}

const SUPABASE_SECRET_KEY = readDefaultSecretKey();
const MAX_BATCH = 25;
const STALE_AFTER_MS = 10 * 60 * 1000;

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return response({ error: "Method not allowed." }, 405);
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !EMAIL_OUTBOX_CRON_SECRET) {
    return response({ error: "Email outbox worker is not configured." }, 503);
  }

  const supplied = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!supplied || supplied !== EMAIL_OUTBOX_CRON_SECRET) {
    return response({ error: "Unauthorized." }, 401);
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const staleBefore = new Date(Date.now() - STALE_AFTER_MS).toISOString();
  const [retryable, stale] = await Promise.all([
    admin.from("transactional_email_log")
      .select("booking_id, email_type, reference_id, idempotency_key")
      .in("status", ["pending", "failed"])
      .order("updated_at", { ascending: true })
      .limit(MAX_BATCH),
    admin.from("transactional_email_log")
      .select("booking_id, email_type, reference_id, idempotency_key")
      .eq("status", "sending")
      .lt("updated_at", staleBefore)
      .order("updated_at", { ascending: true })
      .limit(MAX_BATCH),
  ]);
  if (retryable.error) {
    console.error("Unable to read retryable email outbox rows:", retryable.error.message);
    return response({ error: "Unable to read the email outbox." }, 500);
  }
  if (stale.error) {
    console.error("Unable to read stale email outbox rows:", stale.error.message);
    return response({ error: "Unable to read stale email outbox rows." }, 500);
  }

  const entries = new Map<string, {
    booking_id: string | null;
    email_type: string;
    reference_id: string | null;
    idempotency_key: string;
  }>();
  for (const item of [...(retryable.data ?? []), ...(stale.data ?? [])]) {
    entries.set(item.idempotency_key, item);
  }

  const batch = [...entries.values()].slice(0, MAX_BATCH);
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  for (const item of batch) {
    if (!item.booking_id || !["ticket_confirmed", "refund_confirmed", "event_cancelled"].includes(item.email_type)) {
      failed += 1;
      await admin.from("transactional_email_log")
        .update({ status: "failed", error_message: "Outbox row is missing a supported booking or email type.", updated_at: new Date().toISOString() })
        .eq("idempotency_key", item.idempotency_key);
      continue;
    }

    try {
      const result = await sendBookingEmail(
        admin,
        item.booking_id,
        item.email_type as "ticket_confirmed" | "refund_confirmed" | "event_cancelled",
        item.reference_id ?? "",
      );
      if (result.sent) sent += 1;
      else skipped += 1;
    } catch (error) {
      failed += 1;
      console.error(`Transactional email retry failed (${item.idempotency_key}):`, error);
    }
  }

  return response({ processed: batch.length, sent, skipped, failed, moreAvailable: entries.size > batch.length });
});
