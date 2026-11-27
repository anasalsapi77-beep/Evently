alter table public.stripe_webhook_events
  add column if not exists processing_started_at timestamptz;

create index if not exists stripe_webhook_events_pending_claim_idx
  on public.stripe_webhook_events (processing_started_at)
  where processed_at is null;
