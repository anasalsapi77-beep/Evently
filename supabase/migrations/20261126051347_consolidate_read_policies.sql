drop policy if exists "Users can read their own profile" on public.profiles;
drop policy if exists "Public can view organizers of published events" on public.profiles;
create policy "Users can view their own profile and public organizer names"
on public.profiles
for select
to anon, authenticated
using (
  id = (select auth.uid())
  or exists (
    select 1
    from public.events e
    where e.organizer_id = profiles.id
      and e.status = 'published'
  )
);

drop policy if exists "Published events are visible to everyone" on public.events;
drop policy if exists "Organizers can view their own events" on public.events;
create policy "Public and organizers can view permitted events"
on public.events
for select
to anon, authenticated
using (
  status = 'published'
  or organizer_id = (select auth.uid())
);

drop policy if exists "Users can view their own bookings" on public.bookings;
drop policy if exists "Organizers can view bookings for their events" on public.bookings;
create policy "Users and organizers can view permitted bookings"
on public.bookings
for select
to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1
    from public.events e
    where e.id = bookings.event_id
      and e.organizer_id = (select auth.uid())
  )
);
