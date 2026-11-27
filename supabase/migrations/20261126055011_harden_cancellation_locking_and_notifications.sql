
create or replace function private.cancel_booking(p_booking_id uuid)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_event_id uuid;
  v_event public.events%rowtype;
  v_booking public.bookings%rowtype;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  -- Read the event id first, then lock the event before the booking.
  -- Event cancellation uses the same lock order to avoid deadlocks.
  select b.event_id
    into v_event_id
  from public.bookings b
  where b.id = p_booking_id
    and b.user_id = v_user_id;

  if not found then
    raise exception 'Booking not found';
  end if;

  select e.*
    into v_event
  from public.events e
  where e.id = v_event_id
  for update;

  if not found then
    raise exception 'Event not found';
  end if;

  select b.*
    into v_booking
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

  if v_booking.total_price > 0 then
    raise exception 'Paid booking cancellation is unavailable until a payment refund workflow is integrated';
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

create or replace function private.handle_booking_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event_title text;
  v_organizer_id uuid;
  v_is_event_cancellation boolean :=
    coalesce(current_setting('evently.cancelling_event', true), 'off') = 'on';
begin
  select e.title, e.organizer_id
    into v_event_title, v_organizer_id
  from public.events e
  where e.id = new.event_id;

  if not found then
    return new;
  end if;

  if tg_op = 'INSERT' and new.status = 'confirmed' then
    insert into public.notifications (
      user_id, notification_type, title, message, href, event_id, booking_id
    ) values (
      new.user_id,
      'booking_confirmed',
      'Booking confirmed',
      'Your booking for ' || v_event_title || ' has been confirmed.',
      '/my-bookings',
      new.event_id,
      new.id
    );

    if v_organizer_id is not null and v_organizer_id <> new.user_id then
      insert into public.notifications (
        user_id, notification_type, title, message, href, event_id, booking_id
      ) values (
        v_organizer_id,
        'new_booking',
        'New booking received',
        'A new booking was made for ' || v_event_title || '.',
        '/organizer/events/' || new.event_id::text || '/bookings',
        new.event_id,
        new.id
      );
    end if;

  elsif tg_op = 'UPDATE' and old.status is distinct from new.status then
    if new.status = 'cancelled' then
      if not v_is_event_cancellation then
        insert into public.notifications (
          user_id, notification_type, title, message, href, event_id, booking_id
        ) values (
          new.user_id,
          'booking_cancelled',
          'Booking cancelled',
          'Your booking for ' || v_event_title || ' has been cancelled.',
          '/my-bookings',
          new.event_id,
          new.id
        );

        if v_organizer_id is not null and v_organizer_id <> new.user_id then
          insert into public.notifications (
            user_id, notification_type, title, message, href, event_id, booking_id
          ) values (
            v_organizer_id,
            'booking_cancelled',
            'Booking cancelled',
            'A booking for ' || v_event_title || ' was cancelled.',
            '/organizer/events/' || new.event_id::text || '/bookings',
            new.event_id,
            new.id
          );
        end if;
      end if;
    elsif old.status = 'pending' and new.status = 'confirmed' then
      insert into public.notifications (
        user_id, notification_type, title, message, href, event_id, booking_id
      ) values (
        new.user_id,
        'booking_confirmed',
        'Payment confirmed',
        'Your payment and booking for ' || v_event_title || ' are confirmed.',
        '/my-bookings',
        new.event_id,
        new.id
      );
    end if;
  end if;

  return new;
end;
$function$;

create or replace function private.cancel_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_event public.events%rowtype;
  v_is_admin boolean := false;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_event
  from public.events e
  where e.id = p_event_id
  for update;

  if not found then
    raise exception 'Event not found';
  end if;

  select exists (
    select 1 from public.profiles p
    where p.id = v_user_id and p.role = 'admin'
  ) into v_is_admin;

  if v_event.organizer_id <> v_user_id and not v_is_admin then
    raise exception 'You do not have permission to cancel this event';
  end if;

  if v_event.status not in ('draft', 'published') then
    raise exception 'Only draft or published events can be cancelled';
  end if;

  if v_event.starts_at <= now() then
    raise exception 'An event that has already started cannot be cancelled here';
  end if;

  if exists (
    select 1 from public.bookings b
    where b.event_id = p_event_id
      and b.status = 'confirmed'
      and b.total_price > 0
  ) then
    raise exception 'This event has paid bookings. Refunds must be processed before event cancellation is enabled.';
  end if;

  insert into public.notifications (
    user_id, notification_type, title, message, href, event_id
  )
  select distinct
    b.user_id,
    'event_cancelled',
    'Event cancelled',
    'The organizer cancelled ' || v_event.title || '. Your confirmed free booking has also been cancelled.',
    '/my-bookings',
    p_event_id
  from public.bookings b
  where b.event_id = p_event_id
    and b.status = 'confirmed'
    and b.total_price = 0;

  perform set_config('evently.cancelling_event', 'on', true);

  update public.bookings b
  set status = 'cancelled'
  where b.event_id = p_event_id
    and b.status = 'confirmed'
    and b.total_price = 0;

  perform set_config('evently.allow_event_cancel', 'on', true);

  update public.events
  set status = 'cancelled',
      updated_at = now()
  where id = p_event_id;
end;
$function$;
;
