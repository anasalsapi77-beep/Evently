revoke all on table public.payment_transactions from public, anon, authenticated;
revoke all on table public.stripe_webhook_events from public, anon, authenticated;
grant all on table public.payment_transactions to service_role;
grant all on table public.stripe_webhook_events to service_role;

comment on table public.payment_transactions is
  'Server-only payment state. Browser clients must use ownership-checked RPCs; direct table privileges are revoked.';
comment on table public.stripe_webhook_events is
  'Server-only Stripe webhook idempotency and lease ledger. Direct browser table privileges are revoked.';
