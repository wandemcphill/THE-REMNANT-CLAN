-- =============================================================================
-- 20261429: TRC AJO PHASE 2 — SLOT-AWARE RPC CUTOVER, KYC LOCK GATE & PAYOUT SWEEP
--
-- Forward-only, additive migration built on 20261428_trc_ajo_slot_entitlements_foundation.sql.
-- Preserves all historical records and legacy RPCs (trc_ajo_join_reserve_seat,
-- trc_ajo_cancel_reservation, trc_ajo_collect_obligation, trc_ajo_release_payout,
-- trc_ajo_execute_swap, trc_ajo_execute_multiway_swap, trc_ajo_accept_flex,
-- trc_ajo_accept_deferral, trc_ajo_execute_rescue_transfer) for legacy cycles.
-- =============================================================================

-- 1. Drop account-level uniqueness constraints that block multi-slot ownership,
--    and replace with slot-scoped uniqueness while preserving historical rows.
alter table public.ajo_room_members
  drop constraint if exists ajo_room_members_cycle_id_user_id_key;

drop index if exists public.uq_ajo_member_cycle_turn;

drop index if exists public.uq_ajo_active_reservation;
create unique index if not exists uq_ajo_active_slot_reservation
  on public.ajo_seat_reservations (cycle_id, slot_id)
  where status in ('PENDING_HOLD', 'FUNDED_HOLD', 'CONFIRMED_IN_CYCLE')
    and slot_id is not null;

alter table public.ajo_contribution_obligations
  drop constraint if exists ajo_contribution_obligations_cycle_id_round_number_user_id_key;
create unique index if not exists uq_ajo_obligation_cycle_round_slot
  on public.ajo_contribution_obligations (cycle_id, round_number, slot_id)
  where slot_id is not null;

alter table public.ajo_payout_rotations
  drop constraint if exists ajo_payout_rotations_cycle_id_user_id_key;

-- Allow same-owner multi-slot swaps and sharing offers (distinct slot_ids required).
do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.ajo_turn_swap_offers'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%proposer_user_id <> target_user_id%'
  loop
    execute format('alter table public.ajo_turn_swap_offers drop constraint %I', v_con);
  end loop;

  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.ajo_payout_share_offers'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%proposer_user_id <> partner_user_id%'
  loop
    execute format('alter table public.ajo_payout_share_offers drop constraint %I', v_con);
  end loop;
end;
$$;

alter table public.ajo_turn_swap_offers
  add column if not exists agreed_slot_ids uuid[] not null default '{}'::uuid[];

alter table public.ajo_turn_swap_offers
  drop constraint if exists ajo_turn_swap_distinct_slot_or_user_chk;
alter table public.ajo_turn_swap_offers
  add constraint ajo_turn_swap_distinct_slot_or_user_chk
  check (
    (proposer_slot_id is not null and target_slot_id is not null and proposer_slot_id <> target_slot_id)
    or (proposer_slot_id is null and target_slot_id is null and proposer_user_id <> target_user_id)
  );

alter table public.ajo_payout_share_offers
  drop constraint if exists ajo_payout_share_distinct_slot_or_user_chk;
alter table public.ajo_payout_share_offers
  add constraint ajo_payout_share_distinct_slot_or_user_chk
  check (
    (proposer_slot_id is not null and partner_slot_id is not null and proposer_slot_id <> partner_slot_id)
    or (proposer_slot_id is null and partner_slot_id is null and proposer_user_id <> partner_user_id)
  );

alter table public.ajo_multiway_swaps
  add column if not exists required_slot_ids uuid[] not null default '{}'::uuid[],
  add column if not exists accepted_slot_ids uuid[] not null default '{}'::uuid[];

-- Add share_allocations and late-recovery audit metadata to payout entitlements & batches.
alter table public.ajo_payout_entitlements
  add column if not exists share_allocations jsonb not null default '[]'::jsonb,
  add column if not exists late_recovery boolean not null default false,
  add column if not exists late_recovery_reason text;

alter table public.ajo_payout_release_batches
  add column if not exists missed_window_at timestamptz,
  add column if not exists late_recovery boolean not null default false;

-- Separate contribution collection and payout release metrics on worker runs.
alter table public.trc_ajo_worker_runs
  add column if not exists sweep_kind text not null default 'COLLECTION'
    check (sweep_kind in ('COLLECTION', 'PAYOUT_RELEASE')),
  add column if not exists batches_claimed integer not null default 0,
  add column if not exists entitlements_released integer not null default 0,
  add column if not exists missed_windows_detected integer not null default 0;

-- 2. Shared Connections-first KYC verification authority check -----------------
-- Mirrors TrcIdentityVerificationAdapter.getVerificationStatus:
--   1) Newest row in connections_verification_records (by created_at DESC) wins.
--      A newer rejected/failed/expired/pending record revokes older profile/ajo flags.
--   2) Fallback to profiles.is_verified ONLY when no Connections record exists.
--   3) Fallback to ajo_verification_references ONLY when no Connections record exists.
create or replace function private.ajo_is_account_verified(
  p_user_id uuid,
  p_now timestamptz default now()
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $kyc$
declare
  v_conn record;
  v_profile_verified boolean := false;
  v_ajo record;
begin
  if p_user_id is null then
    return false;
  end if;

  select status, expires_at
  into v_conn
  from public.connections_verification_records
  where user_id = p_user_id
  order by created_at desc, id desc
  limit 1;

  if found then
    return v_conn.status = 'verified'
      and (v_conn.expires_at is null or v_conn.expires_at > p_now);
  end if;

  select coalesce(is_verified, false)
  into v_profile_verified
  from public.profiles
  where id = p_user_id;

  if v_profile_verified then
    return true;
  end if;

  select status, expires_at
  into v_ajo
  from public.ajo_verification_references
  where user_id = p_user_id;

  if found then
    return v_ajo.status = 'VERIFIED'
      and (v_ajo.expires_at is null or v_ajo.expires_at > p_now);
  end if;

  return false;
end;
$kyc$;
revoke all on function private.ajo_is_account_verified(uuid, timestamptz) from public, anon, authenticated;
grant execute on function private.ajo_is_account_verified(uuid, timestamptz) to service_role;

-- 3. Slot-aware cycle lock with KYC gate, immutable slot rotation & Lagos dates
create or replace function private.ajo_lock_cycle_slot_internal(
  p_cycle_id uuid,
  p_client_entropy text default '',
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $lock$
declare
  v_cycle public.ajo_cycles%rowtype;
  v_room public.ajo_rooms%rowtype;
  v_secret text;
  v_slot_ids uuid[];
  v_ordered_slots uuid[];
  v_ordered_users uuid[] := '{}'::uuid[];
  v_distinct_owners uuid[];
  v_unverified_owners uuid[];
  v_owner uuid;
  v_combined_seed text;
  v_final_commit text;
  v_idx integer;
  v_round integer;
  v_slot_id uuid;
  v_uid uuid;
  v_due timestamptz;
  v_due_local_date date;
  v_grace timestamptz;
  v_gross numeric(24, 4);
  v_fee numeric(24, 4);
  v_net numeric(24, 4);
  v_slot_count integer;
  v_payout_anchor timestamptz;
begin
  select * into v_cycle from public.ajo_cycles where id = p_cycle_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'CYCLE_NOT_FOUND');
  end if;
  if v_cycle.status <> 'RECRUITING' or v_cycle.allocation_commitment_hash is not null then
    return jsonb_build_object('ok', false, 'code', 'CYCLE_ALREADY_LOCKED');
  end if;

  select * into v_room from public.ajo_rooms where id = v_cycle.room_id for update;

  select array_agg(m.id order by m.id::text asc)
  into v_slot_ids
  from public.ajo_room_members m
  where m.cycle_id = p_cycle_id and m.status = 'RESERVED';

  v_slot_count := coalesce(array_length(v_slot_ids, 1), 0);
  if v_slot_count <> v_cycle.target_member_count then
    return jsonb_build_object('ok', false, 'code', 'CYCLE_NOT_FULL', 'count', v_slot_count);
  end if;

  -- Verify every distinct slot owner before revealing the seed or activating the cycle.
  select array_agg(distinct m.user_id order by m.user_id)
  into v_distinct_owners
  from public.ajo_room_members m
  where m.cycle_id = p_cycle_id and m.status = 'RESERVED';

  select array_agg(u order by u)
  into v_unverified_owners
  from unnest(v_distinct_owners) as u
  where not private.ajo_is_account_verified(u, p_now);

  if coalesce(array_length(v_unverified_owners, 1), 0) > 0 then
    return jsonb_build_object(
      'ok', false,
      'locked', false,
      'code', 'UNVERIFIED_SLOT_OWNER',
      'unverified_user_ids', to_jsonb(v_unverified_owners)
    );
  end if;

  select secret_hex into v_secret
  from public.ajo_cycle_precommit_secrets
  where cycle_id = p_cycle_id
  for update;

  if v_secret is null then
    raise exception 'missing precommitment secret for cycle %', p_cycle_id;
  end if;

  v_combined_seed := encode(
    extensions.digest(
      v_secret || '|' || coalesce(p_client_entropy, '') || '|' || array_to_string(v_slot_ids, ',') || '|' || p_cycle_id::text,
      'sha256'
    ),
    'hex'
  );
  v_ordered_slots := private.ajo_unbiased_shuffle(v_slot_ids, v_combined_seed);
  v_final_commit := encode(
    extensions.digest(
      coalesce(v_cycle.precommitment_hash, '') || '|' || v_combined_seed || '|' || array_to_string(v_ordered_slots, ','),
      'sha256'
    ),
    'hex'
  );

  update public.ajo_cycles
  set status = 'ACTIVE',
      locked_at = p_now,
      started_at = p_now,
      current_round = 1,
      allocation_commitment_hash = v_final_commit,
      allocation_entropy_seed = v_secret,
      allocation_client_entropy = coalesce(p_client_entropy, ''),
      allocation_algorithm = 'trc-ajo-slot-fy-sha256-v3',
      allocation_revealed_at = p_now
  where id = p_cycle_id
    and allocation_commitment_hash is null;

  update public.ajo_rooms
  set status = 'LOCKED_ACTIVE',
      updated_at = p_now
  where id = v_cycle.room_id;

  update public.ajo_seat_reservations
  set status = 'CONFIRMED_IN_CYCLE',
      updated_at = p_now
  where cycle_id = p_cycle_id
    and status = 'FUNDED_HOLD';

  -- Payout release is only permitted from 00:00 through 02:59 Africa/Lagos.
  -- If the cycle locks after today's window, shift the entire payout sequence
  -- to the next scheduled Lagos calendar date. Contribution obligations remain
  -- anchored to the actual lock date (round one is already covered by the seat hold).
  v_payout_anchor := p_now;
  if (p_now at time zone 'Africa/Lagos')::time >= time '03:00' then
    v_payout_anchor := private.ajo_lagos_calendar_due_at(
      p_now, v_cycle.frequency, v_cycle.custom_interval_days, 1
    );
  end if;

  v_gross := round(v_cycle.contribution_amount_trc * v_cycle.target_member_count, 4);
  v_fee := round(v_gross * 0.0300, 4);
  v_net := v_gross - v_fee;

  for v_idx in 1..array_length(v_ordered_slots, 1) loop
    v_slot_id := v_ordered_slots[v_idx];

    select user_id into v_uid
    from public.ajo_room_members
    where id = v_slot_id and cycle_id = p_cycle_id;

    v_ordered_users := array_append(v_ordered_users, v_uid);

    update public.ajo_room_members
    set status = 'ACTIVE',
        assigned_turn = v_idx,
        confirmed_at = p_now
    where id = v_slot_id and cycle_id = p_cycle_id;

    -- Original rotation proof: immutable per-slot turn assignment.
    insert into public.ajo_payout_rotations (cycle_id, turn_number, user_id, slot_id, committed_at)
    values (p_cycle_id, v_idx, v_uid, v_slot_id, p_now);

    -- Africa/Lagos midnight due instant (anchored on original lock date for monthly).
    v_due := private.ajo_lagos_calendar_due_at(v_payout_anchor, v_cycle.frequency, v_cycle.custom_interval_days, v_idx - 1);
    v_due_local_date := (v_due at time zone 'Africa/Lagos')::date;

    insert into public.ajo_payout_entitlements (
      room_id, cycle_id, cycle_number, slot_id,
      original_turn, effective_turn,
      original_owner_user_id, recipient_user_id,
      due_local_date, due_at, timezone,
      gross_amount_trc, fee_rate, fee_amount_trc, net_amount_trc,
      status, idempotency_key, share_allocations, created_at, updated_at
    ) values (
      v_cycle.room_id, p_cycle_id, v_cycle.cycle_number, v_slot_id,
      v_idx, v_idx,
      v_uid, v_uid,
      v_due_local_date, v_due, 'Africa/Lagos',
      v_gross, 0.030000, v_fee, v_net,
      case when v_idx = 1 then 'READY' else 'SCHEDULED' end,
      'ajo:entitlement:' || p_cycle_id::text || ':slot:' || v_slot_id::text,
      jsonb_build_array(jsonb_build_object('recipientUserId', v_uid, 'amountTrc', v_net, 'reason', 'PRIMARY_TURN')),
      p_now, p_now
    );

    -- Keep round-level schedule summary for compatibility & round pool visibility.
    insert into public.ajo_payout_schedules (
      room_id, cycle_id, cycle_number, round_number, recipient_user_id,
      due_at, gross_pool_trc, fee_trc, net_pool_trc, status, allocations
    ) values (
      v_cycle.room_id, p_cycle_id, v_cycle.cycle_number, v_idx, v_uid,
      v_due, v_gross, v_fee, v_net,
      case when v_idx = 1 then 'READY' else 'SCHEDULED' end,
      jsonb_build_array(jsonb_build_object('recipientUserId', v_uid, 'slotId', v_slot_id, 'amountTrc', v_net, 'reason', 'PRIMARY_TURN'))
    );

    -- Create slot-specific contribution obligations for rounds 1..N. Round 1 is covered by the seat hold.
    for v_round in 1..v_cycle.target_member_count loop
      v_due := private.ajo_lagos_calendar_due_at(p_now, v_cycle.frequency, v_cycle.custom_interval_days, v_round - 1);
      v_grace := v_due + make_interval(hours => v_room.grace_period_hours);

      insert into public.ajo_contribution_obligations (
        room_id, cycle_id, cycle_number, round_number, user_id, slot_id, amount_trc,
        due_at, grace_ends_at, status, attempt_count, idempotency_key, paid_at
      ) values (
        v_cycle.room_id, p_cycle_id, v_cycle.cycle_number, v_round, v_uid, v_slot_id, v_cycle.contribution_amount_trc,
        v_due, v_grace,
        case when v_round = 1 then 'PAID' else 'SCHEDULED' end,
        case when v_round = 1 then 1 else 0 end,
        'ajo:ob:' || p_cycle_id::text || ':r' || v_round::text || ':slot:' || v_slot_id::text,
        case when v_round = 1 then p_now else null end
      );
    end loop;

    -- Count per-slot contribution paid, but NOT active_rooms_count per slot.
    insert into public.ajo_trust_metrics (user_id, active_rooms_count, total_contributions_paid, updated_at)
    values (v_uid, 0, 1, p_now)
    on conflict (user_id) do update
      set total_contributions_paid = public.ajo_trust_metrics.total_contributions_paid + 1,
          updated_at = p_now;
  end loop;

  -- Increment active_rooms_count ONCE per distinct account in this cycle.
  foreach v_owner in array v_distinct_owners loop
    insert into public.ajo_trust_metrics (user_id, active_rooms_count, total_contributions_paid, updated_at)
    values (v_owner, 1, 0, p_now)
    on conflict (user_id) do update
      set active_rooms_count = public.ajo_trust_metrics.active_rooms_count + 1,
          updated_at = p_now;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'locked', true,
    'cycle_id', p_cycle_id,
    'allocation_commitment_hash', v_final_commit,
    'ordered_slot_ids', to_jsonb(v_ordered_slots),
    'ordered_user_ids', to_jsonb(v_ordered_users),
    'gross_pool_trc', v_gross,
    'fee_trc', v_fee,
    'net_pool_trc', v_net
  );
end;
$lock$;
revoke all on function private.ajo_lock_cycle_slot_internal(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function private.ajo_lock_cycle_slot_internal(uuid, text, timestamptz) to service_role;

-- 4. Slot-aware reservation RPC ------------------------------------------------
-- Caller supplies a unique per-slot p_idempotency_key.
-- Exact retry returns the original { reservation_id, slot_id }; a new key creates a new slot.
create or replace function public.trc_ajo_join_reserve_slot(
  p_room_id uuid,
  p_user_id uuid,
  p_auto_collect boolean,
  p_idempotency_key text,
  p_client_entropy text default '',
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $join$
declare
  v_settings public.trc_ajo_settings%rowtype;
  v_room public.ajo_rooms%rowtype;
  v_cycle public.ajo_cycles%rowtype;
  v_existing public.ajo_seat_reservations%rowtype;
  v_active_seats integer;
  v_res_id uuid := gen_random_uuid();
  v_slot_id uuid := gen_random_uuid();
  v_txn jsonb;
  v_txn_id uuid;
  v_txn_ref text;
  v_lock_res jsonb;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'service role required';
  end if;

  if p_idempotency_key is null or char_length(btrim(p_idempotency_key)) < 8 then
    raise exception 'idempotency_key required';
  end if;

  -- Idempotent replay check first: exact retry returns original reservation & slot.
  select * into v_existing
  from public.ajo_seat_reservations
  where idempotency_key = p_idempotency_key;

  if found then
    if v_existing.user_id is distinct from p_user_id or v_existing.room_id is distinct from p_room_id then
      return jsonb_build_object('ok', false, 'code', 'IDEMPOTENCY_KEY_CONFLICT');
    end if;
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'reservation_id', v_existing.id,
      'slot_id', v_existing.slot_id,
      'cycle_id', v_existing.cycle_id,
      'status', v_existing.status,
      'ledger_txn_id', v_existing.hold_ledger_txn_id
    );
  end if;

  select * into v_settings from public.trc_ajo_settings where id = 1;
  if not found or not v_settings.enabled or not v_settings.live_financials_enabled then
    return jsonb_build_object('ok', false, 'code', 'AJO_REAL_VALUE_DISABLED');
  end if;

  select * into v_room from public.ajo_rooms where id = p_room_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
  end if;

  select * into v_cycle
  from public.ajo_cycles
  where room_id = p_room_id and cycle_number = v_room.current_cycle_number
  for update;

  if not found or v_cycle.status <> 'RECRUITING' then
    return jsonb_build_object('ok', false, 'code', 'CYCLE_NOT_RECRUITING');
  end if;

  if exists (select 1 from public.ajo_restrictions where user_id = p_user_id and level = 'RED' and status = 'ACTIVE') then
    return jsonb_build_object('ok', false, 'code', 'RED_RESTRICTION_ACTIVE');
  end if;

  if not private.ajo_is_account_verified(p_user_id, p_now) then
    return jsonb_build_object('ok', false, 'code', 'VERIFICATION_REQUIRED');
  end if;

  select count(*) into v_active_seats
  from public.ajo_room_members
  where cycle_id = v_cycle.id and status in ('RESERVED', 'ACTIVE');

  if v_active_seats >= v_cycle.target_member_count then
    return jsonb_build_object('ok', false, 'code', 'ROOM_FULL');
  end if;

  v_txn_ref := 'AJO-HOLD-' || replace(v_res_id::text, '-', '');

  insert into public.trc_ajo_ledger_refs (
    room_id, cycle_id, user_id, kind, request_id, idempotency_key, amount_trc, status, ledger_reference
  ) values (
    p_room_id, v_cycle.id, p_user_id, 'reservation', p_idempotency_key,
    'ajo:hold:' || p_idempotency_key, v_cycle.contribution_amount_trc, 'pending', v_txn_ref
  );

  v_txn := public.trc_ajo_post(jsonb_build_object(
    'reference', v_txn_ref,
    'idempotency_key', 'ajo:hold:' || p_idempotency_key,
    'actor_user_id', p_user_id,
    'reason', 'ajo_seat_reservation',
    'source_tag', 'ajo_reservation',
    'metadata', jsonb_build_object(
      'room_id', p_room_id,
      'cycle_id', v_cycle.id,
      'cycle_number', v_cycle.cycle_number,
      'slot_id', v_slot_id
    ),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'user:' || p_user_id::text || ':trc_coin', 'amount', -v_cycle.contribution_amount_trc, 'reason', 'ajo_seat_reservation'),
      jsonb_build_object('account_code', 'platform:trc_coin:ajo_escrow', 'amount', v_cycle.contribution_amount_trc, 'reason', 'ajo_seat_reservation')
    )
  ));

  v_txn_id := (v_txn->>'transaction_id')::uuid;

  update public.trc_ajo_ledger_refs
  set status = 'posted', ledger_txn_id = v_txn_id, updated_at = p_now
  where idempotency_key = 'ajo:hold:' || p_idempotency_key;

  insert into public.ajo_room_members (
    id, room_id, cycle_id, cycle_number, user_id, status, auto_collect_consent, returning_member, joined_at
  ) values (
    v_slot_id, p_room_id, v_cycle.id, v_cycle.cycle_number, p_user_id, 'RESERVED', p_auto_collect,
    exists (
      select 1 from public.ajo_renewals r
      where r.room_id = p_room_id and r.to_cycle_number = v_cycle.cycle_number and p_user_id = any(r.returning_user_ids)
    ),
    p_now
  );

  insert into public.ajo_seat_reservations (
    id, room_id, cycle_id, user_id, slot_id, amount_trc, status, idempotency_key,
    hold_ledger_ref, hold_ledger_txn_id, created_at, updated_at
  ) values (
    v_res_id, p_room_id, v_cycle.id, p_user_id, v_slot_id, v_cycle.contribution_amount_trc, 'FUNDED_HOLD',
    p_idempotency_key, v_txn_ref, v_txn_id, p_now, p_now
  );

  insert into public.ajo_ledger_entries (
    transaction_ref, trc_ledger_txn_id, account_code, account_scope, direction, amount_trc,
    description, room_id, cycle_number, round_number, user_id
  ) values
    (v_txn_ref, v_txn_id, 'user:' || p_user_id::text || ':trc_coin', 'USER', 'DEBIT', v_cycle.contribution_amount_trc, 'Slot reservation hold (' || left(v_slot_id::text, 8) || ')', p_room_id, v_cycle.cycle_number, 1, p_user_id),
    (v_txn_ref, v_txn_id, 'platform:trc_coin:ajo_escrow', 'ROOM_ESCROW', 'CREDIT', v_cycle.contribution_amount_trc, 'Slot reservation hold in Ajo escrow (' || left(v_slot_id::text, 8) || ')', p_room_id, v_cycle.cycle_number, 1, p_user_id);

  if (v_active_seats + 1) = v_cycle.target_member_count then
    v_lock_res := private.ajo_lock_cycle_slot_internal(v_cycle.id, p_client_entropy, p_now);
  else
    v_lock_res := jsonb_build_object('locked', false);
  end if;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'reservation_id', v_res_id,
    'slot_id', v_slot_id,
    'cycle_id', v_cycle.id,
    'ledger_txn_id', v_txn_id,
    'ledger_ref', v_txn_ref,
    'seats_filled', v_active_seats + 1,
    'target_member_count', v_cycle.target_member_count,
    'lock_result', v_lock_res
  );
end;
$join$;
revoke all on function public.trc_ajo_join_reserve_slot(uuid, uuid, boolean, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_join_reserve_slot(uuid, uuid, boolean, text, text, timestamptz) to service_role;

-- 5. Explicit cycle lock retry RPC (useful when an unverified owner completes KYC)
create or replace function public.trc_ajo_lock_cycle_slot(
  p_cycle_id uuid,
  p_client_entropy text default '',
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $lock_pub$
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'service role required';
  end if;
  return private.ajo_lock_cycle_slot_internal(p_cycle_id, p_client_entropy, p_now);
end;
$lock_pub$;
revoke all on function public.trc_ajo_lock_cycle_slot(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_lock_cycle_slot(uuid, text, timestamptz) to service_role;

-- 6. Exact-slot reservation cancellation RPC -------------------------------------
create or replace function public.trc_ajo_cancel_slot_reservation(
  p_room_id uuid,
  p_user_id uuid,
  p_reservation_id uuid default null,
  p_slot_id uuid default null,
  p_idempotency_key text default null,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $cancel$
declare
  v_room public.ajo_rooms%rowtype;
  v_cycle public.ajo_cycles%rowtype;
  v_res public.ajo_seat_reservations%rowtype;
  v_idem text;
  v_txn jsonb;
  v_txn_id uuid;
  v_txn_ref text;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'service role required';
  end if;

  if p_reservation_id is null and p_slot_id is null then
    return jsonb_build_object('ok', false, 'code', 'SLOT_OR_RESERVATION_ID_REQUIRED');
  end if;

  select * into v_room from public.ajo_rooms where id = p_room_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
  end if;

  select * into v_cycle from public.ajo_cycles
  where room_id = p_room_id and cycle_number = v_room.current_cycle_number
  for update;

  if not found or v_cycle.status <> 'RECRUITING' then
    return jsonb_build_object('ok', false, 'code', 'CANNOT_CANCEL_AFTER_LOCK');
  end if;

  select * into v_res
  from public.ajo_seat_reservations
  where cycle_id = v_cycle.id
    and user_id = p_user_id
    and (p_reservation_id is null or id = p_reservation_id)
    and (p_slot_id is null or slot_id = p_slot_id)
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'RESERVATION_NOT_FOUND');
  end if;

  if v_res.status = 'RELEASED' then
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'reservation_id', v_res.id,
      'slot_id', v_res.slot_id,
      'released_trc', v_res.amount_trc,
      'ledger_txn_id', v_res.release_ledger_txn_id
    );
  end if;

  if v_res.status not in ('PENDING_HOLD', 'FUNDED_HOLD') then
    return jsonb_build_object('ok', false, 'code', 'RESERVATION_NOT_CANCELLABLE');
  end if;

  v_idem := coalesce(nullif(btrim(p_idempotency_key), ''), 'cancel-' || v_res.id::text);
  v_txn_ref := 'AJO-REL-' || replace(v_res.id::text, '-', '');

  insert into public.trc_ajo_ledger_refs (
    room_id, cycle_id, user_id, kind, request_id, idempotency_key, amount_trc, status, ledger_reference
  ) values (
    p_room_id, v_cycle.id, p_user_id, 'release', v_idem,
    'ajo:release:res:' || v_res.id::text, v_res.amount_trc, 'pending', v_txn_ref
  ) on conflict (idempotency_key) do nothing;

  v_txn := public.trc_ajo_post(jsonb_build_object(
    'reference', v_txn_ref,
    'idempotency_key', 'ajo:release:res:' || v_res.id::text,
    'actor_user_id', p_user_id,
    'reason', 'ajo_seat_release',
    'source_tag', 'ajo_release',
    'metadata', jsonb_build_object('room_id', p_room_id, 'cycle_id', v_cycle.id, 'reservation_id', v_res.id, 'slot_id', v_res.slot_id),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:ajo_escrow', 'amount', -v_res.amount_trc, 'reason', 'ajo_seat_release'),
      jsonb_build_object('account_code', 'user:' || p_user_id::text || ':trc_coin', 'amount', v_res.amount_trc, 'reason', 'ajo_seat_release')
    )
  ));

  v_txn_id := (v_txn->>'transaction_id')::uuid;

  update public.trc_ajo_ledger_refs
  set status = 'posted', ledger_txn_id = v_txn_id, updated_at = p_now
  where idempotency_key = 'ajo:release:res:' || v_res.id::text;

  -- Preserve reservation row; detach slot FK before deleting the unconfirmed slot row.
  update public.ajo_seat_reservations
  set status = 'RELEASED',
      slot_id = null,
      release_ledger_ref = v_txn_ref,
      release_ledger_txn_id = v_txn_id,
      updated_at = p_now
  where id = v_res.id;

  if v_res.slot_id is not null then
    delete from public.ajo_room_members
    where id = v_res.slot_id and cycle_id = v_cycle.id and user_id = p_user_id and status = 'RESERVED';
  end if;

  insert into public.ajo_ledger_entries (
    transaction_ref, trc_ledger_txn_id, account_code, account_scope, direction, amount_trc,
    description, room_id, cycle_number, round_number, user_id
  ) values
    (v_txn_ref, v_txn_id, 'platform:trc_coin:ajo_escrow', 'ROOM_ESCROW', 'DEBIT', v_res.amount_trc, 'Pre-lock slot reservation release', p_room_id, v_cycle.cycle_number, 1, p_user_id),
    (v_txn_ref, v_txn_id, 'user:' || p_user_id::text || ':trc_coin', 'USER', 'CREDIT', v_res.amount_trc, 'Pre-lock slot reservation refunded', p_room_id, v_cycle.cycle_number, 1, p_user_id);

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'reservation_id', v_res.id,
    'slot_id', v_res.slot_id,
    'released_trc', v_res.amount_trc,
    'ledger_txn_id', v_txn_id
  );
end;
$cancel$;
revoke all on function public.trc_ajo_cancel_slot_reservation(uuid, uuid, uuid, uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_cancel_slot_reservation(uuid, uuid, uuid, uuid, text, timestamptz) to service_role;

-- 7. Slot-aware contribution collection RPC ------------------------------------
create or replace function public.trc_ajo_collect_slot_obligation(
  p_obligation_id uuid,
  p_idempotency_key text,
  p_require_consent boolean default true,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $collect$
declare
  v_settings public.trc_ajo_settings%rowtype;
  v_ob public.ajo_contribution_obligations%rowtype;
  v_mem public.ajo_room_members%rowtype;
  v_txn jsonb;
  v_txn_id uuid;
  v_txn_ref text;
  v_err text;
  v_unpaid integer;
  v_new_status text;
  v_default_level text;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'service role required';
  end if;

  select * into v_settings from public.trc_ajo_settings where id = 1;
  if not found or not v_settings.enabled or not v_settings.live_financials_enabled then
    return jsonb_build_object('ok', false, 'code', 'AJO_REAL_VALUE_DISABLED');
  end if;

  select * into v_ob from public.ajo_contribution_obligations where id = p_obligation_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'OBLIGATION_NOT_FOUND');
  end if;

  if v_ob.status = 'PAID' then
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'obligation_id', v_ob.id,
      'slot_id', v_ob.slot_id,
      'status', 'PAID',
      'ledger_txn_id', v_ob.ledger_txn_id
    );
  end if;

  if v_ob.slot_id is not null then
    select * into v_mem
    from public.ajo_room_members
    where id = v_ob.slot_id and cycle_id = v_ob.cycle_id and status in ('ACTIVE', 'DEFAULTED')
    for update;
  else
    select * into v_mem
    from public.ajo_room_members
    where cycle_id = v_ob.cycle_id and user_id = v_ob.user_id and status in ('ACTIVE', 'DEFAULTED')
    limit 1
    for update;
  end if;

  if p_require_consent and (not found or not v_mem.auto_collect_consent) then
    return jsonb_build_object('ok', false, 'code', 'CONSENT_REQUIRED', 'slot_id', v_ob.slot_id);
  end if;

  v_txn_ref := 'AJO-COL-' || replace(v_ob.id::text, '-', '');

  insert into public.trc_ajo_ledger_refs (
    room_id, cycle_id, user_id, kind, request_id, idempotency_key, amount_trc, status, ledger_reference
  ) values (
    v_ob.room_id, v_ob.cycle_id, v_ob.user_id, 'contribution', p_idempotency_key,
    v_ob.idempotency_key, v_ob.amount_trc, 'pending', v_txn_ref
  ) on conflict (idempotency_key) do nothing;

  begin
    v_txn := public.trc_ajo_post(jsonb_build_object(
      'reference', v_txn_ref,
      'idempotency_key', v_ob.idempotency_key,
      'actor_user_id', v_ob.user_id,
      'reason', 'ajo_obligation_collection',
      'source_tag', 'ajo_collection',
      'metadata', jsonb_build_object(
        'obligation_id', v_ob.id,
        'slot_id', v_ob.slot_id,
        'room_id', v_ob.room_id,
        'cycle_id', v_ob.cycle_id,
        'round', v_ob.round_number
      ),
      'postings', jsonb_build_array(
        jsonb_build_object('account_code', 'user:' || v_ob.user_id::text || ':trc_coin', 'amount', -v_ob.amount_trc, 'reason', 'ajo_obligation_collection'),
        jsonb_build_object('account_code', 'platform:trc_coin:ajo_escrow', 'amount', v_ob.amount_trc, 'reason', 'ajo_obligation_collection')
      )
    ));
  exception when others then
    v_err := left(sqlerrm, 300);
    update public.trc_ajo_ledger_refs
    set status = 'failed', error = v_err, updated_at = p_now
    where idempotency_key = v_ob.idempotency_key;

    if p_now > v_ob.grace_ends_at then
      v_default_level := case when coalesce(v_mem.payout_received, false) then 'RED' else 'YELLOW' end;
      v_new_status := case when v_default_level = 'RED' then 'DEFAULTED_RED' else 'DEFAULTED_YELLOW' end;

      insert into public.ajo_restrictions (
        user_id, level, status, room_id, cycle_number, round_number, reason, amount_owed_trc
      )
      select v_ob.user_id, v_default_level, 'ACTIVE', v_ob.room_id, v_ob.cycle_number, v_ob.round_number,
             'Unpaid slot contribution after grace expiry: ' || v_err, v_ob.amount_trc
      where not exists (
        select 1 from public.ajo_restrictions r
        where r.user_id = v_ob.user_id and r.room_id = v_ob.room_id
          and r.cycle_number = v_ob.cycle_number and r.round_number = v_ob.round_number and r.status = 'ACTIVE'
      );

      update public.ajo_trust_metrics
      set yellow_defaults_history = yellow_defaults_history + case when v_default_level = 'YELLOW' then 1 else 0 end,
          red_defaults_history = red_defaults_history + case when v_default_level = 'RED' then 1 else 0 end,
          active_yellow_restrictions = active_yellow_restrictions + case when v_default_level = 'YELLOW' then 1 else 0 end,
          active_red_defaults = active_red_defaults + case when v_default_level = 'RED' then 1 else 0 end,
          trust_score = greatest(0, trust_score - case when v_default_level = 'RED' then 30 else 12 end),
          updated_at = p_now
      where user_id = v_ob.user_id;

      update public.ajo_payout_schedules
      set status = 'HOLD_UNDERFUNDED',
          hold_reason = 'Slot contribution defaulted in round ' || v_ob.round_number
      where cycle_id = v_ob.cycle_id and round_number = v_ob.round_number and status <> 'RELEASED';

      update public.ajo_payout_entitlements
      set status = 'HOLD_UNDERFUNDED',
          updated_at = p_now
      where cycle_id = v_ob.cycle_id and effective_turn = v_ob.round_number and status <> 'RELEASED';
    elsif p_now > v_ob.due_at then
      v_new_status := 'OVERDUE_GRACE';
    else
      v_new_status := 'RETRYING';
    end if;

    update public.ajo_contribution_obligations
    set status = v_new_status,
        attempt_count = attempt_count + 1,
        last_attempt_at = p_now,
        failure_reason = v_err
    where id = v_ob.id;

    return jsonb_build_object(
      'ok', false,
      'code', 'COLLECTION_FAILED',
      'slot_id', v_ob.slot_id,
      'status', v_new_status,
      'default_level', v_default_level,
      'reason', v_err
    );
  end;

  v_txn_id := (v_txn->>'transaction_id')::uuid;

  update public.trc_ajo_ledger_refs
  set status = 'posted', ledger_txn_id = v_txn_id, error = null, updated_at = p_now
  where idempotency_key = v_ob.idempotency_key;

  update public.ajo_contribution_obligations
  set status = 'PAID',
      attempt_count = attempt_count + 1,
      last_attempt_at = p_now,
      paid_at = p_now,
      ledger_ref = v_txn_ref,
      ledger_txn_id = v_txn_id,
      failure_reason = null
  where id = v_ob.id;

  insert into public.ajo_ledger_entries (
    transaction_ref, trc_ledger_txn_id, account_code, account_scope, direction, amount_trc,
    description, room_id, cycle_number, round_number, user_id
  ) values
    (v_txn_ref, v_txn_id, 'user:' || v_ob.user_id::text || ':trc_coin', 'USER', 'DEBIT', v_ob.amount_trc, 'Slot round contribution debit', v_ob.room_id, v_ob.cycle_number, v_ob.round_number, v_ob.user_id),
    (v_txn_ref, v_txn_id, 'platform:trc_coin:ajo_escrow', 'ROOM_ESCROW', 'CREDIT', v_ob.amount_trc, 'Slot round contribution escrow credit', v_ob.room_id, v_ob.cycle_number, v_ob.round_number, v_ob.user_id);

  update public.ajo_trust_metrics
  set total_contributions_paid = total_contributions_paid + 1,
      updated_at = p_now
  where user_id = v_ob.user_id;

  select count(*) into v_unpaid
  from public.ajo_contribution_obligations
  where cycle_id = v_ob.cycle_id and round_number = v_ob.round_number and status not in ('PAID', 'RECOVERED');

  if v_unpaid = 0 then
    update public.ajo_payout_schedules
    set status = 'READY', hold_reason = null
    where cycle_id = v_ob.cycle_id and round_number = v_ob.round_number and status in ('SCHEDULED', 'HOLD_UNDERFUNDED');

    update public.ajo_payout_entitlements
    set status = 'READY', updated_at = p_now
    where cycle_id = v_ob.cycle_id and effective_turn = v_ob.round_number and status in ('SCHEDULED', 'HOLD_UNDERFUNDED');
  end if;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'obligation_id', v_ob.id,
    'slot_id', v_ob.slot_id,
    'status', 'PAID',
    'ledger_txn_id', v_txn_id,
    'round_fully_funded', v_unpaid = 0
  );
end;
$collect$;
revoke all on function public.trc_ajo_collect_slot_obligation(uuid, text, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_collect_slot_obligation(uuid, text, boolean, timestamptz) to service_role;

-- 8. Slot-aware voluntary flexibility RPCs (append-only overlays; NEVER mutate ajo_payout_rotations)

-- 8a. 1:1 Slot Turn Swap (supports cross-member OR same-owner two-slot swap with per-slot consent)
create or replace function public.trc_ajo_execute_slot_swap(
  p_offer_id uuid,
  p_actor_user_id uuid,
  p_consent_slot_id uuid default null,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $swap$
declare
  v_offer public.ajo_turn_swap_offers%rowtype;
  v_cycle public.ajo_cycles%rowtype;
  v_ent_a public.ajo_payout_entitlements%rowtype;
  v_ent_b public.ajo_payout_entitlements%rowtype;
  v_agreed_users uuid[];
  v_agreed_slots uuid[];
  v_slot_to_consent uuid;
  v_event_id uuid;
  v_tmp_turn integer;
  v_tmp_date date;
  v_tmp_due timestamptz;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'service role required';
  end if;

  select * into v_offer from public.ajo_turn_swap_offers where id = p_offer_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'SWAP_NOT_FOUND');
  end if;
  if v_offer.status = 'ACCEPTED' then
    return jsonb_build_object('ok', true, 'replayed', true, 'executed', true);
  end if;
  if v_offer.status not in ('PENDING', 'COUNTERED') then
    return jsonb_build_object('ok', false, 'code', 'SWAP_NOT_ACTIVE');
  end if;
  if v_offer.proposer_slot_id is null or v_offer.target_slot_id is null then
    return jsonb_build_object('ok', false, 'code', 'SLOT_IDS_REQUIRED');
  end if;
  if p_actor_user_id not in (v_offer.proposer_user_id, v_offer.target_user_id) then
    return jsonb_build_object('ok', false, 'code', 'NOT_SWAP_PARTY');
  end if;

  select * into v_cycle from public.ajo_cycles where id = v_offer.cycle_id for update;
  if not found or v_cycle.status <> 'ACTIVE' then
    return jsonb_build_object('ok', false, 'code', 'CYCLE_NOT_ACTIVE');
  end if;

  v_slot_to_consent := p_consent_slot_id;
  if v_slot_to_consent is null then
    if p_actor_user_id = v_offer.target_user_id and not (v_offer.target_slot_id = any(v_offer.agreed_slot_ids)) then
      v_slot_to_consent := v_offer.target_slot_id;
    elsif p_actor_user_id = v_offer.proposer_user_id and not (v_offer.proposer_slot_id = any(v_offer.agreed_slot_ids)) then
      v_slot_to_consent := v_offer.proposer_slot_id;
    else
      v_slot_to_consent := v_offer.target_slot_id;
    end if;
  end if;

  if (v_slot_to_consent = v_offer.proposer_slot_id and p_actor_user_id <> v_offer.proposer_user_id)
     or (v_slot_to_consent = v_offer.target_slot_id and p_actor_user_id <> v_offer.target_user_id)
     or (v_slot_to_consent not in (v_offer.proposer_slot_id, v_offer.target_slot_id)) then
    return jsonb_build_object('ok', false, 'code', 'CONSENT_SLOT_OWNER_MISMATCH');
  end if;

  v_agreed_users := case
    when p_actor_user_id = any(v_offer.agreed_by_user_ids) then v_offer.agreed_by_user_ids
    else array_append(v_offer.agreed_by_user_ids, p_actor_user_id)
  end;

  v_agreed_slots := case
    when v_slot_to_consent = any(v_offer.agreed_slot_ids) then v_offer.agreed_slot_ids
    else array_append(v_offer.agreed_slot_ids, v_slot_to_consent)
  end;

  if not (v_offer.proposer_slot_id = any(v_agreed_slots) and v_offer.target_slot_id = any(v_agreed_slots)) then
    update public.ajo_turn_swap_offers
    set agreed_by_user_ids = v_agreed_users,
        agreed_slot_ids = v_agreed_slots
    where id = v_offer.id;
    return jsonb_build_object('ok', true, 'executed', false, 'awaiting_other_party', true, 'agreed_slot_ids', v_agreed_slots);
  end if;

  select * into v_ent_a from public.ajo_payout_entitlements
  where cycle_id = v_offer.cycle_id and slot_id = v_offer.proposer_slot_id for update;
  select * into v_ent_b from public.ajo_payout_entitlements
  where cycle_id = v_offer.cycle_id and slot_id = v_offer.target_slot_id for update;

  if v_ent_a.id is null or v_ent_b.id is null then
    return jsonb_build_object('ok', false, 'code', 'ENTITLEMENT_NOT_FOUND');
  end if;
  if v_ent_a.status = 'RELEASED' or v_ent_b.status = 'RELEASED' then
    return jsonb_build_object('ok', false, 'code', 'ENTITLEMENT_ALREADY_RELEASED');
  end if;

  v_tmp_turn := v_ent_a.effective_turn;
  v_tmp_date := v_ent_a.due_local_date;
  v_tmp_due := v_ent_a.due_at;

  update public.ajo_payout_entitlements
  set effective_turn = v_ent_b.effective_turn,
      due_local_date = v_ent_b.due_local_date,
      due_at = v_ent_b.due_at,
      updated_at = p_now
  where id = v_ent_a.id;

  update public.ajo_payout_entitlements
  set effective_turn = v_tmp_turn,
      due_local_date = v_tmp_date,
      due_at = v_tmp_due,
      updated_at = p_now
  where id = v_ent_b.id;

  update public.ajo_room_members set assigned_turn = v_ent_b.effective_turn
  where id = v_offer.proposer_slot_id and cycle_id = v_offer.cycle_id;
  update public.ajo_room_members set assigned_turn = v_tmp_turn
  where id = v_offer.target_slot_id and cycle_id = v_offer.cycle_id;

  -- Record append-only overlay event + participants + consents (ajo_payout_rotations stays untouched).
  insert into public.ajo_slot_overlay_events (room_id, cycle_id, event_type, created_by_user_id, payload, created_at)
  values (
    v_offer.room_id, v_offer.cycle_id, 'TURN_SWAP', v_offer.proposer_user_id,
    jsonb_build_object(
      'offer_id', v_offer.id,
      'proposer_slot_id', v_offer.proposer_slot_id,
      'target_slot_id', v_offer.target_slot_id,
      'from_turn_a', v_tmp_turn,
      'from_turn_b', v_ent_b.effective_turn,
      'incentive_trc', v_offer.incentive_trc
    ),
    p_now
  ) returning id into v_event_id;

  insert into public.ajo_slot_overlay_event_slots (event_id, cycle_id, slot_id, owner_user_id, slot_role, created_at)
  values
    (v_event_id, v_offer.cycle_id, v_offer.proposer_slot_id, v_offer.proposer_user_id, 'SOURCE', p_now),
    (v_event_id, v_offer.cycle_id, v_offer.target_slot_id, v_offer.target_user_id, 'TARGET', p_now);

  insert into public.ajo_slot_overlay_consents (event_id, cycle_id, slot_id, owner_user_id, decision, decision_number, idempotency_key, decided_at)
  values
    (v_event_id, v_offer.cycle_id, v_offer.proposer_slot_id, v_offer.proposer_user_id, 'ACCEPTED', 1, 'swap:' || v_offer.id::text || ':slot:' || v_offer.proposer_slot_id::text, p_now),
    (v_event_id, v_offer.cycle_id, v_offer.target_slot_id, v_offer.target_user_id, 'ACCEPTED', 1, 'swap:' || v_offer.id::text || ':slot:' || v_offer.target_slot_id::text, p_now);

  update public.ajo_turn_swap_offers
  set status = 'ACCEPTED',
      agreed_by_user_ids = v_agreed_users,
      agreed_slot_ids = v_agreed_slots,
      resolved_at = p_now
  where id = v_offer.id;

  return jsonb_build_object('ok', true, 'executed', true, 'offer_id', v_offer.id, 'overlay_event_id', v_event_id);
end;
$swap$;
revoke all on function public.trc_ajo_execute_slot_swap(uuid, uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_execute_slot_swap(uuid, uuid, uuid, timestamptz) to service_role;

-- 8b. Multi-Way Slot Swap (unanimous per-slot consent, immutable original rotation)
create or replace function public.trc_ajo_execute_slot_multiway_swap(
  p_swap_id uuid,
  p_actor_user_id uuid,
  p_consent_slot_id uuid default null,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $mswap$
declare
  v_swap public.ajo_multiway_swaps%rowtype;
  v_cycle public.ajo_cycles%rowtype;
  v_accepted_users uuid[];
  v_accepted_slots uuid[];
  v_req_slot uuid;
  v_all_accepted boolean := true;
  v_leg jsonb;
  v_slot_id uuid;
  v_uid uuid;
  v_to_round integer;
  v_due timestamptz;
  v_due_local_date date;
  v_event_id uuid;
  v_actor_slots uuid[] := '{}'::uuid[];
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'service role required';
  end if;

  select * into v_swap from public.ajo_multiway_swaps where id = p_swap_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'MULTIWAY_NOT_FOUND');
  end if;
  if v_swap.status = 'EXECUTED' then
    return jsonb_build_object('ok', true, 'replayed', true, 'executed', true);
  end if;
  if v_swap.status <> 'PENDING' then
    return jsonb_build_object('ok', false, 'code', 'MULTIWAY_NOT_PENDING');
  end if;
  if coalesce(array_length(v_swap.required_slot_ids, 1), 0) < 3 then
    return jsonb_build_object('ok', false, 'code', 'MULTIWAY_SLOT_IDS_REQUIRED');
  end if;

  select * into v_cycle from public.ajo_cycles where id = v_swap.cycle_id for update;
  if not found or v_cycle.status <> 'ACTIVE' then
    return jsonb_build_object('ok', false, 'code', 'CYCLE_NOT_ACTIVE');
  end if;

  if p_consent_slot_id is not null then
    if not (p_consent_slot_id = any(v_swap.required_slot_ids)) then
      return jsonb_build_object('ok', false, 'code', 'NOT_REQUIRED_SLOT');
    end if;
    if not exists (
      select 1 from public.ajo_room_members m
      where m.id = p_consent_slot_id and m.cycle_id = v_swap.cycle_id and m.user_id = p_actor_user_id
    ) then
      return jsonb_build_object('ok', false, 'code', 'CONSENT_SLOT_OWNER_MISMATCH');
    end if;
    v_actor_slots := array[p_consent_slot_id];
  else
    select coalesce(array_agg(m.id), '{}'::uuid[])
    into v_actor_slots
    from public.ajo_room_members m
    where m.cycle_id = v_swap.cycle_id
      and m.user_id = p_actor_user_id
      and m.id = any(v_swap.required_slot_ids);

    if coalesce(array_length(v_actor_slots, 1), 0) = 0 then
      return jsonb_build_object('ok', false, 'code', 'NOT_REQUIRED_PARTICIPANT');
    end if;
  end if;

  v_accepted_users := case
    when p_actor_user_id = any(v_swap.accepted_user_ids) then v_swap.accepted_user_ids
    else array_append(v_swap.accepted_user_ids, p_actor_user_id)
  end;

  v_accepted_slots := v_swap.accepted_slot_ids;
  foreach v_req_slot in array v_actor_slots loop
    if not (v_req_slot = any(v_accepted_slots)) then
      v_accepted_slots := array_append(v_accepted_slots, v_req_slot);
    end if;
  end loop;

  foreach v_req_slot in array v_swap.required_slot_ids loop
    if not (v_req_slot = any(v_accepted_slots)) then
      v_all_accepted := false;
    end if;
  end loop;

  if not v_all_accepted then
    update public.ajo_multiway_swaps
    set accepted_user_ids = v_accepted_users,
        accepted_slot_ids = v_accepted_slots
    where id = v_swap.id;
    return jsonb_build_object('ok', true, 'executed', false, 'accepted_slot_ids', v_accepted_slots);
  end if;

  if exists (
    select 1 from public.ajo_payout_entitlements
    where cycle_id = v_swap.cycle_id and slot_id = any(v_swap.required_slot_ids) and status = 'RELEASED'
  ) then
    return jsonb_build_object('ok', false, 'code', 'ENTITLEMENT_ALREADY_RELEASED');
  end if;

  insert into public.ajo_slot_overlay_events (room_id, cycle_id, event_type, created_by_user_id, payload, created_at)
  values (
    v_swap.room_id, v_swap.cycle_id, 'MULTIWAY_SWAP', v_swap.initiator_user_id,
    jsonb_build_object('swap_id', v_swap.id, 'legs', v_swap.legs),
    p_now
  ) returning id into v_event_id;

  for v_leg in select * from jsonb_array_elements(v_swap.legs) loop
    v_slot_id := (v_leg->>'slotId')::uuid;
    v_uid := (v_leg->>'userId')::uuid;
    v_to_round := (v_leg->>'toRound')::integer;

    v_due := private.ajo_lagos_calendar_due_at(
      coalesce(v_cycle.locked_at, v_cycle.started_at, p_now),
      v_cycle.frequency,
      v_cycle.custom_interval_days,
      v_to_round - 1
    );
    v_due_local_date := (v_due at time zone 'Africa/Lagos')::date;

    update public.ajo_payout_entitlements
    set effective_turn = v_to_round,
        due_local_date = v_due_local_date,
        due_at = v_due,
        updated_at = p_now
    where cycle_id = v_swap.cycle_id and slot_id = v_slot_id;

    update public.ajo_room_members
    set assigned_turn = v_to_round
    where id = v_slot_id and cycle_id = v_swap.cycle_id;

    insert into public.ajo_slot_overlay_event_slots (event_id, cycle_id, slot_id, owner_user_id, slot_role, created_at)
    values (v_event_id, v_swap.cycle_id, v_slot_id, v_uid, 'PARTICIPANT', p_now);

    insert into public.ajo_slot_overlay_consents (event_id, cycle_id, slot_id, owner_user_id, decision, decision_number, idempotency_key, decided_at)
    values (v_event_id, v_swap.cycle_id, v_slot_id, v_uid, 'ACCEPTED', 1, 'mswap:' || v_swap.id::text || ':slot:' || v_slot_id::text, p_now);
  end loop;

  update public.ajo_multiway_swaps
  set accepted_user_ids = v_accepted_users,
      accepted_slot_ids = v_accepted_slots,
      status = 'EXECUTED',
      executed_at = p_now
  where id = v_swap.id;

  return jsonb_build_object('ok', true, 'executed', true, 'swap_id', v_swap.id, 'overlay_event_id', v_event_id);
end;
$mswap$;
revoke all on function public.trc_ajo_execute_slot_multiway_swap(uuid, uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_execute_slot_multiway_swap(uuid, uuid, uuid, timestamptz) to service_role;

-- 8c. Voluntary Payout Sharing (Ajo Flex) on exact slot entitlements
create or replace function public.trc_ajo_accept_slot_flex(
  p_offer_id uuid,
  p_actor_user_id uuid,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $flex$
declare
  v_offer public.ajo_payout_share_offers%rowtype;
  v_ent1 public.ajo_payout_entitlements%rowtype;
  v_ent2 public.ajo_payout_entitlements%rowtype;
  v_partner_amt numeric(24, 4);
  v_owner_amt numeric(24, 4);
  v_other_allocated numeric(24, 4);
  v_event_id uuid;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'service role required';
  end if;

  select * into v_offer from public.ajo_payout_share_offers where id = p_offer_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'FLEX_NOT_FOUND');
  end if;
  if v_offer.status = 'ACCEPTED' then
    return jsonb_build_object('ok', true, 'replayed', true, 'accepted', true);
  end if;
  if v_offer.status not in ('PENDING', 'COUNTERED') then
    return jsonb_build_object('ok', false, 'code', 'FLEX_NOT_ACTIVE');
  end if;
  if p_actor_user_id <> v_offer.partner_user_id then
    return jsonb_build_object('ok', false, 'code', 'PARTNER_APPROVAL_REQUIRED');
  end if;
  if v_offer.proposer_slot_id is null or v_offer.partner_slot_id is null then
    return jsonb_build_object('ok', false, 'code', 'SLOT_IDS_REQUIRED');
  end if;

  select * into v_ent1 from public.ajo_payout_entitlements
  where cycle_id = v_offer.cycle_id and slot_id = v_offer.proposer_slot_id for update;
  if not found or v_ent1.status = 'RELEASED' then
    return jsonb_build_object('ok', false, 'code', 'ENTITLEMENT_ALREADY_RELEASED');
  end if;

  select coalesce(sum((a->>'amountTrc')::numeric), 0) into v_other_allocated
  from jsonb_array_elements(v_ent1.share_allocations) as a
  where (a->>'recipientUserId')::uuid <> v_ent1.recipient_user_id;

  v_partner_amt := round(v_ent1.net_amount_trc * (v_offer.proposer_round_share_pct / 100.0), 4);
  if v_other_allocated + v_partner_amt >= v_ent1.net_amount_trc then
    return jsonb_build_object('ok', false, 'code', 'FLEX_EXCEEDS_NET_POOL');
  end if;
  v_owner_amt := v_ent1.net_amount_trc - v_other_allocated - v_partner_amt;

  update public.ajo_payout_entitlements
  set share_allocations = (
        select jsonb_agg(item)
        from (
          select item from jsonb_array_elements(v_ent1.share_allocations) as item
          where (item->>'recipientUserId')::uuid <> v_ent1.recipient_user_id
          union all
          select jsonb_build_object('recipientUserId', v_ent1.recipient_user_id, 'amountTrc', v_owner_amt, 'reason', 'PRIMARY_TURN')
          union all
          select jsonb_build_object('recipientUserId', v_offer.partner_user_id, 'amountTrc', v_partner_amt, 'reason', 'AJO_FLEX_SHARE', 'offerId', v_offer.id)
        ) rows
      ),
      updated_at = p_now
  where id = v_ent1.id;

  if v_offer.mode = 'RECIPROCAL_SWAP_SPLIT' and v_offer.partner_round_share_pct is not null then
    select * into v_ent2 from public.ajo_payout_entitlements
    where cycle_id = v_offer.cycle_id and slot_id = v_offer.partner_slot_id for update;
    if not found or v_ent2.status = 'RELEASED' then
      raise exception 'partner slot entitlement already released';
    end if;

    select coalesce(sum((a->>'amountTrc')::numeric), 0) into v_other_allocated
    from jsonb_array_elements(v_ent2.share_allocations) as a
    where (a->>'recipientUserId')::uuid <> v_ent2.recipient_user_id;

    v_partner_amt := round(v_ent2.net_amount_trc * (v_offer.partner_round_share_pct / 100.0), 4);
    if v_other_allocated + v_partner_amt >= v_ent2.net_amount_trc then
      raise exception 'partner slot allocation exceeds net pool';
    end if;
    v_owner_amt := v_ent2.net_amount_trc - v_other_allocated - v_partner_amt;

    update public.ajo_payout_entitlements
    set share_allocations = (
          select jsonb_agg(item)
          from (
            select item from jsonb_array_elements(v_ent2.share_allocations) as item
            where (item->>'recipientUserId')::uuid <> v_ent2.recipient_user_id
            union all
            select jsonb_build_object('recipientUserId', v_ent2.recipient_user_id, 'amountTrc', v_owner_amt, 'reason', 'PRIMARY_TURN')
            union all
            select jsonb_build_object('recipientUserId', v_offer.proposer_user_id, 'amountTrc', v_partner_amt, 'reason', 'AJO_FLEX_SHARE', 'offerId', v_offer.id)
          ) rows
        ),
        updated_at = p_now
    where id = v_ent2.id;
  end if;

  insert into public.ajo_slot_overlay_events (room_id, cycle_id, event_type, created_by_user_id, payload, created_at)
  values (
    v_offer.room_id, v_offer.cycle_id, 'PAYOUT_SHARE', v_offer.proposer_user_id,
    jsonb_build_object(
      'offer_id', v_offer.id,
      'mode', v_offer.mode,
      'proposer_slot_id', v_offer.proposer_slot_id,
      'partner_slot_id', v_offer.partner_slot_id,
      'proposer_share_pct', v_offer.proposer_round_share_pct,
      'partner_share_pct', v_offer.partner_round_share_pct
    ),
    p_now
  ) returning id into v_event_id;

  insert into public.ajo_slot_overlay_event_slots (event_id, cycle_id, slot_id, owner_user_id, slot_role, created_at)
  values
    (v_event_id, v_offer.cycle_id, v_offer.proposer_slot_id, v_offer.proposer_user_id, 'SOURCE', p_now),
    (v_event_id, v_offer.cycle_id, v_offer.partner_slot_id, v_offer.partner_user_id, 'TARGET', p_now);

  insert into public.ajo_slot_overlay_consents (event_id, cycle_id, slot_id, owner_user_id, decision, decision_number, idempotency_key, decided_at)
  values
    (v_event_id, v_offer.cycle_id, v_offer.proposer_slot_id, v_offer.proposer_user_id, 'ACCEPTED', 1, 'flex:' || v_offer.id::text || ':slot:' || v_offer.proposer_slot_id::text, p_now),
    (v_event_id, v_offer.cycle_id, v_offer.partner_slot_id, v_offer.partner_user_id, 'ACCEPTED', 1, 'flex:' || v_offer.id::text || ':slot:' || v_offer.partner_slot_id::text, p_now);

  update public.ajo_payout_share_offers
  set status = 'ACCEPTED', accepted_at = p_now
  where id = v_offer.id;

  return jsonb_build_object('ok', true, 'accepted', true, 'offer_id', v_offer.id, 'overlay_event_id', v_event_id);
end;
$flex$;
revoke all on function public.trc_ajo_accept_slot_flex(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_accept_slot_flex(uuid, uuid, timestamptz) to service_role;

-- 8d. Voluntary Payout Deferral (supports volunteer slot swap OR direct deferral onto a later turn/date)
create or replace function public.trc_ajo_accept_slot_deferral(
  p_deferral_id uuid,
  p_volunteer_user_id uuid default null,
  p_volunteer_slot_id uuid default null,
  p_direct_target_turn integer default null,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $defer$
declare
  v_def public.ajo_deferral_requests%rowtype;
  v_cycle public.ajo_cycles%rowtype;
  v_req_ent public.ajo_payout_entitlements%rowtype;
  v_vol_ent public.ajo_payout_entitlements%rowtype;
  v_vol_mem public.ajo_room_members%rowtype;
  v_event_id uuid;
  v_new_due timestamptz;
  v_new_date date;
  v_tmp_turn integer;
  v_tmp_date date;
  v_tmp_due timestamptz;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'service role required';
  end if;

  select * into v_def from public.ajo_deferral_requests where id = p_deferral_id for update;
  if not found or v_def.status <> 'OPEN_FOR_VOLUNTEERS' then
    return jsonb_build_object('ok', false, 'code', 'DEFERRAL_NOT_OPEN');
  end if;
  if v_def.requester_slot_id is null then
    return jsonb_build_object('ok', false, 'code', 'REQUESTER_SLOT_ID_REQUIRED');
  end if;

  select * into v_cycle from public.ajo_cycles where id = v_def.cycle_id for update;
  select * into v_req_ent from public.ajo_payout_entitlements
  where cycle_id = v_def.cycle_id and slot_id = v_def.requester_slot_id for update;

  if not found or v_req_ent.status = 'RELEASED' then
    return jsonb_build_object('ok', false, 'code', 'ENTITLEMENT_ALREADY_RELEASED');
  end if;

  -- Direct voluntary deferral to a later turn/date (allowing multiple entitlements to share one turn/date).
  if p_volunteer_slot_id is null and p_direct_target_turn is not null then
    if p_direct_target_turn <= v_req_ent.effective_turn or p_direct_target_turn > v_cycle.target_member_count then
      return jsonb_build_object('ok', false, 'code', 'INVALID_TARGET_TURN');
    end if;

    v_new_due := private.ajo_lagos_calendar_due_at(
      coalesce(v_cycle.locked_at, v_cycle.started_at, p_now),
      v_cycle.frequency,
      v_cycle.custom_interval_days,
      p_direct_target_turn - 1
    );
    v_new_date := (v_new_due at time zone 'Africa/Lagos')::date;

    update public.ajo_payout_entitlements
    set effective_turn = p_direct_target_turn,
        due_local_date = v_new_date,
        due_at = v_new_due,
        updated_at = p_now
    where id = v_req_ent.id;

    update public.ajo_room_members
    set assigned_turn = p_direct_target_turn
    where id = v_def.requester_slot_id and cycle_id = v_def.cycle_id;

    insert into public.ajo_slot_overlay_events (room_id, cycle_id, event_type, created_by_user_id, payload, created_at)
    values (
      v_def.room_id, v_def.cycle_id, 'DEFERRAL', v_def.requester_user_id,
      jsonb_build_object('deferral_id', v_def.id, 'mode', 'DIRECT_SAME_DATE_DEFER', 'from_turn', v_req_ent.effective_turn, 'to_turn', p_direct_target_turn),
      p_now
    ) returning id into v_event_id;

    insert into public.ajo_slot_overlay_event_slots (event_id, cycle_id, slot_id, owner_user_id, slot_role, created_at)
    values (v_event_id, v_def.cycle_id, v_def.requester_slot_id, v_def.requester_user_id, 'REQUESTER', p_now);

    insert into public.ajo_slot_overlay_consents (event_id, cycle_id, slot_id, owner_user_id, decision, decision_number, idempotency_key, decided_at)
    values (v_event_id, v_def.cycle_id, v_def.requester_slot_id, v_def.requester_user_id, 'ACCEPTED', 1, 'defer:' || v_def.id::text || ':slot:' || v_def.requester_slot_id::text, p_now);

    update public.ajo_deferral_requests
    set status = 'VOLUNTEER_ACCEPTED',
        volunteer_round = p_direct_target_turn,
        resolved_at = p_now
    where id = v_def.id;

    return jsonb_build_object(
      'ok', true,
      'mode', 'DIRECT_SAME_DATE_DEFER',
      'target_turn', p_direct_target_turn,
      'due_local_date', v_new_date,
      'overlay_event_id', v_event_id
    );
  end if;

  if p_volunteer_slot_id is null or p_volunteer_user_id is null then
    return jsonb_build_object('ok', false, 'code', 'VOLUNTEER_SLOT_REQUIRED');
  end if;
  if p_volunteer_slot_id = v_def.requester_slot_id then
    return jsonb_build_object('ok', false, 'code', 'CANNOT_VOLUNTEER_SAME_SLOT');
  end if;

  select * into v_vol_mem from public.ajo_room_members
  where id = p_volunteer_slot_id and cycle_id = v_def.cycle_id and user_id = p_volunteer_user_id and status = 'ACTIVE'
  for update;
  if not found or v_vol_mem.payout_received then
    return jsonb_build_object('ok', false, 'code', 'VOLUNTEER_NOT_ELIGIBLE');
  end if;

  select * into v_vol_ent from public.ajo_payout_entitlements
  where cycle_id = v_def.cycle_id and slot_id = p_volunteer_slot_id for update;
  if not found or v_vol_ent.status = 'RELEASED' then
    return jsonb_build_object('ok', false, 'code', 'VOLUNTEER_ENTITLEMENT_UNAVAILABLE');
  end if;
  if v_vol_ent.effective_turn <= v_req_ent.effective_turn then
    return jsonb_build_object('ok', false, 'code', 'VOLUNTEER_TURN_NOT_LATER');
  end if;

  v_tmp_turn := v_req_ent.effective_turn;
  v_tmp_date := v_req_ent.due_local_date;
  v_tmp_due := v_req_ent.due_at;

  update public.ajo_payout_entitlements
  set effective_turn = v_vol_ent.effective_turn,
      due_local_date = v_vol_ent.due_local_date,
      due_at = v_vol_ent.due_at,
      updated_at = p_now
  where id = v_req_ent.id;

  update public.ajo_payout_entitlements
  set effective_turn = v_tmp_turn,
      due_local_date = v_tmp_date,
      due_at = v_tmp_due,
      updated_at = p_now
  where id = v_vol_ent.id;

  update public.ajo_room_members set assigned_turn = v_vol_ent.effective_turn
  where id = v_def.requester_slot_id and cycle_id = v_def.cycle_id;
  update public.ajo_room_members set assigned_turn = v_tmp_turn
  where id = p_volunteer_slot_id and cycle_id = v_def.cycle_id;

  insert into public.ajo_slot_overlay_events (room_id, cycle_id, event_type, created_by_user_id, payload, created_at)
  values (
    v_def.room_id, v_def.cycle_id, 'DEFERRAL', v_def.requester_user_id,
    jsonb_build_object(
      'deferral_id', v_def.id,
      'requester_slot_id', v_def.requester_slot_id,
      'volunteer_slot_id', p_volunteer_slot_id,
      'from_turn', v_tmp_turn,
      'volunteer_turn', v_vol_ent.effective_turn
    ),
    p_now
  ) returning id into v_event_id;

  insert into public.ajo_slot_overlay_event_slots (event_id, cycle_id, slot_id, owner_user_id, slot_role, created_at)
  values
    (v_event_id, v_def.cycle_id, v_def.requester_slot_id, v_def.requester_user_id, 'REQUESTER', p_now),
    (v_event_id, v_def.cycle_id, p_volunteer_slot_id, p_volunteer_user_id, 'VOLUNTEER', p_now);

  insert into public.ajo_slot_overlay_consents (event_id, cycle_id, slot_id, owner_user_id, decision, decision_number, idempotency_key, decided_at)
  values
    (v_event_id, v_def.cycle_id, v_def.requester_slot_id, v_def.requester_user_id, 'ACCEPTED', 1, 'defer:' || v_def.id::text || ':req:' || v_def.requester_slot_id::text, p_now),
    (v_event_id, v_def.cycle_id, p_volunteer_slot_id, p_volunteer_user_id, 'ACCEPTED', 1, 'defer:' || v_def.id::text || ':vol:' || p_volunteer_slot_id::text, p_now);

  update public.ajo_deferral_requests
  set status = 'VOLUNTEER_ACCEPTED',
      volunteer_user_id = p_volunteer_user_id,
      volunteer_slot_id = p_volunteer_slot_id,
      volunteer_round = v_vol_ent.effective_turn,
      resolved_at = p_now
  where id = v_def.id;

  return jsonb_build_object(
    'ok', true,
    'volunteer_round', v_vol_ent.effective_turn,
    'current_round', v_tmp_turn,
    'overlay_event_id', v_event_id
  );
end;
$defer$;
revoke all on function public.trc_ajo_accept_slot_deferral(uuid, uuid, uuid, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_accept_slot_deferral(uuid, uuid, uuid, integer, timestamptz) to service_role;

-- 8e. Slot-aware Rescue Transfer (permits incoming owner who already owns slots in same cycle)
create or replace function public.trc_ajo_execute_slot_rescue_transfer(
  p_listing_id uuid,
  p_idempotency_key text,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $rescue$
declare
  v_settings public.trc_ajo_settings%rowtype;
  v_lst public.ajo_rescue_seat_listings%rowtype;
  v_cycle public.ajo_cycles%rowtype;
  v_ent public.ajo_payout_entitlements%rowtype;
  v_txn jsonb;
  v_txn_id uuid;
  v_txn_ref text;
  v_event_id uuid;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'service role required';
  end if;

  select * into v_lst from public.ajo_rescue_seat_listings where id = p_listing_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'LISTING_NOT_FOUND');
  end if;
  if v_lst.status = 'COMPLETED' then
    return jsonb_build_object('ok', true, 'replayed', true, 'slot_id', v_lst.slot_id, 'ledger_txn_id', v_lst.settlement_ledger_txn_id);
  end if;
  if v_lst.slot_id is null then
    return jsonb_build_object('ok', false, 'code', 'SLOT_ID_REQUIRED');
  end if;
  if not (v_lst.incoming_accepted and v_lst.outgoing_accepted and v_lst.proposed_to_user_id is not null) then
    return jsonb_build_object('ok', false, 'code', 'DUAL_CONSENT_REQUIRED');
  end if;
  if v_lst.proposed_to_user_id = v_lst.outgoing_user_id then
    return jsonb_build_object('ok', false, 'code', 'CANNOT_RESCUE_OWN_SLOT');
  end if;

  select * into v_cycle from public.ajo_cycles where id = v_lst.cycle_id for update;

  if exists (select 1 from public.ajo_restrictions where user_id = v_lst.proposed_to_user_id and level = 'RED' and status = 'ACTIVE') then
    return jsonb_build_object('ok', false, 'code', 'INCOMING_RED_RESTRICTED');
  end if;
  if not private.ajo_is_account_verified(v_lst.proposed_to_user_id, p_now) then
    return jsonb_build_object('ok', false, 'code', 'INCOMING_UNVERIFIED');
  end if;

  if v_lst.asked_settlement_trc > 0 then
    select * into v_settings from public.trc_ajo_settings where id = 1;
    if not found or not v_settings.enabled or not v_settings.live_financials_enabled then
      return jsonb_build_object('ok', false, 'code', 'AJO_REAL_VALUE_DISABLED');
    end if;

    v_txn_ref := 'AJO-RSC-' || replace(v_lst.id::text, '-', '');

    insert into public.trc_ajo_ledger_refs (
      room_id, cycle_id, user_id, kind, request_id, idempotency_key, amount_trc, status, ledger_reference
    ) values (
      v_lst.room_id, v_lst.cycle_id, v_lst.proposed_to_user_id, 'rescue_settlement', p_idempotency_key,
      'ajo:rescue:' || v_lst.id::text, v_lst.asked_settlement_trc, 'pending', v_txn_ref
    ) on conflict (idempotency_key) do nothing;

    v_txn := public.trc_ajo_post(jsonb_build_object(
      'reference', v_txn_ref,
      'idempotency_key', 'ajo:rescue:' || v_lst.id::text,
      'actor_user_id', v_lst.proposed_to_user_id,
      'counterparty_user_id', v_lst.outgoing_user_id,
      'reason', 'ajo_rescue_settlement',
      'source_tag', 'ajo_rescue',
      'metadata', jsonb_build_object('listing_id', v_lst.id, 'slot_id', v_lst.slot_id, 'room_id', v_lst.room_id, 'cycle_id', v_lst.cycle_id),
      'postings', jsonb_build_array(
        jsonb_build_object('account_code', 'user:' || v_lst.proposed_to_user_id::text || ':trc_coin', 'amount', -v_lst.asked_settlement_trc, 'reason', 'ajo_rescue_settlement_debit'),
        jsonb_build_object('account_code', 'platform:trc_coin:ajo_escrow', 'amount', v_lst.asked_settlement_trc, 'reason', 'ajo_rescue_escrow_in'),
        jsonb_build_object('account_code', 'platform:trc_coin:ajo_escrow', 'amount', -v_lst.asked_settlement_trc, 'reason', 'ajo_rescue_escrow_out'),
        jsonb_build_object('account_code', 'user:' || v_lst.outgoing_user_id::text || ':trc_coin', 'amount', v_lst.asked_settlement_trc, 'reason', 'ajo_rescue_settlement_credit')
      )
    ));

    v_txn_id := (v_txn->>'transaction_id')::uuid;

    update public.trc_ajo_ledger_refs
    set status = 'posted', ledger_txn_id = v_txn_id, updated_at = p_now
    where idempotency_key = 'ajo:rescue:' || v_lst.id::text;

    insert into public.ajo_ledger_entries (
      transaction_ref, trc_ledger_txn_id, account_code, account_scope, direction, amount_trc,
      description, room_id, cycle_number, round_number, user_id
    ) values
      (v_txn_ref, v_txn_id, 'user:' || v_lst.proposed_to_user_id::text || ':trc_coin', 'RESCUE_SETTLEMENT', 'DEBIT', v_lst.asked_settlement_trc, 'Slot rescue settlement paid', v_lst.room_id, v_cycle.cycle_number, v_lst.current_turn, v_lst.proposed_to_user_id),
      (v_txn_ref, v_txn_id, 'user:' || v_lst.outgoing_user_id::text || ':trc_coin', 'RESCUE_SETTLEMENT', 'CREDIT', v_lst.asked_settlement_trc, 'Slot rescue settlement received', v_lst.room_id, v_cycle.cycle_number, v_lst.current_turn, v_lst.outgoing_user_id);
  end if;

  -- Transfer exact slot ownership in place so slot_id FKs stay intact, even if
  -- incoming user already owns other slots in the same cycle!
  update public.ajo_room_members
  set user_id = v_lst.proposed_to_user_id,
      replaced_by_user_id = v_lst.proposed_to_user_id,
      auto_collect_consent = true,
      confirmed_at = p_now
  where id = v_lst.slot_id and cycle_id = v_lst.cycle_id;

  -- Reassign ONLY unpaid future obligations for THIS exact slot.
  update public.ajo_contribution_obligations
  set user_id = v_lst.proposed_to_user_id
  where cycle_id = v_lst.cycle_id and slot_id = v_lst.slot_id and status <> 'PAID';

  -- Reassign unreleased entitlement beneficiary for THIS exact slot (keep original_owner_user_id immutable!).
  select * into v_ent from public.ajo_payout_entitlements
  where cycle_id = v_lst.cycle_id and slot_id = v_lst.slot_id for update;

  if found and v_ent.status <> 'RELEASED' then
    update public.ajo_payout_entitlements
    set recipient_user_id = v_lst.proposed_to_user_id,
        share_allocations = jsonb_build_array(jsonb_build_object(
          'recipientUserId', v_lst.proposed_to_user_id,
          'amountTrc', v_ent.net_amount_trc,
          'reason', 'RESCUE_TAKEOVER'
        )),
        updated_at = p_now
    where id = v_ent.id;
  end if;

  -- Append-only rescue transfer audit overlay (ajo_payout_rotations stays untouched).
  insert into public.ajo_slot_overlay_events (room_id, cycle_id, event_type, created_by_user_id, payload, created_at)
  values (
    v_lst.room_id, v_lst.cycle_id, 'RESCUE_TRANSFER', v_lst.outgoing_user_id,
    jsonb_build_object(
      'listing_id', v_lst.id,
      'slot_id', v_lst.slot_id,
      'outgoing_user_id', v_lst.outgoing_user_id,
      'incoming_user_id', v_lst.proposed_to_user_id,
      'asked_settlement_trc', v_lst.asked_settlement_trc
    ),
    p_now
  ) returning id into v_event_id;

  insert into public.ajo_slot_overlay_event_slots (event_id, cycle_id, slot_id, owner_user_id, slot_role, created_at)
  values
    (v_event_id, v_lst.cycle_id, v_lst.slot_id, v_lst.outgoing_user_id, 'OUTGOING', p_now),
    (v_event_id, v_lst.cycle_id, v_lst.slot_id, v_lst.proposed_to_user_id, 'INCOMING', p_now);

  insert into public.ajo_slot_overlay_consents (event_id, cycle_id, slot_id, owner_user_id, decision, decision_number, idempotency_key, decided_at)
  values
    (v_event_id, v_lst.cycle_id, v_lst.slot_id, v_lst.outgoing_user_id, 'ACCEPTED', 1, 'rescue:' || v_lst.id::text || ':out', p_now),
    (v_event_id, v_lst.cycle_id, v_lst.slot_id, v_lst.proposed_to_user_id, 'ACCEPTED', 1, 'rescue:' || v_lst.id::text || ':in', p_now);

  update public.ajo_rescue_seat_listings
  set status = 'COMPLETED',
      settlement_ledger_ref = v_txn_ref,
      settlement_ledger_txn_id = v_txn_id,
      completed_at = p_now
  where id = v_lst.id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'listing_id', v_lst.id,
    'slot_id', v_lst.slot_id,
    'ledger_txn_id', v_txn_id,
    'overlay_event_id', v_event_id
  );
end;
$rescue$;
revoke all on function public.trc_ajo_execute_slot_rescue_transfer(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_execute_slot_rescue_transfer(uuid, text, timestamptz) to service_role;

-- 9. Entitlement-level Payout Release + Lagos 00:00–03:00 Window Sweep ---------
create or replace function public.trc_ajo_release_payout_entitlement(
  p_entitlement_id uuid,
  p_batch_id uuid default null,
  p_idempotency_key text default null,
  p_now timestamptz default now(),
  p_allow_late_recovery boolean default false,
  p_late_recovery_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $rel$
declare
  v_settings public.trc_ajo_settings%rowtype;
  v_ent public.ajo_payout_entitlements%rowtype;
  v_cycle public.ajo_cycles%rowtype;
  v_window_open timestamptz;
  v_window_close timestamptz;
  v_unpaid integer;
  v_allocs jsonb;
  v_alloc_item jsonb;
  v_alloc_sum numeric(24, 4) := 0;
  v_alloc_amt numeric(24, 4);
  v_postings jsonb := '[]'::jsonb;
  v_txn jsonb;
  v_txn_id uuid;
  v_txn_ref text;
  v_remaining integer;
  v_has_defaults boolean := false;
  v_is_late boolean := false;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'service role required';
  end if;

  select * into v_settings from public.trc_ajo_settings where id = 1;
  if not found or not v_settings.enabled or not v_settings.live_financials_enabled then
    return jsonb_build_object('ok', false, 'code', 'AJO_REAL_VALUE_DISABLED');
  end if;

  select * into v_ent from public.ajo_payout_entitlements where id = p_entitlement_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'ENTITLEMENT_NOT_FOUND');
  end if;

  -- Never release the same entitlement twice.
  if v_ent.status = 'RELEASED' then
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'entitlement_id', v_ent.id,
      'slot_id', v_ent.slot_id,
      'ledger_txn_id', v_ent.release_ledger_txn_id,
      'release_ledger_ref', v_ent.release_ledger_ref
    );
  end if;

  if v_ent.status = 'CANCELLED' then
    return jsonb_build_object('ok', false, 'code', 'ENTITLEMENT_CANCELLED');
  end if;

  -- Enforce [00:00, 03:00) Africa/Lagos payout window on due_local_date.
  v_window_open := (v_ent.due_local_date::timestamp at time zone 'Africa/Lagos');
  v_window_close := v_window_open + interval '3 hours';

  if p_now < v_window_open then
    return jsonb_build_object(
      'ok', false,
      'code', 'PAYOUT_WINDOW_NOT_OPEN',
      'window_opens_at', v_window_open,
      'window_closes_at', v_window_close
    );
  end if;

  if p_now >= v_window_close then
    if not p_allow_late_recovery then
      return jsonb_build_object(
        'ok', false,
        'code', 'PAYOUT_WINDOW_MISSED',
        'window_opens_at', v_window_open,
        'window_closes_at', v_window_close
      );
    end if;
    v_is_late := true;
  end if;

  select * into v_cycle from public.ajo_cycles where id = v_ent.cycle_id for update;

  -- Verify all obligations for the entitlement's effective_turn (or original_turn if deferred) are paid.
  select count(*) into v_unpaid
  from public.ajo_contribution_obligations
  where cycle_id = v_ent.cycle_id
    and round_number = v_ent.effective_turn
    and status not in ('PAID', 'RECOVERED');

  if v_unpaid > 0 then
    update public.ajo_payout_entitlements
    set status = 'HOLD_UNDERFUNDED', updated_at = p_now
    where id = v_ent.id;
    return jsonb_build_object('ok', false, 'code', 'UNDERFUNDED_POOL', 'unpaid_count', v_unpaid);
  end if;

  v_allocs := case
    when jsonb_typeof(v_ent.share_allocations) = 'array' and jsonb_array_length(v_ent.share_allocations) > 0
      then v_ent.share_allocations
    else jsonb_build_array(jsonb_build_object('recipientUserId', v_ent.recipient_user_id, 'amountTrc', v_ent.net_amount_trc, 'reason', 'PRIMARY_TURN'))
  end;

  v_postings := v_postings || jsonb_build_object('account_code', 'platform:trc_coin:ajo_escrow', 'amount', -v_ent.gross_amount_trc, 'reason', 'ajo_payout_release');
  v_postings := v_postings || jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_ent.fee_amount_trc, 'reason', 'ajo_service_fee_3pct');

  for v_alloc_item in select * from jsonb_array_elements(v_allocs) loop
    v_alloc_amt := round((v_alloc_item->>'amountTrc')::numeric, 4);
    if v_alloc_amt <= 0 then
      raise exception 'positive allocation amount required';
    end if;
    v_alloc_sum := v_alloc_sum + v_alloc_amt;
    v_postings := v_postings || jsonb_build_object(
      'account_code', 'user:' || (v_alloc_item->>'recipientUserId') || ':trc_coin',
      'amount', v_alloc_amt,
      'reason', coalesce(v_alloc_item->>'reason', 'ajo_payout_credit')
    );
  end loop;

  if v_alloc_sum <> v_ent.net_amount_trc then
    raise exception 'entitlement allocations sum % does not match net amount %', v_alloc_sum, v_ent.net_amount_trc;
  end if;

  v_txn_ref := 'AJO-ENT-' || replace(v_ent.id::text, '-', '');

  insert into public.trc_ajo_ledger_refs (
    room_id, cycle_id, user_id, kind, request_id, idempotency_key, amount_trc, status, ledger_reference
  ) values (
    v_ent.room_id, v_ent.cycle_id, v_ent.recipient_user_id, 'payout',
    coalesce(nullif(btrim(p_idempotency_key), ''), v_ent.idempotency_key),
    v_ent.idempotency_key, v_ent.gross_amount_trc, 'pending', v_txn_ref
  ) on conflict (idempotency_key) do nothing;

  v_txn := public.trc_ajo_post(jsonb_build_object(
    'reference', v_txn_ref,
    'idempotency_key', v_ent.idempotency_key,
    'actor_user_id', v_ent.recipient_user_id,
    'reason', 'ajo_payout_release',
    'source_tag', 'ajo_payout',
    'metadata', jsonb_build_object(
      'room_id', v_ent.room_id,
      'cycle_id', v_ent.cycle_id,
      'slot_id', v_ent.slot_id,
      'entitlement_id', v_ent.id,
      'effective_turn', v_ent.effective_turn,
      'fee_trc', v_ent.fee_amount_trc,
      'late_recovery', v_is_late
    ),
    'postings', v_postings
  ));

  v_txn_id := (v_txn->>'transaction_id')::uuid;

  update public.trc_ajo_ledger_refs
  set status = 'posted', ledger_txn_id = v_txn_id, updated_at = p_now
  where idempotency_key = v_ent.idempotency_key;

  update public.ajo_payout_entitlements
  set status = 'RELEASED',
      release_batch_id = coalesce(p_batch_id, release_batch_id),
      release_ledger_ref = v_txn_ref,
      release_ledger_txn_id = v_txn_id,
      released_at = p_now,
      late_recovery = v_is_late,
      late_recovery_reason = case when v_is_late then coalesce(p_late_recovery_reason, 'AUDITED_LATE_RECOVERY') else null end,
      updated_at = p_now
  where id = v_ent.id;

  -- Mark payout_received ONLY for this exact slot_id.
  update public.ajo_room_members
  set payout_received = true
  where id = v_ent.slot_id and cycle_id = v_ent.cycle_id;

  insert into public.ajo_ledger_entries (
    transaction_ref, trc_ledger_txn_id, account_code, account_scope, direction, amount_trc,
    description, room_id, cycle_number, round_number, user_id
  ) values
    (v_txn_ref, v_txn_id, 'platform:trc_coin:ajo_escrow', 'ROOM_ESCROW', 'DEBIT', v_ent.gross_amount_trc, 'Slot entitlement gross release', v_ent.room_id, v_ent.cycle_number, v_ent.effective_turn, v_ent.recipient_user_id),
    (v_txn_ref, v_txn_id, 'platform:trc_coin:fee', 'PLATFORM_FEE', 'CREDIT', v_ent.fee_amount_trc, 'TRC Ajo 3% service fee', v_ent.room_id, v_ent.cycle_number, v_ent.effective_turn, null);

  for v_alloc_item in select * from jsonb_array_elements(v_allocs) loop
    v_alloc_amt := round((v_alloc_item->>'amountTrc')::numeric, 4);
    insert into public.ajo_ledger_entries (
      transaction_ref, trc_ledger_txn_id, account_code, account_scope, direction, amount_trc,
      description, room_id, cycle_number, round_number, user_id
    ) values (
      v_txn_ref, v_txn_id,
      'user:' || (v_alloc_item->>'recipientUserId') || ':trc_coin', 'USER', 'CREDIT', v_alloc_amt,
      'Slot entitlement net payout credit', v_ent.room_id, v_ent.cycle_number, v_ent.effective_turn, (v_alloc_item->>'recipientUserId')::uuid
    );
  end loop;

  -- Check if all entitlements in the cycle are now RELEASED.
  select count(*) into v_remaining
  from public.ajo_payout_entitlements
  where cycle_id = v_ent.cycle_id and status <> 'RELEASED';

  if v_remaining = 0 then
    select exists (
      select 1 from public.ajo_contribution_obligations
      where cycle_id = v_ent.cycle_id and status in ('DEFAULTED_YELLOW', 'DEFAULTED_RED')
    ) into v_has_defaults;

    update public.ajo_cycles
    set status = 'COMPLETED', completed_at = p_now
    where id = v_ent.cycle_id;

    update public.ajo_rooms
    set status = 'COMPLETED',
        completed_clean_cycles = completed_clean_cycles + case when not v_has_defaults then 1 else 0 end,
        tier = case
          when (completed_clean_cycles + case when not v_has_defaults then 1 else 0 end) <= 0 then 'new_room'
          when (completed_clean_cycles + case when not v_has_defaults then 1 else 0 end) <= 2 then 'established'
          when (completed_clean_cycles + case when not v_has_defaults then 1 else 0 end) = 3 then 'proven'
          when (completed_clean_cycles + case when not v_has_defaults then 1 else 0 end) <= 5 then 'trusted'
          else 'longstanding'
        end,
        updated_at = p_now
    where id = v_ent.room_id;

    update public.ajo_room_members
    set status = 'COMPLETED'
    where cycle_id = v_ent.cycle_id and status = 'ACTIVE';

    -- Count completed cycle ONCE per distinct account (never once per slot!).
    update public.ajo_trust_metrics tm
    set active_rooms_count = greatest(0, tm.active_rooms_count - 1),
        completed_clean_cycles = tm.completed_clean_cycles + case when not v_has_defaults then 1 else 0 end,
        ajo_stars = tm.ajo_stars + case when not v_has_defaults then 1 else 0 end,
        trust_score = least(100, tm.trust_score + case when not v_has_defaults then 5 else 1 end),
        highest_completed_amount_trc = case
          when not v_has_defaults and (
            (v_cycle.contribution_amount_trc * 30.0) / greatest(1, case v_cycle.frequency
              when 'daily' then 1 when 'weekly' then 7 when 'biweekly' then 14 when 'monthly' then 30
              else coalesce(v_cycle.custom_interval_days, 30) end)
            >= coalesce((tm.highest_completed_amount_trc * 30.0) / greatest(1, case tm.highest_completed_frequency
              when 'daily' then 1 when 'weekly' then 7 when 'biweekly' then 14 when 'monthly' then 30
              else coalesce(tm.highest_completed_custom_days, 30) end), 0)
          ) then v_cycle.contribution_amount_trc
          else tm.highest_completed_amount_trc
        end,
        highest_completed_frequency = case
          when not v_has_defaults and (
            (v_cycle.contribution_amount_trc * 30.0) / greatest(1, case v_cycle.frequency
              when 'daily' then 1 when 'weekly' then 7 when 'biweekly' then 14 when 'monthly' then 30
              else coalesce(v_cycle.custom_interval_days, 30) end)
            >= coalesce((tm.highest_completed_amount_trc * 30.0) / greatest(1, case tm.highest_completed_frequency
              when 'daily' then 1 when 'weekly' then 7 when 'biweekly' then 14 when 'monthly' then 30
              else coalesce(tm.highest_completed_custom_days, 30) end), 0)
          ) then v_cycle.frequency
          else tm.highest_completed_frequency
        end,
        highest_completed_custom_days = case
          when not v_has_defaults and (
            (v_cycle.contribution_amount_trc * 30.0) / greatest(1, case v_cycle.frequency
              when 'daily' then 1 when 'weekly' then 7 when 'biweekly' then 14 when 'monthly' then 30
              else coalesce(v_cycle.custom_interval_days, 30) end)
            >= coalesce((tm.highest_completed_amount_trc * 30.0) / greatest(1, case tm.highest_completed_frequency
              when 'daily' then 1 when 'weekly' then 7 when 'biweekly' then 14 when 'monthly' then 30
              else coalesce(tm.highest_completed_custom_days, 30) end), 0)
          ) then v_cycle.custom_interval_days
          else tm.highest_completed_custom_days
        end,
        updated_at = p_now
    from (
      select distinct m.user_id
      from public.ajo_room_members m
      where m.cycle_id = v_ent.cycle_id and m.status = 'COMPLETED'
    ) distinct_owners
    where tm.user_id = distinct_owners.user_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'entitlement_id', v_ent.id,
    'slot_id', v_ent.slot_id,
    'gross_pool_trc', v_ent.gross_amount_trc,
    'fee_trc', v_ent.fee_amount_trc,
    'net_pool_trc', v_ent.net_amount_trc,
    'ledger_txn_id', v_txn_id,
    'release_ledger_ref', v_txn_ref,
    'late_recovery', v_is_late,
    'cycle_completed', v_remaining = 0
  );
end;
$rel$;
revoke all on function public.trc_ajo_release_payout_entitlement(uuid, uuid, text, timestamptz, boolean, text) from public, anon, authenticated;
grant execute on function public.trc_ajo_release_payout_entitlement(uuid, uuid, text, timestamptz, boolean, text) to service_role;

-- 10. Advisory-locked Payout Release Sweep (00:00–03:00 Africa/Lagos + missed-window detection)
create or replace function public.trc_ajo_sweep_due_payouts(
  p_now timestamptz default now(),
  p_allow_late_recovery boolean default false,
  p_late_recovery_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $sweep$
declare
  v_settings public.trc_ajo_settings%rowtype;
  v_got_lock boolean;
  v_group record;
  v_ent record;
  v_batch_id uuid;
  v_window_open timestamptz;
  v_window_close timestamptz;
  v_res jsonb;
  v_batches_claimed integer := 0;
  v_entitlements_released integer := 0;
  v_entitlements_replayed integer := 0;
  v_missed_windows integer := 0;
  v_errors jsonb := '[]'::jsonb;
  v_batch_failed boolean;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'service role required';
  end if;

  select * into v_settings from public.trc_ajo_settings where id = 1;
  if not found or not v_settings.enabled or not v_settings.live_financials_enabled then
    return jsonb_build_object(
      'ok', true,
      'live_financials_enabled', false,
      'batches_claimed', 0,
      'entitlements_released', 0,
      'missed_windows_detected', 0,
      'errors', '[]'::jsonb
    );
  end if;

  -- Shared database advisory lease prevents overlap between GitHub Actions and pg_cron.
  v_got_lock := pg_try_advisory_xact_lock(hashtext('trc_ajo_payout_release_sweep'));
  if not v_got_lock then
    return jsonb_build_object(
      'ok', true,
      'lease_busy', true,
      'live_financials_enabled', true,
      'batches_claimed', 0,
      'entitlements_released', 0,
      'missed_windows_detected', 0,
      'errors', '[]'::jsonb
    );
  end if;

  -- Detect and record missed payout windows (past 03:00 Africa/Lagos on due_local_date).
  for v_group in
    select distinct e.cycle_id, e.due_local_date
    from public.ajo_payout_entitlements e
    where e.status in ('SCHEDULED', 'READY', 'HOLD_UNDERFUNDED')
      and ((e.due_local_date::timestamp at time zone 'Africa/Lagos') + interval '3 hours') <= p_now
  loop
    v_window_open := (v_group.due_local_date::timestamp at time zone 'Africa/Lagos');
    v_window_close := v_window_open + interval '3 hours';

    insert into public.ajo_payout_release_batches (
      cycle_id, due_local_date, timezone, window_opens_at, window_closes_at,
      status, idempotency_key, missed_window_at, last_error
    ) values (
      v_group.cycle_id, v_group.due_local_date, 'Africa/Lagos', v_window_open, v_window_close,
      'MISSED_WINDOW',
      'ajo:batch:' || v_group.cycle_id::text || ':' || v_group.due_local_date::text,
      p_now,
      'Payout window [00:00, 03:00) Africa/Lagos expired before release'
    )
    on conflict (cycle_id, due_local_date) do update
      set status = case when public.ajo_payout_release_batches.status <> 'RELEASED' then 'MISSED_WINDOW' else public.ajo_payout_release_batches.status end,
          missed_window_at = coalesce(public.ajo_payout_release_batches.missed_window_at, p_now),
          last_error = case when public.ajo_payout_release_batches.status <> 'RELEASED' then 'Payout window [00:00, 03:00) Africa/Lagos expired before release' else public.ajo_payout_release_batches.last_error end;

    v_missed_windows := v_missed_windows + 1;
  end loop;

  -- Claim due (cycle_id, due_local_date) batches within [00:00, 03:00) Africa/Lagos (or late recovery if explicitly authorised).
  for v_group in
    select distinct e.cycle_id, e.due_local_date
    from public.ajo_payout_entitlements e
    where e.status in ('SCHEDULED', 'READY')
      and (e.due_local_date::timestamp at time zone 'Africa/Lagos') <= p_now
      and (
        ((e.due_local_date::timestamp at time zone 'Africa/Lagos') + interval '3 hours') > p_now
        or p_allow_late_recovery
      )
    order by e.due_local_date asc, e.cycle_id asc
  loop
    v_window_open := (v_group.due_local_date::timestamp at time zone 'Africa/Lagos');
    v_window_close := v_window_open + interval '3 hours';

    insert into public.ajo_payout_release_batches (
      cycle_id, due_local_date, timezone, window_opens_at, window_closes_at,
      status, idempotency_key, claimed_at, late_recovery
    ) values (
      v_group.cycle_id, v_group.due_local_date, 'Africa/Lagos', v_window_open, v_window_close,
      'PROCESSING',
      'ajo:batch:' || v_group.cycle_id::text || ':' || v_group.due_local_date::text,
      p_now,
      p_now >= v_window_close
    )
    on conflict (cycle_id, due_local_date) do update
      set status = case when public.ajo_payout_release_batches.status = 'RELEASED' then 'RELEASED' else 'PROCESSING' end,
          claimed_at = p_now,
          late_recovery = public.ajo_payout_release_batches.late_recovery or (p_now >= v_window_close)
    returning id into v_batch_id;

    v_batches_claimed := v_batches_claimed + 1;
    v_batch_failed := false;

    for v_ent in
      select e.*
      from public.ajo_payout_entitlements e
      where e.cycle_id = v_group.cycle_id
        and e.due_local_date = v_group.due_local_date
        and e.status in ('SCHEDULED', 'READY')
      order by e.effective_turn asc, e.slot_id asc
      for update skip locked
    loop
      insert into public.ajo_payout_release_batch_items (batch_id, entitlement_id)
      values (v_batch_id, v_ent.id)
      on conflict (entitlement_id) do nothing;

      v_res := public.trc_ajo_release_payout_entitlement(
        v_ent.id,
        v_batch_id,
        v_ent.idempotency_key,
        p_now,
        p_allow_late_recovery,
        p_late_recovery_reason
      );

      if coalesce((v_res->>'ok')::boolean, false) then
        if coalesce((v_res->>'replayed')::boolean, false) then
          v_entitlements_replayed := v_entitlements_replayed + 1;
        else
          v_entitlements_released := v_entitlements_released + 1;
        end if;
      else
        v_batch_failed := true;
        v_errors := v_errors || jsonb_build_object(
          'entitlementId', v_ent.id,
          'slotId', v_ent.slot_id,
          'code', v_res->>'code'
        );
      end if;
    end loop;

    update public.ajo_payout_release_batches
    set status = case
          when v_batch_failed then 'FAILED'
          when exists (
            select 1 from public.ajo_payout_entitlements
            where cycle_id = v_group.cycle_id and due_local_date = v_group.due_local_date and status <> 'RELEASED'
          ) then 'FAILED'
          else 'RELEASED'
        end,
        completed_at = case when not v_batch_failed then p_now else completed_at end,
        last_error = case when v_batch_failed then left(v_errors::text, 300) else null end
    where id = v_batch_id;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'live_financials_enabled', true,
    'lease_busy', false,
    'batches_claimed', v_batches_claimed,
    'entitlements_released', v_entitlements_released,
    'entitlements_replayed', v_entitlements_replayed,
    'missed_windows_detected', v_missed_windows,
    'errors', v_errors
  );
end;
$sweep$;
revoke all on function public.trc_ajo_sweep_due_payouts(timestamptz, boolean, text) from public, anon, authenticated;
grant execute on function public.trc_ajo_sweep_due_payouts(timestamptz, boolean, text) to service_role;
