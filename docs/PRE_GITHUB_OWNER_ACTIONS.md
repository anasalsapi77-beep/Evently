# Evently — owner actions before the GitHub gate

The source and connected database have received the implementation changes in this release candidate. This is **not** authorization to accept live payments. The repository/CI/release stage has intentionally not been started.

## Owner-controlled items that must be completed first

1. **Stripe platform:** confirm in the Evently Malaysian Stripe account that Connect Accounts v2, direct charges, Stripe-managed fees and Stripe-managed negative-balance responsibility are enabled for this exact platform. The source pins Stripe Node `23.2.0` and API `2026-11-18.endive`. Stripe's docs say a Merchant configuration includes `card_payments` and `stripe_balance.payouts`; the platform's eligibility still depends on Stripe approval.
2. **Test secrets:** put the Stripe test secret and two independent webhook signing secrets in Supabase Edge Function Secrets. Add `APP_BASE_URL`, `APP_ALLOWED_ORIGINS`, `RESEND_API_KEY`, a verified `RESEND_FROM_EMAIL`, and a separate `EMAIL_OUTBOX_CRON_SECRET`. Configure a trusted external scheduler to call the server-only `process-email-outbox` endpoint every 5–10 minutes. Never paste these secrets in a chat, source file, browser env, or ZIP.
3. **SMTP:** configure Supabase Auth custom SMTP separately from Evently's Resend transactional-email API. Verify SPF, DKIM and DMARC for domains actually controlled by the operator.
4. **Admin:** create a normal account controlled by the platform owner, then use the safe SQL in `docs/ADMIN_BOOTSTRAP.md` to assign the first `admin` role. The connected project currently has no admin profile; do not promote an unknown user.
5. **Security:** enable Supabase leaked-password protection, set Auth CAPTCHA/rate controls as appropriate, confirm production URL/redirect allowlists, and keep `private` outside the Data API.
6. **Legal/business identity:** complete every bracketed value in `src/pages/LegalPage.tsx` and obtain local legal review. The current privacy/terms/refund/cookie pages are visible drafts, not approved final policies.
7. **Database baseline:** this ZIP includes 14 migration SQL files while the connected project records 34 applied migrations (20 historical SQL migrations are absent from this ZIP). The older `supabase/schema_snapshot.sql` is partial. On an owner-controlled machine with Supabase CLI and Docker Desktop, first export the current schema without changing migration history:
   ```powershell
   supabase login
   supabase link --project-ref oudfegcgpooelvihxvlw
   supabase db dump --remote -f supabase/baseline/remote_schema.sql
   supabase db dump --remote --role-only -f supabase/baseline/custom_roles.sql
   supabase migration list --remote
   ```
   Review those dumps for secrets and environment-specific settings, then create a clean local/staging baseline and prove it with `supabase start` / `supabase db reset` before any GitHub push. `db dump` excludes Supabase-managed schemas such as `auth` and `storage`; these remain provisioned by Supabase. Do **not** run `supabase db pull --remote`, `db push --remote`, or a remote reset against production while this local migration history is incomplete; reconcile the 20 missing historical records first. See the official [Supabase CLI workflow](https://supabase.com/docs/guides/local-development/cli-workflows) and [db dump reference](https://supabase.com/docs/reference/cli/global-flags).
8. **Native checks:** on Windows PowerShell with Node 22.12+, run `./scripts/preflight-release.ps1`. The Linux verification sandbox could run global TypeScript, Node tests and parsers, but could not execute the repo's Windows-built Vite/Oxlint native binaries.

## What is already verified

- 34 remote Supabase migration records were observed after the latest applied migration; all 14 local migration filenames now match their corresponding remote version IDs.
- The new refund ledger, email outbox and retry metadata, webhook lease column, and related RPC grants were verified in the connected database.
- Rollback-only SQL checks succeeded for free booking/cancellation/event cancellation and notification, paid checkout duplicate prevention, partial-then-full refunds, plus admin listing/role-change/self-role protection/publish/cancel actions; all temporary events, bookings, accounts, refunds, notifications and role changes were confirmed rolled back.
- Browser roles cannot read the refund ledger/outbox or reconcile refunds; only the service role can reconcile and start late-payment refunds.
- 18 Node preflight tests pass; TypeScript app project check passes using system TypeScript 5.8.3; all six Edge Function/shared TS sources syntax-transpile; all 12 CSS files parse; 45 source/script/test files pass relative-import resolution.
- The security advisor still reports one owner-controlled warning: leaked-password protection is disabled. Four RLS-without-policy INFO findings are intentional for server-only payment, refund, webhook, and email tables.
- No Stripe, Resend, Supabase service, or SMTP secret value is committed in this release bundle.

## GitHub gate

Do not start repository creation, CI workflow configuration, push, or release tagging until the owner-controlled items and native `lint/build` checks above are complete. The requested work session stops before that gate.
