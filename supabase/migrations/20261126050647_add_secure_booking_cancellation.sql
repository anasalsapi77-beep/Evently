create or replace function private.cancel_booking(p_booking_id uuid)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_booking public.bookings%rowtype;
  v_event public.events%rowtype;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select b.* into v_booking
  from public.bookings b
  where b.id = p_booking_id
    and b.user_id = v_user_id
  for update;

  if not found then
    raise exception 'Booking not found';
  end if;

  if v_booking.status <> 'confirmed' then
    raise exception 'Only confirmed bookings can be cancelled';
  end if;

  select e.* into v_event
  from public.events e
  where e.id = v_booking.event_id
  for update;

  if not found then
    raise exception 'Event not found';
  end if;

  if v_event.status <> 'published' then
    raise exception 'This event is not available for cancellation';
  end if;

  if v_event.starts_at <= now() + interval '48 hours' then
    raise exception 'Bookings can only be cancelled at least 48 hours before the event starts';
  end if;

  update public.bookings
  set status = 'cancelled'
  where id = v_booking.id
    and user_id = v_user_id
    and status = 'confirmed'
  returning * into v_booking;

  if not found then
    raise exception 'Booking could not be cancelled';
  end if;

  return v_booking;
end;
$function$;

create or replace function public.cancel_booking(p_booking_id uuid)
returns public.bookings
language plpgsql
set search_path = ''
as $function$
begin
  return private.cancel_booking(p_booking_id);
end;
$function$;

grant usage on schema private to authenticated;
revoke all on function private.cancel_booking(uuid) from public, anon;
grant execute on function private.cancel_booking(uuid) to authenticated;
revoke all on function public.cancel_booking(uuid) from public, anon;
grant execute on function public.cancel_booking(uuid) to authenticated;
