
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

  if exists (
    select 1 from public.profiles p
    where p.id = p_user_id and p.role = 'admin'
  ) then
    raise exception 'Administrator roles must be changed through the owner-controlled Supabase process';
  end if;

  update public.profiles set role = p_role where id = p_user_id;
  if not found then raise exception 'User profile not found'; end if;
end;
$function$;
;
