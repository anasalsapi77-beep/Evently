# Evently — portfolio release checklist

**Status snapshot:** 28 November 2026

Evently is maintained as a CV/engineering portfolio project. The goal is a reviewable source repository and a working public sample-data preview, not a commercially operated ticketing service.

## Portfolio deliverables

- [x] React 19 + TypeScript + Vite application source is present.
- [x] Responsive static preview is available without Supabase credentials: [evently.anasalsapi77.workers.dev](https://evently.anasalsapi77.workers.dev).
- [x] Preview supports event search, category filters, favourites, and event-detail dialogs using local sample data.
- [x] Preview clearly labels sample data and disables account, booking, and payment actions.
- [x] Cloudflare Workers Builds deploys from the private GitHub repository's `main` branch.
- [x] The previous Cloudflare SPA redirect loop was fixed by removing the conflicting `public/_redirects` rule.
- [x] GitHub Actions validates frontend lint/tests/TypeScript/Vite build and Deno type-checks all five Edge Function entrypoints.
- [x] GitHub Actions CI runs on pull requests and pushes to `main`; inspect the [workflow history](https://github.com/anasalsapi77-beep/Evently/actions/workflows/ci.yml) for the latest result.
- [x] Latest Cloudflare Workers build after the documentation merge completed successfully and republished the preview.
- [x] README, portfolio guide, deployment notes, and security review describe the actual hosted-demo status.
- [x] Project contribution/security guidance and Dependabot configuration are included.

## Preview smoke-check

- [ ] Owner visually checks the public preview on desktop and mobile.
- [ ] Owner tries search, category filters, favourites, and event-detail dialog.
- [ ] Owner confirms that the page labels the content as sample data and does not imply real checkout or booking.

The automated source checks do not replace a hands-on visual check in a real browser.

## GitHub repository status

- The source-of-record repository is [anasalsapi77-beep/Evently](https://github.com/anasalsapi77-beep/Evently).
- The repository remains **private**. It must not be switched to public with its current history because earlier commits contain the owner's personal email address.
- Pull requests #1, #2, and #3 have been merged into `main`.
- A separate public source mirror has not been created. Create one only from a reviewed source snapshot with sanitized author metadata and a clean history. Keep the private source-of-record repository.
- Keep dependency update PRs and ordinary code changes behind the CI checks.

## Backend code is portfolio material, not a live service

The repository also contains Supabase schema/migration source, five Supabase Edge Functions, Stripe Connect/webhook/refund source, and a Resend transactional-email outbox. These are useful engineering examples, but they are not deployed/verified as a live service.

- [x] Static preview does not require the connected Supabase project or secrets.
- [x] No Edge Functions are deployed to the connected Supabase project.
- [x] Stripe test account is not enabled for charges/payouts; no real ticket payment flow is available.
- [x] Transactional email provider, sender domain, and scheduler are not configured.
- [x] Production migration-ledger drift is documented and has not been changed.

## Explicitly out of scope for this portfolio

The following are **not blockers** for presenting Evently as a CV project: activating Stripe, accepting real payments, deploying Edge Functions, setting up production SMTP/Resend, assigning an Admin user, purchasing a domain, legal/business setup, or reconciling production migration history.

Do not run `supabase db push`, `supabase migration repair`, a remote reset, or production DDL as part of portfolio housekeeping. Do not add production secrets to GitHub Actions, repository files, or the static preview.

For the optional full-stack/backend implementation notes, see [PORTFOLIO_GUIDE.md](PORTFOLIO_GUIDE.md), [PORTFOLIO_SECURITY_REVIEW.md](PORTFOLIO_SECURITY_REVIEW.md), and [PRODUCTION_DEPLOYMENT.md](PRODUCTION_DEPLOYMENT.md).
