-- Recover the installed giveaway entry and draw functions.
-- A second enter no longer spends raffle tickets or loyalty points.
-- A second draw no longer awards another 100 points.

create unique index if not exists giveaway_entries_giveaway_id_user_id_key
  on public.giveaway_entries (giveaway_id, user_id);

create or replace function public.enter_clan_giveaway(p_giveaway_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_scope text;
  v_status text;
  v_cost integer;
  v_is_sub boolean;
  v_role public.clan_role;
  v_tickets integer;
  v_entry_id uuid;
begin
  if v_uid is null then
    raise exception 'Sign in required to enter giveaway';
  end if;

  select audience_scope, status, ticket_cost
    into v_scope, v_status, v_cost
  from public.giveaways
  where id = p_giveaway_id
  for update;

  if v_status is null then
    raise exception 'Giveaway not found';
  end if;
  if v_status <> 'active' then
    raise exception 'This giveaway is no longer active';
  end if;

  if exists (
    select 1
    from public.giveaway_entries
    where giveaway_id = p_giveaway_id and user_id = v_uid
  ) then
    return jsonb_build_object('entered', true, 'replayed', true);
  end if;

  select is_subscriber, role, raffle_tickets
    into v_is_sub, v_role, v_tickets
  from public.profiles
  where id = v_uid
  for update;

  if v_scope = 'subscribers_only'
     and not coalesce(v_is_sub, false)
     and v_role not in ('mumcy_imisi', 'chief_moderator') then
    raise exception 'This giveaway is exclusively for Mumcy Imisi Subscribers';
  end if;

  if coalesce(v_cost, 0) > 0 and coalesce(v_tickets, 0) < v_cost then
    raise exception 'Not enough Raffle Tickets — complete Missions to earn more';
  end if;

  insert into public.giveaway_entries (giveaway_id, user_id, tickets_spent)
  values (p_giveaway_id, v_uid, greatest(1, coalesce(v_cost, 1)))
  on conflict (giveaway_id, user_id) do nothing
  returning id into v_entry_id;

  if v_entry_id is null then
    return jsonb_build_object('entered', true, 'replayed', true);
  end if;

  if coalesce(v_cost, 0) > 0 then
    update public.profiles
    set raffle_tickets = raffle_tickets - v_cost
    where id = v_uid;
  end if;

  update public.giveaways
  set entries_count = entries_count + 1
  where id = p_giveaway_id;

  update public.profiles
  set loyalty_points = loyalty_points + 10
  where id = v_uid;

  return jsonb_build_object('entered', true, 'replayed', false);
end;
$$;

revoke all on function public.enter_clan_giveaway(uuid) from public, anon;
grant execute on function public.enter_clan_giveaway(uuid) to authenticated, service_role;

create or replace function public.draw_giveaway_winners(p_giveaway_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_winner_count smallint;
  v_type text;
  v_status text;
  v_drawn integer := 0;
  r record;
  v_pin_id uuid;
begin
  if not (select private.is_admin()) then
    raise exception 'Only Mumcy Imisi or Chief Moderators can run the official draw';
  end if;

  select winner_count, giveaway_type, status
    into v_winner_count, v_type, v_status
  from public.giveaways
  where id = p_giveaway_id
  for update;

  if v_status is null then
    raise exception 'Giveaway not found';
  end if;

  if v_status = 'completed' then
    select count(*)::int into v_drawn
    from public.giveaway_entries
    where giveaway_id = p_giveaway_id and is_winner = true;
    return jsonb_build_object('winners_selected', v_drawn, 'replayed', true);
  end if;

  for r in (
    select id, user_id
    from public.giveaway_entries
    where giveaway_id = p_giveaway_id and is_winner = false
    order by random()
    limit coalesce(v_winner_count, 1)
  ) loop
    update public.giveaway_entries set is_winner = true where id = r.id;
    update public.profiles set loyalty_points = loyalty_points + 100 where id = r.user_id;

    if v_type = 'recharge_card' then
      select id into v_pin_id
      from public.recharge_pins
      where giveaway_id = p_giveaway_id and winner_user_id is null
      limit 1
      for update;

      if v_pin_id is not null then
        update public.recharge_pins
        set winner_user_id = r.user_id, revealed_at = now()
        where id = v_pin_id;
      end if;
    end if;

    v_drawn := v_drawn + 1;
  end loop;

  update public.giveaways set status = 'completed' where id = p_giveaway_id;
  return jsonb_build_object('winners_selected', v_drawn, 'replayed', false);
end;
$$;

revoke all on function public.draw_giveaway_winners(uuid) from public, anon;
grant execute on function public.draw_giveaway_winners(uuid) to authenticated, service_role;
