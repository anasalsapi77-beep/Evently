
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
  if v_event.currency = 'USD' and v_unit_amount < 50 then
    raise exception 'The minimum online ticket price is USD 0.50';
  elsif v_event.currency = 'MYR' and v_unit_amount < 200 then
    raise exception 'The minimum online ticket price is MYR 2.00';
  end if;

  select * into v_account
  from public.organizer_payment_accounts a
  where a.user_id = v_event.organizer_id
    and a.charges_enabled = true
    and a.payouts_enabled = true
    and a.onboarding_complete = true;
  if not found then raise exception 'The organizer has not completed Stripe payouts onboarding'; end if;

  select coalesce(sum(b.quantity), 0)::integer into v_reserved
  from public.bookings b
  where b.event_id = p_event_id
    and (b.status = 'confirmed' or (b.status = 'pending' and b.expires_at > now()));
  if v_reserved + p_quantity > v_event.capacity then raise exception 'Not enough tickets available'; end if;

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
    v_booking.id, v_event.title, p_quantity, v_unit_amount, v_total_amount,
    lower(v_event.currency), v_account.stripe_account_id, v_email, v_expires_at;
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
  if not found then return new; end if;

  if tg_op = 'INSERT' and new.status = 'confirmed' then
    insert into public.notifications (user_id, notification_type, title, message, href, event_id, booking_id)
    values (
      new.user_id, 'booking_confirmed', 'Booking confirmed',
      'Your booking for ' || v_event_title || ' has been confirmed.',
      '/my-bookings', new.event_id, new.id
    );

    if v_organizer_id is not null and v_organizer_id <> new.user_id then
      insert into public.notifications (user_id, notification_type, title, message, href, event_id, booking_id)
      values (
        v_organizer_id, 'new_booking', 'New booking received',
        'A new booking was made for ' || v_event_title || '.',
        '/organizer/events/' || new.event_id::text || '/bookings',
        new.event_id, new.id
      );
    end if;

  elsif tg_op = 'UPDATE' and old.status is distinct from new.status then
    if new.status = 'cancelled' and not v_is_event_cancellation then
      insert into public.notifications (user_id, notification_type, title, message, href, event_id, booking_id)
      values (
        new.user_id, 'booking_cancelled', 'Booking cancelled',
        'Your booking for ' || v_event_title || ' has been cancelled.',
        '/my-bookings', new.event_id, new.id
      );

      if v_organizer_id is not null and v_organizer_id <> new.user_id then
        insert into public.notifications (user_id, notification_type, title, message, href, event_id, booking_id)
        values (
          v_organizer_id, 'booking_cancelled', 'Booking cancelled',
          'A booking for ' || v_event_title || ' was cancelled.',
          '/organizer/events/' || new.event_id::text || '/bookings',
          new.event_id, new.id
        );
      end if;

    elsif old.status = 'pending' and new.status = 'confirmed' then
      insert into public.notifications (user_id, notification_type, title, message, href, event_id, booking_id)
      values (
        new.user_id, 'booking_confirmed', 'Payment confirmed',
        'Your payment and booking for ' || v_event_title || ' are confirmed.',
        '/my-bookings', new.event_id, new.id
      );

      if v_organizer_id is not null and v_organizer_id <> new.user_id then
        insert into public.notifications (user_id, notification_type, title, message, href, event_id, booking_id)
        values (
          v_organizer_id, 'new_booking', 'Paid booking confirmed',
          'A paid booking was confirmed for ' || v_event_title || '.',
          '/organizer/events/' || new.event_id::text || '/bookings',
          new.event_id, new.id
        );
      end if;
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function private.handle_booking_notifications() from public, anon, authenticated;
;
