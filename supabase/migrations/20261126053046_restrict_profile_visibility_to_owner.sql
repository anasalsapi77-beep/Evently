
drop policy if exists "Users and organizers can view permitted profiles" on public.profiles;
drop policy if exists "Users can view their own profile and public organizer names" on public.profiles;
drop policy if exists "Public can view organizers of published events" on public.profiles;

create policy "Users can read their own profile"
on public.profiles
for select
to authenticated
using (id = (select auth.uid()));

revoke select on public.public_event_organizers from anon, authenticated;
revoke select (id, full_name) on public.profiles from anon;
;
