create or replace function private.start_payment_refund(p_booking_id uuid,p_for_event_cancellation boolean default false)
returns table(refund_attempt_id uuid,payment_transaction_id uuid,idempotency_key text,connected_account_id text,payment_intent_id text,amount_subunits bigint,currency text)
language plpgsql security definer set search_path = '' as $function$
declare v_prepared record; v_payment public.payment_transactions%rowtype; v_attempt public.payment_refunds%rowtype;
begin
  select * into v_prepared from private.prepare_paid_booking_refund(p_booking_id,p_for_event_cancellation);
  if not found then raise exception 'This booking is not ready for a refund'; end if;
  select * into v_payment from public.payment_transactions pt where pt.booking_id=p_booking_id for update;
  if not found then raise exception 'Payment record not found'; end if;
  if v_payment.status='refund_pending' then
    select * into v_attempt from public.payment_refunds pr where pr.payment_transaction_id=v_payment.id and pr.status in ('pending','requires_action') and pr.stripe_refund_id is null order by pr.created_at desc limit 1 for update;
    if not found then raise exception 'A refund is already processing for this booking'; end if;
  else
    insert into public.payment_refunds(payment_transaction_id,idempotency_key,amount_subunits,currency,status,reason)
    values(v_payment.id,'evently-refund-'||p_booking_id::text||'-'||gen_random_uuid()::text,v_prepared.amount_subunits,v_payment.currency,'pending',case when p_for_event_cancellation then 'event_cancellation' else 'customer_request' end)
    returning * into v_attempt;
    update public.payment_transactions set status='refund_pending',updated_at=now() where id=v_payment.id;
  end if;
  return query select v_attempt.id,v_payment.id,v_attempt.idempotency_key,v_prepared.connected_account_id,v_prepared.payment_intent_id,v_attempt.amount_subunits,v_attempt.currency;
end;
$function$;
create or replace function public.start_payment_refund(p_booking_id uuid,p_for_event_cancellation boolean default false)
returns table(refund_attempt_id uuid,payment_transaction_id uuid,idempotency_key text,connected_account_id text,payment_intent_id text,amount_subunits bigint,currency text)
language sql security invoker set search_path = '' as $function$
  select * from private.start_payment_refund(p_booking_id,p_for_event_cancellation);
$function$;
revoke all on function private.start_payment_refund(uuid,boolean) from public,anon;
revoke all on function public.start_payment_refund(uuid,boolean) from public,anon;
grant execute on function private.start_payment_refund(uuid,boolean) to authenticated;
grant execute on function public.start_payment_refund(uuid,boolean) to authenticated;
