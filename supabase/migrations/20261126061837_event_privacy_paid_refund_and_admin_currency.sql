
create or replace function private.user_has_event_booking(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.bookings b
    where b.event_id = p_event_id
      and b.user_id = auth.uid()
  );
$function$;
revoke all on function private.user_has_event_booking(uuid) from public;
grant execute on function private.user_has_event_booking(uuid) to anon, authenticated;

drop policy if exists "Public and organizers can view permitted events" on public.events;
create policy "Public organizers and attendees can view permitted events"
on public.events
for select
to anon, authenticated
using (
  status = 'published'
  or organizer_id = (select auth.uid())
  or private.user_has_event_booking(id)
);

create or replace function private.prepare_paid_booking_refund(
  p_booking_id uuid,
  p_for_event_cancellation boolean default false
)
returns table (
  booking_id uuid,
  event_id uuid,
  event_title text,
  starts_at timestamptz,
  connected_account_id text,
  payment_intent_id text,
  amount_subunits bigint,
  currency text
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_event_id uuid;
  v_booking public.bookings%rowtype;
  v_event public.events%rowtype;
  v_payment public.payment_transactions%rowtype;
  v_is_admin boolean := false;
  v_is_owner boolean := false;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select b.event_id into v_event_id from public.bookings b where b.id = p_booking_id;
  if not found then raise exception 'Booking not found'; end if;
  select * into v_event from public.events e where e.id = v_event_id for update;
  if not found then raise exception 'Event not found'; end if;
  select * into v_booking from public.bookings b where b.id = p_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;

  select exists (
    select 1 from public.profiles p where p.id = v_user_id and p.role = 'admin'
  ) into v_is_admin;
  v_is_owner := v_event.organizer_id = v_user_id;

  if v_booking.user_id <> v_user_id and not v_is_owner and not v_is_admin then
    raise exception 'You do not have permission to refund this booking';
  end if;
  if p_for_event_cancellation and not v_is_owner and not v_is_admin then
    raise exception 'Only the event organizer or an administrator can refund tickets for an event cancellation';
  end if;
  if v_booking.status <> 'confirmed' then raise exception 'Only confirmed bookings can be refunded'; end if;
  if v_event.starts_at <= now() then raise exception 'An event that has already started cannot be refunded here'; end if;
  if v_booking.total_price <= 0 then raise exception 'Free bookings do not require a payment refund'; end if;
  if not v_is_owner and not v_is_admin and v_event.starts_at <= now() + interval '48 hours' then
    raise exception 'Paid bookings can only be cancelled at least 48 hours before the event';
  end if;

  select * into v_payment from public.payment_transactions pt where pt.booking_id = p_booking_id for update;
  if not found then raise exception 'Payment record not found'; end if;
  if v_payment.status not in ('paid', 'refund_pending') or v_payment.payment_intent_id is null then
    raise exception 'This payment is not in a refundable state';
  end if;

  return query select v_booking.id, v_event.id, v_event.title, v_event.starts_at,
    v_payment.connected_account_id, v_payment.payment_intent_id,
    v_payment.amount_subunits, v_payment.currency;
end;
$function$;

drop function if exists public.admin_list_events();
drop function if exists private.admin_list_events();
create function private.admin_list_events()
returns table (
  event_id uuid,
  title text,
  category text,
  organizer_id uuid,
  organizer_name text,
  starts_at timestamptz,
  price numeric,
  currency text,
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
    select 1 from public.profiles p where p.id = v_user_id and p.role = 'admin'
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
    e.currency,
    e.capacity,
    e.status,
    coalesce(sum(case when b.status = 'confirmed' then 1 else 0 end), 0)::bigint,
    coalesce(sum(case
      when b.status = 'confirmed' then b.quantity
      when b.status = 'pending' and b.expires_at > now() then b.quantity
      else 0
    end), 0)::bigint
  from public.events e
  left join public.profiles p on p.id = e.organizer_id
  left join public.bookings b on b.event_id = e.id
  group by e.id, p.full_name
  order by e.created_at desc;
end;
$function$;

create function public.admin_list_events()
returns table (
  event_id uuid,
  title text,
  category text,
  organizer_id uuid,
  organizer_name text,
  starts_at timestamptz,
  price numeric,
  currency text,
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

revoke all on function private.admin_list_events() from public, anon;
grant execute on function private.admin_list_events() to authenticated;
revoke all on function public.admin_list_events() from public, anon;
grant execute on function public.admin_list_events() to authenticated;
;
