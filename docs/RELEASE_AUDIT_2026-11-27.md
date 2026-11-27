# Evently release audit — 2026-11-27

This audit records the checks performed against the private GitHub repository and the connected Supabase/Stripe test projects on 2026-11-27. It separates verified facts from items that still need owner configuration. It does not authorize production payments.

## Work completed in this audit

- Added Deno 2.9.8 type-checking for all five Supabase Edge Function entrypoints to GitHub Actions.
- Added root `deno.json` with `nodeModulesDir: auto` so Deno can resolve the functions' pinned `npm:` imports.
- Fixed a real TypeScript error in `stripe-connect/index.ts`: removed an impossible `HEAD` comparison from a helper whose method type is only `GET | POST`.
- Upgraded GitHub Actions to `actions/checkout@v6` and `actions/setup-node@v7` to use their Node 24-compatible runtimes.
- Corrected release documentation so it no longer tells Free-plan owners to search for a Pro-only Auth option.
- Updated owner/deployment documentation with the current Stripe sandbox and Edge Function deployment state.

## GitHub and CI verification

- Repository: [anasalsapi77-beep/Evently](https://github.com/anasalsapi77-beep/Evently), private, branch `main`.
- Verified head for this audit: `4cf1b4b4cbdaa44ed3aac628d271d707aac69fca`.
- Latest successful CI run: [#46021944119](https://github.com/anasalsapi77-beep/Evently/actions/runs/46021944119).
- Successful steps: checkout, Node setup, `npm ci`, Deno setup, `deno check` for all five Edge Functions, and `npm run check` (Oxlint, Node tests, TypeScript, Vite production build).
- An earlier Deno run exposed a TypeScript error in the Stripe Connect helper; it was corrected before the successful run.
- The latest local Windows check previously passed with Oxlint clean, 18/18 Node tests, and a successful production build.

## Supabase production project

- Project status: `ACTIVE_HEALTHY`; PostgreSQL 17.12.
- Connected organization plan: **Free**.
- Five Edge Function source folders exist in GitHub, but the project reports **zero deployed Edge Functions**.
- Production counts at the time of this read-only audit: 2 Auth users, 2 profiles, 0 admin profiles, 2 events, 5 bookings, 0 organizer payment accounts, 0 payment transactions, 0 Stripe webhook events, 0 refund rows, and 0 transactional-email rows.
- No production DDL, seed, remote reset, or migration-repair operation was run during this audit.

### Database migration history

The repository contains 36 SQL migration files; the connected production migration ledger records 33 versions. These three local versions are not recorded in the production ledger:

- `20261126050800_create_public_event_organizers_view.sql`
- `20261126061700_create_payment_foundation_tables.sql`
- `20261126102000_add_event_currency_column.sql`

Read-only schema inspection found the corresponding production view, payment foundation tables, and `events.currency` column already present. The live organizer view has both `security_barrier=true` and `security_invoker=true`; the live currency column is non-null with default `USD` and an allowed-currency check. The payment tables have the expected base keys, constraints, indexes, owner-facing organizer-account policy, and later refund/webhook lease columns.

This verifies that the objects exist; it does **not** reconcile the migration ledger. Do not run `supabase db push`, `supabase migration repair`, or a remote reset until the owner-approved history reconciliation and rollback approach is chosen.

### Database security and advisors

- RLS is enabled on the inspected public application and payment tables.
- The `anon` and `authenticated` roles cannot directly select `payment_transactions`, `payment_refunds`, `stripe_webhook_events`, or `transactional_email_log`; the service role can. These are server-only ledgers, so the four RLS-without-policy INFO notices are expected for the current design.
- Authenticated users can update their own profile name/avatar columns, but do not have column-level UPDATE permission on `profiles.role`.
- The public organizer view is configured with `security_invoker` and `security_barrier`.
- Security Advisor: one WARN for leaked-password protection disabled; four INFO notices for the server-only tables above.
- Performance Advisor: five indexes reported unused. The database currently has very little payment/outbox activity, so these were left in place rather than removed.
- Health Advisor: no findings.

Supabase documents leaked-password protection as Pro and above. The current organization is Free, so the setting is not available without an owner-approved plan upgrade. On Free, keep a strong password minimum and requirements, and enable available CAPTCHA/rate controls. See [Supabase password security](https://supabase.com/docs/guides/auth/password-security) and [Supabase pricing](https://supabase.com/pricing).

## Stripe test account

The Stripe connection available during the audit was a **test-mode Malaysia account**. Its current account object reported:

- `details_submitted = false`
- `charges_enabled = false`
- `payouts_enabled = false`
- No external payout account
- No webhook endpoints configured

Therefore this account is not yet ready for organizer Connect onboarding or Checkout tests. The owner must complete the correct platform account's business profile and confirm Connect Accounts v2 eligibility/configuration in the Stripe Dashboard. Stripe's Malaysia Connect availability is described in its [official support guidance](https://support.stripe.com/questions/connect-availability-for-businesses-located-in-malaysia); account-specific approval is still required.

## What remains owner-controlled

1. Complete and confirm the correct Malaysian Stripe platform account's business profile and Connect/Accounts v2 activation.
2. Configure Stripe **test** secret and two separate webhook signing secrets in Supabase Function Secrets after the two webhook destinations are created.
3. Choose the real HTTPS domain and configure `APP_BASE_URL` and `APP_ALLOWED_ORIGINS`.
4. Configure Resend API key, a verified sender address, DNS SPF/DKIM/DMARC, Supabase Auth custom SMTP, and the scheduler secret for `process-email-outbox`.
5. Deploy and verify all five Edge Functions only after their required secrets and Stripe webhook destinations are ready.
6. Complete the migration-history reconciliation plan before any remote migration operation.
7. Complete attendee/organizer payment, expiry, refund, webhook retry, cancellation, and email tests in Stripe test mode.
8. Complete legal identity, fee/currency/tax/refund rules, support contact, and local legal review.
9. Select and configure the frontend hosting provider and production domain, then complete staging smoke tests.
10. The first admin remains postponed at the owner's request; assign the owner-controlled account before the admin panel is needed for operations.

## Actions intentionally not performed

- No live-mode Stripe API calls or live payment activation.
- No Stripe webhook destinations created, because the function endpoints and owner-controlled signing secrets are not ready.
- No Supabase Edge Functions deployed, because secret values and production origin are not ready.
- No Supabase production migration, migration repair, table update, or seed.
- No admin role assignment.
- No hosting/domain purchase or deployment.
- No secret values were requested in chat or written to GitHub.

A green CI run validates source checks. It does not mean Evently is deployed or ready to accept live ticket payments.
