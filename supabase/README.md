# Supabase project files

## Current migration history and production caution

The repository currently contains **36 SQL migration files**. The connected production project records **33 applied migration versions** in its Supabase migration history, as verified by a read-only inspection on 2026-11-27.

Three local migrations have version IDs that do not appear in the production migration history:

- `20261126050800_create_public_event_organizers_view.sql`
- `20261126061700_create_payment_foundation_tables.sql`
- `20261126102000_add_event_currency_column.sql`

These files were added so a clean local reset can recreate schema objects that were already present in production but had no corresponding recorded migration row. Read-only schema inspection confirmed that the production organizer view, payment foundation tables, and `public.events.currency` column already exist. Their presence in the local migration folder does **not** mean they should now be blindly pushed to production.

A local `npx supabase db reset` successfully applied all 36 migrations and ran `supabase/seed.sql`. The seed file creates nine clearly labelled demo events and a demo organizer for local development only. It is not production content.

**Do not run `supabase db push`, `supabase migration repair`, or any remote reset against the connected production project as part of routine setup.** Before any production migration, review the three unrecorded versions, compare the exact live definitions with the migration SQL, and prepare an explicit migration-history reconciliation and rollback plan. Do not assume the migration history is aligned simply because a local reset passes.

The older partial `schema_snapshot.sql` from the original source archive was incomplete and is not a deployable baseline. For a new environment, prove the checked-in migration set with a fresh local reset first, then review the target environment and migration history independently before applying anything remotely.

Keep the `private` schema unexposed in the Data API. Do not add browser access policies to `payment_transactions`, `payment_refunds`, `stripe_webhook_events`, or `transactional_email_log`; these tables are intentionally server-only. Four RLS-without-policy INFO findings currently correspond to this design.

## Edge Functions

- `functions/stripe-connect`: authenticated organizer actions for Connect onboarding/status, checkout, refund, and event-cancellation/refund orchestration.
- `functions/stripe-webhook`: public snapshot Stripe webhook receiver for Checkout and refunds. Supabase JWT verification is disabled; the handler validates the Stripe signature on the raw request body before touching payment records.
- `functions/stripe-account-webhook`: public thin-event receiver for Stripe Accounts v2. Supabase JWT verification is disabled; the handler verifies the V2 notification signature, fetches the latest account state from Stripe, and updates organizer payment capability flags.
- `functions/send-booking-email`: JWT-protected endpoint for attendees to request their own confirmed-ticket email. Trusted server workflows use the shared helper for refund and event-cancellation emails.
- `functions/process-email-outbox`: custom-secret-protected worker for retrying pending, failed, and stale transactional email records in bounded batches.
- `functions/_shared/email.ts`: branded, idempotent Resend email helper backed by the server-only `transactional_email_log` outbox.
- `config.toml` marks the authenticated Connect and user email endpoints as JWT-protected, both Stripe webhook endpoints as signature-protected, and the outbox worker as custom-secret-protected (`verify_jwt = false`).

At the 2026-11-27 production check, **no Edge Functions were deployed**. Deploy all five only after configuring the secrets described in `../docs/STRIPE_CONNECT_SETUP.md` and `../docs/EMAIL_SETUP.md`, then test every endpoint in Stripe test mode.
