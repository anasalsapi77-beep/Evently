# Stripe Connect setup for Evently

## Payment model

The Edge Functions pin Stripe Node.js SDK `23.2.0` and Stripe API version `2026-11-18.endive` for consistent Accounts v2, Checkout, refund, and webhook behavior. Keep the payment snapshot webhook endpoint on the same API version when configuring it in Stripe Workbench.

Evently uses Stripe Connect **direct charges**. Each organizer is the merchant for their own tickets: the Checkout Session and PaymentIntent are created directly on that organizer's connected Stripe account. Evently does not hold ticket proceeds and does not add an application fee in this release. After Stripe processing fees, funds enter the organizer's Stripe balance and Stripe pays out to the bank account the organizer verified during onboarding.

For the Malaysian platform model reviewed for this build, the integration uses **Accounts v2**, a **full Stripe Dashboard**, `fees_collector: stripe`, and `losses_collector: stripe`. This is the Stripe-managed pricing/liability model, not the platform-managed preview. The platform's eligibility and activated Connect configuration still must be confirmed in the Evently Stripe Dashboard before live charges. Stripe lists the Stripe-managed model as available to Malaysian platforms; the platform-managed pricing/liability model is in preview. Stripe also states that the connected account bears the cost of direct-charge processing fees and refunds while Stripe covers negative-balance loss liability in the Stripe-managed model. See [Malaysia Connect availability](https://support.stripe.com/questions/connect-availability-for-businesses-located-in-malaysia), [Connect pricing](https://stripe.com/en-my/connect/pricing), and [Accounts v2 create API](https://docs.stripe.com/api/v2/core/accounts/create).

The account configuration is not a guarantee that every Malaysian business, event category, payment method, or currency will be approved. Stripe performs country-, entity-, and risk-specific verification and can restrict capabilities. Payment activation checks the V2 `configuration.merchant.capabilities.card_payments.status` and `configuration.merchant.capabilities.stripe_balance.payouts.status` before a paid reservation is created. The database cache is refreshed from the current Stripe account state.

**Organizer consequences:** each organizer must own and maintain their Stripe account, finish KYC and bank verification, manage their dashboard and disputes, and keep sufficient balance for refunds. Direct-charge refunds are taken from the connected account's Stripe balance; Stripe processing fees are not returned. This should be reflected in organizer terms and attendee refund policy. See [Direct charges considerations](https://support.stripe.com/questions/what-should-i-know-about-using-direct-charges).

## 1. Enable Connect on the platform account

1. Open the Evently platform account in Stripe and complete the platform's own business verification.
2. Enable Connect for a Malaysian platform and confirm that Stripe-managed pricing and Stripe-owned negative-balance liability are enabled for this account.
3. Ensure Accounts v2 access is enabled. The implementation creates new connected accounts with `POST /v2/core/accounts`; it does not create legacy Standard/Express/Custom V1 accounts.
4. The account created for each organizer has `dashboard: full`, a Merchant configuration requesting `card_payments`, and Stripe-managed fees/losses. The Merchant configuration includes the `stripe_balance.payouts` capability; the code checks its current status rather than requesting it separately. The hosted onboarding form collects the organizer's identity and bank/payout details.
5. Start in test mode. Use test credentials until onboarding, Checkout, webhook fulfillment, refunds, and event cancellation have passed.

No existing connected accounts were present in the linked Evently database when this integration was prepared. Do not manually insert or replace `stripe_account_id` values. If a legacy V1 account is added later, do not overwrite it or create a second account blindly; perform a Stripe-assisted migration first.

## 2. Configure Supabase Edge Function secrets

In Supabase Dashboard → Edge Functions → Secrets, add:

| Secret | Value |
|---|---|
| `STRIPE_SECRET_KEY` | Stripe test secret key while testing (`sk_test_…`), then approved live secret key (`sk_live_…`) for production |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for the **snapshot** payment/refund endpoint below (`whsec_…`) |
| `STRIPE_ACCOUNT_WEBHOOK_SECRET` | Signing secret for the **thin event notification** account-status endpoint below (`whsec_…`) |
| `APP_BASE_URL` | Exact deployed app origin, e.g. `https://events.example.com`, without trailing slash |
| `APP_ALLOWED_ORIGINS` | Comma-separated list of allowed browser origins, normally the production origin and intentional preview/local origins |
| `RESEND_API_KEY` | Resend server API key for Evently transactional messages |
| `RESEND_FROM_EMAIL` | Verified sender in the format `Evently Tickets <tickets@your-verified-domain>` |
| `EMAIL_OUTBOX_CRON_SECRET` | Long random secret used only by a trusted scheduler to invoke `process-email-outbox` |

Use the same Stripe mode for the connected accounts, API key, and webhook endpoints in a given test run. Keep separate test-mode and live-mode webhook signing secrets. Never place Stripe secrets or Supabase service-role/secret keys in `.env.local`, Vite variables, browser code, Git, or this ZIP.

Supabase injects `SUPABASE_URL` and the `SUPABASE_PUBLISHABLE_KEYS` / `SUPABASE_SECRET_KEYS` environment dictionaries for hosted Edge Functions. The functions read the `default` entry and retain legacy fallbacks. Do not copy Supabase secret keys into the Stripe secrets table. See [Supabase Edge Function environment variables](https://supabase.com/docs/guides/functions/secrets).

## 3. Deploy the Edge Functions

Run from the project root (the directory containing `supabase/config.toml`) after installing and authenticating the Supabase CLI:

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy stripe-connect
supabase functions deploy stripe-webhook
supabase functions deploy stripe-account-webhook
supabase functions deploy send-booking-email
supabase functions deploy process-email-outbox
```

Function roles:

- `stripe-connect`: requires a valid Supabase user JWT; creates V2 onboarding links, refreshes account capabilities, creates connected-account Checkout Sessions, and performs authorized refunds/event cancellations.
- `stripe-webhook`: snapshot webhook for Checkout and refunds. JWT verification is disabled because Stripe sends no Supabase JWT; the function verifies the raw body and `STRIPE_WEBHOOK_SECRET` with `constructEventAsync`.
- `stripe-account-webhook`: thin Accounts v2 event notifications. JWT verification is disabled because Stripe sends no Supabase JWT; the function verifies the raw body and `STRIPE_ACCOUNT_WEBHOOK_SECRET` with `parseEventNotificationAsync` and retrieves the connected Account's current V2 state.
- `send-booking-email`: user-JWT-protected endpoint. It verifies that the authenticated user owns the confirmed booking, then sends the ticket email using the server-only Resend API key. The shared email helper also sends refund and event-cancellation messages from trusted server workflows.
- `process-email-outbox`: custom-secret-protected endpoint for a trusted scheduler. It retries pending, failed, or stale `sending` outbox records in bounded batches. It is not a browser endpoint and must be invoked with `EMAIL_OUTBOX_CRON_SECRET`.

Do not expose the Edge Function service-role client. It is used only in the server-side functions.

## 4. Create two Stripe webhook destinations

### A. Payment and refund snapshot endpoint

Create a **snapshot event** endpoint for:

```text
https://YOUR_PROJECT_REF.supabase.co/functions/v1/stripe-webhook
```

Enable **events from connected accounts** (Connect events), not only events on the platform account. Subscribe to:

- `checkout.session.completed`
- `checkout.session.expired`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `refund.updated`

Copy the endpoint signing secret into Supabase as `STRIPE_WEBHOOK_SECRET`.

### B. Connected Account status thin-event endpoint

Create a separate **thin event notification** endpoint for:

```text
https://YOUR_PROJECT_REF.supabase.co/functions/v1/stripe-account-webhook
```

Enable notifications for the connected Accounts v2 objects and subscribe to:

- `v2.core.account.created`
- `v2.core.account.updated`
- `v2.core.account[configuration.merchant].capability_status_updated`
- `v2.core.account[configuration.merchant].updated`
- `v2.core.account[requirements].updated`
- `v2.core.account[identity].updated`

Copy this endpoint's signing secret into Supabase as `STRIPE_ACCOUNT_WEBHOOK_SECRET`. The account function is designed for thin V2 event notifications and must not be configured as a snapshot destination. The payment/refund function is designed for snapshot events and must not be configured as a thin destination.

Stripe's API v2 events are thin notifications containing a reference to the changed resource, whereas most V1 events contain a versioned snapshot. The two handlers intentionally use different SDK verification/parsing methods. See [Stripe event types and V2 event notifications](https://docs.stripe.com/api/events/retrieve).

## 5. Test-mode verification before live payments

Use separate accounts for the organizer and ticket buyer. Do not use the organizer account to buy tickets for the same event.

1. As organizer, open Profile → Payments and payouts. Start Connect onboarding and complete the Stripe-hosted test-mode form.
2. Return to Evently and refresh the Stripe status until Charges and Payouts both show Enabled. Open the Stripe Dashboard from the same card to verify the organizer can access their own account.
3. Create a paid MYR event above the configured minimum (MYR 2.00) and a USD event above the configured minimum (USD 0.50), only when Stripe permits that account/currency combination.
4. Complete a successful Stripe test Checkout. Confirm the `stripe-webhook` marks the payment `paid`, the booking `confirmed`, and the ticket code appears in My bookings.
5. Test declined payment, asynchronous failure if enabled, and Checkout expiry. None may issue an active ticket. A late expiry event must not cancel a payment that was already confirmed.
6. Request a buyer refund more than 48 hours before the event. Confirm the refund is visible in the organizer's connected Stripe account and the booking changes to cancelled only after a full refund succeeds.
7. Test a partial refund, then refund the remaining balance. Confirm that the booking remains active after the partial refund and is cancelled only after the full amount is refunded.
8. Cancel an event with several paid and free bookings. Confirm paid refunds complete first, free bookings are cancelled, attendees receive in-app notifications and transactional email (when configured), and the event becomes cancelled. Retry after a refund is pending to verify idempotency and safe recovery.
9. Test webhook retries, duplicate event IDs, failed delivery, and account capability removal. Confirm a disabled Stripe capability blocks new paid bookings even if a previously cached status was enabled.
10. Verify `stripe-account-webhook` updates account flags after both successful onboarding and a later capability/requirements change.

Never treat the browser return URL, client state, or Checkout success page as proof of payment. Only the signed Stripe payment webhook can activate a paid ticket.

## Currency and minimums

Refunds are recorded in `public.payment_refunds` as one row per Stripe refund, and the payment transaction's aggregate refunded amount/status is reconciled under a row lock. Do not update the aggregate refund columns directly from the browser. The `public.transactional_email_log` outbox similarly prevents duplicate ticket/refund/cancellation messages.

The app currently supports MYR and USD ticket prices. The editor defaults to MYR. The database function and UI use MYR 2.00 and USD 0.50 minimum ticket values for online card Checkout; Stripe may enforce settlement-currency and payment-method-specific rules. The backend function checks the booking amount again; browser validation is not the security boundary.
