# Supabase project files

## Important schema drift warning

The connected Evently Supabase project contains a newer database schema and substantially more migration history than this uploaded archive. The older `schema_snapshot.sql` from the uploaded source archive was an incomplete snapshot and has been removed from this release bundle so that it cannot be mistaken for a deployable baseline. It did **not** contain the current payment tables, Stripe account tables, admin RPCs, all current RLS policies, or the newer currency and refund fields.

The fourteen SQL files in `migrations/` include the five migrations bundled with the source archive and nine release-safety migrations added while completing Evently. They are still only a subset of the connected project's 34 applied migrations; the historical SQL for the other migrations is not present in this source archive. Do not replay the local folder against the connected project; its current database already contains the complete applied history.

For a new environment, first create a fresh, verified schema baseline from the source Supabase project using the current Supabase CLI/database backup workflow, then review it and prove that it applies to an empty target project. The current bundle cannot bootstrap a clean Supabase project by itself until that full baseline is checked in. Keep the `private` schema unexposed in the Data API. Do not manually add browser access policies to `payment_transactions`, `payment_refunds`, `stripe_webhook_events`, or `transactional_email_log`; these tables are intended for trusted Edge Function/service-key access only. The security advisor's four RLS-without-policy INFO notices correspond to this intentional server-only design.

## Edge Functions

- `functions/stripe-connect`: authenticated organizer actions for Connect onboarding/status, checkout, refund, and event-cancellation/refund orchestration.
- `functions/stripe-webhook`: public snapshot Stripe webhook receiver for Checkout and refunds. Supabase JWT verification is disabled; the handler validates the Stripe signature on the raw request body before touching payment records.
- `functions/stripe-account-webhook`: public thin-event receiver for Stripe Accounts v2. Supabase JWT verification is disabled; the handler verifies the V2 notification signature, fetches the latest account state from Stripe, and updates organizer payment capability flags.
- `functions/send-booking-email`: JWT-protected endpoint for attendees to request their own confirmed-ticket email. Trusted server workflows use the shared helper for refund and event-cancellation emails.
- `functions/process-email-outbox`: custom-secret-protected worker for retrying pending, failed, and stale transactional email records in bounded batches.
- `functions/_shared/email.ts`: branded, idempotent Resend email helper backed by the server-only `transactional_email_log` outbox.
- `config.toml` marks the authenticated Connect and user email endpoints as JWT-protected, both Stripe webhook endpoints as signature-protected, and the outbox worker as custom-secret-protected (`verify_jwt = false`). Deploy all five Edge Functions only after configuring the server secrets described in `../docs/STRIPE_CONNECT_SETUP.md` and `../docs/EMAIL_SETUP.md`.
