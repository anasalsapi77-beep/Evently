
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.create_booking(
  p_event_id uuid,
  p_quantity integer
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_event public.events%rowtype;
  v_reserved integer;
  v_booking public.bookings%rowtype;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_quantity is null or p_quantity < 1 or p_quantity > 10 then
    raise exception 'Quantity must be between 1 and 10';
  end if;

  select *
  into v_event
  from public.events
  where id = p_event_id
  for update;

  if not found then
    raise exception 'Event not found';
  end if;

  if v_event.status <> 'published' then
    raise exception 'Event is not available for booking';
  end if;

  if v_event.price > 0 then
    raise exception 'Online payment is not configured yet. Paid ticket booking is unavailable.';
  end if;

  if v_event.starts_at <= now() then
    raise exception 'Event has already started';
  end if;

  select coalesce(sum(b.quantity), 0)::integer
  into v_reserved
  from public.bookings b
  where b.event_id = p_event_id
    and b.status = 'confirmed';

  if v_reserved + p_quantity > v_event.capacity then
    raise exception 'Not enough tickets available';
  end if;

  insert into public.bookings (
    event_id,
    user_id,
    quantity,
    unit_price,
    total_price
  )
  values (
    v_event.id,
    v_user_id,
    p_quantity,
    v_event.price,
    v_event.price * p_quantity
  )
  returning * into v_booking;

  return v_booking;
end;
$function$;

revoke all on function private.create_booking(uuid, integer) from public, anon, authenticated;
grant execute on function private.create_booking(uuid, integer) to authenticated;

create or replace function public.create_booking(
  p_event_id uuid,
  p_quantity integer
)
returns public.bookings
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  return private.create_booking(p_event_id, p_quantity);
end;
$function$;

revoke all on function public.create_booking(uuid, integer) from public, anon, authenticated;
grant execute on function public.create_booking(uuid, integer) to authenticated;
;
