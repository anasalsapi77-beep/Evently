create or replace function private.become_organizer()
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_role text;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select p.role into v_role
  from public.profiles p
  where p.id = v_user_id
  for update;

  if not found then
    raise exception 'User profile not found';
  end if;

  if v_role in ('organizer', 'admin') then
    return;
  end if;

  if v_role <> 'user' then
    raise exception 'This account cannot be upgraded to organizer';
  end if;

  update public.profiles
  set role = 'organizer'
  where id = v_user_id
    and role = 'user';

  if not found then
    raise exception 'Unable to activate organizer access';
  end if;
end;
$function$;

create or replace function public.become_organizer()
returns void
language sql
security invoker
set search_path = ''
as $function$
  select private.become_organizer();
$function$;

grant usage on schema private to authenticated;
revoke all on function private.become_organizer() from public, anon;
grant execute on function private.become_organizer() to authenticated;
revoke all on function public.become_organizer() from public, anon;
grant execute on function public.become_organizer() to authenticated;
