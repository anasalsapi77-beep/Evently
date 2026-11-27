# Evently production deployment

## Current repository and verification state

The source is stored in the private GitHub repository [anasalsapi77-beep/Evently](https://github.com/anasalsapi77-beep/Evently) on branch `main`. GitHub Actions CI runs `npm ci`, type-checks all five Supabase Edge Function entrypoints with Deno, and runs `npm run check` (Oxlint, Node tests, TypeScript, and Vite build). A successful CI run validates source checks only; it does not deploy Supabase functions, configure external services, migrate production, or authorize live payments.

## 1. Frontend hosting

Build the Vite application with Node.js 22.12 or later:

```bash
npm ci
npm run build
```

Publish the generated `dist/` directory to Vercel, Netlify, or another static host. Set only these browser-safe environment variables in the hosting dashboard:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Do not add Stripe secret keys or Supabase secret/service-role keys as `VITE_*` variables; Vite embeds those values in the public client bundle. The project includes SPA fallback configuration for Vercel (`vercel.json`) and Netlify (`public/_redirects`). Verify that nested routes such as `/events/:id`, `/payment/result`, `/organizer-dashboard`, `/organizer/events/:id/bookings`, and `/admin` return `index.html`.

Use a production domain with HTTPS. Set the same origin as `APP_BASE_URL` in Supabase Edge Function secrets and add it to `APP_ALLOWED_ORIGINS`.

## 2. Supabase Auth, email and account security

In Supabase Dashboard → Authentication → URL Configuration:

- Set Site URL to the exact production origin.
- Add production redirect URLs for `/reset-password` and any auth callback routes actually used.
- Keep localhost redirects for development only; add preview origins only when needed.
- Enable email confirmation for public registration if it matches the site's registration policy.

In Authentication → Emails, configure a production SMTP provider (Resend SMTP is documented in `docs/EMAIL_SETUP.md`) and verify the sender domain. Set the From name/address, SPF, DKIM, and DMARC records with the mail provider. Test signup confirmation and password reset links end-to-end on the production domain. Evently's transactional ticket/refund/cancellation messages use the Resend API through the server-only `send-booking-email` helper; configure `RESEND_API_KEY` and `RESEND_FROM_EMAIL` in Supabase Edge Function Secrets. Supabase Auth SMTP and Evently transactional email are separate configuration paths; do not place SMTP or Resend credentials in the browser bundle.

The connected organization is currently on Supabase Free. Supabase documents leaked-password protection as available on Pro and above, so this setting is not available on the current plan and the Security Advisor warning will remain unless the owner upgrades. Do not keep searching for a missing switch. On Free, use a strong minimum password length (12 characters is a reasonable target), the strongest available character requirements, and CAPTCHA/rate controls where available. If the plan is upgraded, configure leaked-password protection under Authentication → Sign In / Providers → Email, then re-run the Security Advisor. Four RLS-without-policy INFO findings on payment/refund/webhook/email tables are intentional for the current server-only design. Keep the private schema unexposed in Supabase Data API settings and do not add broad browser policies to server-only tables.

## 3. Database migration history and release safety

The repository contains **36 SQL migration files**. The connected production project's migration history currently records **33 applied versions** (read-only inspection, 2026-11-27).

Three local migration versions do not appear in production's recorded migration history:

- `20261126050800_create_public_event_organizers_view.sql`
- `20261126061700_create_payment_foundation_tables.sql`
- `20261126102000_add_event_currency_column.sql`

These migrations were added so local reset can reconstruct schema objects that were already observed in production but did not have corresponding rows in its migration history. Read-only inspection confirmed that the production organizer view, payment foundation tables, and `public.events.currency` column already exist. The repository's local `npx supabase db reset` successfully applied all 36 migrations and ran the local seed.

**Do not run `supabase db push`, `supabase migration repair`, or a remote reset against the connected production project as a shortcut.** Before any production migration, compare the exact live definitions with these three local files, determine the intended migration-history reconciliation, and document a reviewed rollback plan. A successful local reset does not prove that production migration history is reconciled.

The local `supabase/seed.sql` creates nine demo events and a demo organizer for local development only. Never use this seed to populate production.

The older partial `supabase/schema_snapshot.sql` was incomplete and is not a deployable baseline. Keep the `private` schema unexposed. Retain server-only RLS on `payment_transactions`, `payment_refunds`, `stripe_webhook_events`, and `transactional_email_log`.

## 4. Stripe production configuration

Follow every step in `docs/STRIPE_CONNECT_SETUP.md`:

- Confirm Connect and Accounts v2 availability for the Evently Malaysian platform.
- Add `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_ACCOUNT_WEBHOOK_SECRET`, `APP_BASE_URL`, `APP_ALLOWED_ORIGINS`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `EMAIL_OUTBOX_CRON_SECRET` in Supabase Edge Function Secrets.
- Deploy `stripe-connect`, `stripe-webhook`, `stripe-account-webhook`, `send-booking-email`, and `process-email-outbox`.
- Configure one snapshot webhook for payment/refund events and one thin V2 event notification endpoint for connected-account capability changes.
- Test paid checkout, payment failure, expired sessions, partial/full refunds, event cancellation, webhook retries, and account capability disablement in Stripe test mode.

At the 2026-11-27 read-only audit, **none of the five Edge Functions were deployed**. The available Stripe sandbox account was in Malaysia but had `details_submitted = false`, `charges_enabled = false`, `payouts_enabled = false`, no external payout account, and no webhook endpoints. It is not ready for checkout tests or live payments; the owner must complete the correct platform account's business/Connect setup and confirm Accounts v2 eligibility. Configure a trusted scheduler to invoke `process-email-outbox` every 5–10 minutes using the server-only `EMAIL_OUTBOX_CRON_SECRET`; the worker retries pending/failed transactional emails in bounded batches.

The frontend is not sufficient to activate payments. Paid ticket sales must remain disabled until the payment and account webhook endpoints are deployed with matching signing secrets, the authenticated email/Connect functions are deployed, and test-mode payments/refunds pass.

## 5. First administrator

The connected database currently has **zero admin profiles**. The project owner must create their own normal account and assign the `admin` role from Supabase SQL Editor using `docs/ADMIN_BOOTSTRAP.md`. Confirm exactly one profile row is updated. Do not add a public role selector or assign the admin role from the client.

## 6. Deploy sequence

1. Reconcile the three local-only migration versions against production and approve a migration-history/rollback plan.
2. Configure the production host and HTTPS domain.
3. Configure Supabase Auth redirect URLs and custom SMTP; use the Free-plan password-strength controls and consider Pro only if leaked-password protection is required.
4. Confirm Stripe Connect eligibility; configure Stripe test mode, Edge Function secrets, and both webhook endpoints.
5. Deploy and verify all five Edge Functions, then configure the trusted email-outbox scheduler.
6. Run the payment, webhook, partial/full refund, late-payment, and cancellation test scenarios.
7. Assign the first admin through Supabase SQL Editor.
8. Complete legal/support details and local legal review.
9. Build and publish the frontend. Verify SPA routes and responsive layouts.
10. Run user, organizer, admin, booking, payment, and refund smoke tests on the deployed domain.
11. Only after Stripe approves the actual Connect configuration and test mode passes, replace test secrets with live secrets and create matching live-mode webhook endpoints.

A successful static frontend deployment or GitHub CI run does not mean Evently can accept live ticket payments. Payments remain unavailable until Stripe Connect is approved, secrets exist, all five Edge Functions are deployed, webhook signatures validate, and the full end-to-end configuration has been verified.
