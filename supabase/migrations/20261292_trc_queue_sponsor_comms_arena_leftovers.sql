-- ============================================================================
-- Post-#309 leftovers migration:
--   1. Arena queue claim/restore hardening, stale-ticket pruning & match started_at
--   2. Arena prize payout completion guard & owner ad-settlement reconciliation
--   3. Sponsor campaigns link, inactive-sponsor admin RLS, public gift beneficiary,
--      resubmit evidence context & ad telemetry service_role grant
--   4. Communications in-app platform_live fix, scheduler auth alignment,
--      worker overview/outbox/requeue/scheduler-status RPCs (zero PII)
-- ============================================================================

-- ============================================================================
-- 1. Arena queue claim/restore hardening, ticket pruning & commit_match
-- ============================================================================

create or replace function public.trc_arena_claim_queue_group(
  p_members jsonb,
  p_match_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expected integer;
  v_distinct integer;
  v_matched integer := 0;
  v_row record;
begin
  if p_match_id is null
     or jsonb_typeof(p_members) is distinct from 'array'
     or jsonb_array_length(p_members) < 2 then
    return false;
  end if;

  v_expected := jsonb_array_length(p_members);

  select count(distinct m.user_id)::integer
    into v_distinct
  from jsonb_to_recordset(p_members) as m(user_id uuid, enqueued_at timestamptz)
  where m.user_id is not null
    and m.enqueued_at is not null;

  if v_distinct is distinct from v_expected then
    return false;
  end if;

  -- Lock candidate tickets in deterministic user_id order to avoid deadlocks.
  for v_row in
    select t.user_id
    from public.trc_arena_queue_tickets t
    join jsonb_to_recordset(p_members) as m(user_id uuid, enqueued_at timestamptz)
      on t.user_id = m.user_id
     and t.enqueued_at = m.enqueued_at
    order by t.user_id asc
    for update of t
  loop
    v_matched := v_matched + 1;
  end loop;

  if v_matched is distinct from v_expected then
    return false;
  end if;

  -- Lock any pre-existing assignments for these users in deterministic order
  -- before checking active/in-flight rows or purging terminal ones.
  for v_row in
    select a.user_id
    from public.trc_arena_queue_assignments a
    join jsonb_to_recordset(p_members) as m(user_id uuid)
      on a.user_id = m.user_id
    order by a.user_id asc
    for update of a
  loop
    null;
  end loop;

  if exists (
    select 1
    from public.trc_arena_queue_assignments a
    join jsonb_to_recordset(p_members) as m(user_id uuid)
      on a.user_id = m.user_id
    where exists (
      select 1
      from public.trc_arena_matches match
      where match.id = a.match_id
        and match.status in ('scheduled', 'live')
    )
    or (
      not exists (
        select 1 from public.trc_arena_matches match where match.id = a.match_id
      )
      and a.assigned_at > now() - interval '30 seconds'
    )
  ) then
    return false;
  end if;

  delete from public.trc_arena_queue_assignments a
  using jsonb_to_recordset(p_members) as m(user_id uuid)
  where a.user_id = m.user_id
    and not exists (
      select 1
      from public.trc_arena_matches match
      where match.id = a.match_id
        and match.status in ('scheduled', 'live')
    )
    and (
      exists (
        select 1
        from public.trc_arena_matches match
        where match.id = a.match_id
          and match.status in ('completed', 'cancelled')
      )
      or a.assigned_at <= now() - interval '30 seconds'
    );

  insert into public.trc_arena_queue_assignments (user_id, match_id)
  select m.user_id, p_match_id
  from jsonb_to_recordset(p_members) as m(user_id uuid, enqueued_at timestamptz);

  delete from public.trc_arena_queue_tickets t
  using jsonb_to_recordset(p_members) as m(user_id uuid, enqueued_at timestamptz)
  where t.user_id = m.user_id
    and t.enqueued_at = m.enqueued_at;

  return true;
end;
$$;

-- Replace 1-arg signature with optional p_match_id so 1-arg and 2-arg callers both work,
-- and restoring a failed create can never erase an assignment for a newer active match.
drop function if exists public.trc_arena_restore_queue_group(jsonb);

create or replace function public.trc_arena_restore_queue_group(
  p_members jsonb,
  p_match_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if jsonb_typeof(p_members) is distinct from 'array' then
    raise exception 'Invalid queue restore payload' using errcode = '22023';
  end if;

  if p_match_id is not null then
    delete from public.trc_arena_queue_assignments a
    using jsonb_to_recordset(p_members) as m(user_id uuid)
    where a.user_id = m.user_id
      and a.match_id = p_match_id;
  else
    delete from public.trc_arena_queue_assignments a
    using jsonb_to_recordset(p_members) as m(user_id uuid)
    where a.user_id = m.user_id
      and not exists (
        select 1
        from public.trc_arena_matches match
        where match.id = a.match_id
          and match.status in ('scheduled', 'live')
      );
  end if;

  insert into public.trc_arena_queue_tickets (user_id, mode, collection_id, rating, enqueued_at)
  select m.user_id, m.mode, m.collection_id, m.rating, m.enqueued_at
  from jsonb_to_recordset(p_members) as m(
    user_id uuid,
    mode text,
    collection_id text,
    rating integer,
    enqueued_at timestamptz
  )
  where not exists (
    select 1
    from public.trc_arena_queue_assignments a
    where a.user_id = m.user_id
  )
  on conflict (user_id) do update
    set mode = excluded.mode,
        collection_id = excluded.collection_id,
        rating = excluded.rating,
        enqueued_at = excluded.enqueued_at;
end;
$$;

create or replace function public.trc_arena_prune_stale_queue_tickets(
  p_max_age_seconds integer default 900
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seconds integer := greatest(60, least(86400, coalesce(p_max_age_seconds, 900)));
  v_deleted integer := 0;
begin
  delete from public.trc_arena_queue_tickets
  where enqueued_at < now() - make_interval(secs => v_seconds);

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.trc_arena_claim_queue_group(jsonb, uuid) from public, anon, authenticated;
revoke all on function public.trc_arena_restore_queue_group(jsonb, uuid) from public, anon, authenticated;
revoke all on function public.trc_arena_prune_stale_queue_tickets(integer) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.trc_arena_claim_queue_group(jsonb, uuid) to service_role;
    grant execute on function public.trc_arena_restore_queue_group(jsonb, uuid) to service_role;
    grant execute on function public.trc_arena_prune_stale_queue_tickets(integer) to service_role;
  end if;
end $$;

-- Populate started_at when live and clamp broadcast_delay_ms on update as well as create.
create or replace function public.trc_arena_commit_match(
  p_match_id uuid,
  p_expected_seq integer,
  p_match jsonb,
  p_events jsonb default '[]'::jsonb,
  p_create boolean default false
)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_current_seq integer;
  v_written integer;
  v_next_seq integer;
  v_status text;
  v_delay integer;
begin
  if p_match_id is null
     or p_match is null
     or jsonb_typeof(p_match) <> 'object'
     or jsonb_typeof(coalesce(p_events, '[]'::jsonb)) <> 'array'
     or (p_match->>'id')::uuid is distinct from p_match_id then
    raise exception 'Invalid Arena commit payload' using errcode = '22023';
  end if;

  v_next_seq := coalesce((p_match->>'current_seq')::integer, 0);
  if v_next_seq < 0 then
    raise exception 'Invalid Arena sequence' using errcode = '22023';
  end if;

  v_status := p_match->>'status';
  v_delay := least(120000, greatest(0, coalesce((p_match->>'broadcast_delay_ms')::integer, 0)));

  if p_create then
    insert into public.trc_arena_matches (
      id, tournament_id, game_type, status, broadcast_delay_ms,
      current_seq, round, winner_user_id, authoritative_state, started_at, completed_at
    ) values (
      p_match_id,
      nullif(p_match->>'tournament_id', '')::uuid,
      p_match->>'game_type',
      v_status,
      v_delay,
      v_next_seq,
      greatest(1, coalesce((p_match->>'round')::integer, 1)),
      nullif(p_match->>'winner_user_id', '')::uuid,
      coalesce(p_match->'authoritative_state', '{}'::jsonb),
      case
        when v_status = 'live' then coalesce(nullif(p_match->>'started_at', '')::timestamptz, now())
        else nullif(p_match->>'started_at', '')::timestamptz
      end,
      nullif(p_match->>'completed_at', '')::timestamptz
    );
  else
    select current_seq
      into v_current_seq
      from public.trc_arena_matches
      where id = p_match_id
      for update;

    if not found then
      raise exception 'Arena match not found' using errcode = 'P0002';
    end if;

    if p_expected_seq is null or v_current_seq <> p_expected_seq then
      raise exception 'TRC_ARENA_STALE_STATE: expected %, found %', p_expected_seq, v_current_seq
        using errcode = '40001';
    end if;

    if v_next_seq < v_current_seq then
      raise exception 'Arena sequence cannot move backwards' using errcode = '22023';
    end if;

    update public.trc_arena_matches
      set tournament_id = nullif(p_match->>'tournament_id', '')::uuid,
          game_type = p_match->>'game_type',
          status = v_status,
          broadcast_delay_ms = v_delay,
          current_seq = v_next_seq,
          round = greatest(1, coalesce((p_match->>'round')::integer, 1)),
          winner_user_id = nullif(p_match->>'winner_user_id', '')::uuid,
          authoritative_state = coalesce(p_match->'authoritative_state', '{}'::jsonb),
          started_at = case
            when v_status = 'live' then coalesce(started_at, nullif(p_match->>'started_at', '')::timestamptz, now())
            else coalesce(nullif(p_match->>'started_at', '')::timestamptz, started_at)
          end,
          completed_at = nullif(p_match->>'completed_at', '')::timestamptz
      where id = p_match_id;
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(coalesce(p_events, '[]'::jsonb)) as e(seq integer)
    where e.seq is null or e.seq < 1 or (not p_create and e.seq <= p_expected_seq)
  ) then
    raise exception 'Arena event sequence is invalid or stale' using errcode = '22023';
  end if;

  insert into public.trc_arena_events (
    match_id, tournament_id, game_type, event_type, seq, occurred_at,
    visible_at, visibility, idempotency_key, public_payload, visual_hints
  )
  select
    p_match_id,
    nullif(e.tournament_id, '')::uuid,
    e.game_type,
    e.event_type,
    e.seq,
    e.occurred_at,
    e.visible_at,
    e.visibility,
    e.idempotency_key,
    coalesce(e.public_payload, '{}'::jsonb),
    e.visual_hints
  from jsonb_to_recordset(coalesce(p_events, '[]'::jsonb)) as e(
    tournament_id text,
    game_type text,
    event_type text,
    seq integer,
    occurred_at timestamptz,
    visible_at timestamptz,
    visibility text,
    idempotency_key text,
    public_payload jsonb,
    visual_hints jsonb
  )
  on conflict (idempotency_key) do nothing;

  get diagnostics v_written = row_count;

  begin
    perform realtime.send(
      jsonb_build_object('match_id', p_match_id::text),
      'arena_state_changed',
      'arena:' || p_match_id::text || ':public',
      false
    );
  exception when others then
    null;
  end;

  return v_next_seq;
end;
$$;

revoke all on function public.trc_arena_commit_match(uuid, integer, jsonb, jsonb, boolean)
  from public, anon, authenticated;
grant execute on function public.trc_arena_commit_match(uuid, integer, jsonb, jsonb, boolean)
  to service_role;

-- ============================================================================
-- 2. Arena prize payout completion guard & owner ad-settlement reconciliation
-- ============================================================================

create or replace function public.trc_arena_post_winner_payouts(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_match_id uuid := nullif(p_payload->>'arena_match_id', '')::uuid;
  v_event_id text := nullif(trim(coalesce(p_payload->>'event_id', '')), '');
  v_payouts jsonb := coalesce(p_payload->'payouts', '[]'::jsonb);
  v_match public.trc_arena_matches%rowtype;
  v_reserve public.trc_prize_funding_reserves%rowtype;
  v_postings jsonb := '[]'::jsonb;
  v_total numeric(24, 4) := 0;
  v_amount numeric(24, 4);
  v_user_id uuid;
  v_i int;
  v_n int;
  v_txn jsonb;
  v_txn_id uuid;
  v_winner uuid;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'owner or service role required';
  end if;

  if v_match_id is null then
    raise exception 'arena_match_id required';
  end if;
  if v_event_id is null then
    v_event_id := v_match_id::text;
  end if;
  if jsonb_typeof(v_payouts) <> 'array' or jsonb_array_length(v_payouts) < 1 then
    raise exception 'at least 1 winner payout required';
  end if;

  select * into v_reserve
  from public.trc_prize_funding_reserves
  where arena_match_id = v_match_id
    and funding_status <> 'cancelled_refunded'
  for update;

  if not found then
    raise exception 'prize reserve not found for match';
  end if;

  if v_reserve.funding_status = 'payout_posted' and v_reserve.payout_ledger_txn_id is not null then
    perform private.trc_arena_notify_prize_payouts(v_match_id, coalesce(v_reserve.event_id, v_event_id), v_payouts);
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'reserve_id', v_reserve.id,
      'funding_status', 'payout_posted',
      'payout_ledger_txn_id', v_reserve.payout_ledger_txn_id,
      'event_id', coalesce(v_reserve.event_id, v_event_id)
    );
  end if;

  select * into v_match
  from public.trc_arena_matches
  where id = v_match_id
  for update;

  if not found then
    raise exception 'arena match not found';
  end if;

  if v_match.status is distinct from 'completed' then
    raise exception 'arena match must be completed before prize payout (got %)', v_match.status;
  end if;

  if v_reserve.funding_status not in ('prize_funded', 'winners_verified') then
    raise exception 'reserve must be prize_funded or winners_verified before payout (got %)',
      v_reserve.funding_status;
  end if;

  if v_reserve.settlement_id is null or v_reserve.reserved_trc < v_reserve.required_prize_trc then
    raise exception 'reserve is not fully funded';
  end if;

  v_n := jsonb_array_length(v_payouts);
  for v_i in 0..v_n - 1 loop
    v_user_id := nullif(v_payouts->v_i->>'user_id', '')::uuid;
    v_amount := nullif(v_payouts->v_i->>'amount_trc', '')::numeric(24, 4);
    if v_user_id is null then
      raise exception 'payout[%].user_id required', v_i;
    end if;
    if v_amount is null or v_amount <= 0 then
      raise exception 'payout[%].amount_trc must be positive', v_i;
    end if;
    v_total := v_total + v_amount;
    perform public.trc_coin_ensure_member_classifications(v_user_id);
    perform public.trc_coin_ensure_user_accounts(v_user_id, false);
    v_postings := v_postings || jsonb_build_array(
      jsonb_build_object(
        'account_code', 'user:' || v_user_id::text || ':trc_coin:withdrawable_prize',
        'amount', v_amount
      )
    );
    v_winner := coalesce(v_winner, v_user_id);
  end loop;

  v_total := round(v_total, 4);
  if v_total > v_reserve.reserved_trc then
    raise exception 'payout total % exceeds reserved_trc %', v_total, v_reserve.reserved_trc;
  end if;

  v_postings := jsonb_build_array(
    jsonb_build_object('account_code', 'platform:trc_coin:ad_prize_reserve', 'amount', -v_total)
  ) || v_postings;

  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', 'ad-prize-payout:' || v_event_id,
    'reference', 'AD-PAYOUT-' || substr(v_event_id, 1, 12),
    'reason', 'ad_prize_winner_payout',
    'source_tag', 'ad_prize_winner_payout',
    'external_reference', v_event_id,
    'actor_user_id', v_winner,
    'counterparty_user_id', v_winner,
    'metadata', jsonb_build_object(
      'event_id', v_event_id,
      'arena_match_id', v_match_id,
      'reserve_id', v_reserve.id,
      'payout_count', v_n
    ),
    'postings', v_postings
  ));

  v_txn_id := (v_txn->>'transaction_id')::uuid;

  update public.trc_prize_funding_reserves
  set funding_status = 'payout_posted',
      payout_ledger_txn_id = v_txn_id,
      verified_at = coalesce(verified_at, now()),
      event_id = coalesce(event_id, v_event_id)
  where id = v_reserve.id;

  update public.trc_arena_matches
  set winner_user_id = coalesce(winner_user_id, v_winner)
  where id = v_match_id
    and winner_user_id is null
    and v_winner is not null;

  perform private.trc_arena_notify_prize_payouts(v_match_id, v_event_id, v_payouts);

  return jsonb_build_object(
    'ok', true,
    'replayed', coalesce((v_txn->>'replayed')::boolean, false),
    'reserve_id', v_reserve.id,
    'funding_status', 'payout_posted',
    'payout_ledger_txn_id', v_txn_id,
    'event_id', v_event_id,
    'total_trc', v_total
  );
end;
$function$;

revoke all on function public.trc_arena_post_winner_payouts(jsonb) from public, anon, authenticated;
grant execute on function public.trc_arena_post_winner_payouts(jsonb) to service_role;

-- Owner-only cash reconciliation for ad revenue settlements (never auto-reconciled).
create or replace function public.trc_ad_revenue_settlement_reconcile(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid := nullif(p_payload->>'settlement_id', '')::uuid;
  v_reconciled numeric(18, 2) := nullif(p_payload->>'reconciled_ngn', '')::numeric(18, 2);
  v_ref text := nullif(trim(coalesce(p_payload->>'external_reference', '')), '');
  v_notes text := nullif(trim(coalesce(p_payload->>'notes', '')), '');
  v_row public.trc_ad_revenue_settlements%rowtype;
begin
  if (select auth.role()) is distinct from 'service_role'
     and not coalesce((select private.is_platform_owner()), false) then
    raise exception 'platform owner or service role required';
  end if;

  if v_id is null then
    raise exception 'settlement_id required';
  end if;
  if v_reconciled is null or v_reconciled <= 0 then
    raise exception 'reconciled_ngn must be positive';
  end if;

  select * into v_row
  from public.trc_ad_revenue_settlements
  where id = v_id
  for update;

  if not found then
    raise exception 'settlement not found';
  end if;
  if v_row.status = 'void' then
    raise exception 'cannot reconcile a void settlement';
  end if;
  if v_row.status = 'reconciled' then
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'id', v_row.id,
      'external_reference', v_row.external_reference,
      'status', v_row.status,
      'reconciled_ngn', v_row.reconciled_ngn,
      'reconciled_at', v_row.reconciled_at
    );
  end if;

  v_ref := coalesce(v_ref, nullif(trim(coalesce(v_row.external_reference, '')), ''));
  if v_ref is null or char_length(v_ref) < 4 then
    raise exception 'external_reference required to reconcile cash receipt';
  end if;

  update public.trc_ad_revenue_settlements
  set external_reference = v_ref,
      earned_ngn = greatest(earned_ngn, v_reconciled),
      received_ngn = greatest(received_ngn, v_reconciled),
      reconciled_ngn = v_reconciled,
      status = 'reconciled',
      reconciled_by = coalesce(v_uid, reconciled_by),
      reconciled_at = now(),
      notes = coalesce(v_notes, notes)
  where id = v_id
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'id', v_row.id,
    'external_reference', v_row.external_reference,
    'status', v_row.status,
    'reconciled_ngn', v_row.reconciled_ngn,
    'reconciled_at', v_row.reconciled_at
  );
end;
$$;

revoke all on function public.trc_ad_revenue_settlement_reconcile(jsonb) from public, anon;
grant execute on function public.trc_ad_revenue_settlement_reconcile(jsonb) to authenticated, service_role;

-- ============================================================================
-- 3. Sponsor campaigns, inactive sponsor admin RLS, public gifting & telemetry
-- ============================================================================

-- Allow admins/staff/owner and sponsor operators to inspect inactive sponsors while
-- keeping public reads restricted to active sponsors.
drop policy if exists trc_sponsors_select on public.trc_sponsors;
drop policy if exists trc_sponsors_select_anon on public.trc_sponsors;
drop policy if exists trc_sponsors_select_authenticated on public.trc_sponsors;

create policy trc_sponsors_select_anon
  on public.trc_sponsors
  for select
  to anon
  using (is_active);

create policy trc_sponsors_select_authenticated
  on public.trc_sponsors
  for select
  to authenticated
  using (
    is_active
    or (select private.is_staff())
    or (select private.is_admin())
    or (select private.is_platform_owner())
    or (select private.is_sponsor_operator(id))
  );

-- Minimal public gift beneficiary lookup for active company sponsors without exposing
-- the full trc_sponsor_operators roster.
create or replace function public.trc_sponsor_public_gift_beneficiary(p_sponsor_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_username text;
  v_display_name text;
begin
  if p_sponsor_id is null then
    return null;
  end if;

  if not exists (
    select 1
    from public.trc_sponsors s
    where s.id = p_sponsor_id
      and s.is_active = true
  ) then
    return null;
  end if;

  select p.id, p.username, p.display_name
    into v_user_id, v_username, v_display_name
  from public.trc_sponsor_operators o
  join public.profiles p on p.id = o.user_id
  where o.sponsor_id = p_sponsor_id
    and o.role = 'owner'
  order by o.created_at asc
  limit 1;

  if v_user_id is null then
    return null;
  end if;

  return jsonb_build_object(
    'user_id', v_user_id,
    'username', v_username,
    'display_name', v_display_name
  );
end;
$$;

revoke all on function public.trc_sponsor_public_gift_beneficiary(uuid) from public;
grant execute on function public.trc_sponsor_public_gift_beneficiary(uuid) to anon, authenticated, service_role;

-- Allow Arena ad telemetry route (service_role) to record validated ad interactions.
grant execute on function public.track_ad_interaction(uuid, text) to service_role;

-- Link promotional campaigns to optional company sponsor.
alter table public.trc_promotional_campaigns
  add column if not exists sponsor_id uuid references public.trc_sponsors(id) on delete set null;

create index if not exists idx_trc_promotional_campaigns_sponsor
  on public.trc_promotional_campaigns (sponsor_id)
  where sponsor_id is not null;

-- Preserve all 20261222/20261224 campaign invariants while adding sponsor_id and
-- explicit-key clearing for optional text fields.
create or replace function public.trc_campaign_upsert(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p_payload->>'id', '')::uuid;
  v_code text := lower(trim(coalesce(p_payload->>'code', '')));
  v_title text := trim(coalesce(p_payload->>'title', ''));
  v_type text := coalesce(nullif(p_payload->>'campaign_type', ''), 'other');
  v_reward numeric(24,4) := coalesce((p_payload->>'reward_amount')::numeric, 0);
  v_budget numeric(24,4) := nullif(p_payload->>'budget_total', '')::numeric;
  v_max int := nullif(p_payload->>'max_recipients', '')::int;
  v_status text := coalesce(nullif(p_payload->>'status', ''), 'draft');
  v_verify text := coalesce(nullif(p_payload->>'verification_method', ''), 'manual_evidence');
  v_sponsor_id uuid := nullif(p_payload->>'sponsor_id', '')::uuid;
  v_starts timestamptz;
  v_ends timestamptz;
  v_row public.trc_promotional_campaigns%rowtype;
  v_prev_status text;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if not (private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised to manage campaigns';
  end if;
  if v_code = '' or v_title = '' then raise exception 'code and title required'; end if;
  if v_reward <= 0 then raise exception 'reward_amount must be positive'; end if;
  if v_status not in ('draft', 'active', 'closed') then raise exception 'invalid status'; end if;
  if v_status = 'closed' and not private.is_platform_owner() then
    raise exception 'only platform owner can close campaigns';
  end if;
  if v_type not in (
    'website_visit','app_discovery','social_discovery','store_discovery',
    'survey','registration_task','other'
  ) then
    raise exception 'invalid campaign_type';
  end if;
  if v_verify not in ('manual_evidence', 'click_receipt_only') then
    raise exception 'invalid verification_method';
  end if;
  if v_sponsor_id is not null
     and not exists (select 1 from public.trc_sponsors s where s.id = v_sponsor_id) then
    raise exception 'sponsor not found';
  end if;

  if p_payload ? 'starts_at' then
    v_starts := nullif(p_payload->>'starts_at', '')::timestamptz;
  end if;
  if p_payload ? 'ends_at' then
    v_ends := nullif(p_payload->>'ends_at', '')::timestamptz;
  end if;

  if v_id is null then
    if v_verify = 'click_receipt_only' then
      raise exception 'new campaigns must use manual_evidence verification';
    end if;
    if v_budget is null or v_budget <= 0 then raise exception 'budget_total required'; end if;
    if v_max is null or v_max <= 0 then raise exception 'max_recipients required'; end if;
    if p_payload ? 'starts_at' and p_payload ? 'ends_at'
       and v_starts is not null and v_ends is not null
       and v_starts >= v_ends then
      raise exception 'starts_at must be before ends_at';
    end if;

    insert into public.trc_promotional_campaigns (
      code, title, campaign_type, reward_amount, budget_total, max_recipients,
      status, description, created_by, instructions, target_url, starts_at, ends_at,
      evidence_requirements, verification_method, reward_wallet_class,
      sponsor_id, closed_by, closed_at
    ) values (
      v_code, v_title, v_type, v_reward, v_budget, v_max,
      v_status, nullif(trim(coalesce(p_payload->>'description', '')), ''), v_uid,
      nullif(trim(coalesce(p_payload->>'instructions', '')), ''),
      nullif(trim(coalesce(p_payload->>'target_url', '')), ''),
      case when p_payload ? 'starts_at' then v_starts else null end,
      case when p_payload ? 'ends_at' then v_ends else null end,
      nullif(trim(coalesce(p_payload->>'evidence_requirements', '')), ''),
      'manual_evidence',
      'promotional',
      v_sponsor_id,
      case when v_status = 'closed' then v_uid else null end,
      case when v_status = 'closed' then now() else null end
    ) returning * into v_row;

    perform private.trc_campaign_append_status_history(
      v_row.id, null, v_row.status, 'created', v_uid
    );
  else
    select * into v_row from public.trc_promotional_campaigns where id = v_id for update;
    if not found then raise exception 'campaign not found'; end if;
    v_prev_status := v_row.status;

    if v_prev_status = 'closed' and v_status in ('draft', 'active') then
      raise exception 'closed campaigns are terminal; use trc_campaign_reopen';
    end if;
    if v_prev_status is distinct from 'closed' and v_status = 'closed'
       and not private.is_platform_owner() then
      raise exception 'only platform owner can close campaigns';
    end if;

    if p_payload ? 'verification_method' then
      if v_verify = 'click_receipt_only'
         and coalesce(v_row.verification_method, '') is distinct from 'click_receipt_only' then
        raise exception 'cannot switch a campaign to click_receipt_only';
      end if;
      if coalesce(v_row.verification_method, 'manual_evidence') = 'click_receipt_only'
         and v_verify = 'manual_evidence' then
        raise exception 'use trc_campaign_convert_to_manual_evidence to convert legacy click-only campaigns';
      end if;
      if v_verify is distinct from coalesce(v_row.verification_method, 'manual_evidence') then
        raise exception 'verification_method cannot be changed via upsert';
      end if;
    end if;
    v_verify := coalesce(v_row.verification_method, 'manual_evidence');

    if p_payload ? 'starts_at' and p_payload ? 'ends_at' then
      if v_starts is not null and v_ends is not null and v_starts >= v_ends then
        raise exception 'starts_at must be before ends_at';
      end if;
    elsif p_payload ? 'starts_at' then
      if v_starts is not null and v_row.ends_at is not null and v_starts >= v_row.ends_at then
        raise exception 'starts_at must be before ends_at';
      end if;
    elsif p_payload ? 'ends_at' then
      if v_ends is not null and v_row.starts_at is not null and v_row.starts_at >= v_ends then
        raise exception 'starts_at must be before ends_at';
      end if;
    end if;

    update public.trc_promotional_campaigns
    set code = v_code,
        title = v_title,
        campaign_type = v_type,
        reward_amount = v_reward,
        budget_total = coalesce(v_budget, budget_total),
        max_recipients = coalesce(v_max, max_recipients),
        status = v_status,
        description = case
          when p_payload ? 'description' then nullif(trim(coalesce(p_payload->>'description', '')), '')
          else description
        end,
        instructions = case
          when p_payload ? 'instructions' then nullif(trim(coalesce(p_payload->>'instructions', '')), '')
          else instructions
        end,
        target_url = case
          when p_payload ? 'target_url' then nullif(trim(coalesce(p_payload->>'target_url', '')), '')
          else target_url
        end,
        starts_at = case
          when p_payload ? 'starts_at' then v_starts
          else starts_at
        end,
        ends_at = case
          when p_payload ? 'ends_at' then v_ends
          else ends_at
        end,
        evidence_requirements = case
          when p_payload ? 'evidence_requirements' then nullif(trim(coalesce(p_payload->>'evidence_requirements', '')), '')
          else evidence_requirements
        end,
        sponsor_id = case
          when p_payload ? 'sponsor_id' then v_sponsor_id
          else sponsor_id
        end,
        verification_method = v_verify,
        closed_by = case when v_status = 'closed' then coalesce(closed_by, v_uid) else closed_by end,
        closed_at = case when v_status = 'closed' then coalesce(closed_at, now()) else closed_at end
    where id = v_id
    returning * into v_row;

    if v_prev_status is distinct from v_row.status then
      perform private.trc_campaign_append_status_history(
        v_row.id, v_prev_status, v_row.status,
        case when v_row.status = 'closed' then 'closed via upsert' else 'status via upsert' end,
        v_uid
      );
    end if;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'code', v_row.code,
    'status', v_row.status,
    'reward_amount', v_row.reward_amount,
    'verification_method', v_row.verification_method,
    'sponsor_id', v_row.sponsor_id,
    'starts_at', v_row.starts_at,
    'ends_at', v_row.ends_at
  );
end;
$$;

revoke all on function public.trc_campaign_upsert(jsonb) from public, anon;
grant execute on function public.trc_campaign_upsert(jsonb) to authenticated;

create or replace function public.trc_campaign_list_active()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'code', c.code,
          'title', c.title,
          'description', c.description,
          'campaign_type', c.campaign_type,
          'reward_amount', c.reward_amount,
          'status', c.status,
          'instructions', c.instructions,
          'target_url', c.target_url,
          'evidence_requirements', c.evidence_requirements,
          'verification_method', c.verification_method,
          'starts_at', c.starts_at,
          'ends_at', c.ends_at,
          'sponsor_id', c.sponsor_id,
          'sponsor_name', s.company_name,
          'sponsor_slug', s.slug
        )
        order by c.created_at desc
      )
      from public.trc_promotional_campaigns c
      left join public.trc_sponsors s
        on s.id = c.sponsor_id
       and s.is_active = true
      where c.status = 'active'
        and (c.starts_at is null or c.starts_at <= now())
        and (c.ends_at is null or c.ends_at > now())
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.trc_campaign_list_active() from public, anon;
grant execute on function public.trc_campaign_list_active() to authenticated, anon;

create or replace function public.trc_campaign_my_participation(p_campaign_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_receipt public.trc_promotional_campaign_receipts%rowtype;
  v_sub public.trc_campaign_submissions%rowtype;
  v_has_receipt boolean := false;
  v_has_sub boolean := false;
begin
  if v_uid is null then raise exception 'authentication required'; end if;

  select * into v_receipt
  from public.trc_promotional_campaign_receipts
  where campaign_id = p_campaign_id and user_id = v_uid;
  v_has_receipt := found;

  select * into v_sub
  from public.trc_campaign_submissions
  where campaign_id = p_campaign_id and user_id = v_uid;
  v_has_sub := found;

  return jsonb_build_object(
    'has_receipt', v_has_receipt,
    'receipt_id', case when v_has_receipt then v_receipt.id else null end,
    'rewarded', case when v_has_receipt then v_receipt.rewarded else false end,
    'submission_id', case when v_has_sub then v_sub.id else null end,
    'submission_status', case when v_has_sub then v_sub.status else null end,
    'review_notes', case when v_has_sub and v_sub.status = 'rejected' then v_sub.review_notes else null end,
    'evidence_text', case when v_has_sub then v_sub.evidence_text else null end,
    'evidence_url', case when v_has_sub then v_sub.evidence_url else null end
  );
end;
$$;

revoke all on function public.trc_campaign_my_participation(uuid) from public, anon;
grant execute on function public.trc_campaign_my_participation(uuid) to authenticated;

-- ============================================================================
-- 4. Communications in-app fix, scheduler auth & worker admin inspection RPCs
-- ============================================================================

-- Restore platform_live mapping alongside arena_* mapping from 20261291.
create or replace function public.trc_comm_commit_in_app(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.trc_comm_messages%rowtype;
  v_kind text;
  v_context text;
  v_title text;
  v_body text;
  v_note uuid;
begin
  if not private.trc_comm_worker_authorised() then
    raise exception 'not authorised';
  end if;
  select * into v_row from public.trc_comm_messages where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;
  if v_row.channel <> 'in_app' then
    return jsonb_build_object('ok', false, 'reason', 'not_in_app');
  end if;
  if v_row.status = 'sent' then
    return jsonb_build_object('ok', true, 'idempotent', true, 'id', p_id);
  end if;
  if v_row.status <> 'processing' then
    return jsonb_build_object('ok', false, 'reason', 'not_processing');
  end if;

  v_kind := case
    when v_row.event_type in ('host_live', 'platform_live', 'affiliate_live', 'session_reminder') then 'live_alert'
    when v_row.event_type like 'raffle_%' then 'raffle_result'
    when v_row.event_type like 'arena_%' then 'arena_result'
    when v_row.event_type in ('sponsor_campaign_active', 'sponsor_offer') then 'sponsor_message'
    else 'competition_status'
  end;
  v_context := case
    when v_row.event_type in ('affiliate_live', 'session_reminder') then 'affiliate'
    when v_row.event_type = 'host_live' then 'host'
    when v_row.event_type = 'platform_live' then 'platform'
    when v_row.event_type like 'raffle_%' then 'raffle_draw'
    when v_row.event_type like 'arena_%' then 'arena_match'
    when v_row.event_type in ('sponsor_campaign_active', 'sponsor_offer') then 'campaign'
    else 'box_event'
  end;
  v_title := coalesce(v_row.template_variables->>'title', v_row.event_type);
  v_body := coalesce(v_row.template_variables->>'body', v_row.template_variables->>'outcome');

  v_note := public.trc_notify(
    v_row.recipient_user_id,
    null,
    v_kind,
    v_title,
    v_body,
    v_context,
    v_row.context_id,
    jsonb_build_object(
      'url', coalesce(v_row.link_url, '/notifications'),
      'event_type', v_row.event_type,
      'template_key', v_row.template_key,
      'outcome', v_row.template_variables->>'outcome',
      'rank', v_row.template_variables->>'rank',
      'payout', v_row.template_variables->>'payout'
    ),
    'comm:' || v_row.id::text
  );

  update public.trc_comm_messages
  set status = 'sent',
      provider_status = 'accepted',
      provider_accepted_at = coalesce(provider_accepted_at, now()),
      sent_at = coalesce(sent_at, now()),
      provider_message_id = v_note::text,
      locked_until = null,
      locked_by = null,
      last_error = null
  where id = p_id;

  return jsonb_build_object('ok', true, 'notification_id', v_note, 'id', p_id);
end;
$$;

revoke all on function public.trc_comm_commit_in_app(uuid) from public, anon, authenticated;
grant execute on function public.trc_comm_commit_in_app(uuid) to service_role;

-- Align scheduler installer gate with private.trc_comm_authorised() (clan admins only).
create or replace function public.trc_comm_install_scheduler()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cron boolean;
  v_net boolean;
begin
  if not private.trc_comm_authorised()
     and (select auth.role()) is distinct from 'service_role'
     and session_user <> 'postgres'
     and not coalesce((select rolsuper from pg_roles where rolname = session_user), false) then
    raise exception 'not authorised';
  end if;
  select exists (select 1 from pg_extension where extname = 'pg_cron') into v_cron;
  select exists (select 1 from pg_extension where extname = 'pg_net') into v_net;
  if not v_cron then
    return jsonb_build_object(
      'installed', false,
      'pg_cron', false,
      'pg_net', v_net,
      'reason', 'pg_cron is not available on this database. The migration already attempted to enable it.'
    );
  end if;
  if not exists (select 1 from cron.job where jobname = 'trc-comm-dispatch') then
    perform cron.schedule(
      'trc-comm-dispatch',
      '* * * * *',
      $cmd$select public.trc_comm_dispatch_tick();$cmd$
    );
  end if;
  if not exists (select 1 from cron.job where jobname = 'trc-comm-reminders') then
    perform cron.schedule(
      'trc-comm-reminders',
      '*/5 * * * *',
      $cmd$select public.trc_comm_enqueue_due_reminders();$cmd$
    );
  end if;
  return jsonb_build_object(
    'installed', true,
    'dispatch_job', 'trc-comm-dispatch',
    'reminder_job', 'trc-comm-reminders',
    'http_ready', v_net
  );
end;
$$;

revoke all on function public.trc_comm_install_scheduler() from public, anon;
grant execute on function public.trc_comm_install_scheduler() to authenticated, service_role;

-- Helper to scrub phone/email patterns from error strings before returning to admin UI.
create or replace function private.trc_comm_scrub_error(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_text is null then null
    else left(
      regexp_replace(
        regexp_replace(p_text, '\+?[0-9]{7,15}', '[redacted-phone]', 'g'),
        '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}',
        '[redacted-email]',
        'g'
      ),
      280
    )
  end;
$$;

revoke all on function private.trc_comm_scrub_error(text) from public, anon, authenticated;

-- Enrich admin overview with worker settings, allowlist UUIDs, rate card, due/stuck counts & top errors.
create or replace function public.trc_comm_admin_overview(
  p_channel text default null,
  p_event_type text default null,
  p_context_id uuid default null,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.trc_comm_settings%rowtype;
  v_counts jsonb;
  v_spent integer;
  v_rate_card jsonb;
  v_top_errors jsonb;
  v_due_now integer := 0;
  v_stuck_processing integer := 0;
begin
  if not private.trc_comm_authorised() then
    raise exception 'not authorised';
  end if;
  if exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'partner') then
    raise exception 'sponsors cannot create broadcasts';
  end if;

  select * into v_settings from public.trc_comm_settings where id = 'trc';

  select coalesce(jsonb_object_agg(status, total), '{}'::jsonb) into v_counts
  from (
    select status, count(*)::int as total
    from public.trc_comm_messages
    where (p_channel is null or channel = p_channel)
      and (p_event_type is null or event_type = p_event_type)
      and (p_context_id is null or context_id = p_context_id)
      and (p_from is null or created_at >= p_from)
      and (p_to is null or created_at < p_to)
    group by status
  ) s;

  select
    count(*) filter (
      where status = 'pending'
        and scheduled_at <= now()
        and (next_attempt_at is null or next_attempt_at <= now())
    )::int,
    count(*) filter (
      where status = 'processing'
        and (locked_until is null or locked_until <= now())
    )::int
    into v_due_now, v_stuck_processing
  from public.trc_comm_messages
  where (p_channel is null or channel = p_channel)
    and (p_event_type is null or event_type = p_event_type)
    and (p_context_id is null or context_id = p_context_id)
    and (p_from is null or created_at >= p_from)
    and (p_to is null or created_at < p_to);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'channel', r.channel,
        'category', r.category,
        'cost_minor', r.cost_minor
      )
      order by r.channel, r.category
    ),
    '[]'::jsonb
  ) into v_rate_card
  from public.trc_comm_rate_card r;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('error', e.err, 'count', e.total)
      order by e.total desc, e.err asc
    ),
    '[]'::jsonb
  ) into v_top_errors
  from (
    select
      coalesce(private.trc_comm_scrub_error(nullif(trim(last_error), '')), 'unknown error') as err,
      count(*)::int as total
    from public.trc_comm_messages
    where status in ('failed', 'suppressed')
      and (p_channel is null or channel = p_channel)
      and (p_event_type is null or event_type = p_event_type)
      and (p_context_id is null or context_id = p_context_id)
      and (p_from is null or created_at >= p_from)
      and (p_to is null or created_at < p_to)
    group by 1
    order by total desc, 1 asc
    limit 10
  ) e;

  select spent_minor into v_spent
  from public.trc_comm_spend_daily
  where spend_day = private.trc_comm_local_day();

  return jsonb_build_object(
    'counts', coalesce(v_counts, '{}'::jsonb),
    'due_now', coalesce(v_due_now, 0),
    'stuck_processing', coalesce(v_stuck_processing, 0),
    'test_mode', v_settings.test_mode,
    'daily_budget_minor', v_settings.daily_budget_minor,
    'spent_today_minor', coalesce(v_spent, 0),
    'max_per_user_per_day', v_settings.max_per_user_per_day,
    'quiet_start', v_settings.quiet_start,
    'quiet_end', v_settings.quiet_end,
    'quiet_timezone', v_settings.quiet_timezone,
    'allowlist_count', coalesce(array_length(v_settings.test_allowlist, 1), 0),
    'test_allowlist', coalesce(to_jsonb(v_settings.test_allowlist), '[]'::jsonb),
    'worker_url', v_settings.worker_url,
    'rate_card', coalesce(v_rate_card, '[]'::jsonb),
    'top_errors', coalesce(v_top_errors, '[]'::jsonb),
    'campaign_delivery', (
      select count(*)::int from public.trc_comm_messages
      where is_test = false and status in ('sent', 'delivered', 'read')
        and (p_event_type is null or event_type = p_event_type)
        and (p_context_id is null or context_id = p_context_id)
    )
  );
end;
$$;

revoke all on function public.trc_comm_admin_overview(text, text, uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.trc_comm_admin_overview(text, text, uuid, timestamptz, timestamptz) to authenticated, service_role;

-- Sanitized outbox inspector for clan admins (never exposes destination PII).
create or replace function public.trc_comm_admin_list_outbox(
  p_status text default null,
  p_channel text default null,
  p_event_type text default null,
  p_is_test boolean default null,
  p_limit integer default 50
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := greatest(1, least(100, coalesce(p_limit, 50)));
begin
  if not private.trc_comm_authorised() then
    raise exception 'not authorised';
  end if;
  if exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'partner') then
    raise exception 'sponsors cannot create broadcasts';
  end if;

  if p_status is not null and p_status not in ('pending', 'processing', 'sent', 'delivered', 'read', 'failed', 'suppressed') then
    raise exception 'invalid status filter';
  end if;
  if p_channel is not null and p_channel not in ('in_app', 'push', 'whatsapp', 'sms', 'email') then
    raise exception 'invalid channel filter';
  end if;

  return coalesce(
    (
      select jsonb_agg(row_json order by row_created desc)
      from (
        select
          m.created_at as row_created,
          jsonb_build_object(
            'id', m.id,
            'recipient_user_id', m.recipient_user_id,
            'recipient_username', p.username,
            'event_type', m.event_type,
            'category', m.category,
            'channel', m.channel,
            'template_key', m.template_key,
            'title', m.template_variables->>'title',
            'link_url', m.link_url,
            'status', m.status,
            'is_test', m.is_test,
            'attempt_count', m.attempt_count,
            'permanent_failure', m.permanent_failure,
            'provider_status', m.provider_status,
            'last_error', private.trc_comm_scrub_error(m.last_error),
            'cost_minor', m.cost_minor,
            'scheduled_at', m.scheduled_at,
            'next_attempt_at', m.next_attempt_at,
            'locked_until', m.locked_until,
            'created_at', m.created_at,
            'sent_at', m.sent_at,
            'failed_at', m.failed_at,
            'context_id', m.context_id
          ) as row_json
        from public.trc_comm_messages m
        left join public.profiles p on p.id = m.recipient_user_id
        where (p_status is null or m.status = p_status)
          and (p_channel is null or m.channel = p_channel)
          and (p_event_type is null or m.event_type = p_event_type)
          and (p_is_test is null or m.is_test = p_is_test)
        order by m.created_at desc
        limit v_limit
      ) sub
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.trc_comm_admin_list_outbox(text, text, text, boolean, integer) from public, anon;
grant execute on function public.trc_comm_admin_list_outbox(text, text, text, boolean, integer) to authenticated, service_role;

-- Requeue a failed, deferred, or stale-processing message while preserving opt-in consent rules.
create or replace function public.trc_comm_requeue_message(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.trc_comm_messages%rowtype;
begin
  if not private.trc_comm_authorised() then
    raise exception 'not authorised';
  end if;
  if exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'partner') then
    raise exception 'sponsors cannot create broadcasts';
  end if;
  if p_id is null then
    raise exception 'message id required';
  end if;

  select * into v_row
  from public.trc_comm_messages
  where id = p_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if v_row.status in ('sent', 'delivered', 'read') then
    return jsonb_build_object('ok', false, 'reason', 'already_delivered', 'status', v_row.status);
  end if;

  if v_row.status = 'processing' and v_row.locked_until is not null and v_row.locked_until > now() then
    return jsonb_build_object('ok', false, 'reason', 'locked_processing', 'locked_until', v_row.locked_until);
  end if;

  if not exists (
    select 1
    from public.trc_comm_preferences pref
    where pref.user_id = v_row.recipient_user_id
      and pref.category = v_row.category
      and pref.channel = v_row.channel
      and pref.opted_in = true
  ) then
    return jsonb_build_object('ok', false, 'reason', 'no_consent');
  end if;

  update public.trc_comm_messages
  set status = 'pending',
      permanent_failure = false,
      attempt_count = 0,
      next_attempt_at = now(),
      scheduled_at = least(scheduled_at, now()),
      locked_until = null,
      locked_by = null,
      failed_at = null,
      provider_status = null,
      last_error = 'requeued by administrator'
  where id = p_id;

  return jsonb_build_object('ok', true, 'id', p_id, 'status', 'pending');
end;
$$;

revoke all on function public.trc_comm_requeue_message(uuid) from public, anon;
grant execute on function public.trc_comm_requeue_message(uuid) to authenticated, service_role;

-- Safe boolean-only DB scheduler/extension/vault readiness inspector (never leaks secret values).
create or replace function public.trc_comm_scheduler_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cron boolean := false;
  v_net boolean := false;
  v_vault_available boolean := false;
  v_vault_secret_present boolean := false;
  v_worker_url text;
  v_jobs jsonb := '[]'::jsonb;
begin
  if not private.trc_comm_authorised() then
    raise exception 'not authorised';
  end if;
  if exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'partner') then
    raise exception 'sponsors cannot create broadcasts';
  end if;

  select exists (select 1 from pg_extension where extname = 'pg_cron') into v_cron;
  select exists (select 1 from pg_extension where extname = 'pg_net') into v_net;
  select worker_url into v_worker_url from public.trc_comm_settings where id = 'trc';

  v_vault_available := to_regclass('vault.decrypted_secrets') is not null;
  if v_vault_available then
    begin
      execute
        'select exists (select 1 from vault.decrypted_secrets where name = $1 and coalesce(decrypted_secret, '''') <> '''')'
        into v_vault_secret_present
        using 'trc_comm_worker_secret';
    exception when others then
      v_vault_secret_present := false;
    end;
  end if;

  if to_regclass('cron.job') is not null then
    begin
      execute $q$
        select coalesce(
          jsonb_agg(
            jsonb_build_object(
              'jobname', j.jobname,
              'schedule', j.schedule,
              'active', coalesce(j.active, true)
            )
            order by j.jobname
          ),
          '[]'::jsonb
        )
        from cron.job j
        where j.jobname in ('trc-comm-dispatch', 'trc-comm-reminders')
      $q$
      into v_jobs;
    exception when others then
      v_jobs := '[]'::jsonb;
    end;
  end if;

  return jsonb_build_object(
    'pg_cron', v_cron,
    'pg_net', v_net,
    'vault_available', v_vault_available,
    'vault_secret_present', v_vault_secret_present,
    'worker_url_set', coalesce(nullif(trim(v_worker_url), ''), '') <> '',
    'worker_url', v_worker_url,
    'jobs', coalesce(v_jobs, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.trc_comm_scheduler_status() from public, anon;
grant execute on function public.trc_comm_scheduler_status() to authenticated, service_role;
