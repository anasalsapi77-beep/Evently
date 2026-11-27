
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references public.profiles(id) on delete restrict,
  title text not null check (length(trim(title)) > 0),
  description text not null default '',
  category text not null default 'Other',
  venue_name text not null default '',
  address text not null default '',
  city text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz,
  image_url text,
  price numeric(10,2) not null default 0 check (price >= 0),
  capacity integer not null check (capacity > 0),
  status text not null default 'draft'
    check (status in ('draft', 'published', 'cancelled', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_valid_dates check (ends_at is null or ends_at > starts_at)
);

create index if not exists events_status_starts_at_idx
  on public.events (status, starts_at);
create index if not exists events_organizer_id_idx
  on public.events (organizer_id);

alter table public.events enable row level security;

grant select on public.events to anon, authenticated;
grant insert, update, delete on public.events to authenticated;

drop policy if exists "Published events are visible to everyone" on public.events;
create policy "Published events are visible to everyone"
  on public.events for select
  to anon, authenticated
  using (status = 'published');

drop policy if exists "Organizers can view their own events" on public.events;
create policy "Organizers can view their own events"
  on public.events for select
  to authenticated
  using (organizer_id = (select auth.uid()));

drop policy if exists "Organizers can create their own events" on public.events;
create policy "Organizers can create their own events"
  on public.events for insert
  to authenticated
  with check (
    organizer_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.role in ('organizer', 'admin')
    )
  );

drop policy if exists "Organizers can update their own events" on public.events;
create policy "Organizers can update their own events"
  on public.events for update
  to authenticated
  using (
    organizer_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.role in ('organizer', 'admin')
    )
  )
  with check (
    organizer_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.role in ('organizer', 'admin')
    )
  );

drop policy if exists "Organizers can delete their own events" on public.events;
create policy "Organizers can delete their own events"
  on public.events for delete
  to authenticated
  using (
    organizer_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.role in ('organizer', 'admin')
    )
  );

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  quantity integer not null check (quantity between 1 and 10),
  unit_price numeric(10,2) not null check (unit_price >= 0),
  total_price numeric(10,2) not null check (total_price >= 0),
  status text not null default 'confirmed'
    check (status in ('confirmed', 'cancelled')),
  ticket_code text not null unique
    default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  created_at timestamptz not null default now(),
  constraint bookings_total_matches check (total_price = unit_price * quantity)
);

create index if not exists bookings_user_created_at_idx
  on public.bookings (user_id, created_at desc);
create index if not exists bookings_event_id_idx
  on public.bookings (event_id);

alter table public.bookings enable row level security;
grant select on public.bookings to authenticated;

drop policy if exists "Users can view their own bookings" on public.bookings;
create policy "Users can view their own bookings"
  on public.bookings for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Organizers can view bookings for their events" on public.bookings;
create policy "Organizers can view bookings for their events"
  on public.bookings for select
  to authenticated
  using (
    exists (
      select 1 from public.events e
      where e.id = bookings.event_id
        and e.organizer_id = (select auth.uid())
    )
  );
;
