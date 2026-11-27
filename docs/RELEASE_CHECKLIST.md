# Evently release checklist

This checklist records the current source, GitHub, database, and production readiness state. A successful CI run is not a production deployment or approval to accept live ticket payments.

## Implemented in the source tree

- [x] Public event discovery, search, categories, persisted favorites, and notifications.
- [x] Email sign-up/sign-in, password recovery, profile management, and role-gated organizer/admin routes.
- [x] Event create/edit/publish, free ticket reservations, booking history, ticket codes, and event cancellation.
- [x] Stripe Connect Accounts v2 direct-charge source for organizers (Stripe Node SDK 23.2.0 / API 2026-11-18.endive), Stripe-hosted full Dashboard onboarding, capability refresh, Checkout creation, payment signature webhook, and connected-account V2 status webhook.
- [x] Paid booking confirmation depends on signed Stripe webhook events, not the browser return URL.
- [x] Per-refund ledger, idempotent full/partial refund requests, aggregate reconciliation under transaction lock, webhook-processing leases, and booking cancellation only after cumulative refunds reach the original payment amount.
- [x] Automatic late-payment-after-expiry refund is recorded in the same server-only refund ledger.
- [x] Organizer/admin booking workspace supports full refunds and amount-based partial refunds in currency minor units.
- [x] Event cancellation workflow routes through the server action, refunds confirmed paid bookings first, cancels free bookings, then sends attendee cancellation notices.
- [x] Transactional email outbox with idempotent Resend API delivery for ticket confirmation, refund confirmation, and event cancellation.
- [x] Authenticated endpoint allows attendees to request their own confirmed ticket email only.
- [x] Transactional email outbox retains delivery failures and includes a bounded, custom-secret-protected retry worker.
- [x] Admin dashboard for user roles, event moderation, and organizer payment-readiness state; protected admin bootstrap remains owner-controlled.
- [x] Responsive visual system, local event-category covers, image fallbacks, and motion styling for discovery and related event pages.
- [x] Global application error boundary, SPA fallback configuration, production response security headers for Vercel/Netlify, and browser-safe-only `.env.example`.
- [x] Draft privacy, terms, refund, and cookie pages with conspicuous placeholders. These are not final legal policies until the project owner completes and reviews the business/legal fields.
- [x] Production, Stripe, email, admin bootstrap, and interface-design documentation.
- [x] Local Supabase seed file for nine demo events; the seed is for local development only.

## GitHub repository and CI

- [x] Private repository created: [anasalsapi77-beep/Evently](https://github.com/anasalsapi77-beep/Evently).
- [x] Reviewed `.gitignore`, environment-file exclusions, and release backup exclusions before the first commit.
- [x] Source pushed to the `main` branch.
- [x] GitHub Actions workflow added at `.github/workflows/ci.yml`.
- [x] CI workflow covers `npm ci`, Deno type-checking for all five Edge Function entrypoints, and `npm run check` (latest Deno-enhanced run is tracked in GitHub Actions).
- [x] Local repository fast-forwarded from `origin/main`; working tree was clean after the pull.

## Supabase project work applied and verified

- [x] Connected Evently Supabase project was identified and its table schema, RLS policies, indexes, constraints, functions, and triggers were inspected.
- [x] Payment refund ledger, active-checkout limits, price-cent checks, safe refund reconciliation functions, partial-refund amount validation, organizer-only payment-state RPC, and service-role-only late-payment refund RPC were implemented and verified in the connected schema.
- [x] Server-only `transactional_email_log` outbox and retry metadata were added and verified.
- [x] Browser roles have no direct table privileges on payment transactions, webhook events, refund ledger, or email outbox; server-only access is intentional.
- [x] Rollback-only integration checks on the linked project succeeded for free booking/cancellation, paid checkout duplicate prevention, partial/full refunds, late-payment handling, and admin protections; temporary test changes were rolled back.
- [x] A clean local `supabase db reset` applied all 36 checked-in migrations and ran `supabase/seed.sql`.

## Code checks completed

- [x] Windows local `npm.cmd run check`: Oxlint 0 warnings/0 errors, Node tests 18/18, TypeScript project build, and Vite production build succeeded.
- [x] GitHub Actions CI run #15 succeeded on commit `5cd7eda49ca1fa786738e80f0a5a800d7861d765`; checkout, Node setup, `npm ci`, Deno setup, Deno type-checking for all five Edge Functions, and `npm run check` all passed.
- [x] Nine local WebP event-category images were included in the Vite production bundle.

## External configuration still requires project-owner access

- [ ] Complete the Stripe sandbox/platform account profile and confirm the actual Malaysian platform is approved for Connect Accounts v2 with the intended direct-charge, fee, and negative-balance model. The currently connected sandbox account has not completed business details, has charges/payouts disabled, and has no webhook endpoints.
- [ ] Configure Stripe test-mode secret and the two separate webhook destinations/signing secrets (snapshot Checkout/refund; thin Accounts v2 events).
- [ ] Configure `APP_BASE_URL` and `APP_ALLOWED_ORIGINS` using the chosen real domain.
- [ ] Configure `RESEND_API_KEY`, verified `RESEND_FROM_EMAIL`, and `EMAIL_OUTBOX_CRON_SECRET`; schedule the outbox retry worker and verify SPF, DKIM, and DMARC.
- [ ] Configure Supabase Auth custom SMTP separately from transactional Resend email; test signup confirmation and password reset redirects.
- [ ] Current organization is on Supabase Free, which does not include leaked-password protection (available on Pro+). Set strong password length/requirements and available CAPTCHA/rate limits now; decide whether to upgrade before launch if leaked-password protection is required.
- [ ] Create the owner's normal account and assign the first admin role via trusted Supabase SQL Editor using the exact account email.
- [ ] Complete legal copy placeholders using the platform's actual legal entity, address, support channel, policy dates, cancellation/refund terms, and governing law; obtain appropriate legal review.
- [ ] Confirm real support contact details and operating policy.

## Runtime and end-to-end verification still required

- [x] Static Deno type-check passed for all five Edge Function entrypoints in CI. Runtime integration tests using project-specific secrets and webhook events remain pending; never commit secrets.
- [ ] Deploy the five Edge Functions only after all required secrets are configured; none were deployed at the latest project check.
- [ ] Complete Stripe Test Mode end-to-end: organizer onboarding, direct charge, success/failure/expiry, webhook retries/duplicates, late payment auto-refund, partial refund followed by remaining-balance refund, event cancellation, and disabled account capabilities.
- [ ] Complete SMTP/Resend email receipt tests and inspect outbox/provider delivery logs.
- [ ] Complete browser end-to-end testing for attendee, organizer, admin, mobile, tablet, and desktop routes on staging.
- [ ] Verify production Auth origin/redirects, domain/HTTPS, SPA rewrites, response headers, monitoring, and backup ownership.
- [ ] Enable Live mode only after Stripe eligibility approval and all Test Mode scenarios pass.

## Production migration-history caution

The repository contains 36 SQL migration files; the connected production project's migration history currently records 33 applied versions. Three local migrations (`20261126050800`, `20261126061700`, and `20261126102000`) are not recorded as applied versions in production, although read-only inspection confirmed their corresponding view/tables/column already exist there. These files make the local reset reproducible; they do not authorize blindly pushing them to production.

Do **not** run `supabase db push`, `supabase migration repair`, or a remote reset until the three versions have been reviewed against the live schema and a migration-history reconciliation/rollback plan has been approved. The local seed creates demo data only and must not be used to populate production.

## Remaining deployment gate

- [ ] Agree on and execute the production database migration-history reconciliation plan.
- [ ] Configure and validate Auth, Stripe, email, owner admin, legal identity, and support details.
- [ ] Deploy and test backend Edge Functions and trusted email scheduler.
- [ ] Complete staging browser and full payment/refund end-to-end tests.
- [ ] Approve production domain/hosting, monitoring, and backups.
- [ ] Enable live payments only after Stripe approval and all prior checks pass.

GitHub source and CI are complete. Production deployment and live payments remain separate, owner-controlled release decisions.
