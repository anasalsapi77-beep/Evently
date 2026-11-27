create table if not exists public.transactional_email_log (
  idempotency_key text primary key,
  booking_id uuid references public.bookings(id) on delete set null,
  email_type text not null check (email_type in ('ticket_confirmed', 'refund_confirmed', 'event_cancelled')),
  recipient text not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  provider_message_id text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists transactional_email_log_booking_idx
  on public.transactional_email_log (booking_id, created_at desc);

alter table public.transactional_email_log enable row level security;
revoke all on table public.transactional_email_log from public, anon, authenticated;
grant all on table public.transactional_email_log to service_role;
comment on table public.transactional_email_log is
  'Server-only idempotent outbox log for transactional attendee emails sent through Resend.';
