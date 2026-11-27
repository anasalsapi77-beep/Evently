alter table public.transactional_email_log
  add column if not exists reference_id text;

create index if not exists transactional_email_log_retry_idx
  on public.transactional_email_log (status, updated_at, created_at)
  where status in ('pending', 'failed', 'sending');

comment on column public.transactional_email_log.reference_id is
  'Provider object reference used to recreate the same idempotent message after a transient delivery failure.';
