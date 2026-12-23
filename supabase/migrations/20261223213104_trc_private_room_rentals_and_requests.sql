-- Separate private-room rental ledger and access-request workflow.
-- Rental funds never enter participant stake escrow or the prize pool.

alter table public.trc_whot_rooms
  add column if not exists expires_at timestamptz;

create table if not exists public.trc_game_room_rentals (
  id uuid primary key default gen_random_uuid(),
  game text not null check (game in ('whot', 'scrabble', 'checkers')),
  room_id uuid not null,
  host_user_id uuid not null references public.profiles(id) on delete restrict,
  duration_hours smallint not null check (duration_hours in (24, 48)),
  amount_trc numeric(24,4) not null check (
    (duration_hours = 24 and amount_trc = 200) or
    (duration_hours = 48 and amount_trc = 300)
  ),
  status text not null check (status in ('held', 'settled', 'refunded')),
  hold_transaction_id uuid references public.trc_coin_transactions(id),
  settle_transaction_id uuid references public.trc_coin_transactions(id),
  refund_transaction_id uuid references public.trc_coin_transactions(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  settled_at timestamptz,
  refunded_at timestamptz,
  unique (game, room_id)
);

create index if not exists trc_game_room_rentals_status_expiry_idx
  on public.trc_game_room_rentals(status, expires_at);

create table if not exists public.trc_game_private_room_requests (
  id uuid primary key default gen_random_uuid(),
  game text not null check (game in ('whot', 'scrabble', 'checkers', 'ludo')),
  room_id uuid not null,
  room_name text not null,
  host_user_id uuid not null references public.profiles(id) on delete cascade,
  host_name text not null,
  requester_user_id uuid not null references public.profiles(id) on delete cascade,
  requester_name text not null,
  message varchar(280) not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'declined', 'cancelled', 'expired')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  expires_at timestamptz not null,
  check (host_user_id <> requester_user_id),
  unique (game, room_id, requester_user_id)
);

create index if not exists trc_game_private_room_requests_host_idx
  on public.trc_game_private_room_requests(host_user_id, status, created_at desc);
create index if not exists trc_game_private_room_requests_requester_idx
  on public.trc_game_private_room_requests(requester_user_id, status, created_at desc);
create index if not exists trc_game_private_room_requests_room_idx
  on public.trc_game_private_room_requests(game, room_id, status);

alter table public.trc_game_room_rentals enable row level security;
alter table public.trc_game_private_room_requests enable row level security;
revoke all on public.trc_game_room_rentals from public, anon, authenticated;
revoke all on public.trc_game_private_room_requests from public, anon, authenticated;
grant all on public.trc_game_room_rentals to service_role;
grant all on public.trc_game_private_room_requests to service_role;

-- A dedicated clearing account isolates room-rent holds from all game stakes.
insert into public.trc_coin_accounts
  (code, owner_user_id, account_kind, asset_unit, allow_negative, is_active, metadata)
values
  ('platform:trc_coin:private_room_rent_escrow', null, 'system', 'trc_coin', false, true,
   '{"purpose":"private_room_rent_escrow","never_part_of_prize_pool":true}'::jsonb)
on conflict (code) do update
set is_active = true,
    metadata = excluded.metadata;

create or replace function public.trc_game_room_rent_hold(
  p_game text,
  p_room_id uuid,
  p_host_user_id uuid,
  p_duration_hours integer
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_amount numeric(24,4);
  v_expiry timestamptz;
  v_rental public.trc_game_room_rentals%rowtype;
  v_room_host uuid;
  v_visibility text;
  v_stake numeric;
  v_status text;
  v_kind text;
  v_post jsonb;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  if p_game not in ('whot', 'scrabble', 'checkers') then
    raise exception 'unsupported rental game';
  end if;
  if p_duration_hours not in (24, 48) then
    raise exception 'rental duration must be 24 or 48 hours';
  end if;
  v_amount := case when p_duration_hours = 24 then 200 else 300 end;

  perform pg_advisory_xact_lock(hashtextextended(p_game || ':' || p_room_id::text, 0));

  select * into v_rental
  from public.trc_game_room_rentals
  where game = p_game and room_id = p_room_id
  for update;
  if found then
    if v_rental.host_user_id <> p_host_user_id
       or v_rental.duration_hours <> p_duration_hours
       or v_rental.amount_trc <> v_amount then
      raise exception 'room rental already exists with different terms';
    end if;
    if v_rental.status = 'refunded' then
      raise exception 'room rental was already refunded';
    end if;
    return jsonb_build_object(
      'ok', true, 'amount_trc', v_rental.amount_trc,
      'expires_at', v_rental.expires_at, 'status', v_rental.status,
      'transaction_id', v_rental.hold_transaction_id, 'replayed', true
    );
  end if;

  if p_game = 'whot' then
    select host_user_id, visibility, stake_trc, status, kind
      into v_room_host, v_visibility, v_stake, v_status, v_kind
    from public.trc_whot_rooms where id = p_room_id for update;
    if not found then raise exception 'WHOT room not found'; end if;
    if v_kind <> 'casual' then raise exception 'scheduled WHOT competitions are not rentable private rooms'; end if;
  else
    select host_id, visibility, entry_fee, status
      into v_room_host, v_visibility, v_stake, v_status
    from public.trc_board_rooms
    where id = p_room_id and game = p_game
    for update;
    if not found then raise exception 'board game room not found'; end if;
  end if;
  if v_room_host <> p_host_user_id then raise exception 'only the room host may rent the room'; end if;
  if v_visibility <> 'private' or coalesce(v_stake, 0) <= 0 then
    raise exception 'room rent applies only to private TRC Coin wager rooms';
  end if;
  if v_status not in ('open', 'forming') then
    raise exception 'room must be open before rental can be held';
  end if;

  v_expiry := now() + make_interval(hours => p_duration_hours);
  perform set_config('trc.finance_rpc', '1', true);
  v_post := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', 'private-room-rent:' || p_game || ':' || p_room_id::text || ':hold',
    'idempotency_key', 'private-room-rent:' || p_game || ':' || p_room_id::text || ':hold',
    'reason', 'private_room_rent_hold',
    'source_tag', 'private_room_rent',
    'actor_user_id', p_host_user_id,
    'metadata', jsonb_build_object('game', p_game, 'room_id', p_room_id, 'duration_hours', p_duration_hours, 'amount_trc', v_amount),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'user:' || p_host_user_id::text || ':trc_coin', 'asset_unit', 'trc_coin', 'amount', -v_amount, 'reason', 'private_room_rent_hold'),
      jsonb_build_object('account_code', 'platform:trc_coin:private_room_rent_escrow', 'asset_unit', 'trc_coin', 'amount', v_amount, 'reason', 'private_room_rent_hold')
    )
  ));
  insert into public.trc_game_room_rentals
    (game, room_id, host_user_id, duration_hours, amount_trc, status, hold_transaction_id, expires_at)
  values
    (p_game, p_room_id, p_host_user_id, p_duration_hours, v_amount, 'held',
     (v_post->>'transaction_id')::uuid, v_expiry)
  returning * into v_rental;

  if p_game = 'whot' then
    update public.trc_whot_rooms set expires_at = v_expiry where id = p_room_id;
  else
    update public.trc_board_rooms set expires_at = v_expiry where id = p_room_id and game = p_game;
  end if;

  return jsonb_build_object(
    'ok', true, 'amount_trc', v_rental.amount_trc,
    'expires_at', v_rental.expires_at, 'status', v_rental.status,
    'transaction_id', v_rental.hold_transaction_id, 'replayed', false
  );
end;
$$;

create or replace function public.trc_game_room_rent_settle(
  p_game text,
  p_room_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rental public.trc_game_room_rentals%rowtype;
  v_post jsonb;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'service role required'; end if;
  select * into v_rental
  from public.trc_game_room_rentals
  where game = p_game and room_id = p_room_id
  for update;
  if not found then raise exception 'room rental not found'; end if;
  if v_rental.status = 'settled' then
    return jsonb_build_object('ok', true, 'status', 'settled', 'transaction_id', v_rental.settle_transaction_id, 'replayed', true);
  end if;
  if v_rental.status <> 'held' then raise exception 'only held room rent can be settled'; end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_post := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', 'private-room-rent:' || p_game || ':' || p_room_id::text || ':settle',
    'idempotency_key', 'private-room-rent:' || p_game || ':' || p_room_id::text || ':settle',
    'reason', 'private_room_rent_settlement',
    'source_tag', 'private_room_rent',
    'actor_user_id', v_rental.host_user_id,
    'metadata', jsonb_build_object('game', p_game, 'room_id', p_room_id, 'amount_trc', v_rental.amount_trc),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:private_room_rent_escrow', 'asset_unit', 'trc_coin', 'amount', -v_rental.amount_trc, 'reason', 'private_room_rent_settlement'),
      jsonb_build_object('account_code', 'platform:trc_coin:fee', 'asset_unit', 'trc_coin', 'amount', v_rental.amount_trc, 'reason', 'private_room_rent_settlement')
    )
  ));
  update public.trc_game_room_rentals
  set status = 'settled', settle_transaction_id = (v_post->>'transaction_id')::uuid, settled_at = now()
  where id = v_rental.id;
  return jsonb_build_object('ok', true, 'status', 'settled', 'transaction_id', (v_post->>'transaction_id')::uuid, 'replayed', false);
end;
$$;

create or replace function public.trc_game_room_rent_refund(
  p_game text,
  p_room_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rental public.trc_game_room_rentals%rowtype;
  v_post jsonb;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'service role required'; end if;
  select * into v_rental
  from public.trc_game_room_rentals
  where game = p_game and room_id = p_room_id
  for update;
  if not found then
    return jsonb_build_object('ok', true, 'status', 'not_rented', 'replayed', true);
  end if;
  if v_rental.status = 'refunded' then
    return jsonb_build_object('ok', true, 'status', 'refunded', 'transaction_id', v_rental.refund_transaction_id, 'replayed', true);
  end if;
  if v_rental.status = 'settled' then
    return jsonb_build_object('ok', true, 'status', 'settled', 'replayed', true);
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_post := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', 'private-room-rent:' || p_game || ':' || p_room_id::text || ':refund',
    'idempotency_key', 'private-room-rent:' || p_game || ':' || p_room_id::text || ':refund',
    'reason', 'private_room_rent_refund',
    'source_tag', 'private_room_rent',
    'actor_user_id', v_rental.host_user_id,
    'metadata', jsonb_build_object('game', p_game, 'room_id', p_room_id, 'amount_trc', v_rental.amount_trc),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:private_room_rent_escrow', 'asset_unit', 'trc_coin', 'amount', -v_rental.amount_trc, 'reason', 'private_room_rent_refund'),
      jsonb_build_object('account_code', 'user:' || v_rental.host_user_id::text || ':trc_coin', 'asset_unit', 'trc_coin', 'amount', v_rental.amount_trc, 'reason', 'private_room_rent_refund')
    )
  ));
  update public.trc_game_room_rentals
  set status = 'refunded', refund_transaction_id = (v_post->>'transaction_id')::uuid, refunded_at = now()
  where id = v_rental.id;
  return jsonb_build_object('ok', true, 'status', 'refunded', 'transaction_id', (v_post->>'transaction_id')::uuid, 'replayed', false);
end;
$$;

revoke all on function public.trc_game_room_rent_hold(text, uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.trc_game_room_rent_settle(text, uuid) from public, anon, authenticated;
revoke all on function public.trc_game_room_rent_refund(text, uuid) from public, anon, authenticated;
grant execute on function public.trc_game_room_rent_hold(text, uuid, uuid, integer) to service_role;
grant execute on function public.trc_game_room_rent_settle(text, uuid) to service_role;
grant execute on function public.trc_game_room_rent_refund(text, uuid) to service_role;

-- All wager rooms use the same 10% commission. The admin UI cannot tune it.
update public.trc_board_settings set commission_bps = 1000 where commission_bps <> 1000;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.trc_board_settings'::regclass
      and conname = 'trc_board_settings_fixed_commission_10_percent'
  ) then
    alter table public.trc_board_settings
      add constraint trc_board_settings_fixed_commission_10_percent check (commission_bps = 1000);
  end if;
end;
$$;

-- Ludo does not have participant buy-ins yet; it is free-entry, so remove legacy per-room host charges.
update public.trc_ludo_settings
set room_fee_trc = '{"2":0,"3":0,"4":0}'::jsonb
where room_fee_trc <> '{"2":0,"3":0,"4":0}'::jsonb;
alter table public.trc_ludo_settings
  alter column room_fee_trc set default '{"2":0,"3":0,"4":0}'::jsonb;

