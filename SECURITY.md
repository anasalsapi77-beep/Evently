# Security policy

Evently is a portfolio project. The public demo uses local sample data and does not accept logins, bookings, or payments.

## Supported source

Security fixes are considered for the default `main` branch.

## Reporting a vulnerability

Please do not publish suspected vulnerabilities, credentials, personal data, or exploit details in a public issue or pull request.

Use GitHub's **Report a vulnerability** flow under the repository's Security tab when private vulnerability reporting is available. If that feature is not available for this repository, contact the repository owner privately through their GitHub account before public disclosure.

Include the affected path or component, impact, and reproducible steps where safe. Do not send live credentials or customer data.

## Secret handling

- Never commit `.env.local`, Supabase service-role/secret keys, Stripe API keys, webhook signing secrets, Resend API keys, or scheduler secrets.
- Only browser-safe Supabase URL and publishable-key values belong in frontend environment configuration.
- If a credential is accidentally committed, revoke/rotate it at its provider immediately. Removing a file in a later commit does not remove it from Git history.
- The static preview must remain independent of production backend credentials.

## Scope note

A green CI run is not a penetration test, production security certification, or evidence that the optional payment/email integrations are live.
