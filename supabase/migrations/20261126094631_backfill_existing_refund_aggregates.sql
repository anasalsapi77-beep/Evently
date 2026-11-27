-- Preserve legacy aggregate refunds in the new per-refund ledger.
insert into public.payment_refunds (
  payment_transaction_id,
  stripe_refund_id,
  idempotency_key,
  amount_subunits,
  currency,
  status,
  reason,
  created_at,
  updated_at
)
select
  pt.id,
  pt.refund_id,
  'evently-legacy-refund-' || pt.id::text,
  pt.refunded_amount_subunits,
  pt.currency,
  'succeeded',
  'legacy_aggregate_refund_backfill',
  coalesce(pt.refunded_at, pt.updated_at, now()),
  coalesce(pt.refunded_at, pt.updated_at, now())
from public.payment_transactions pt
where pt.refund_id is not null
  and pt.refunded_amount_subunits > 0
on conflict do nothing;
