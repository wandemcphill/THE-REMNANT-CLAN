-- Fix trc_treasury_search_recipients role labels.
-- Comparing profiles.role to invalid enum literals 'chief_mod' / 'mod'
-- raised 22P02 and broke owner treasury recipient search.

create or replace function public.trc_treasury_search_recipients(
  p_query text,
  p_limit integer default 20
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q text := nullif(trim(p_query), '');
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_perm public.trc_coin_treasury_permissions;
begin
  if auth.uid() is null then
    raise exception 'sign in required';
  end if;

  if not private.is_platform_owner() then
    v_perm := private.trc_coin_active_treasury_perm(auth.uid());
    if v_perm.id is null or not (v_perm.can_transfer or v_perm.can_view_treasury) then
      raise exception 'treasury permission denied';
    end if;
  end if;

  if v_q is null or char_length(v_q) < 2 then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(row_to_json(x)::jsonb)
    from (
      select
        p.id as user_id,
        p.username,
        p.display_name,
        p.role,
        exists (
          select 1 from public.trc_trader_profiles tp
          where tp.user_id = p.id and tp.status = 'approved'
        ) as is_approved_trader,
        case
          when exists (
            select 1 from public.trc_trader_profiles tp
            where tp.user_id = p.id and tp.status = 'approved'
          ) then 'approved_trader'
          when p.role = 'mumcy_imisi' then 'owner'
          when p.role in ('chief_moderator', 'moderator') then p.role::text
          else 'member'
        end as destination_type
      from public.profiles p
      where p.username ilike '%' || v_q || '%'
         or p.display_name ilike '%' || v_q || '%'
      order by
        case when p.username ilike v_q then 0 else 1 end,
        p.username
      limit v_limit
    ) x
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.trc_treasury_search_recipients(text, integer) from public, anon;
grant execute on function public.trc_treasury_search_recipients(text, integer) to authenticated;
