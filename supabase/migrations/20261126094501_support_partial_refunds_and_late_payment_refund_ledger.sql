-- Durable, idempotent refund attempts for customer/organizer requests and late payments.

drop function if exists public.start_payment_refund(uuid, boolean);
drop function if exists private.start_payment_refund(uuid, boolean);

create or replace function private.start_payment_refund(
  p_booking_id uuid,
  p_for_event_cancellation boolean default false,
  p_refund_amount_subunits bigint default null
)
returns table(
  refund_attempt_id uuid,
  payment_transaction_id uuid,
  idempotency_key text,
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
  v_prepared record;
  v_payment public.payment_transactions%rowtype;
  v_attempt public.payment_refunds%rowtype;
  v_requested_amount bigint;
begin
  select * into v_prepared
  from private.prepare_paid_booking_refund(p_booking_id, p_for_event_cancellation);
  if not found then raise exception 'This booking is not ready for a refund'; end if;

  v_requested_amount := coalesce(p_refund_amount_subunits, v_prepared.amount_subunits);
  if v_requested_amount < 1 or v_requested_amount > v_prepared.amount_subunits then
    raise exception 'Refund amount must be greater than zero and cannot exceed the remaining refundable balance';
  end if;
  if p_for_event_cancellation and v_requested_amount <> v_prepared.amount_subunits then
    raise exception 'Event cancellation must refund the full remaining balance';
  end if;

  select * into v_payment
  from public.payment_transactions pt
  where pt.booking_id = p_booking_id
  for update;
  if not found then raise exception 'Payment record not found'; end if;

  if v_payment.status = 'refund_pending' then
    select * into v_attempt
    from public.payment_refunds pr
    where pr.payment_transaction_id = v_payment.id
      and pr.status in ('pending', 'requires_action')
      and pr.stripe_refund_id is null
    order by pr.created_at desc
    limit 1
    for update;
    if not found then raise exception 'A refund is already processing for this booking'; end if;
    if v_attempt.amount_subunits <> v_requested_amount then
      raise exception 'A refund for a different amount is already being submitted. Wait for it to finish.';
    end if;
  else
    insert into public.payment_refunds (
      payment_transaction_id, idempotency_key, amount_subunits, currency, status, reason
    ) values (
      v_payment.id,
      'evently-refund-' || p_booking_id::text || '-' || gen_random_uuid()::text,
      v_requested_amount,
      v_payment.currency,
      'pending',
      case
        when p_for_event_cancellation then 'event_cancellation'
        when v_requested_amount < v_prepared.amount_subunits then 'partial_customer_or_organizer_refund'
        else 'customer_or_organizer_request'
      end
    )
    returning * into v_attempt;

    update public.payment_transactions
    set status = 'refund_pending', updated_at = now()
    where id = v_payment.id;
  end if;

  return query select
    v_attempt.id, v_payment.id, v_attempt.idempotency_key,
    v_prepared.connected_account_id, v_prepared.payment_intent_id,
    v_attempt.amount_subunits, v_attempt.currency;
end;
$function$;

create or replace function public.start_payment_refund(
  p_booking_id uuid,
  p_for_event_cancellation boolean default false,
  p_refund_amount_subunits bigint default null
)
returns table(
  refund_attempt_id uuid,
  payment_transaction_id uuid,
  idempotency_key text,
  connected_account_id text,
  payment_intent_id text,
  amount_subunits bigint,
  currency text
)
language sql
security invoker
set search_path = ''
as $function$
  select * from private.start_payment_refund(
    p_booking_id, p_for_event_cancellation, p_refund_amount_subunits
  );
$function$;

revoke all on function private.start_payment_refund(uuid, boolean, bigint) from public, anon;
revoke all on function public.start_payment_refund(uuid, boolean, bigint) from public, anon;
grant execute on function private.start_payment_refund(uuid, boolean, bigint) to authenticated;
grant execute on function public.start_payment_refund(uuid, boolean, bigint) to authenticated;

create or replace function private.get_organizer_payment_states(p_event_id uuid)
returns table(
  booking_id uuid,
  payment_status text,
  amount_subunits bigint,
  refunded_amount_subunits bigint,
  currency text
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_is_admin boolean := false;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select exists(select 1 from public.profiles p where p.id = v_user_id and p.role = 'admin')
    into v_is_admin;
  if not v_is_admin and not exists (
    select 1 from public.events e where e.id = p_event_id and e.organizer_id = v_user_id
  ) then
    raise exception 'You do not have permission to view payment states for this event';
  end if;
  return query
  select pt.booking_id, pt.status, pt.amount_subunits,
    coalesce(pt.refunded_amount_subunits, 0), pt.currency
  from public.payment_transactions pt
  join public.bookings b on b.id = pt.booking_id
  where b.event_id = p_event_id
  order by pt.created_at desc;
end;
$function$;

create or replace function public.get_organizer_payment_states(p_event_id uuid)
returns table(
  booking_id uuid,
  payment_status text,
  amount_subunits bigint,
  refunded_amount_subunits bigint,
  currency text
)
language sql
security invoker
set search_path = ''
as $function$
  select * from private.get_organizer_payment_states(p_event_id);
$function$;

revoke all on function private.get_organizer_payment_states(uuid) from public, anon;
revoke all on function public.get_organizer_payment_states(uuid) from public, anon;
grant execute on function private.get_organizer_payment_states(uuid) to authenticated;
grant execute on function public.get_organizer_payment_states(uuid) to authenticated;

create or replace function private.start_late_paid_booking_refund(
  p_transaction_id uuid,
  p_payment_intent_id text
)
returns table(
  refund_attempt_id uuid,
  payment_transaction_id uuid,
  idempotency_key text,
  connected_account_id text,
  payment_intent_id text,
  amount_subunits bigint,
  currency text,
  refund_status text
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_role text := coalesce(auth.jwt() ->> 'role', '');
  v_payment public.payment_transactions%rowtype;
  v_booking public.bookings%rowtype;
  v_attempt public.payment_refunds%rowtype;
begin
  if v_role <> 'service_role' then raise exception 'Service role access is required'; end if;
  select * into v_payment from public.payment_transactions pt
  where pt.id = p_transaction_id for update;
  if not found then raise exception 'Payment transaction not found'; end if;
  select * into v_booking from public.bookings b where b.id = v_payment.booking_id for update;
  if not found then raise exception 'The paid checkout booking no longer exists'; end if;
  if v_booking.status <> 'cancelled' then raise exception 'Automatic late-payment refund only applies to cancelled bookings'; end if;
  if coalesce(p_payment_intent_id, '') = '' then raise exception 'Payment intent is required for a late-payment refund'; end if;

  if v_payment.status in ('paid', 'expired', 'failed') then
    insert into public.payment_refunds (
      payment_transaction_id, idempotency_key, amount_subunits, currency, status, reason
    ) values (
      v_payment.id, 'evently-late-payment-refund-' || v_payment.booking_id::text,
      v_payment.amount_subunits, v_payment.currency, 'pending',
      'checkout_paid_after_reservation_expired'
    ) on conflict (idempotency_key) do nothing;
    update public.payment_transactions
    set status = 'refund_pending', payment_intent_id = p_payment_intent_id, updated_at = now()
    where id = v_payment.id;
  elsif v_payment.status = 'refund_pending' then
    update public.payment_transactions
    set payment_intent_id = coalesce(payment_intent_id, p_payment_intent_id), updated_at = now()
    where id = v_payment.id;
  elsif v_payment.status = 'refunded' then
    return query select null::uuid, v_payment.id, '', v_payment.connected_account_id,
      p_payment_intent_id, v_payment.amount_subunits, v_payment.currency, 'succeeded'::text;
    return;
  else
    raise exception 'Payment is not eligible for automatic late-payment refund';
  end if;

  select * into v_attempt from public.payment_refunds pr
  where pr.payment_transaction_id = v_payment.id
    and pr.idempotency_key = 'evently-late-payment-refund-' || v_payment.booking_id::text
  for update;
  if not found then raise exception 'Late-payment refund attempt could not be created'; end if;
  return query select v_attempt.id, v_payment.id, v_attempt.idempotency_key,
    v_payment.connected_account_id, p_payment_intent_id, v_attempt.amount_subunits,
    v_payment.currency, v_attempt.status;
end;
$function$;

create or replace function public.start_late_paid_booking_refund(
  p_transaction_id uuid,
  p_payment_intent_id text
)
returns table(
  refund_attempt_id uuid,
  payment_transaction_id uuid,
  idempotency_key text,
  connected_account_id text,
  payment_intent_id text,
  amount_subunits bigint,
  currency text,
  refund_status text
)
language sql
security invoker
set search_path = ''
as $function$
  select * from private.start_late_paid_booking_refund(p_transaction_id, p_payment_intent_id);
$function$;

revoke all on function private.start_late_paid_booking_refund(uuid, text) from public, anon, authenticated;
revoke all on function public.start_late_paid_booking_refund(uuid, text) from public, anon, authenticated;
grant execute on function private.start_late_paid_booking_refund(uuid, text) to service_role;
grant execute on function public.start_late_paid_booking_refund(uuid, text) to service_role;
