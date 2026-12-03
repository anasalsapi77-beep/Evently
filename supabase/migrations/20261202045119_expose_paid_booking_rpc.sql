grant usage on schema private to authenticated;

grant execute on function private.create_paid_booking(uuid, integer)
to authenticated;

create or replace function public.create_paid_booking(
  p_event_id uuid,
  p_quantity integer
)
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
language sql
security invoker
set search_path = ''
as $function$
  select *
  from private.create_paid_booking(p_event_id, p_quantity);
$function$;

revoke all on function public.create_paid_booking(uuid, integer)
from public, anon, authenticated;

grant execute on function public.create_paid_booking(uuid, integer)
to authenticated;
