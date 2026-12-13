# Evently

**Evently** is a full-stack event discovery and ticket-booking portfolio project. It brings together a responsive React experience, a Supabase-backed application model, organizer workflows, and a source-level Stripe Connect payment architecture.

> **Honest project status — 13 December 2026:** The self-contained static portfolio preview is publicly hosted at [evently.anasalsapi77.workers.dev](https://evently.anasalsapi77.workers.dev). The GitHub source repository remains private. A local paid-checkout scenario was tested in Stripe test mode: one Checkout session reached `paid`. The corresponding `checkout.session.completed` event was manually resent with Stripe CLI; the local webhook processed it, the payment transaction became `paid`, the booking became `confirmed`, and the ticket appeared in the app. Automatic delivery of that event to the local webhook was not verified. The five Supabase Edge Functions are not deployed to a hosted Supabase project, and production payment, refund, and transactional-email flows have not been verified. The public URL remains a sample-data portfolio preview, not a live ticketing service.

## At a glance

[Live preview](https://evently.anasalsapi77.workers.dev) · [Portfolio review guide](docs/PORTFOLIO_GUIDE.md) · [CI workflow](https://github.com/anasalsapi77-beep/Evently/actions/workflows/ci.yml)

- **Product:** Event discovery, attendee bookings, and organizer event management
- **Frontend:** React 19, TypeScript, Vite 8, React Router
- **Backend:** Supabase Auth, PostgreSQL, Row Level Security, SQL RPCs, and Edge Functions
- **Payments:** Stripe Connect Accounts v2 integration source, signed webhooks, refund ledger
- **Quality:** Oxlint, Node test suite, TypeScript build, Deno type-checking in GitHub Actions
- **Live preview:** https://evently.anasalsapi77.workers.dev
- **Design:** Responsive desktop, tablet, and mobile interface

## Product capabilities

### Attendee experience
- Discover published upcoming events, search by title/location, and filter by category
- Browse event details and organizer information
- Sign up, sign in, reset a password, and manage a profile
- Save favorites and review personal bookings
- Use booking confirmation and payment-result states

### Organizer experience
- Activate organizer access through a database-backed role transition
- Create, edit, publish, and manage events
- Review attendees and booking details
- Use cancellation workflows with server-side payment/refund orchestration in the source

### Platform and backend engineering
- Route guards for authenticated, organizer, and administrator areas
- Database constraints, RPCs, and Row Level Security policies
- Server-only payment, refund, and webhook ledgers
- Stripe webhook signature verification, idempotency, and processing leases
- Transactional email outbox with retry metadata and an idempotent Resend integration
- Separate Stripe payment and connected-account webhook handlers

These descriptions document source implementation. One local Stripe test-mode Checkout completed successfully, but the corresponding webhook required a manual Stripe CLI event resend; this does not verify automatic delivery or production payments. Refund and transactional-email flows have not been verified end to end.

## Technology

| Area | Tools |
|---|---|
| UI | React 19, TypeScript, React Router, Lucide |
| Build | Vite 8, npm |
| Styling | CSS design system, responsive component styles |
| Data and identity | Supabase Auth, PostgreSQL, Row Level Security |
| Server-side workflows | Supabase Edge Functions, Deno |
| Payments | Stripe Connect Accounts v2 |
| Transactional email | Resend API, database outbox and retry worker |
| Quality checks | Oxlint, Node.js test runner, TypeScript, Vite build, deno check |
| CI | GitHub Actions |

## Architecture

~~~text
Browser (React + TypeScript)
        |
        | Supabase client using the public publishable key
        v
Supabase Auth + PostgreSQL
        |
        | RLS policies, constraints, trusted RPCs
        |
        +---- Supabase Edge Functions
        |         |
        |         +---- Stripe Connect / Checkout
        |         +---- Stripe payment webhooks
        |         +---- Stripe connected-account webhooks
        |         +---- Booking email endpoint
        |         +---- Scheduled email outbox worker
        |
        +---- Server-only payment, refund, webhook and email records
~~~

The browser never needs a Stripe secret key or Supabase service-role/secret key. Payment and webhook ledgers are designed for server-side access, while user-facing data access is controlled through RLS and narrowly scoped RPCs.

## Run locally

### Requirements
- Node.js **22.12 or later** (the CI workflow uses the version in .nvmrc)
- npm
- Supabase CLI and Docker Desktop for the local database/auth stack

### Setup (Windows PowerShell)

1. Clone the repository and open its folder.
2. Install the locked dependencies:

   ~~~powershell
   npm.cmd ci
   ~~~

3. Create the local browser configuration file:

   ~~~powershell
   Copy-Item .env.example .env.local
   ~~~

4. Replace the sample values in .env.local with your **Supabase project URL** and **publishable key**. Never put a service-role key, Supabase secret key, Stripe secret, or email-provider key in a VITE_ variable.
5. For an isolated local backend, start Supabase and apply the local migrations/seed:

   ~~~powershell
   npx.cmd supabase start
   npx.cmd supabase db reset
   ~~~

   **Warning:** supabase db reset rebuilds the selected local database and reapplies the local seed. Do not point this command at a production project.
6. Start the frontend:

   ~~~powershell
   npm.cmd run dev
   ~~~

The local seed creates nine sample events and a demo organizer. They are development fixtures, not production customer data. The static portfolio preview is available at the public site root without any Supabase configuration: [Open the Evently demo](https://evently.anasalsapi77.workers.dev). It uses local sample data and supports search, category filtering, favourites, and event-detail dialogs; it never creates accounts, bookings, or payments. Visit /setup to see the instructions for running the full Supabase-connected application. The hosted portfolio preview does not require a Supabase project or secrets.

## Static portfolio preview

The application root automatically opens a self-contained interactive portfolio preview when Supabase browser settings are absent. This lets a reviewer explore the interface without a database, API keys, or demo credentials. Search, category filters, favourites, and event-detail dialogs work entirely in the browser using clearly labelled sample content. Account creation, organizer actions, booking submission, and payments are deliberately disabled in this static preview.

To run or host this preview, install dependencies and build as usual; do **not** add any environment variables. The Cloudflare Worker serves the built Vite assets and applies single-page-app fallback for direct routes. The full connected application is available when valid Supabase public browser settings are supplied. The `/setup` route explains those settings.

## Quality checks

Run the frontend checks:

~~~powershell
npm.cmd run check
~~~

This runs:
1. Oxlint
2. Node.js tests
3. TypeScript project build
4. Vite production build

GitHub Actions also runs Deno type-checking against all five Edge Function entrypoints. GitHub Actions runs this quality gate on pull requests and pushes to `main`; see the [workflow history](https://github.com/anasalsapi77-beep/Evently/actions/workflows/ci.yml) for the latest result.

A successful CI run verifies static checks and the build; it does not replace runtime, integration, security, or payment-provider testing.

## Reviewer guide

Start with [the portfolio review guide](docs/PORTFOLIO_GUIDE.md) for:
- A route-by-route product walkthrough
- The attendee, organizer, and payment workflows
- Key backend/security design choices
- What is verified versus still awaiting owner configuration
- Suggested technical topics to discuss in an interview

Further project documentation:
- [Portfolio security review](docs/PORTFOLIO_SECURITY_REVIEW.md)
- [Contributing guide](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [Interface design](docs/INTERFACE_DESIGN.md)
- [Stripe Connect setup and test plan](docs/STRIPE_CONNECT_SETUP.md)
- [Email setup](docs/EMAIL_SETUP.md)
- [Production deployment guide](docs/PRODUCTION_DEPLOYMENT.md)
- [Release checklist](docs/RELEASE_CHECKLIST.md)
- [Supabase schema notes](supabase/README.md)

## Known release limitations

The following are intentionally not represented as complete:
- A custom domain for the hosted preview (the public `workers.dev` URL is active; no custom domain is configured)
- Deployment and runtime verification of the five Supabase Edge Functions
- Stripe production readiness, automatic local webhook delivery, and hosted/production Checkout, refund, and webhook verification
- Verified sender domain, DNS records, Auth SMTP, and scheduled email worker
- Reconciliation of three production migration-history entries before any remote migration operation (not needed for the static preview)
- Owner-supplied legal entity, contact, fee, refund, and governing-law details
- Administrator role assignment (kept owner-controlled)

These tasks need real account ownership, secrets, business/legal facts, or explicit production approval. They are documented rather than simulated.

## Security and disclosure

- Only the Supabase URL and publishable key belong in frontend environment variables.
- Keep Supabase service-role/secret keys, Stripe secret keys, webhook signing secrets, Resend keys, and cron secrets in the relevant server-side secret store.
- Do not use production credentials with the local seed/reset workflow.
- Do not run supabase db push, migration repair, or a remote reset as a shortcut; review the production migration history and rollback plan first.
- Legal pages are drafts for owner review and are not approved legal terms.

Evently is a portfolio project in pre-release state. Please evaluate the implementation and the verified checks separately from the owner-controlled deployment steps above.
