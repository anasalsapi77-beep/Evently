
create index if not exists favorites_event_id_idx on public.favorites(event_id);
create index if not exists notifications_booking_id_idx on public.notifications(booking_id);
create index if not exists notifications_event_id_idx on public.notifications(event_id);
;
