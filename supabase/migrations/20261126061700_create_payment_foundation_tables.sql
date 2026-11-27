-- Evently migration repair: restore the three payment foundation tables
-- that exist in production but are absent from the recorded historical migrations.
-- This migration is intended to be ordered before 20261126061837.

create table if not exists public.organizer_payment_accounts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  provider text not null default 'stripe'
    constraint organizer_payment_accounts_provider_check check (provider = 'stripe'),
  stripe_account_id text not null unique,
  country text not null default 'MY',
  entity_type text not null
    constraint organizer_payment_accounts_entity_type_check check (entity_type in ('individual', 'company')),
  charges_enabled boolean not null default false,
  payouts_enabled boolean not null default false,
  onboarding_complete boolean not null default false,
  disabled_reason text,
  currency text not null default 'MYR',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique
    references public.bookings(id) on delete restrict,
  provider text not null default 'stripe'
    constraint payment_transactions_provider_check check (provider = 'stripe'),
  connected_account_id text not null,
  checkout_session_id text unique,
  payment_intent_id text,
  refund_id text,
  amount_subunits bigint not null
    constraint payment_transactions_amount_subunits_check check (amount_subunits > 0),
  currency text not null
    constraint payment_transactions_currency_check check (currency in ('usd', 'myr')),
  status text not null default 'pending'
    constraint payment_transactions_status_check check (
      status in ('pending', 'paid', 'failed', 'expired', 'refund_pending', 'refunded')
    ),
  expires_at timestamptz not null,
  paid_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists payment_transactions_connected_status_idx
  on public.payment_transactions (connected_account_id, status, created_at desc);

create table if not exists public.stripe_webhook_events (
  stripe_event_id text primary key,
  event_type text not null,
  connected_account_id text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

alter table public.organizer_payment_accounts enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.stripe_webhook_events enable row level security;

revoke all on table public.organizer_payment_accounts from public, anon, authenticated;
grant select on table public.organizer_payment_accounts to authenticated;
grant all on table public.organizer_payment_accounts to service_role;
do $policy$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'organizer_payment_accounts'
      and policyname = 'Organizers can view their own Stripe connection'
  ) then
    create policy "Organizers can view their own Stripe connection"
      on public.organizer_payment_accounts
      for select
      to authenticated
      using (
        user_id = (select auth.uid())
        or exists (
          select 1 from public.profiles p
          where p.id = (select auth.uid()) and p.role = 'admin'
        )
      );
  end if;
end
$policy$;

revoke all on table public.payment_transactions from public, anon, authenticated;
grant all on table public.payment_transactions to service_role;
comment on table public.payment_transactions is
  'Server-only payment state. Browser clients must use ownership-checked RPCs; direct table privileges are revoked.';

revoke all on table public.stripe_webhook_events from public, anon, authenticated;
grant all on table public.stripe_webhook_events to service_role;
comment on table public.stripe_webhook_events is
  'Server-only Stripe webhook idempotency and lease ledger. Direct browser table privileges are revoked.';