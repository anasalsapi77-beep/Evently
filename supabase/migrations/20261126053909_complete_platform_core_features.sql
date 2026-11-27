
-- Persistent event favorites
create table if not exists public.favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint favorites_pkey primary key (user_id, event_id)
);

alter table public.favorites enable row level security;
grant select, insert, delete on public.favorites to authenticated;

drop policy if exists "Users can read their own favorites" on public.favorites;
create policy "Users can read their own favorites"
on public.favorites for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Users can add their own published event favorites" on public.favorites;
create policy "Users can add their own published event favorites"
on public.favorites for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.events e
    where e.id = favorites.event_id
      and e.status = 'published'
  )
);

drop policy if exists "Users can remove their own favorites" on public.favorites;
create policy "Users can remove their own favorites"
on public.favorites for delete to authenticated
using (user_id = (select auth.uid()));

create index if not exists favorites_user_created_at_idx
on public.favorites(user_id, created_at desc);

-- In-app notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  notification_type text not null,
  title text not null,
  message text not null,
  href text,
  event_id uuid references public.events(id) on delete set null,
  booking_id uuid references public.bookings(id) on delete set null,
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  constraint notifications_type_check check (
    notification_type in (
      'booking_confirmed',
      'booking_cancelled',
      'new_booking',
      'event_cancelled',
      'event_updated'
    )
  )
);

alter table public.notifications enable row level security;
grant select on public.notifications to authenticated;
grant update (is_read) on public.notifications to authenticated;

drop policy if exists "Users can read their own notifications" on public.notifications;
create policy "Users can read their own notifications"
on public.notifications for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Users can mark their own notifications as read" on public.notifications;
create policy "Users can mark their own notifications as read"
on public.notifications for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create index if not exists notifications_user_created_at_idx
on public.notifications(user_id, created_at desc);

-- Notify attendee and organizer about booking changes.
create or replace function private.handle_booking_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event_title text;
  v_organizer_id uuid;
  v_href text;
begin
  select e.title, e.organizer_id
    into v_event_title, v_organizer_id
  from public.events e
  where e.id = new.event_id;

  if not found then
    return new;
  end if;

  v_href := '/events/' || new.event_id::text;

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

drop trigger if exists on_booking_notification on public.bookings;
create trigger on_booking_notification
after insert or update of status on public.bookings
for each row execute function private.handle_booking_notifications();

revoke all on function private.handle_booking_notifications() from public, anon, authenticated;

-- Organizer-only roster. Attendee emails are intentionally not exposed.
create or replace function private.get_organizer_event_bookings(p_event_id uuid)
returns table (
  booking_id uuid,
  ticket_code text,
  quantity integer,
  unit_price numeric,
  total_price numeric,
  status text,
  created_at timestamptz,
  attendee_name text
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_is_admin boolean := false;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select exists (
    select 1 from public.profiles p
    where p.id = v_user_id and p.role = 'admin'
  ) into v_is_admin;

  if not v_is_admin and not exists (
    select 1 from public.events e
    where e.id = p_event_id and e.organizer_id = v_user_id
  ) then
    raise exception 'You do not have permission to view these bookings';
  end if;

  return query
  select
    b.id,
    b.ticket_code,
    b.quantity,
    b.unit_price,
    b.total_price,
    b.status,
    b.created_at,
    coalesce(nullif(trim(p.full_name), ''), 'Attendee')
  from public.bookings b
  left join public.profiles p on p.id = b.user_id
  where b.event_id = p_event_id
  order by b.created_at desc;
end;
$function$;

create or replace function public.get_organizer_event_bookings(p_event_id uuid)
returns table (
  booking_id uuid,
  ticket_code text,
  quantity integer,
  unit_price numeric,
  total_price numeric,
  status text,
  created_at timestamptz,
  attendee_name text
)
language sql
security invoker
set search_path = ''
as $function$
  select * from private.get_organizer_event_bookings(p_event_id);
$function$;

revoke all on function private.get_organizer_event_bookings(uuid) from public, anon;
grant execute on function private.get_organizer_event_bookings(uuid) to authenticated;
revoke all on function public.get_organizer_event_bookings(uuid) from public, anon;
grant execute on function public.get_organizer_event_bookings(uuid) to authenticated;

-- Public event details reveal only the organizer display name, not profile data.
create or replace function private.get_public_event_organizer_name(p_event_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(nullif(trim(p.full_name), ''), 'Event Organizer')
  from public.events e
  join public.profiles p on p.id = e.organizer_id
  where e.id = p_event_id
    and e.status = 'published'
  limit 1;
$function$;

create or replace function public.get_public_event_organizer_name(p_event_id uuid)
returns text
language sql
stable
security invoker
set search_path = ''
as $function$
  select private.get_public_event_organizer_name(p_event_id);
$function$;

revoke all on function private.get_public_event_organizer_name(uuid) from public, anon, authenticated;
grant execute on function public.get_public_event_organizer_name(uuid) to anon, authenticated;

-- Event cancellation atomically cancels confirmed free bookings first.
-- Paid bookings remain protected until refunds are connected.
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

  update public.events
  set status = 'cancelled',
      updated_at = now()
  where id = p_event_id;
end;
$function$;

create or replace function public.cancel_event(p_event_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $function$
  select private.cancel_event(p_event_id);
$function$;

revoke all on function private.cancel_event(uuid) from public, anon;
grant execute on function private.cancel_event(uuid) to authenticated;
revoke all on function public.cancel_event(uuid) from public, anon;
grant execute on function public.cancel_event(uuid) to authenticated;

-- Admin-only read and moderation RPCs. Client-side roles cannot grant admin.
create or replace function private.admin_list_users()
returns table (
  user_id uuid,
  full_name text,
  role text,
  created_at timestamptz,
  events_count bigint,
  confirmed_bookings_count bigint
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null or not exists (
    select 1 from public.profiles p
    where p.id = v_user_id and p.role = 'admin'
  ) then
    raise exception 'Admin access required';
  end if;

  return query
  select
    p.id,
    p.full_name,
    p.role,
    p.created_at,
    (select count(*) from public.events e where e.organizer_id = p.id),
    (select count(*) from public.bookings b where b.user_id = p.id and b.status = 'confirmed')
  from public.profiles p
  order by p.created_at desc;
end;
$function$;

create or replace function public.admin_list_users()
returns table (
  user_id uuid,
  full_name text,
  role text,
  created_at timestamptz,
  events_count bigint,
  confirmed_bookings_count bigint
)
language sql
security invoker
set search_path = ''
as $function$
  select * from private.admin_list_users();
$function$;

create or replace function private.admin_list_events()
returns table (
  event_id uuid,
  title text,
  category text,
  organizer_id uuid,
  organizer_name text,
  starts_at timestamptz,
  price numeric,
  capacity integer,
  status text,
  confirmed_bookings bigint,
  tickets_reserved bigint
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null or not exists (
    select 1 from public.profiles p
    where p.id = v_user_id and p.role = 'admin'
  ) then
    raise exception 'Admin access required';
  end if;

  return query
  select
    e.id,
    e.title,
    e.category,
    e.organizer_id,
    coalesce(nullif(trim(p.full_name), ''), 'Organizer'),
    e.starts_at,
    e.price,
    e.capacity,
    e.status,
    coalesce(sum(case when b.status = 'confirmed' then 1 else 0 end), 0)::bigint,
    coalesce(sum(case when b.status = 'confirmed' then b.quantity else 0 end), 0)::bigint
  from public.events e
  left join public.profiles p on p.id = e.organizer_id
  left join public.bookings b on b.event_id = e.id
  group by e.id, p.full_name
  order by e.created_at desc;
end;
$function$;

create or replace function public.admin_list_events()
returns table (
  event_id uuid,
  title text,
  category text,
  organizer_id uuid,
  organizer_name text,
  starts_at timestamptz,
  price numeric,
  capacity integer,
  status text,
  confirmed_bookings bigint,
  tickets_reserved bigint
)
language sql
security invoker
set search_path = ''
as $function$
  select * from private.admin_list_events();
$function$;

create or replace function private.admin_set_user_role(p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor_id uuid := auth.uid();
begin
  if v_actor_id is null or not exists (
    select 1 from public.profiles p
    where p.id = v_actor_id and p.role = 'admin'
  ) then
    raise exception 'Admin access required';
  end if;

  if p_role not in ('user', 'organizer') then
    raise exception 'Only user and organizer roles can be assigned here';
  end if;

  if p_user_id = v_actor_id then
    raise exception 'You cannot change your own admin role';
  end if;

  update public.profiles
  set role = p_role
  where id = p_user_id;

  if not found then
    raise exception 'User profile not found';
  end if;
end;
$function$;

create or replace function public.admin_set_user_role(p_user_id uuid, p_role text)
returns void
language sql
security invoker
set search_path = ''
as $function$
  select private.admin_set_user_role(p_user_id, p_role);
$function$;

create or replace function private.admin_set_event_status(p_event_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_event public.events%rowtype;
begin
  if v_user_id is null or not exists (
    select 1 from public.profiles p
    where p.id = v_user_id and p.role = 'admin'
  ) then
    raise exception 'Admin access required';
  end if;

  if p_status = 'cancelled' then
    perform private.cancel_event(p_event_id);
    return;
  end if;

  if p_status not in ('draft', 'published', 'completed') then
    raise exception 'Unsupported event status';
  end if;

  select * into v_event
  from public.events e
  where e.id = p_event_id
  for update;

  if not found then
    raise exception 'Event not found';
  end if;

  if p_status = 'published' and v_event.starts_at <= now() then
    raise exception 'Past events cannot be published';
  end if;

  if p_status = 'draft' and exists (
    select 1 from public.bookings b
    where b.event_id = p_event_id and b.status = 'confirmed'
  ) then
    raise exception 'An event with confirmed bookings cannot be changed back to draft';
  end if;

  if p_status = 'completed' and v_event.starts_at > now() then
    raise exception 'An upcoming event cannot be marked completed';
  end if;

  update public.events
  set status = p_status,
      updated_at = now()
  where id = p_event_id;
end;
$function$;

create or replace function public.admin_set_event_status(p_event_id uuid, p_status text)
returns void
language sql
security invoker
set search_path = ''
as $function$
  select private.admin_set_event_status(p_event_id, p_status);
$function$;

revoke all on function private.admin_list_users() from public, anon;
grant execute on function private.admin_list_users() to authenticated;
revoke all on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;

revoke all on function private.admin_list_events() from public, anon;
grant execute on function private.admin_list_events() to authenticated;
revoke all on function public.admin_list_events() from public, anon;
grant execute on function public.admin_list_events() to authenticated;

revoke all on function private.admin_set_user_role(uuid, text) from public, anon;
grant execute on function private.admin_set_user_role(uuid, text) to authenticated;
revoke all on function public.admin_set_user_role(uuid, text) from public, anon;
grant execute on function public.admin_set_user_role(uuid, text) to authenticated;

revoke all on function private.admin_set_event_status(uuid, text) from public, anon;
grant execute on function private.admin_set_event_status(uuid, text) to authenticated;
revoke all on function public.admin_set_event_status(uuid, text) from public, anon;
grant execute on function public.admin_set_event_status(uuid, text) to authenticated;
;
