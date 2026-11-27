
create or replace function private.handle_event_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status = 'published'
     and old.status = 'published'
     and (
       old.title is distinct from new.title
       or old.description is distinct from new.description
       or old.category is distinct from new.category
       or old.starts_at is distinct from new.starts_at
       or old.ends_at is distinct from new.ends_at
       or old.venue_name is distinct from new.venue_name
       or old.city is distinct from new.city
       or old.address is distinct from new.address
       or old.image_url is distinct from new.image_url
       or old.price is distinct from new.price
       or old.capacity is distinct from new.capacity
     ) then
    insert into public.notifications (
      user_id, notification_type, title, message, href, event_id
    )
    select distinct
      b.user_id,
      'event_updated',
      'Event details updated',
      'The organizer updated details for ' || new.title || '.',
      '/events/' || new.id::text,
      new.id
    from public.bookings b
    where b.event_id = new.id
      and b.status = 'confirmed'
      and b.user_id <> new.organizer_id;
  end if;

  return new;
end;
$function$;

drop trigger if exists on_event_notify_attendees on public.events;
create trigger on_event_notify_attendees
after update of title, description, category, starts_at, ends_at,
  venue_name, city, address, image_url, price, capacity, status
on public.events
for each row execute function private.handle_event_notifications();

revoke all on function private.handle_event_notifications() from public, anon, authenticated;
;
