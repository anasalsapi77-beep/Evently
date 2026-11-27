# Evently

Evently is an event discovery and ticket-booking application built with React, TypeScript, Vite, Supabase, and Stripe Connect.

The Stripe Edge Functions pin Stripe Node SDK `23.2.0` and Stripe API `2026-11-18.endive`. The pre-GitHub owner checklist is in `docs/PRE_GITHUB_OWNER_ACTIONS.md`.

## Requirements

- Node.js 22.12 or later
- A Supabase project with the Evently database schema, RLS policies, and Auth configured
- A Stripe Connect platform account that is approved for the account country and intended charge model (required for paid ticket checkout)

## Local setup (Windows PowerShell)

1. Open the folder containing `package.json` in VS Code.
2. Install dependencies with `npm.cmd ci`.
3. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
4. Run `npm.cmd run dev`.
5. Run the full local preflight with `./scripts/preflight-release.ps1` before any repository or production release work.

## Interface design

All primary and secondary routes share the Evently visual system, with responsive layouts for desktop, tablet, and mobile. The design covers discovery, event details, account access and recovery, profile and Stripe settings, attendee bookings, organizer dashboards and booking management, admin moderation, and payment-result states. See `docs/INTERFACE_DESIGN.md` for the palette, typography, responsive behavior, and styling ownership.

## Main features

- Email sign-up/sign-in, password reset, profile management, and sign-out
- Event discovery, search, categories, MYR/USD display, and persistent favorites
- Notifications for booking and event updates
- Organizer self-service activation, event creation/editing/publishing, and an organizer dashboard
- Free bookings and ticket codes
- Stripe Connect Accounts v2 direct-charge Checkout for paid bookings, with server-side snapshot webhook confirmation
- Organizer-owned full Stripe Dashboard accounts, hosted onboarding, capability checks, booking lists, amount-based partial/full refunds, and event cancellation/refund orchestration
- Separate thin Accounts v2 webhook handling for organizer capability and requirements changes
- Idempotent per-refund ledger for partial/full refunds (including late payment after reservation expiry) and transactional email outbox for ticket, refund, and cancellation notifications, with a scheduled retry worker
- Payment result page that waits for verified server-side payment status
- Admin panel for user roles, event moderation, and organizer payment-readiness monitoring

## Important configuration before paid sales

Paid checkout is implemented in source, but it is **not active in a deployed environment until** all five Supabase Edge Functions are deployed, Stripe API and both webhook signing secrets plus production origin values are configured, both Stripe webhook destinations are verified, and end-to-end tests pass. Ticket/refund/cancellation email also requires Resend API credentials; Supabase Auth mail needs its own custom SMTP configuration. The connected database also has a longer migration history than this source archive; read the schema-drift warning in `supabase/README.md` before provisioning a clean environment. Use test mode first. Read:

- `docs/STRIPE_CONNECT_SETUP.md`
- `docs/ADMIN_BOOTSTRAP.md`
- `docs/PRODUCTION_DEPLOYMENT.md`
- `docs/EMAIL_SETUP.md`
- `docs/RELEASE_CHECKLIST.md`

The Stripe integration uses direct charges on each organizer's Accounts v2 connected account with a full Stripe Dashboard and Stripe-managed fees/loss responsibility. Confirm that this Connect configuration is enabled for the Malaysian platform before live mode. Evently does not add an application fee in this initial implementation.

## Supabase schema caution

The older partial `supabase/schema_snapshot.sql` from the original archive was removed because it was not a safe production baseline. The checked-in migration set still needs the missing historical baseline; read `supabase/README.md` before provisioning a new Supabase project.

## Production hosting

This is a Vite static app. Build with `npm run build` and publish `dist/` to Vercel, Netlify, or another static host. Add only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the frontend host. Never expose Stripe secret keys or Supabase service-role/secret keys through `VITE_*` environment variables.
