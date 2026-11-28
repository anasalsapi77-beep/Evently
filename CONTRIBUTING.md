# Contributing to Evently

Evently is a CV/engineering portfolio project. Contributions should keep the public preview easy to review, clearly sample-data-only, and safe to build without production credentials.

## Development setup

1. Use the Node.js version in `.nvmrc` (currently 22.16.0).
2. Install the locked dependencies:

   ```bash
   npm ci
   ```

3. Run the frontend quality checks:

   ```bash
   npm run check
   ```

The check script runs Oxlint, the Node.js test suite, TypeScript, and the Vite production build.

For Supabase Edge Function changes, use Deno 2.9.8 and run the same checks as CI:

```bash
deno check \
  supabase/functions/stripe-connect/index.ts \
  supabase/functions/stripe-webhook/index.ts \
  supabase/functions/stripe-account-webhook/index.ts \
  supabase/functions/send-booking-email/index.ts \
  supabase/functions/process-email-outbox/index.ts
```

## Pull requests

- Use a focused branch and pull request; avoid unrelated formatting or dependency churn.
- Describe the user-facing effect and the main implementation decisions.
- Include screenshots for visible UI changes and note any responsive behavior checked.
- Run `npm run check`; run Deno type-checking when Edge Function code changes.
- Keep sample preview content local and clearly labelled. Do not add live account, booking, payment, or email actions to the static preview.
- Never commit `.env.local`, Supabase service-role/secret keys, Stripe credentials, webhook secrets, Resend keys, or other credentials.
- Do not run remote Supabase migrations, resets, or seed operations as part of a routine pull request.
- State clearly whether a feature is implemented in source, deployed, or tested against an external service. These are separate claims.

## Scope

Real ticket sales, commercial email delivery, business/legal setup, and production database operations are outside the current portfolio scope. Changes that would activate those systems require a separate, explicit project decision and release review.
