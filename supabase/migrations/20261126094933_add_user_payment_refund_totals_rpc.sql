create or replace function private.get_my_booking_payment_totals()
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
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  return query
  select pt.booking_id, pt.status, pt.amount_subunits,
    coalesce(pt.refunded_amount_subunits, 0), pt.currency
  from public.payment_transactions pt
  join public.bookings b on b.id = pt.booking_id
  where b.user_id = v_user_id
  order by pt.created_at desc;
end;
$function$;

create or replace function public.get_my_booking_payment_totals()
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
  select * from private.get_my_booking_payment_totals();
$function$;

revoke all on function private.get_my_booking_payment_totals() from public, anon;
revoke all on function public.get_my_booking_payment_totals() from public, anon;
grant execute on function private.get_my_booking_payment_totals() to authenticated;
grant execute on function public.get_my_booking_payment_totals() to authenticated;
