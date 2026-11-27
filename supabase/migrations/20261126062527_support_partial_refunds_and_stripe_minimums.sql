
alter table public.payment_transactions
  add column if not exists refunded_amount_subunits bigint not null default 0;

alter table public.payment_transactions
  drop constraint if exists payment_transactions_status_check;
alter table public.payment_transactions
  add constraint payment_transactions_status_check
  check (status = any (array[
    'pending'::text,
    'paid'::text,
    'failed'::text,
    'expired'::text,
    'refund_pending'::text,
    'partially_refunded'::text,
    'refunded'::text
  ]));

alter table public.payment_transactions
  drop constraint if exists payment_transactions_refunded_amount_check;
alter table public.payment_transactions
  add constraint payment_transactions_refunded_amount_check
  check (refunded_amount_subunits >= 0 and refunded_amount_subunits <= amount_subunits);

create or replace function private.create_paid_booking(p_event_id uuid, p_quantity integer)
returns table (
  booking_id uuid,
  event_title text,
  quantity integer,
  unit_amount integer,
  total_amount integer,
  currency text,
  connected_account_id text,
  customer_email text,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_event public.events%rowtype;
  v_account public.organizer_payment_accounts%rowtype;
  v_email text;
  v_reserved integer;
  v_booking public.bookings%rowtype;
  v_expires_at timestamptz := now() + interval '31 minutes';
  v_unit_amount integer;
  v_total_amount integer;
  v_minimum_amount integer;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 10 then
    raise exception 'Quantity must be between 1 and 10';
  end if;

  select * into v_event
  from public.events e
  where e.id = p_event_id
  for update;
  if not found then raise exception 'Event not found'; end if;
  if v_event.status <> 'published' then raise exception 'Event is not available for booking'; end if;
  if v_event.starts_at <= now() then raise exception 'Event has already started'; end if;
  if v_event.price <= 0 then raise exception 'This event does not require paid checkout'; end if;
  if v_event.organizer_id = v_user_id then raise exception 'Organizers cannot book their own event'; end if;
  if v_event.currency not in ('USD', 'MYR') then
    raise exception 'This event currency is not supported for online checkout';
  end if;

  v_unit_amount := round(v_event.price * 100)::integer;
  v_total_amount := round(v_event.price * p_quantity * 100)::integer;
  v_minimum_amount := case when v_event.currency = 'MYR' then 200 else 50 end;
  if v_unit_amount < v_minimum_amount then
    raise exception 'The minimum online ticket price is % %',
      case when v_event.currency = 'MYR' then 'RM 2.00' else 'USD 0.50' end,
      '';
  end if;

  select * into v_account
  from public.organizer_payment_accounts a
  where a.user_id = v_event.organizer_id
    and a.charges_enabled = true
    and a.payouts_enabled = true
    and a.onboarding_complete = true;
  if not found then
    raise exception 'The organizer has not completed Stripe payouts onboarding';
  end if;

  select coalesce(sum(b.quantity), 0)::integer into v_reserved
  from public.bookings b
  where b.event_id = p_event_id
    and (
      b.status = 'confirmed'
      or (b.status = 'pending' and b.expires_at > now())
    );
  if v_reserved + p_quantity > v_event.capacity then
    raise exception 'Not enough tickets available';
  end if;

  select u.email into v_email from auth.users u where u.id = v_user_id;

  insert into public.bookings (
    event_id, user_id, quantity, unit_price, total_price, status, expires_at
  ) values (
    v_event.id, v_user_id, p_quantity, v_event.price, v_event.price * p_quantity, 'pending', v_expires_at
  ) returning * into v_booking;

  insert into public.payment_transactions (
    booking_id, connected_account_id, amount_subunits, currency, status, expires_at
  ) values (
    v_booking.id, v_account.stripe_account_id, v_total_amount, lower(v_event.currency), 'pending', v_expires_at
  );

  return query select
    v_booking.id,
    v_event.title,
    p_quantity,
    v_unit_amount,
    v_total_amount,
    lower(v_event.currency),
    v_account.stripe_account_id,
    v_email,
    v_expires_at;
end;
$function$;

create or replace function private.prepare_paid_booking_refund(
  p_booking_id uuid,
  p_for_event_cancellation boolean default false
)
returns table (
  booking_id uuid,
  event_id uuid,
  event_title text,
  starts_at timestamptz,
  connected_account_id text,
  payment_intent_id text,
  amount_subunits bigint,
  currency text
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_event_id uuid;
  v_booking public.bookings%rowtype;
  v_event public.events%rowtype;
  v_payment public.payment_transactions%rowtype;
  v_is_admin boolean := false;
  v_is_owner boolean := false;
  v_refund_remaining bigint;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select b.event_id into v_event_id from public.bookings b where b.id = p_booking_id;
  if not found then raise exception 'Booking not found'; end if;

  select * into v_event from public.events e where e.id = v_event_id for update;
  if not found then raise exception 'Event not found'; end if;

  select * into v_booking from public.bookings b where b.id = p_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;

  select exists (
    select 1 from public.profiles p where p.id = v_user_id and p.role = 'admin'
  ) into v_is_admin;
  v_is_owner := v_event.organizer_id = v_user_id;

  if v_booking.user_id <> v_user_id and not v_is_owner and not v_is_admin then
    raise exception 'You do not have permission to refund this booking';
  end if;
  if p_for_event_cancellation and not v_is_owner and not v_is_admin then
    raise exception 'Only the event organizer or an administrator can refund tickets for an event cancellation';
  end if;
  if v_booking.status <> 'confirmed' then raise exception 'Only confirmed bookings can be refunded'; end if;
  if v_event.starts_at <= now() then raise exception 'An event that has already started cannot be refunded here'; end if;
  if v_booking.total_price <= 0 then raise exception 'Free bookings do not require a payment refund'; end if;
  if not v_is_owner and not v_is_admin and v_event.starts_at <= now() + interval '48 hours' then
    raise exception 'Paid bookings can only be cancelled at least 48 hours before the event';
  end if;

  select * into v_payment
  from public.payment_transactions pt
  where pt.booking_id = p_booking_id
  for update;
  if not found then raise exception 'Payment record not found'; end if;
  if v_payment.status not in ('paid', 'refund_pending', 'partially_refunded') or v_payment.payment_intent_id is null then
    raise exception 'This payment is not in a refundable state';
  end if;
  if v_payment.status = 'refund_pending' then
    raise exception 'A refund is already processing for this booking';
  end if;

  v_refund_remaining := v_payment.amount_subunits - coalesce(v_payment.refunded_amount_subunits, 0);
  if v_refund_remaining <= 0 then raise exception 'The payment has already been fully refunded'; end if;

  return query select
    v_booking.id,
    v_event.id,
    v_event.title,
    v_event.starts_at,
    v_payment.connected_account_id,
    v_payment.payment_intent_id,
    v_refund_remaining,
    v_payment.currency;
end;
$function$;

revoke all on function private.create_paid_booking(uuid, integer) from public, anon;
grant execute on function private.create_paid_booking(uuid, integer) to authenticated;
revoke all on function private.prepare_paid_booking_refund(uuid, boolean) from public, anon;
grant execute on function private.prepare_paid_booking_refund(uuid, boolean) to authenticated;
;
