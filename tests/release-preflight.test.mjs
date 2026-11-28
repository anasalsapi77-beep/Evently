import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (path) => readFile(resolve(root, path), "utf8");

test("browser environment example contains only public Supabase settings", async () => {
  const env = await read(".env.example");
  const names = env.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#")).map((line) => line.split("=", 1)[0]);
  assert.deepEqual(names.sort(), ["VITE_SUPABASE_PUBLISHABLE_KEY", "VITE_SUPABASE_URL"].sort());
  assert.doesNotMatch(env, /STRIPE_SECRET|SERVICE_ROLE|RESEND_API_KEY|WEBHOOK_SECRET/i);
});

test("Git ignore excludes secrets and generated dependencies while allowing the sample env", async () => {
  const ignore = await read(".gitignore");
  assert.match(ignore, /node_modules\//);
  assert.match(ignore, /dist\//);
  assert.match(ignore, /^\.env\.\*$/m);
  assert.match(ignore, /^!\.env\.example$/m);
});

test("Supabase function JWT policy matches the webhook and browser endpoint trust model", async () => {
  const config = await read("supabase/config.toml");
  assert.match(config, /\[functions\.stripe-connect\][\s\S]*?verify_jwt\s*=\s*true/);
  assert.match(config, /\[functions\.send-booking-email\][\s\S]*?verify_jwt\s*=\s*true/);
  assert.match(config, /\[functions\.stripe-webhook\][\s\S]*?verify_jwt\s*=\s*false/);
  assert.match(config, /\[functions\.stripe-account-webhook\][\s\S]*?verify_jwt\s*=\s*false/);
});

test("payment webhook verifies Stripe's signature against the raw body", async () => {
  const source = await read("supabase/functions/stripe-webhook/index.ts");
  assert.match(source, /request\.text\(\)/);
  assert.match(source, /constructEventAsync\([\s\S]*?body[\s\S]*?signature[\s\S]*?STRIPE_WEBHOOK_SECRET/);
  assert.match(source, /stripe-signature/);
});

test("refund schema is idempotent and uses a server-only ledger", async () => {
  const migration = await read("supabase/migrations/20261126093033_add_refund_ledger_and_paid_checkout_guards.sql");
  const attemptMigration = await read("supabase/migrations/20261126093121_add_atomic_payment_refund_attempts.sql");
  assert.match(migration, /create table if not exists public\.payment_refunds/);
  assert.match(migration, /idempotency_key text not null unique/i);
  assert.match(migration, /alter table public\.payment_refunds enable row level security/i);
  assert.match(migration, /revoke all on table public\.payment_refunds from public, anon, authenticated/i);
  assert.match(migration, /for update/i);
  assert.match(migration, /reconcile_payment_refunds/);
  assert.match(attemptMigration, /start_payment_refund/);
});

test("transactional email log is private and the provider call is idempotent", async () => {
  const migration = await read("supabase/migrations/20261126093505_add_transactional_email_outbox.sql");
  const helper = await read("supabase/functions/_shared/email.ts");
  assert.match(migration, /alter table public\.transactional_email_log enable row level security/i);
  assert.match(migration, /revoke all on table public\.transactional_email_log from public, anon, authenticated/i);
  assert.match(helper, /https:\/\/api\.resend\.com\/emails/);
  assert.match(helper, /Idempotency-Key/);
  assert.match(helper, /RESEND_API_KEY/);
});

test("attendee email endpoint validates the session and booking ownership", async () => {
  const endpoint = await read("supabase/functions/send-booking-email/index.ts");
  assert.match(endpoint, /auth\.getUser\(\)/);
  assert.match(endpoint, /booking\.user_id !== userData\.user\.id/);
  assert.match(endpoint, /booking\.status !== "confirmed"/);
  assert.match(endpoint, /Access-Control-Allow-Origin/);
});

test("event cancellations go through the single server workflow", async () => {
  const organizer = await read("src/pages/OrganizerDashboard.tsx");
  const admin = await read("src/pages/AdminDashboard.tsx");
  assert.match(organizer, /action: "cancel-event"/);
  assert.match(admin, /action: "cancel-event"/);
  assert.doesNotMatch(organizer, /rpc\("cancel_event"/);
  const connect = await read("supabase/functions/stripe-connect/index.ts");
  assert.match(connect, /select\("id, total_price"\)[\s\S]*?eq\("status", "confirmed"\)/);
  assert.match(connect, /for \(const booking of activeBookings \?\? \[\]\)/);
  assert.doesNotMatch(connect, /eq\("status", "cancelled"\);[\s\S]{0,150}sendBookingEmail/);
});

test("direct routes retain SPA fallback and production headers", async () => {
  const vercel = JSON.parse(await read("vercel.json"));
  assert.ok(vercel.rewrites?.some((entry) => entry.destination === "/index.html"));
  assert.ok(vercel.headers?.some((entry) => entry.source === "/(.*)"));
  const netlify = await read("public/_headers");
  assert.match(netlify, /Content-Security-Policy/i);
  assert.match(netlify, /Strict-Transport-Security/i);
});


test("partial refunds use an explicit minor-unit amount and a per-refund ledger", async () => {
  const migration = await read("supabase/migrations/20261126094501_support_partial_refunds_and_late_payment_refund_ledger.sql");
  const service = await read("supabase/functions/stripe-connect/index.ts");
  const organizerUi = await read("src/pages/OrganizerEventBookings.tsx");
  assert.match(migration, /p_refund_amount_subunits bigint default null/i);
  assert.match(migration, /v_requested_amount > v_prepared\.amount_subunits/i);
  assert.match(migration, /get_organizer_payment_states/);
  assert.match(service, /p_refund_amount_subunits: requestedAmount/);
  assert.match(organizerUi, /Partial refund/);
  assert.match(organizerUi, /amountSubunits/);
});

test("late payment after a released reservation uses the trusted refund ledger RPC", async () => {
  const webhook = await read("supabase/functions/stripe-webhook/index.ts");
  const migration = await read("supabase/migrations/20261126094501_support_partial_refunds_and_late_payment_refund_ledger.sql");
  assert.match(webhook, /start_late_paid_booking_refund/);
  assert.match(webhook, /refund_attempt_id/);
  assert.match(webhook, /definitive Stripe 4xx[\s\S]*?manual review is required:[\s\S]*?return;/);
  assert.match(migration, /start_late_paid_booking_refund/);
  assert.match(migration, /evently-late-payment-refund-/);
  assert.match(migration, /grant execute on function public\.start_late_paid_booking_refund\(uuid, text\) to service_role/i);
});

test("legal routes are visible drafts and cannot be mistaken for approved policies", async () => {
  const legal = await read("src/pages/LegalPage.tsx");
  const app = await read("src/App.tsx");
  assert.match(app, /legal\/:document/);
  assert.match(legal, /Draft for owner review/);
  assert.match(legal, /\[LEGAL ENTITY NAME\]/);
  assert.match(legal, /\[GOVERNING LAW AND DISPUTE PROCESS\]/);
});


test("buyers can see their own original, refunded, and remaining payment totals", async () => {
  const myBookings = await read("src/pages/MyBookings.tsx");
  const migration = await read("supabase/migrations/20261126094933_add_user_payment_refund_totals_rpc.sql");
  assert.match(myBookings, /get_my_booking_payment_totals/);
  assert.match(myBookings, /Remaining refundable/);
  assert.match(migration, /where b\.user_id = v_user_id/);
  assert.match(migration, /revoke all on function public\.get_my_booking_payment_totals\(\) from public, anon/i);
});


test("Stripe Edge Functions pin one supported SDK and stable API version", async () => {
  const files = [
    await read("supabase/functions/stripe-connect/index.ts"),
    await read("supabase/functions/stripe-webhook/index.ts"),
    await read("supabase/functions/stripe-account-webhook/index.ts"),
  ];
  for (const source of files) assert.match(source, /npm:stripe@23\.2\.0/);
  assert.match(files[0], /STRIPE_V2_VERSION = "2026-11-18\.endive"/);
  assert.match(files[2], /Stripe-Version": "2026-11-18\.endive"/);
});


test("both Stripe webhook endpoints claim and release a processing lease", async () => {
  const migration = await read("supabase/migrations/20261126095744_add_webhook_processing_leases.sql");
  const payments = await read("supabase/functions/stripe-webhook/index.ts");
  const accounts = await read("supabase/functions/stripe-account-webhook/index.ts");
  assert.match(migration, /processing_started_at timestamptz/i);
  assert.match(migration, /where processed_at is null/i);
  for (const source of [payments, accounts]) {
    assert.match(source, /processing_started_at: claimedAt\.toISOString\(\)/);
    assert.match(source, /processing_started_at\.is\.null,processing_started_at\.lt/);
    assert.match(source, /processing_started_at: null/);
    assert.match(source, /already being processed[\s\S]{0,120}503/);
  }
});

test("transactional email failures remain queued for idempotent retries", async () => {
  const helper = await read("supabase/functions/_shared/email.ts");
  const worker = await read("supabase/functions/process-email-outbox/index.ts");
  const migration = await read("supabase/migrations/20261126100333_add_email_outbox_retry_metadata.sql");
  assert.match(helper, /reference_id: referenceId \|\| null/);
  assert.match(helper, /Email delivery is waiting for/);
  assert.match(helper, /\.in\("status", \["pending", "failed"\]\)/);
  assert.match(worker, /EMAIL_OUTBOX_CRON_SECRET/);
  assert.match(worker, /\.eq\("status", "sending"\)[\s\S]*?\.lt\("updated_at", staleBefore\)/);
  assert.match(worker, /sendBookingEmail\(/);
  assert.match(migration, /add column if not exists reference_id text/i);
});

test("email outbox retry worker is not exposed without its own secret", async () => {
  const config = await read("supabase/config.toml");
  const worker = await read("supabase/functions/process-email-outbox/index.ts");
  assert.match(config, /\[functions\.process-email-outbox\][\s\S]*?verify_jwt\s*=\s*false/);
  assert.match(worker, /supplied !== EMAIL_OUTBOX_CRON_SECRET/);
  assert.match(worker, /Unauthorized/);
});


test("payment and webhook ledgers have no browser table privileges", async () => {
  const migration = await read("supabase/migrations/20261126101224_revoke_browser_access_to_payment_and_webhook_ledgers.sql");
  for (const table of ["payment_transactions", "stripe_webhook_events"]) {
    assert.match(migration, new RegExp(`revoke all on table public\\.${table} from public, anon, authenticated`, "i"));
    assert.match(migration, new RegExp(`grant all on table public\\.${table} to service_role`, "i"));
  }
});

test("missing Supabase browser configuration produces setup guidance instead of a boot-time crash", async () => {
  const service = await read("src/services/supabase.ts");
  const app = await read("src/App.tsx");
  assert.match(service, /export const isSupabaseConfigured/);
  assert.match(service, /missing-supabase-publishable-key/);
  assert.match(app, /if \(!isSupabaseConfigured\)/);
  assert.match(app, /Connect Evently to Supabase/);
  assert.match(app, /VITE_SUPABASE_PUBLISHABLE_KEY/);
});


test("static portfolio preview works without Supabase and never submits a real booking", async () => {
  const app = await read("src/App.tsx");
  const demo = await read("src/pages/PortfolioDemo.tsx");
  const styles = await read("src/pages/PortfolioDemo.css");
  assert.match(app, /if \(!isSupabaseConfigured\)[\s\S]*?path="\/setup"[\s\S]*?element=\{<PortfolioDemo \/>\}/);
  assert.match(demo, /const sampleEvents: DemoEvent\[\]/);
  assert.match(demo, /setCategory/);
  assert.match(demo, /setFavoritesOnly/);
  assert.match(demo, /setSelectedEvent/);
  assert.match(demo, /Booking unavailable in preview/);
  assert.match(demo, /No account, booking, or payment is created or stored/);
  assert.doesNotMatch(demo, /from ["'][^"']*supabase/i);
  assert.doesNotMatch(demo, /\.from\(|\.rpc\(|\.functions\.invoke\(/);
  assert.match(styles, /@media \(max-width: 640px\)/);
});


test("Supabase CLI config is not pre-linked to the owner's production project", async () => {
  const config = await read("supabase/config.toml");
  assert.match(config, /^project_id = "evently-portfolio-local"$/m);
  assert.doesNotMatch(config, /oudfegcgpooelvihxvlw/);
});


test("local Wrangler state and development variables are ignored by Git", async () => {
  const gitignore = await read(".gitignore");
  assert.match(gitignore, /^\\.wrangler\\/$/m);
  assert.match(gitignore, /^\\.dev\\.vars\\*$/m);
});
