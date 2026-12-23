-- Inline, account-level 18+ declarations for threshold-only TRC features.
-- This is distinct from DOB-based eligibility required by Connections/JAPA age calculations.

alter table public.trc_account_age_attestations
  add column if not exists adult_declaration_at timestamptz;

alter table public.trc_account_age_attestations
  drop constraint if exists trc_age_dob_required_unless_conflict_chk;

alter table public.trc_account_age_attestations
  add constraint trc_age_dob_required_unless_conflict_chk check (
    status = 'conflict_pending_review'
    or date_of_birth is not null
    or adult_declaration_at is not null
  );

create or replace function public.trc_account_age_attestations_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    if old.date_of_birth is not null
       and new.date_of_birth is distinct from old.date_of_birth
       and coalesce(auth.role(), 'service_role') <> 'service_role' then
      raise exception 'TRC account date of birth is locked once attested' using errcode = '42501';
    end if;
    if old.adult_declaration_at is not null
       and new.adult_declaration_at is distinct from old.adult_declaration_at
       and coalesce(auth.role(), 'service_role') <> 'service_role' then
      raise exception 'TRC adult declaration is locked once recorded' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- The helper is not exposed to client roles. Only trusted SECURITY DEFINER RPCs use it.
create or replace function private.trc_account_has_18plus_attestation(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.trc_account_age_attestations a
    where a.user_id = p_user_id
      and a.status in ('attested', 'staff_resolved')
      and (
        (a.date_of_birth is not null
          and a.date_of_birth <= (current_date - interval '18 years')::date)
        or
        (a.date_of_birth is null and a.adult_declaration_at is not null)
      )
  );
$$;

revoke all on function private.trc_account_has_18plus_attestation(uuid)
  from public, anon, authenticated;

-- Sponsored giveaway entry now accepts either an existing adult DOB record or the new
-- one-click 18+ declaration. Underage and conflict-pending records remain ineligible.
-- Preserve the published schedule cutoff introduced by the automatic-draw migration.
-- Members must declare on-page; underage and conflict-pending records remain blocked.
create or replace function public.trc_sponsored_giveaway_enter(
  p_giveaway_id uuid,
  p_follow_acknowledged boolean default false,
  p_action_handle text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_status text;
  v_draw_at timestamptz;
  v_entry_id uuid;
begin
  if v_uid is null then raise exception 'Sign in to enter'; end if;

  select status, draw_at into v_status, v_draw_at
  from public.trc_sponsored_giveaways
  where id = p_giveaway_id
  for update;

  if not found then raise exception 'Sponsored giveaway not found'; end if;
  if v_status <> 'open' then raise exception 'This sponsored giveaway is not accepting entries'; end if;
  if v_draw_at is not null and now() >= v_draw_at then
    raise exception 'Entries are closed; the automatic system draw is starting';
  end if;

  if not private.trc_account_has_18plus_attestation(v_uid) then
    raise exception 'Confirm that you are 18 or older on this page before entering the giveaway';
  end if;

  insert into public.trc_sponsored_giveaway_entries(
    giveaway_id,user_id,sponsor_follow_acknowledged,sponsor_action_handle
  ) values (p_giveaway_id,v_uid,false,null)
  on conflict (giveaway_id,user_id) do nothing
  returning id into v_entry_id;

  if v_entry_id is null then
    return jsonb_build_object('entered',true,'already_entered',true);
  end if;

  update public.trc_sponsored_giveaways
  set entries_count=entries_count+1,updated_at=now()
  where id=p_giveaway_id;

  return jsonb_build_object('entered',true,'already_entered',false,'follow_required',false);
end;
$function$;


-- The raffle purchase RPC checks the saved account declaration server-side;
-- the client boolean is an explicit confirmation, not the source of eligibility.
CREATE OR REPLACE FUNCTION public.trc_raffle_buy_tickets(p_draw_id uuid, p_ticket_count integer, p_consent boolean, p_age_attested_18 boolean, p_idempotency_key text, p_promotional_amount numeric DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_draw public.trc_raffle_draws%rowtype;
  v_existing int;
  v_is_sub boolean;
  v_role text;
  v_total numeric(24, 4);
  v_promo numeric(24, 4) := round(coalesce(p_promotional_amount, 0), 4);
  v_ordinary numeric(24, 4);
  v_entry jsonb;
  v_alloc jsonb;
  v_purchase public.trc_raffle_purchases%rowtype;
  v_ticket_id uuid;
  i int;
  v_next int;
  v_ticket_ids uuid[] := '{}';
  v_key text := nullif(trim(p_idempotency_key), '');
  v_lock_key bigint;
  v_ord_bal numeric(24,4);
  v_promo_bal numeric(24,4);
  v_postings jsonb := '[]'::jsonb;
  v_new_gross numeric(24,4);
  v_target_fee numeric(24,4);
  v_fee_delta numeric(24,4);
  v_prize_delta numeric(24,4);
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if not coalesce(p_consent, false) or not coalesce(p_age_attested_18, false) then
    raise exception 'raffle consent and 18+ attestation required';
  end if;
  if not private.trc_account_has_18plus_attestation(v_uid) then
    raise exception 'You must confirm that you are 18 or older on your TRC account before entering the raffle';
  end if;
  if p_ticket_count is null or p_ticket_count < 1 or p_ticket_count > 10 then
    raise exception 'ticket count must be 1..10';
  end if;
  if v_key is null then raise exception 'idempotency_key required'; end if;
  if v_promo < 0 then raise exception 'promotional amount cannot be negative'; end if;

  v_lock_key := ('x' || substr(md5(v_key), 1, 16))::bit(64)::bigint;
  perform pg_advisory_xact_lock(v_lock_key);

  select * into v_purchase from public.trc_raffle_purchases where idempotency_key = v_key;
  if found then
    if v_purchase.user_id is distinct from v_uid then
      raise exception 'idempotency key belongs to another account';
    end if;
    if v_purchase.draw_id is distinct from p_draw_id
       or v_purchase.ticket_count is distinct from p_ticket_count
       or coalesce(v_purchase.promotional_amount, 0) is distinct from v_promo then
      raise exception 'idempotency key already used with different arguments';
    end if;
    return jsonb_build_object(
      'ok', true, 'replayed', true, 'purchase_id', v_purchase.id,
      'tickets', v_purchase.ticket_count, 'debited', v_purchase.total_amount,
      'ordinary_amount', v_purchase.ordinary_amount,
      'promotional_amount', v_purchase.promotional_amount
    );
  end if;

  select * into v_draw from public.trc_raffle_draws where id = p_draw_id for update;
  if not found then raise exception 'draw not found'; end if;
  perform private.trc_raffle_require_schedule(v_draw);
  if v_draw.seed_commit is null then
    raise exception 'seed commitment required before ticket sales';
  end if;
  if v_draw.status not in ('scheduled', 'open') then
    raise exception 'draw not open for sales';
  end if;
  if now() >= v_draw.sales_close_at then
    raise exception 'sales closed for this draw';
  end if;

  if coalesce(v_draw.audience_scope, 'all') = 'subscribers_only' then
    select p.is_subscriber, p.role::text
      into v_is_sub, v_role
    from public.profiles p
    where p.id = v_uid;

    if not coalesce(v_is_sub, false)
       and coalesce(v_role, '') not in ('mumcy_imisi', 'chief_moderator') then
      raise exception 'This raffle is exclusively for Mumcy Imisi Subscribers'
        using errcode = 'P0001';
    end if;
  end if;

  select count(*)::int into v_existing
  from public.trc_raffle_tickets
  where draw_id = p_draw_id and user_id = v_uid;
  if v_existing + p_ticket_count > 10 then
    raise exception 'maximum 10 tickets per user per draw';
  end if;

  if not v_draw.config_frozen then
    update public.trc_raffle_draws set config_frozen = true, status = 'open' where id = p_draw_id;
  elsif v_draw.status = 'scheduled' then
    update public.trc_raffle_draws set status = 'open' where id = p_draw_id;
  end if;

  perform private.trc_raffle_freeze_fee_internal(p_draw_id);
  select * into v_draw from public.trc_raffle_draws where id = p_draw_id;

  v_total := p_ticket_count * v_draw.ticket_price;
  if v_promo > v_total then raise exception 'promotional amount exceeds ticket total'; end if;
  v_ordinary := v_total - v_promo;

  perform public.trc_coin_ensure_user_accounts(v_uid, false);
  perform public.trc_coin_ensure_member_classifications(v_uid);

  select coalesce(p.balance, 0) into v_ord_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin'
  for update of a;

  select coalesce(p.balance, 0) into v_promo_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin:promotional'
  for update of a;

  if v_ordinary > 0 and v_ord_bal < v_ordinary then
    raise exception 'insufficient Ordinary TRC for raffle entry';
  end if;
  if v_promo > 0 and v_promo_bal < v_promo then
    raise exception 'insufficient Promotional TRC for raffle entry';
  end if;

  if v_ordinary > 0 then
    v_postings := v_postings || jsonb_build_array(jsonb_build_object(
      'account_code', 'user:' || v_uid::text || ':trc_coin',
      'amount', -v_ordinary, 'reason', 'raffle_entry_ordinary'
    ));
  end if;
  if v_promo > 0 then
    v_postings := v_postings || jsonb_build_array(jsonb_build_object(
      'account_code', 'user:' || v_uid::text || ':trc_coin:promotional',
      'amount', -v_promo, 'reason', 'raffle_entry_promotional'
    ));
  end if;
  v_postings := v_postings || jsonb_build_array(jsonb_build_object(
    'account_code', 'platform:trc_coin:raffle_pool',
    'amount', v_total, 'reason', 'raffle_entry_credit'
  ));

  perform set_config('trc.finance_rpc', '1', true);
  v_entry := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_key,
    'reference', 'RAFFLE-' || substr(md5(v_key), 1, 16),
    'reason', case
      when v_promo > 0 and v_ordinary > 0 then 'raffle_entry_mixed'
      when v_promo > 0 then 'raffle_entry_promotional'
      else 'raffle_entry_ordinary'
    end,
    'source_tag', 'raffle_entry',
    'actor_user_id', v_uid,
    'metadata', jsonb_build_object(
      'ordinary_amount', v_ordinary,
      'promotional_amount', v_promo,
      'draw_id', p_draw_id
    ),
    'postings', v_postings
  ));

  if coalesce((v_entry->>'replayed')::boolean, false) then
    raise exception 'ledger idempotency replay without purchase record — manual recovery required';
  end if;

  v_new_gross := coalesce(v_draw.gross_pool, 0) + v_total;
  v_target_fee := private.trc_raffle_fee_on_gross(v_new_gross, v_draw.platform_fee_bps);
  v_fee_delta := v_target_fee - coalesce(v_draw.fee_posted_amount, 0);
  v_prize_delta := v_total - v_fee_delta;

  if v_fee_delta < 0 or v_prize_delta < 0 then
    raise exception 'raffle allocation deltas invalid — manual reconciliation required';
  end if;

  v_alloc := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_key || ':alloc',
    'reference', 'RAFFLE-ALLOC-' || substr(md5(v_key), 1, 12),
    'reason', 'raffle_allocation',
    'source_tag', 'raffle_entry',
    'actor_user_id', v_uid,
    'metadata', jsonb_build_object(
      'draw_id', p_draw_id,
      'target_fee', v_target_fee,
      'fee_posted_before', coalesce(v_draw.fee_posted_amount, 0),
      'fee_delta', v_fee_delta
    ),
    'postings', (
      select jsonb_agg(x)
      from (
        select jsonb_build_object('account_code', 'platform:trc_coin:raffle_pool', 'amount', -v_total) as x
        union all
        select jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_fee_delta)
        where v_fee_delta > 0
        union all
        select jsonb_build_object('account_code', 'platform:trc_coin:prize_payable', 'amount', v_prize_delta)
        where v_prize_delta > 0
      ) s
    )
  ));

  select coalesce(max(ticket_number), 0) into v_next
  from public.trc_raffle_tickets
  where draw_id = p_draw_id and user_id = v_uid;

  for i in 1..p_ticket_count loop
    insert into public.trc_raffle_tickets (
      draw_id, user_id, ticket_number, purchase_txn_id, consent_accepted_at, age_attested_18
    ) values (
      p_draw_id, v_uid, v_next + i, (v_entry->>'transaction_id')::uuid, now(), true
    ) returning id into v_ticket_id;
    v_ticket_ids := array_append(v_ticket_ids, v_ticket_id);
  end loop;

  insert into public.trc_raffle_purchases (
    draw_id, user_id, idempotency_key, ticket_count, ticket_price,
    total_amount, fee_amount, prize_amount, entry_txn_id, alloc_txn_id,
    ordinary_amount, promotional_amount
  ) values (
    p_draw_id, v_uid, v_key, p_ticket_count, v_draw.ticket_price,
    v_total, v_fee_delta, v_prize_delta,
    (v_entry->>'transaction_id')::uuid,
    (v_alloc->>'transaction_id')::uuid,
    v_ordinary, v_promo
  ) returning * into v_purchase;

  update public.trc_raffle_draws
  set gross_pool = v_new_gross,
      fee_amount = v_target_fee,
      fee_posted_amount = v_target_fee,
      prize_pool = v_new_gross - v_target_fee,
      ledger_allocated_gross = coalesce(ledger_allocated_gross, 0) + v_total
  where id = p_draw_id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'purchase_id', v_purchase.id,
    'tickets', p_ticket_count,
    'debited', v_total,
    'ordinary_amount', v_ordinary,
    'promotional_amount', v_promo,
    'fee_delta', v_fee_delta,
    'prize_delta', v_prize_delta,
    'gross_pool', v_new_gross,
    'fee_amount', v_target_fee,
    'fee_posted_amount', v_target_fee,
    'prize_pool', v_new_gross - v_target_fee,
    'ticket_ids', to_jsonb(v_ticket_ids)
  );
end;
$function$;

