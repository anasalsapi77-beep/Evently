# Evently production deployment

## 1. Frontend hosting

Use the latest source ZIP, extract it, and restore dependencies on the target operating system. The ZIP intentionally excludes `node_modules`, local environment files, and the stale `dist` folder. Do not copy the original Windows-built `node_modules` folder into a Linux deploy runner.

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

In Authentication → Security, enable leaked-password protection. The connected project's security advisor reported this control disabled at the time of the review.

Keep the private schema unexposed in Supabase Data API settings. Keep RLS enabled on all exposed public tables. `payment_transactions` and `stripe_webhook_events` intentionally have no browser-facing policies; the trusted Edge Functions use the server-side Supabase secret key. Do not add broad public policies to those tables.

## 3. Database caution and release safety

The old partial `supabase/schema_snapshot.sql` has been removed from this release bundle because it did not represent the complete live schema. The connected Evently database has a longer migration history than the 14 SQL migration files currently included in this source tree (34 applied records are currently present in the linked project, leaving 20 historical migration SQL files absent from this ZIP). **Do not restore the old snapshot or replay the partial migration set against the existing project.** Before using this repository to provision a clean project, export a complete baseline from the live database with the Supabase CLI/database backup workflow and reconcile the migration history first.

Use Supabase Dashboard → Advisors after schema changes. Review security and performance advisories. The four RLS-without-policy findings on payment/refund/webhook/email tables are expected for the current server-only design; do not add client access to silence them. Enable leaked password protection through Auth settings.

## 4. Stripe production configuration

Follow every step in `docs/STRIPE_CONNECT_SETUP.md`:

- Confirm Connect and Accounts v2 availability for the Evently Malaysian platform.
- Add `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_ACCOUNT_WEBHOOK_SECRET`, `APP_BASE_URL`, `APP_ALLOWED_ORIGINS`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `EMAIL_OUTBOX_CRON_SECRET` in Supabase Edge Function Secrets.
- Deploy `stripe-connect`, `stripe-webhook`, `stripe-account-webhook`, `send-booking-email`, and `process-email-outbox`.
- Configure one snapshot webhook for payment/refund events and one thin V2 event notification endpoint for connected-account capability changes.
- Test paid checkout, payment failure, expired sessions, partial/full refunds, event cancellation, webhook retries, and account capability disablement in Stripe test mode.

Configure a trusted scheduler to invoke `process-email-outbox` every 5–10 minutes using the server-only `EMAIL_OUTBOX_CRON_SECRET`; the worker retries pending/failed transactional emails in bounded batches.

The frontend is not sufficient to activate payments. Paid ticket sales must remain disabled until the payment and account webhook endpoints are deployed with matching signing secrets, the authenticated email/Connect functions are deployed, and test-mode payments/refunds pass.

## 5. First administrator

The connected database had no `admin` profile at the time of review. The project owner must create their own normal account and assign the `admin` role from Supabase SQL Editor using `docs/ADMIN_BOOTSTRAP.md`. Do not add a public role selector or assign the admin role from the client.

## 6. Deploy sequence

1. Configure the production host and HTTPS domain.
2. Configure Supabase Auth redirect URLs, email SMTP, and leaked-password protection.
3. Configure Stripe Connect test mode, Edge Function secrets, and both webhook endpoints.
4. Deploy and verify all five Edge Functions, then configure the trusted email-outbox scheduler.
5. Run the payment, webhook, partial/full refund, and cancellation test scenarios.
6. Assign the first admin through Supabase SQL Editor.
7. Build and publish the frontend. Verify SPA routes and responsive layouts.
8. Run the user, organizer, admin, booking, payment and refund smoke tests on the deployed domain.
9. Only after Stripe approves the actual Connect configuration and test mode passes, replace test secrets with live secrets and create matching live-mode webhook endpoints.

A successful static frontend deployment does not mean Evently can accept live ticket payments. Payments remain unavailable until Stripe Connect is approved, server secrets exist, all five Edge Functions are deployed, webhook signatures validate, and the end-to-end live configuration has been verified.
