-- This helper returns the full treasury-permission row and is only called
-- by SECURITY DEFINER functions. It must not be available as a direct RPC.
revoke all on function private.trc_coin_active_treasury_perm(uuid)
  from public, anon, authenticated;
grant execute on function private.trc_coin_active_treasury_perm(uuid)
  to service_role;

-- RLS uses this narrow boolean helper. Keep it callable by authenticated roles,
-- but enforce that they can only ask about their own permissions. Service role
-- and the platform owner retain their administrative use cases.
create or replace function private.trc_coin_has_treasury_perm(
  p_user uuid,
  p_flag text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_perm public.trc_coin_treasury_permissions;
begin
  if p_user is null then
    return false;
  end if;

  if auth.role() is distinct from 'service_role'
     and auth.uid() is distinct from p_user
     and not private.is_platform_owner() then
    return false;
  end if;

  if exists (
    select 1 from public.profiles p
    where p.id = p_user and p.role = 'mumcy_imisi'
  ) then
    return true;
  end if;

  if p_flag not in ('can_transfer', 'can_view_treasury', 'can_view_history') then
    return false;
  end if;

  v_perm := private.trc_coin_active_treasury_perm(p_user);
  if v_perm.id is null then
    return false;
  end if;

  return case p_flag
    when 'can_transfer' then v_perm.can_transfer
    when 'can_view_treasury' then v_perm.can_view_treasury
    when 'can_view_history' then v_perm.can_view_history
    else false
  end;
end;
$$;

revoke all on function private.trc_coin_has_treasury_perm(uuid, text)
  from public, anon;
grant execute on function private.trc_coin_has_treasury_perm(uuid, text)
  to authenticated, service_role;
