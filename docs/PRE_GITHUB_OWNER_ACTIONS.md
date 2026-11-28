# Evently — optional backend and account notes

**Portfolio scope:** Evently is a CV/engineering portfolio project, not an intended commercial SaaS launch. The public sample-data preview is already hosted at [evently.anasalsapi77.workers.dev](https://evently.anasalsapi77.workers.dev).

Nothing in this document is required to run, share, or review the portfolio preview. The items below are retained only as technical notes in case the owner later chooses to activate the full Supabase-backed application.

## Current verified state

- The GitHub source-of-record repository is private: [anasalsapi77-beep/Evently](https://github.com/anasalsapi77-beep/Evently).
- The static preview uses local sample data and does not require Supabase configuration, accounts, booking submission, payment, or email delivery.
- The source includes Supabase migrations and five Edge Function entrypoints; none of those Edge Functions are deployed to the connected Supabase project.
- Stripe Connect, Checkout, webhook, refund, and email-outbox integrations are present in source but are not configured or verified end to end.
- The connected Supabase production project was inspected read-only during the portfolio audit. No production DDL, migration repair, seed, secret change, Stripe operation, or Edge Function deployment was performed.
- GitHub Actions CI runs on pull requests and pushes to `main`; see the [workflow history](https://github.com/anasalsapi77-beep/Evently/actions/workflows/ci.yml) for current results.

## Optional future backend activation

Only continue with this section if the project scope changes from a portfolio demonstration to a real service. It requires account access, verified business/legal information, owner decisions, external credentials, and a separate release review.

1. **Supabase configuration:** confirm the correct project, exposed schemas, RLS/table grants, Auth URL allowlists, and SMTP. Keep the `private` schema outside the Data API.
2. **Migration history:** the repository contains 36 migration files while the connected production ledger recorded 33 versions during the audit. Three local migrations correspond to objects observed in production but are absent from the ledger. Review the live definitions and prepare an approved reconciliation/rollback plan before any remote migration command.
3. **Stripe:** confirm Connect and Accounts v2 availability for the platform's country and business model. The previously inspected test account had `details_submitted=false`, `charges_enabled=false`, `payouts_enabled=false`, and no webhook endpoints.
4. **Edge Function secrets:** add Stripe test keys and separate webhook signing secrets, application origin allowlists, Resend credentials, and a distinct email-outbox cron secret only in the Supabase server-side secret store.
5. **Edge Functions:** deploy and test `stripe-connect`, `stripe-webhook`, `stripe-account-webhook`, `send-booking-email`, and `process-email-outbox` only after required secrets and endpoints are ready.
6. **Email:** configure a verified sender domain, SPF/DKIM/DMARC, Supabase Auth SMTP, Resend delivery, and a trusted scheduler for the outbox worker.
7. **Admin and policies:** assign any administrator only to an owner-controlled account and replace legal placeholders with reviewed, accurate business details.
8. **End-to-end verification:** test attendee/organizer flows, payments, expiry, refunds, cancellations, webhook retries, and email delivery in test mode before considering a live release.

## Safety boundaries

- Do not use the production database for local reset/seed testing.
- Do not run `supabase db push`, `supabase migration repair`, or a remote reset without a separately reviewed migration plan.
- Never commit Supabase service-role/secret keys, Stripe keys, webhook signing secrets, Resend keys, or scheduler secrets.
- Do not represent source-level payment/email code as a deployed or live integration.
- The public portfolio preview remains a sample-data demonstration; it must not be turned into a real checkout flow without a new scope and release review.

For implementation details, see [PRODUCTION_DEPLOYMENT.md](PRODUCTION_DEPLOYMENT.md), [STRIPE_CONNECT_SETUP.md](STRIPE_CONNECT_SETUP.md), [EMAIL_SETUP.md](EMAIL_SETUP.md), and [ADMIN_BOOTSTRAP.md](ADMIN_BOOTSTRAP.md).
