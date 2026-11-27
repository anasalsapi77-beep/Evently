# Evently email delivery setup

Evently uses two email paths and both must be configured before production:

1. **Supabase Auth SMTP** sends signup confirmations, password recovery, magic links, and email changes.
2. **Evently transactional email** sends booking/ticket confirmation, refund confirmation, and event cancellation notices from Supabase Edge Functions through the Resend API.

The transactional outbox is stored in `public.transactional_email_log`. The table has RLS enabled and is restricted to the server-side Supabase service role. Each send uses a stable idempotency key; stale `sending` claims can be retried safely through Resend's idempotent email API.

## 1. Verify an email sending domain

1. Create a Resend account and add a domain or subdomain that you control.
2. Publish the exact SPF/DKIM records Resend shows for that domain and verify the domain in Resend.
3. Add a DMARC TXT record at `_dmarc` for your domain. Start with a monitoring policy (`p=none`) while observing alignment; tighten it only after verifying legitimate senders.
4. Use a sender address on the verified domain. The sender address is not an inbox by itself; configure a real support mailbox or forwarding route for replies.

For deliverability isolation, prefer a dedicated authentication subdomain and a separate transactional subdomain, for example `auth.example.com` and `tickets.example.com`. Replace all example addresses with domains the project owner controls.

## 2. Configure Evently transactional messages

In Resend, create an API key with sending permission for the verified sender domain. In Supabase Dashboard → Edge Functions → Secrets, set:

| Secret | Purpose |
|---|---|
| `RESEND_API_KEY` | Server-only Resend API key used by `sendBookingEmail` |
| `RESEND_FROM_EMAIL` | Verified branded sender, e.g. `Evently Tickets <tickets@tickets.example.com>` |

Never put the Resend key in `.env.local`, a `VITE_*` variable, browser JavaScript, or Git. The send function returns a skipped result when these values are absent; that keeps booking fulfillment independent from email delivery, but it does **not** mean email is configured.

## 3. Configure Supabase Auth custom SMTP

Supabase's built-in SMTP is for evaluation, not public production: it restricts delivery to authorized team addresses and has a low rate limit. Configure custom SMTP before enabling public signup. See [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp).

For Resend SMTP, use the credentials shown in the Resend dashboard (typical values):

| Supabase Auth SMTP setting | Resend value |
|---|---|
| Host | `smtp.resend.com` |
| Port | `465` (SSL) or `587` (STARTTLS) |
| Username | `resend` |
| Password | Resend API key |
| Sender email | Verified address on your Auth subdomain |
| Sender name | `Evently` |

The Auth SMTP password is stored only in Supabase Auth configuration, not in Evently Edge Function Secrets. Supabase and Resend may expose a guided integration that configures these settings for the project. Do not copy credentials into this repository. See [Resend SMTP service](https://resend.com/changelog/smtp-service).

## 4. Configure Auth templates and URL allowlist

In Supabase Dashboard → Authentication:

- Set Site URL to the final HTTPS origin.
- Add the exact production password-reset redirect (`/reset-password`) and any real callback routes used by the app.
- Keep localhost URLs for development only; add preview origins only while required.
- Review and brand the Confirm signup, Reset password, Email change, and Invite user templates. Keep security links intact.
- Enable email confirmations according to the site's signup policy.
- Verify that password reset returns to the deployed site, restores a session, and allows `updateUser` to set the new password.
- **Supabase Free plan limitation:** leaked-password protection is not included on Free; Supabase documents it as available on Pro and above. The current Evently organization is on Free, so do not look for a switch that will not be available. Set a strong minimum length (12 characters is a reasonable target), require the strongest character mix available, and configure CAPTCHA/rate limits where available. After an owner-approved upgrade to Pro or above, enable leaked-password protection under **Authentication → Sign In / Providers → Email** and re-run the Security Advisor.

## 5. Verify email delivery

Run these checks in test mode before go-live:

- Create a new user and confirm the Auth signup email arrives and its link returns to the correct domain.
- Request password recovery and complete the full reset flow.
- Create a free booking and confirm exactly one ticket email is sent.
- Complete a Stripe test payment and confirm exactly one ticket email is sent after the signed webhook confirms the booking.
- Process a full/partial refund and verify the refund email references the correct transaction.
- Cancel an event and confirm attendees receive the cancellation email, with no duplicate messages after retried API calls.
- Inspect Resend delivery, bounce, and complaint events, plus `transactional_email_log` rows, for failed messages.

Email is secondary to the booking transaction. A failed email must never undo a paid booking or create a duplicate charge. Attendees can always view ticket state in My bookings.


## Transactional email retry worker

Ticket, refund, and cancellation notifications are written to the server-only `transactional_email_log` outbox before delivery. When Resend is not configured, the message remains in `failed` with a configuration explanation instead of being silently discarded. Transient Resend/API failures also remain retryable.

The `process-email-outbox` Edge Function processes a maximum of 25 retryable messages per call and is protected by a separate `EMAIL_OUTBOX_CRON_SECRET` bearer secret. Generate this secret locally with a cryptographically secure random generator (for example `openssl rand -hex 32`) and configure it in Supabase Edge Function Secrets. Invoke the endpoint from a trusted scheduler (for example, a scheduled job in your hosting provider) using `POST https://YOUR_PROJECT_REF.supabase.co/functions/v1/process-email-outbox` and `Authorization: Bearer $EMAIL_OUTBOX_CRON_SECRET`. Never call it from the browser or commit the secret. Run it every 5–10 minutes. The worker reuses the original outbox key and Resend idempotency key so a retry does not intentionally create a second message.
