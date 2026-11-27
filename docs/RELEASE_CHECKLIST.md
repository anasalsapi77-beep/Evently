# Evently release checklist — pre-GitHub gate

This document separates source/database work completed in this session from external account setup and test gates. GitHub repository creation, CI workflows, GitHub release tags, and pushes are intentionally outside this work session, as requested.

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
- [x] Responsive visual system and page styling for discovery, details, account flows, profile, bookings, organizer, admin, payment result, and legal draft routes.
- [x] Global application error boundary, SPA fallback configuration, production response security headers for Vercel/Netlify, and browser-safe-only `.env.example`.
- [x] Draft privacy, terms, refund, and cookie pages with conspicuous placeholders. These are not final legal policies until the project owner completes and reviews the business/legal fields.
- [x] Production, Stripe, email, admin bootstrap, and interface-design documentation.

## Supabase project work applied and verified

- [x] Connected Evently Supabase project was identified and its actual table schema, RLS policies, indexes, constraints, functions, and triggers inspected.
- [x] Added `payment_refunds` ledger, active-checkout limits, price-cent checks, safe start/refund reconciliation functions, partial-refund amount validation, organizer-only payment-state RPC, and a service-role-only late-payment refund RPC.
- [x] Added the server-only `transactional_email_log` outbox.
- [x] Added a backfill migration to preserve any legacy aggregate refund records.
- [x] Checked database privileges: browser roles have no direct table privileges on payment transactions, webhook events, refund ledger, or email outbox; authenticated users can request only relationship-authorized refunds; only the service role can reconcile payment refunds or start late-payment refunds.
- [x] Confirmed no administrator profile exists yet; first admin is documented as a project-owner-only action.
- [x] Queried Supabase security and performance advisors after the schema changes.
- [x] Executed rollback-only database integration checks on the linked project: free booking and buyer/event cancellation, one active paid checkout per user/event, partial refund leaving the booking confirmed, final cumulative refund cancelling it, admin role protections and event moderation; all temporary test rows and role changes were verified removed by rollback.

## Code checks actually completed

- [x] System TypeScript compiler `tsc -b --pretty false` passed (system TypeScript 5.8.3; it is not the repository-pinned TypeScript 7 binary).
- [x] Node preflight suite passed (18 tests, including partial/full refund, late payment, buyer refund totals, webhook processing leases, and email outbox retries).
- [x] CSS parser passed for all 12 CSS files.
- [x] Six Edge Function/shared TypeScript source files were syntax-transpiled with TypeScript. This does not replace Deno type-checking or remote function tests.
- [x] ZIP/file-layout and import path checks completed for the source package.

## External configuration still requires project-owner access

These cannot be truthfully marked complete without credentials, verified sender/domain, platform eligibility, or owner-selected identity:

- [ ] Confirm the actual Malaysian Stripe platform account is approved for Connect Accounts v2 with Stripe-managed fees/losses and that the requested direct-charge setup is enabled for the platform.
- [ ] Configure Stripe test-mode secret and the two separate webhook destinations/signing secrets (snapshot Checkout/refund; thin Accounts v2 events).
- [ ] Configure `APP_BASE_URL` and `APP_ALLOWED_ORIGINS` using the chosen real domain.
- [ ] Configure `RESEND_API_KEY`, a verified `RESEND_FROM_EMAIL`, and `EMAIL_OUTBOX_CRON_SECRET`; schedule the outbox retry worker from a trusted scheduler. publish/verify SPF, DKIM, and DMARC.
- [ ] Configure Supabase Auth custom SMTP separately from transactional Resend email, and test signup confirmation and password reset redirects.
- [ ] Enable leaked-password protection and suitable CAPTCHA/rate limits in Supabase Auth.
- [ ] Create the owner's normal account and assign the first admin role via trusted Supabase SQL Editor using their exact account email.
- [ ] Complete legal copy placeholders using the platform's actual legal entity, address, support channel, policy dates, cancellation/refund terms, and governing law; obtain appropriate legal review.
- [ ] Confirm real support contact details and operating policy.

## Runtime and end-to-end verification still required

- [ ] Restore dependencies on the target OS using `npm ci`; the uploaded `node_modules` was built for Windows and cannot provide Linux Rolldown/Oxlint optional binaries.
- [ ] Run project-pinned `npm run lint` and `npm run build` on a supported Node 22.12+ native environment. This sandbox had no DNS/network access to restore platform-specific packages.
- [ ] Run Deno check/tests for all five Edge Functions with project-specific environment files (never commit those secrets).
- [ ] Deploy the five Edge Functions only after all required secrets are configured; they are not deployed in the connected project in this session.
- [ ] Complete Stripe Test Mode end-to-end: organizer onboarding, direct charge, success/failure/expiry, webhook retries/duplicates, late payment auto-refund, partial refund followed by remaining-balance refund, event cancellation, and disabled account capabilities.
- [ ] Complete SMTP/Resend email receipt tests and inspect outbox/provider delivery logs.
- [ ] Complete browser end-to-end testing for attendee, organizer, admin, mobile, tablet, and desktop routes.
- [ ] Verify production Auth origin/redirects, domain/HTTPS, SPA rewrites, response headers, and production monitoring/backup ownership.
- [ ] Enable Live mode only after Stripe eligibility approval and all Test Mode scenarios pass.

## Database migration source-of-truth caution

The actual connected database now has 34 applied migrations, while this source tree contains 14 SQL migration files (the five original bundled migrations plus nine added during this session). Twenty historical migration SQL files remain absent from this ZIP. The entire historical baseline still cannot be reconstructed reliably from this ZIP alone. The older partial `supabase/schema_snapshot.sql` has been removed from this source bundle to prevent accidental execution. Before GitHub, obtain a complete source-of-truth schema/migration dump from the current project with the Supabase CLI/database backup workflow and reconcile its migration history. Keep the `private` schema unexposed and retain server-only RLS on payment/refund/webhook/email tables.

## GitHub stage — intentionally not started

- [ ] Create the official GitHub repository.
- [ ] Review secret scanning and repository ignore rules.
- [ ] Add the GitHub Actions CI workflow for lint, tests, and build.
- [ ] Push the reviewed source to the default branch and create the versioned release.

Do not move to this section until the preceding owner-controlled configuration and verification gates are closed. Do not accept live paid ticket sales before the full Stripe payment/refund lifecycle is verified.
