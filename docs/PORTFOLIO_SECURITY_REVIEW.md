# Evently portfolio security review

**Review date:** 28 November 2026 (UTC)  
**Scope:** Tracked GitHub source and read-only inspection of the connected Supabase project. This is not a penetration test, a secrets-history scan, or a production security certification.

## Portfolio decision

The static portfolio preview is deliberately independent of Supabase and is publicly hosted at [evently.anasalsapi77.workers.dev](https://evently.anasalsapi77.workers.dev). A reviewer can inspect event cards, search, category filters, favourites, and event-detail UI without an account, API key, database, or network request to the backend. Cloudflare Workers build #ddc4a345-30d8-427b-b32f-98af7d8d50fd completed successfully from commit 0e51a68c2b5a854b2f9ee748ad29a4282dd680bf; the build had no environment variables configured.

The full Supabase-backed application remains in source for technical review. No production database change, secret rotation, Stripe operation, or Edge Function deployment was performed as part of this portfolio preparation.

## Repository exposure

- The GitHub source repository is still private. Public hosting of the sample-data preview does not expose the repository or backend source.
- The tracked tree contains the sample .env.example; .gitignore excludes .env, .env.* except .env.example, local .local files, build output, and dependency directories.
- The tracked tree was inspected for environment files and obvious credential patterns. No obvious live credentials were identified in the current source snapshot. This is not a guarantee that every historical revision or every possible secret pattern has been scanned.
- Existing commit metadata includes the owner's personal email address. Do not change this repository to public as-is. Prepare a separate clean repository with sanitized author metadata and a fresh history before granting public access.
- supabase/config.toml now uses the local identifier evently-portfolio-local, not the connected production project ref. This config is intended for a local Supabase stack.

## Supabase observations (read-only)

Connected project status at review time: ACTIVE_HEALTHY, PostgreSQL 17.12. The project has no deployed Edge Functions.

### Migration ledger

The repository contains 36 migration files. The connected production ledger records 33 migration versions. Three versions are not recorded even though their corresponding schema objects were observed in production. This is migration-history drift, not a reason to push or repair migrations for a portfolio demo.

Do not run supabase db push, migration repair, remote reset, or production DDL to prepare the portfolio preview. The static preview does not require the production database.

### Payment and email ledgers

Security Advisor reported four rls_enabled_no_policy INFO findings for payment_transactions, payment_refunds, stripe_webhook_events, and transactional_email_log. The current source intentionally revokes browser access to these server-side ledgers. Do not add permissive browser policies to silence these notices.

Security Advisor also reports leaked-password protection disabled. The connected organization is on the Free plan; this setting is documented as plan-limited. It is not required by the static, no-login portfolio preview.

Performance Advisor lists five unused indexes. They were not dropped because the production dataset is small and their future workload is unknown.

### private schema exposure

Read-only SQL inspection found USAGE on the private schema for anon and authenticated. SQL inspection did not expose a configured pgrst.db_schemas value in pg_settings or per-role settings, so it cannot prove which schemas are exposed by the hosted Data API.

A schema USAGE grant is not, by itself, proof that PostgREST exposes that schema. Supabase guidance describes private as a schema that is not accessible through the API when it is excluded from the exposed-schema configuration. Before using the full backend in a connected environment, the owner must confirm in Dashboard → Project Settings / Integrations → Data API → Exposed schemas that private is not listed. Keep it unexposed. Do not modify schema grants based only on the SQL observation.

Reference: [Supabase — Securing your API](https://supabase.com/docs/guides/api/securing-your-api).

### Data API defaults

Supabase's 2026 change to public-schema table exposure was enforced for existing projects on 30 October 2026. New public tables require explicit grants where automatic exposure is disabled. This does not affect the static preview. Any future database migration must explicitly review table grants together with RLS policies.

Reference: [Supabase changelog — tables not exposed to Data and GraphQL API automatically](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically).

## Items intentionally not changed

- No production SQL/DDL, migration ledger, table, row, policy, schema grant, or RLS setting.
- No production secrets or environment values.
- No Stripe keys, Connect accounts, webhooks, payments, or refunds.
- No Supabase Edge Function deployments.
- No change to GitHub repository visibility.
- No Admin role assignment.

## Remaining owner action before public source access

Create a separate public repository from a reviewed source snapshot, use a GitHub noreply author email or another public-safe identity, and verify that the new repository history contains no personal email, credentials, local env files, generated files, or private operational documents. Keep the current private repository unchanged as the source-of-record.

The static portfolio preview is already hosted independently of the Supabase backend and does not require these production integrations. The remaining portfolio source-publication step still requires a separate clean public GitHub repository with sanitized history.
