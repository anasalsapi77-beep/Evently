# Evently — owner actions before production release

The GitHub repository and CI gate are now complete. The private repository is `anasalsapi77-beep/Evently`, the default branch is `main`, and GitHub Actions CI run #1 completed successfully for commit `04240143625c31c45f9122463b7430553c24ed1c` on 2026-11-27.

This is **not** authorization to accept live payments or to deploy production services. The remaining items below require the project owner's accounts, verified domain, legal identity, and explicit production approval.

## Owner-controlled items still required

1. **Stripe platform eligibility:** the available Stripe connection is a Malaysia sandbox account that has not submitted its business details, has charges and payouts disabled, has no external payout account, and has no webhook endpoints. Complete the correct platform account's business profile and confirm Connect Accounts v2, direct charges, Stripe-managed fees, and Stripe-managed negative-balance responsibility are enabled for this exact platform. The source pins Stripe Node SDK `23.2.0` and API `2026-11-18.endive`. Platform eligibility and approval must be confirmed in the actual Stripe account.
2. **Test secrets:** add the Stripe test secret and two independent webhook signing secrets to Supabase Edge Function Secrets. Add `APP_BASE_URL`, `APP_ALLOWED_ORIGINS`, `RESEND_API_KEY`, a verified `RESEND_FROM_EMAIL`, and a separate `EMAIL_OUTBOX_CRON_SECRET`. Never paste these values into chat, source files, browser env, or ZIP archives.
3. **SMTP and sender domain:** configure Supabase Auth custom SMTP separately from Evently's Resend transactional-email API. Verify SPF, DKIM, and DMARC for a domain controlled by the operator.
4. **First admin:** production currently has **zero admin profiles**. Create a normal account controlled by the owner, then use the trusted SQL in `docs/ADMIN_BOOTSTRAP.md` to assign the first admin role. Confirm exactly one row was updated. Never promote an account the owner does not control.
5. **Auth security:** the connected organization is on Supabase Free, which does not include leaked-password protection (Pro and above only). Set a strong password minimum/requirements and available CAPTCHA/rate controls on Free; decide whether to upgrade before launch. If upgraded, enable the setting under Authentication → Sign In / Providers → Email. Verify production URL/redirect allowlists and keep the `private` schema outside the Data API.
6. **Legal/business identity:** complete every placeholder in `src/pages/LegalPage.tsx` using the real legal entity, address, support contact, policy dates, fees, tax/currency rules, and governing law. Obtain local legal review. The current policies are drafts.
7. **Database migration history:** the repository contains 36 SQL migration files; the connected production project records 33 applied versions. Three local-only versions (`20261126050800`, `20261126061700`, and `20261126102000`) recreate schema objects that were already present in production but are not recorded in its migration history. A clean local `supabase db reset` applied all 36 files and loaded nine local demo events. This does **not** authorize a remote push. Review the three migrations against the live schema and agree on a migration-history reconciliation and rollback plan before any production migration. Do not run `supabase db push`, `supabase migration repair`, or remote reset as a shortcut.
8. **Edge Functions:** the production project currently has zero deployed Edge Functions. Five functions are present in source: `stripe-connect`, `stripe-webhook`, `stripe-account-webhook`, `send-booking-email`, and `process-email-outbox`. Deploy them only after their secrets and webhook destinations have been verified.
9. **External scheduler:** configure a trusted scheduler to call the custom-secret-protected `process-email-outbox` endpoint every 5–10 minutes after deployment.
10. **Support and operations:** confirm the real support channel, incident owner, backup/restore responsibility, production monitoring, and operational response process.

## What is verified

- Private GitHub repository exists: [anasalsapi77-beep/Evently](https://github.com/anasalsapi77-beep/Evently).
- Branch `main` contains the reviewed source, UI/image update, local demo seed, and CI workflow.
- GitHub Actions CI run #1 completed successfully: checkout, Node setup, `npm ci`, and `npm run check` all passed.
- Local Windows release check passed: Oxlint reported 0 warnings and 0 errors; Node tests passed 18/18; TypeScript and Vite production build succeeded.
- A clean local Supabase reset applied all 36 local migrations and ran the local-only seed file.
- The production project has 33 recorded migration versions; the three local-only migration versions above are not recorded remotely, although their corresponding schema objects were already observed in production.
- Production currently has zero admin profiles and zero deployed Edge Functions.
- The latest Supabase security advisor check reports one warning: leaked-password protection is disabled because the organization is on Free (feature is Pro+). Four RLS-without-policy INFO findings apply to intentionally server-only payment, refund, webhook, and transactional-email tables.
- Local code scanning found no known embedded Stripe, Resend, Supabase secret-key, or private-key patterns in the candidate source files. This is a pattern scan, not a guarantee that every possible secret format is absent.

## Remaining end-to-end release gates

- [ ] Verify the owner-controlled Stripe Connect configuration and complete all payment/refund cases in Stripe test mode.
- [ ] Configure secrets, deploy and test all five Edge Functions, verify both Stripe webhook signatures, and validate email outbox delivery/retries.
- [ ] Configure Supabase Auth SMTP, sender domain DNS, redirect URLs, and leaked-password protection.
- [ ] Create and verify the first admin profile.
- [ ] Complete legal and support details and obtain the needed review.
- [ ] Reconcile the three local-only migration records against production before any remote DDL or migration command.
- [ ] Complete attendee, organizer, admin, responsive, booking, payment, cancellation, and refund browser tests on a staging deployment.
- [ ] Confirm HTTPS/domain, SPA rewrites, response headers, backups, and monitoring.
- [ ] Enable live Stripe mode only after platform approval and the complete test-mode suite pass.

A successful GitHub CI run validates lint, unit/preflight tests, and the Vite build. It does not deploy Edge Functions, configure Stripe/Resend/Supabase Auth, migrate production data, or authorize live sales.
