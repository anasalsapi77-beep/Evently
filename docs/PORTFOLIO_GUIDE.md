# Evently — Portfolio Review Guide

This guide is for an engineer, recruiter, or hiring manager reviewing the source repository. It explains what to inspect first and distinguishes source implementation from functionality that has been deployed and tested with external services.

## 1. Project snapshot

Evently is an event discovery and booking platform built with React, TypeScript, Supabase, PostgreSQL, and a server-side Stripe Connect architecture.

**Snapshot date: 13 December 2026**

| Area | Status |
|---|---|
| React application and responsive UI | In source; production build passes CI |
| Authentication and role-based routes | Implemented in application source |
| PostgreSQL schema, RLS and RPC migrations | 36 migration files; local reset/seed previously passed |
| Five Supabase Edge Functions | Source present; Deno type-check passes; none deployed to the connected production project |
| Stripe Connect and webhook processing | One local Stripe test-mode Checkout reached `paid`; the webhook updated the booking only after a manual Stripe CLI event resend. Automatic delivery and hosted/production payment/refund flows remain unverified |
| Transactional email and retry worker | Source present; provider/domain/scheduler configuration still required |
| Static portfolio preview | Publicly deployed on Cloudflare Workers; sample-data-only; no Supabase keys required |
| CI and local checks | Local `npm.cmd run check` passed on 13 December 2026: zero lint warnings/errors, 22/22 tests, TypeScript and Vite production build. CI has not yet run against the new local commit. |

Do not interpret a successful build or type-check as evidence that a live payment, refund, or email integration has been verified.

## 2. Suggested review order

### Static portfolio preview

When no Supabase browser configuration is provided, the site root renders a self-contained portfolio preview from local sample data. The public preview is hosted at [evently.anasalsapi77.workers.dev](https://evently.anasalsapi77.workers.dev). It supports search, category filters, favourites, and event-detail dialogs. It does not authenticate users, submit bookings, persist account data, or process payments. This lets reviewers inspect the interface without a connected backend or credentials.

### Start with the product surface

| Route | What to inspect |
|---|---|
| / | Event discovery, category filtering, search, responsive navigation, event cards |
| /events/:id | Event detail, organizer context, ticket/booking actions |
| /signup, /login | Account creation and sign-in |
| /forgot-password, /reset-password | Password recovery states |
| /profile | Authenticated profile and organizer settings |
| /my-bookings | Attendee bookings, ticket state, refund totals |
| /create-event | Organizer-only event creation |
| /organizer-dashboard | Event management and organizer overview |
| /organizer/events/:id/bookings | Attendee and booking management |
| /payment/result | Server-verified payment result state |
| /admin | Admin-only moderation and platform controls |

The admin route requires an explicitly assigned administrator role. No demo admin account or credentials are published.

### Follow the source

- src/App.tsx: route map, lazy-loaded pages, and protected route boundaries
- src/hooks/AuthProvider.tsx: authentication state
- src/components/RequireAuth.tsx: authenticated route guard
- src/components/RequireOrganizer.tsx: organizer role and self-service activation
- src/components/RequireAdmin.tsx: admin route guard
- src/pages/Home.tsx: event discovery and search
- src/pages/EventDetails.tsx: event details and attendee booking flow
- src/pages/OrganizerDashboard.tsx: organizer operations
- src/pages/OrganizerEventBookings.tsx: booking and refund interface
- supabase/migrations/: schema evolution, database constraints, RLS and RPCs
- supabase/functions/: server-side integrations and trusted workflows
- tests/release-preflight.test.mjs: regression and security-contract checks

## 3. Main workflows

### Attendee flow

1. Discover published upcoming events.
2. Search or filter by category.
3. Open an event and review details.
4. Authenticate and create a booking.
5. Review booking status and ticket details in the attendee area.

The local seed contains sample events for development. The public portfolio preview is a separate browser-only experience and does not create real customer accounts.

### Organizer flow

1. Register or sign in.
2. Activate organizer access through the trusted become_organizer database function.
3. Create, edit, and publish an event.
4. Review bookings and attendee records.
5. Use the server-side cancellation path for event cancellation and related payment handling.

### Paid booking architecture (source implementation)

1. The authenticated browser invokes the Stripe Connect Edge Function.
2. The server checks the organizer's connected-account readiness and creates the Checkout flow.
3. The browser return page waits for the server-confirmed booking/payment state.
4. Stripe sends a signed event to the payment webhook.
5. The webhook verifies the signature against the raw request body and processes events idempotently.
6. Refund operations use a server-side refund ledger, explicit minor-unit amounts, and idempotency keys.

The separate connected-account webhook handles organizer capability and requirements updates. On 13 December 2026, one Stripe test-mode Checkout session reached `paid` in the local integration. The local webhook processed the associated `checkout.session.completed` event only after it was manually resent through Stripe CLI; the payment transaction became `paid`, the booking became `confirmed`, and the ticket appeared in the app. Automatic delivery to the local webhook was not verified. The five Edge Functions are not deployed to a hosted Supabase project, and no production payment or refund flow has been verified.

## 4. Engineering decisions worth discussing

### Authorization is enforced beyond the UI

Frontend route guards improve navigation and user feedback, but they are not the security boundary. Database RLS, column privileges, RPC checks, and server-side ownership checks protect the underlying data and operations.

### Payment records are server-only

Payment transactions, refund records, Stripe webhook events, and transactional email logs are designed to be written/read by trusted server-side processes rather than exposed directly to browser roles.

### Webhook handling is designed for retries

The source includes signature verification, event idempotency, processing leases, and safe retry paths. These mechanisms address duplicate delivery and concurrent processing, but they still need runtime integration tests with Stripe test events.

### Refund and cancellation paths are explicit

Partial and full refunds use a per-refund ledger and amounts in the currency's minor unit. Late payment after a reservation has expired has a dedicated server-side handling path.

### Email is decoupled from the request path

Transactional messages use an outbox with retry metadata and an idempotent provider call. A scheduled worker processes pending messages in bounded batches.

## 5. Run the quality checks

Requirements: Node.js 22.12+; use the locked npm dependencies.

~~~powershell
npm.cmd ci
npm.cmd run check
~~~

The check script runs Oxlint, Node tests, TypeScript, and a Vite production build.

CI additionally runs Deno 2.9.8 type-checking for:
- stripe-connect
- stripe-webhook
- stripe-account-webhook
- send-booking-email
- process-email-outbox

GitHub Actions runs the quality gate on every pull request and push to `main`; see the [CI workflow history](https://github.com/anasalsapi77-beep/Evently/actions/workflows/ci.yml). Cloudflare Workers Builds deploys successful commits from `main` and publishes the preview.

To run the app against an isolated local Supabase stack, copy .env.example to .env.local, provide a local Supabase URL and publishable key, then run:

~~~powershell
npx.cmd supabase start
npx.cmd supabase db reset
npm.cmd run dev
~~~

**The database reset command is for a local development database only. Do not run it against production.**

## 6. Current limitations and owner-controlled work

- The static interactive portfolio preview is publicly hosted on a `workers.dev` URL. A custom domain and hands-on cross-device visual review remain outstanding.
- No Supabase Edge Function is deployed to the connected production project.
- One local Stripe test-mode Checkout was paid successfully. Its webhook confirmation required a manual Stripe CLI event resend. Automatic local webhook delivery, hosted webhook endpoints, production account readiness, and production payment/refund flows remain unverified.
- Resend sender domain, DNS authentication, Supabase Auth SMTP, and the outbox scheduler still need configuration.
- Three migration files have no matching production migration-ledger entries even though their corresponding objects were observed in the database. The production ledger must be reconciled with a reviewed rollback plan before remote migration work.
- Legal policy copy still contains owner-specific placeholders and requires local legal review.
- Administrator role assignment is intentionally left to the project owner.

The items above are deliberately outside the current CV/portfolio scope. Accurate disclosure keeps the demo distinct from a commercially operational ticketing platform.

## 7. Interview discussion prompts

A reviewer can use Evently to discuss:
- Designing role-aware workflows for attendees, organizers, and administrators
- Choosing where authorization belongs: client routes, database RLS, RPCs, and Edge Functions
- Handling asynchronous payment confirmation rather than trusting a browser redirect
- Making webhooks safe under duplicate delivery and concurrent workers
- Representing partial refunds and late payment with idempotent ledgers
- Decoupling email delivery from booking requests with an outbox/retry worker
- Building a CI pipeline that checks both frontend TypeScript and Deno Edge Function source

## 8. Claims to avoid

Until the owner-controlled release steps and external integration tests are complete, do not claim that Evently:
- Accepts real ticket payments
- Has verified production Stripe Checkout or refund flows
- Has operational transactional email delivery
- Has a fully configured administrator account
- Has passed a production security review

The repository demonstrates the implementation, automated source checks, and a hosted static preview. It does not claim that the optional backend integrations have completed a production rollout.
