grant select (id, full_name) on public.profiles to anon;

drop policy if exists "Public can view organizers of published events" on public.profiles;
create policy "Public can view organizers of published events"
on public.profiles
for select
to anon, authenticated
using (
  exists (
    select 1
    from public.events e
    where e.organizer_id = profiles.id
      and e.status = 'published'
  )
);

alter view public.public_event_organizers
set (security_invoker = true);
