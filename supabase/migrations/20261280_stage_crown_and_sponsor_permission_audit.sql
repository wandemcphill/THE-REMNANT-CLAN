-- TRC competitions hardening:
-- 1) Live Stage crowning cannot invent entrants or award prizes from client RNG authority.
-- 2) Chief-moderator intermediary raffle sponsorship needs grant/revoke RPCs + audit trail.
-- Numbered 20261280 to avoid collision with open PR #256 (20261279 arena queue release).

-- -----------------------------------------------------------------------------
-- 1. Harden crown_stage_giveaway_winner
-- -----------------------------------------------------------------------------
create or replace function public.crown_stage_giveaway_winner(
  p_giveaway_id uuid,
  p_winner_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
  v_status text;
  v_winner_target smallint;
  v_current_winners integer;
  v_pin_id uuid;
  v_entry_id uuid;
  v_already_winner boolean;
begin
  if not (select private.is_admin()) then
    raise exception 'Only Mumcy Imisi or Chief Moderators can officially record stage winners';
  end if;

  if p_winner_user_id is null then
    raise exception 'winner user id required';
  end if;

  select giveaway_type, winner_count, status
    into v_type, v_winner_target, v_status
  from public.giveaways
  where id = p_giveaway_id
  for update;

  if v_type is null then
    raise exception 'Giveaway not found';
  end if;

  if v_status is distinct from 'active' then
    raise exception 'Giveaway is not active for crowning';
  end if;

  -- Refuse fabricated winners: must already be a real entrant.
  select id, is_winner
    into v_entry_id, v_already_winner
  from public.giveaway_entries
  where giveaway_id = p_giveaway_id
    and user_id = p_winner_user_id
  for update;

  if v_entry_id is null then
    raise exception 'winner must already be an entrant; refusing fabricated stage crowning';
  end if;

  if v_already_winner then
    select count(*) into v_current_winners
    from public.giveaway_entries
    where giveaway_id = p_giveaway_id and is_winner = true;

    insert into public.trc_coin_audit_events(
      event_type, actor_user_id, subject_user_id, entity_type, entity_id, detail
    ) values (
      'stage_giveaway_crown_replayed',
      auth.uid(),
      p_winner_user_id,
      'giveaways',
      p_giveaway_id::text,
      jsonb_build_object(
        'entry_id', v_entry_id,
        'replayed', true,
        'total_winners_now', v_current_winners
      )
    );

    return jsonb_build_object(
      'recorded', true,
      'replayed', true,
      'total_winners_now', v_current_winners,
      'pin_assigned', false
    );
  end if;

  perform set_config('trc.trusted_rpc', '1', true);

  update public.giveaway_entries
  set is_winner = true
  where id = v_entry_id;

  update public.profiles
  set loyalty_points = loyalty_points + 100
  where id = p_winner_user_id;

  if v_type = 'recharge_card' then
    select id into v_pin_id
    from public.recharge_pins
    where giveaway_id = p_giveaway_id and winner_user_id is null
    order by created_at asc nulls last, id asc
    limit 1
    for update;

    if v_pin_id is not null then
      update public.recharge_pins
      set winner_user_id = p_winner_user_id, revealed_at = now()
      where id = v_pin_id;
    end if;
  end if;

  select count(*) into v_current_winners
  from public.giveaway_entries
  where giveaway_id = p_giveaway_id and is_winner = true;

  if v_current_winners >= coalesce(v_winner_target, 1) then
    update public.giveaways set status = 'completed' where id = p_giveaway_id;
  end if;

  insert into public.trc_coin_audit_events(
    event_type, actor_user_id, subject_user_id, entity_type, entity_id, detail
  ) values (
    'stage_giveaway_crowned',
    auth.uid(),
    p_winner_user_id,
    'giveaways',
    p_giveaway_id::text,
    jsonb_build_object(
      'entry_id', v_entry_id,
      'giveaway_type', v_type,
      'pin_assigned', v_pin_id is not null,
      'total_winners_now', v_current_winners,
      'note', 'Host-declared crown of an existing entrant; Live Stage client RNG is not authoritative'
    )
  );

  return jsonb_build_object(
    'recorded', true,
    'replayed', false,
    'total_winners_now', v_current_winners,
    'pin_assigned', v_pin_id is not null
  );
end;
$$;

revoke execute on function public.crown_stage_giveaway_winner(uuid, uuid) from public, anon;
grant execute on function public.crown_stage_giveaway_winner(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Grant / revoke intermediary raffle sponsorship permissions with audit
-- -----------------------------------------------------------------------------
create or replace function public.trc_raffle_grant_sponsor_permission(
  p_actor_user_id uuid,
  p_permission text,
  p_scope text default 'global',
  p_raffle_draw_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_role text;
begin
  if not private.is_platform_owner() then
    raise exception 'only the platform owner can grant raffle sponsorship permissions';
  end if;

  if p_actor_user_id is null then
    raise exception 'actor_user_id required';
  end if;

  if p_permission not in ('sponsor_own', 'post_for_sponsor', 'grant_chief_mod_intermediary') then
    raise exception 'unsupported sponsorship permission';
  end if;

  if p_scope not in ('global', 'draw') then
    raise exception 'scope must be global or draw';
  end if;

  if p_scope = 'draw' and p_raffle_draw_id is null then
    raise exception 'draw-scoped grants require raffle_draw_id';
  end if;

  if p_scope = 'global' and p_raffle_draw_id is not null then
    raise exception 'global grants must not include raffle_draw_id';
  end if;

  select role::text into v_role from public.profiles where id = p_actor_user_id;
  if v_role is null then
    raise exception 'actor profile not found';
  end if;

  if p_permission = 'post_for_sponsor' and v_role = 'moderator' then
    raise exception 'ordinary moderators cannot receive intermediary sponsorship permission';
  end if;

  -- Revive an existing matching grant when present; otherwise insert.
  select id into v_id
  from public.trc_raffle_sponsor_permissions
  where actor_user_id = p_actor_user_id
    and permission = p_permission
    and scope = p_scope
    and raffle_draw_id is not distinct from p_raffle_draw_id
    and revoked_at is null
  limit 1;

  if v_id is not null then
    update public.trc_raffle_sponsor_permissions
    set granted_by = auth.uid()
    where id = v_id;
  else
    insert into public.trc_raffle_sponsor_permissions (
      actor_user_id, permission, raffle_draw_id, scope, granted_by, revoked_at
    ) values (
      p_actor_user_id, p_permission, p_raffle_draw_id, p_scope, auth.uid(), null
    )
    returning id into v_id;
  end if;

  insert into public.trc_coin_audit_events(
    event_type, actor_user_id, subject_user_id, entity_type, entity_id, detail
  ) values (
    'raffle_sponsor_permission_granted',
    auth.uid(),
    p_actor_user_id,
    'trc_raffle_sponsor_permissions',
    v_id::text,
    jsonb_build_object(
      'permission', p_permission,
      'scope', p_scope,
      'raffle_draw_id', p_raffle_draw_id,
      'actor_role', v_role
    )
  );

  return v_id;
end;
$$;

create or replace function public.trc_raffle_revoke_sponsor_permission(p_permission_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_permission text;
  v_scope text;
  v_draw uuid;
begin
  if not private.is_platform_owner() then
    raise exception 'only the platform owner can revoke raffle sponsorship permissions';
  end if;

  if p_permission_id is null then
    raise exception 'permission id required';
  end if;

  update public.trc_raffle_sponsor_permissions
  set revoked_at = now()
  where id = p_permission_id
    and revoked_at is null
  returning actor_user_id, permission, scope, raffle_draw_id
  into v_actor, v_permission, v_scope, v_draw;

  if v_actor is null then
    raise exception 'active sponsorship permission not found';
  end if;

  insert into public.trc_coin_audit_events(
    event_type, actor_user_id, subject_user_id, entity_type, entity_id, detail
  ) values (
    'raffle_sponsor_permission_revoked',
    auth.uid(),
    v_actor,
    'trc_raffle_sponsor_permissions',
    p_permission_id::text,
    jsonb_build_object(
      'permission', v_permission,
      'scope', v_scope,
      'raffle_draw_id', v_draw
    )
  );
end;
$$;

revoke all on function public.trc_raffle_grant_sponsor_permission(uuid, text, text, uuid) from public, anon;
grant execute on function public.trc_raffle_grant_sponsor_permission(uuid, text, text, uuid) to authenticated, service_role;

revoke all on function public.trc_raffle_revoke_sponsor_permission(uuid) from public, anon;
grant execute on function public.trc_raffle_revoke_sponsor_permission(uuid) to authenticated, service_role;

-- Read path for owner desk + self-awareness of own intermediary grants.
grant select on public.trc_raffle_sponsor_permissions to authenticated;

drop policy if exists trc_raffle_sponsor_permissions_select on public.trc_raffle_sponsor_permissions;
create policy trc_raffle_sponsor_permissions_select
  on public.trc_raffle_sponsor_permissions
  for select to authenticated
  using (
    private.is_platform_owner()
    or actor_user_id = auth.uid()
  );
