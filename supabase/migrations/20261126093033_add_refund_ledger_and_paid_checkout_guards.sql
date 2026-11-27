create table if not exists public.payment_refunds (
  id uuid primary key default gen_random_uuid(),
  payment_transaction_id uuid not null references public.payment_transactions(id) on delete cascade,
  stripe_refund_id text unique,
  idempotency_key text not null unique,
  amount_subunits bigint not null check (amount_subunits > 0),
  currency text not null check (currency in ('usd', 'myr')),
  status text not null default 'pending'
    check (status in ('pending', 'requires_action', 'succeeded', 'failed', 'canceled')),
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists payment_refunds_transaction_status_idx
  on public.payment_refunds (payment_transaction_id, status, created_at desc);

alter table public.payment_refunds enable row level security;
revoke all on table public.payment_refunds from public, anon, authenticated;
grant all on table public.payment_refunds to service_role;

alter table public.events
  drop constraint if exists events_price_cents_check;
alter table public.events
  add constraint events_price_cents_check check (price = round(price, 2));

alter table public.bookings
  drop constraint if exists bookings_price_cents_check;
alter table public.bookings
  add constraint bookings_price_cents_check
  check (unit_price = round(unit_price, 2) and total_price = round(total_price, 2));

create or replace function private.create_paid_booking(p_event_id uuid, p_quantity integer)
returns table(booking_id uuid,event_title text,quantity integer,unit_amount integer,total_amount integer,currency text,connected_account_id text,customer_email text,expires_at timestamptz)
language plpgsql security definer set search_path = '' as $function$
declare
  v_user_id uuid := auth.uid();
  v_event public.events%rowtype;
  v_account public.organizer_payment_accounts%rowtype;
  v_email text;
  v_reserved integer;
  v_active_pending integer;
  v_booking public.bookings%rowtype;
  v_expires_at timestamptz := now() + interval '31 minutes';
  v_unit_amount integer;
  v_total_amount integer;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 10 then raise exception 'Quantity must be between 1 and 10'; end if;
  select * into v_event from public.events e where e.id = p_event_id for update;
  if not found then raise exception 'Event not found'; end if;
  if v_event.status <> 'published' then raise exception 'Event is not available for booking'; end if;
  if v_event.starts_at <= now() then raise exception 'Event has already started'; end if;
  if v_event.price <= 0 then raise exception 'This event does not require paid checkout'; end if;
  if v_event.organizer_id = v_user_id then raise exception 'Organizers cannot book their own event'; end if;
  if v_event.currency not in ('USD', 'MYR') then raise exception 'This event currency is not supported for online checkout'; end if;
  if v_event.price <> round(v_event.price, 2) then raise exception 'Ticket prices must use no more than two decimal places'; end if;
  perform 1 from public.profiles p where p.id = v_user_id for update;
  if not found then raise exception 'User profile not found'; end if;
  if exists (select 1 from public.bookings b where b.event_id=p_event_id and b.user_id=v_user_id and b.status='pending' and b.expires_at>now()) then
    raise exception 'You already have an active checkout for this event. Finish it or wait for it to expire.';
  end if;
  select count(*)::integer into v_active_pending from public.bookings b where b.user_id=v_user_id and b.status='pending' and b.expires_at>now();
  if v_active_pending >= 3 then raise exception 'You already have three active checkouts. Finish or wait for one to expire before starting another.'; end if;
  v_unit_amount := round(v_event.price * 100)::integer;
  v_total_amount := v_unit_amount * p_quantity;
  if v_event.currency='USD' and v_unit_amount<50 then raise exception 'The minimum online ticket price is USD 0.50';
  elsif v_event.currency='MYR' and v_unit_amount<200 then raise exception 'The minimum online ticket price is MYR 2.00'; end if;
  select * into v_account from public.organizer_payment_accounts a where a.user_id=v_event.organizer_id and a.charges_enabled=true and a.payouts_enabled=true and a.onboarding_complete=true;
  if not found then raise exception 'The organizer has not completed Stripe payouts onboarding'; end if;
  select coalesce(sum(b.quantity),0)::integer into v_reserved from public.bookings b where b.event_id=p_event_id and (b.status='confirmed' or (b.status='pending' and b.expires_at>now()));
  if v_reserved+p_quantity>v_event.capacity then raise exception 'Not enough tickets available'; end if;
  select u.email into v_email from auth.users u where u.id=v_user_id;
  insert into public.bookings(event_id,user_id,quantity,unit_price,total_price,status,expires_at)
  values(v_event.id,v_user_id,p_quantity,v_event.price,v_event.price*p_quantity,'pending',v_expires_at) returning * into v_booking;
  insert into public.payment_transactions(booking_id,connected_account_id,amount_subunits,currency,status,expires_at)
  values(v_booking.id,v_account.stripe_account_id,v_total_amount,lower(v_event.currency),'pending',v_expires_at);
  return query select v_booking.id,v_event.title,p_quantity,v_unit_amount,v_total_amount,lower(v_event.currency),v_account.stripe_account_id,v_email,v_expires_at;
end;
$function$;

create or replace function private.prepare_paid_booking_refund(p_booking_id uuid,p_for_event_cancellation boolean default false)
returns table(booking_id uuid,event_id uuid,event_title text,starts_at timestamptz,connected_account_id text,payment_intent_id text,amount_subunits bigint,currency text)
language plpgsql security definer set search_path = '' as $function$
declare
  v_user_id uuid:=auth.uid(); v_event_id uuid; v_booking public.bookings%rowtype; v_event public.events%rowtype; v_payment public.payment_transactions%rowtype; v_is_admin boolean:=false; v_is_owner boolean:=false; v_refund_remaining bigint; v_has_resumable_attempt boolean:=false;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select b.event_id into v_event_id from public.bookings b where b.id=p_booking_id;
  if not found then raise exception 'Booking not found'; end if;
  select * into v_event from public.events e where e.id=v_event_id for update;
  if not found then raise exception 'Event not found'; end if;
  select * into v_booking from public.bookings b where b.id=p_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  select exists(select 1 from public.profiles p where p.id=v_user_id and p.role='admin') into v_is_admin;
  v_is_owner:=v_event.organizer_id=v_user_id;
  if v_booking.user_id<>v_user_id and not v_is_owner and not v_is_admin then raise exception 'You do not have permission to refund this booking'; end if;
  if p_for_event_cancellation and not v_is_owner and not v_is_admin then raise exception 'Only the event organizer or an administrator can refund tickets for an event cancellation'; end if;
  if v_booking.status<>'confirmed' then raise exception 'Only confirmed bookings can be refunded'; end if;
  if v_event.starts_at<=now() then raise exception 'An event that has already started cannot be refunded here'; end if;
  if v_booking.total_price<=0 then raise exception 'Free bookings do not require a payment refund'; end if;
  if not v_is_owner and not v_is_admin and v_event.starts_at<=now()+interval '48 hours' then raise exception 'Paid bookings can only be cancelled at least 48 hours before the event'; end if;
  select * into v_payment from public.payment_transactions pt where pt.booking_id=p_booking_id for update;
  if not found then raise exception 'Payment record not found'; end if;
  if v_payment.status not in ('paid','refund_pending','partially_refunded') or v_payment.payment_intent_id is null then raise exception 'This payment is not in a refundable state'; end if;
  if v_payment.status='refund_pending' then
    select exists(select 1 from public.payment_refunds pr where pr.payment_transaction_id=v_payment.id and pr.status in ('pending','requires_action') and pr.stripe_refund_id is null) into v_has_resumable_attempt;
    if not v_has_resumable_attempt then raise exception 'A refund is already processing for this booking'; end if;
  end if;
  v_refund_remaining:=v_payment.amount_subunits-coalesce(v_payment.refunded_amount_subunits,0);
  if v_refund_remaining<=0 then raise exception 'The payment has already been fully refunded'; end if;
  return query select v_booking.id,v_event.id,v_event.title,v_event.starts_at,v_payment.connected_account_id,v_payment.payment_intent_id,v_refund_remaining,v_payment.currency;
end;
$function$;

create or replace function private.reconcile_payment_refunds(p_transaction_id uuid)
returns table(payment_status text,refunded_amount_subunits bigint)
language plpgsql security definer set search_path = '' as $function$
declare
  v_role text:=coalesce(auth.jwt()->>'role',''); v_amount bigint; v_booking_id uuid; v_refunded bigint; v_has_pending boolean; v_latest_refund_id text; v_next_status text;
begin
  if v_role<>'service_role' then raise exception 'Service role access is required'; end if;
  select pt.amount_subunits,pt.booking_id into v_amount,v_booking_id from public.payment_transactions pt where pt.id=p_transaction_id for update;
  if not found then raise exception 'Payment transaction not found'; end if;
  select coalesce(sum(pr.amount_subunits) filter(where pr.status='succeeded'),0)::bigint,coalesce(bool_or(pr.status in ('pending','requires_action')),false)
    into v_refunded,v_has_pending from public.payment_refunds pr where pr.payment_transaction_id=p_transaction_id;
  if v_refunded>v_amount then raise exception 'Recorded refunds exceed the original payment amount'; end if;
  select pr.stripe_refund_id into v_latest_refund_id from public.payment_refunds pr where pr.payment_transaction_id=p_transaction_id and pr.stripe_refund_id is not null order by pr.updated_at desc,pr.created_at desc limit 1;
  if v_refunded>=v_amount then v_next_status:='refunded'; elsif v_has_pending then v_next_status:='refund_pending'; elsif v_refunded>0 then v_next_status:='partially_refunded'; else v_next_status:='paid'; end if;
  if v_next_status='paid' and v_refunded=0 and v_amount>0 and not exists(select 1 from public.payment_refunds pr where pr.payment_transaction_id=p_transaction_id) then raise exception 'No refund records exist for this payment'; end if;
  update public.payment_transactions set status=v_next_status,refund_id=v_latest_refund_id,refunded_amount_subunits=v_refunded,refunded_at=case when v_next_status='refunded' then now() else null end,updated_at=now() where id=p_transaction_id;
  if v_next_status='refunded' then update public.bookings set status='cancelled' where id=v_booking_id and status='confirmed'; end if;
  return query select v_next_status,v_refunded;
end;
$function$;

create or replace function public.reconcile_payment_refunds(p_transaction_id uuid)
returns table(payment_status text,refunded_amount_subunits bigint)
language sql security invoker set search_path = '' as $function$
  select * from private.reconcile_payment_refunds(p_transaction_id);
$function$;
revoke all on function private.reconcile_payment_refunds(uuid) from public,anon,authenticated;
grant usage on schema private to service_role;
grant execute on function private.reconcile_payment_refunds(uuid) to service_role;
revoke all on function public.reconcile_payment_refunds(uuid) from public,anon,authenticated;
grant execute on function public.reconcile_payment_refunds(uuid) to service_role;
comment on table public.payment_refunds is 'Immutable-per-operation Stripe refund ledger. RLS is enabled and access is restricted to trusted service-role Edge Functions.';
