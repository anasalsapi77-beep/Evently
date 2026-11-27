
create or replace function private.validate_event_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_confirmed_tickets bigint;
  v_allow_cancel boolean := coalesce(current_setting('evently.allow_event_cancel', true), 'off') = 'on';
begin
  if new.status = 'published' and new.starts_at <= now() then
    raise exception 'An event that has already started cannot be published';
  end if;

  if tg_op = 'UPDATE' then
    if new.organizer_id is distinct from old.organizer_id then
      raise exception 'An event organizer cannot be changed';
    end if;

    if new.status is distinct from old.status then
      if new.status = 'cancelled' and not v_allow_cancel then
        raise exception 'Use the secure cancel_event action to cancel an event';
      end if;

      if old.status in ('cancelled', 'completed') then
        raise exception 'A cancelled or completed event cannot change status';
      end if;

      if new.status = 'completed' and new.starts_at > now() then
        raise exception 'An upcoming event cannot be marked completed';
      end if;

      if new.status = 'draft' and exists (
        select 1 from public.bookings b
        where b.event_id = old.id and b.status = 'confirmed'
      ) then
        raise exception 'An event with confirmed bookings cannot be changed back to draft';
      end if;
    end if;

    select coalesce(sum(b.quantity), 0)
      into v_confirmed_tickets
    from public.bookings b
    where b.event_id = old.id and b.status = 'confirmed';

    if new.capacity < v_confirmed_tickets then
      raise exception 'Ticket capacity cannot be lower than the number of confirmed tickets (%)', v_confirmed_tickets;
    end if;

    new.updated_at := now();
  end if;

  return new;
end;
$function$;

drop trigger if exists validate_event_write on public.events;
create trigger validate_event_write
before insert or update on public.events
for each row execute function private.validate_event_write();

revoke all on function private.validate_event_write() from public, anon, authenticated;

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

revoke all on function private.cancel_event(uuid) from public, anon;
grant execute on function private.cancel_event(uuid) to authenticated;
;
