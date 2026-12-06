-- ============================================================================
-- TRC security integrity pass
-- 1) Gift attribution derived from trusted DB relationships
-- 2) Sponsorship auth + idempotent pool accounting
-- 3) Campaign public column exposure removed
-- 4) Anonymous gift notifications / SELECT hide sender
-- Keep payment_mode paused (explicit restore at end)
-- ============================================================================

-- ---------------------------------------------------------------------------
-- A. Hardened trc_send_gift
-- ---------------------------------------------------------------------------
create or replace function public.trc_send_gift(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_amount numeric(24,4) := round((p_payload->>'amount')::numeric, 4);
  v_idem text := nullif(trim(p_payload->>'idempotency_key'), '');
  v_anon boolean := coalesce((p_payload->>'public_anonymous')::boolean, false);
  v_app_id uuid := nullif(p_payload->>'box_application_id', '')::uuid;
  v_content_type text := nullif(p_payload->>'content_type', '');
  v_content_id uuid := nullif(p_payload->>'content_id', '')::uuid;
  v_programme_id uuid := nullif(p_payload->>'programme_id', '')::uuid;
  v_app public.box_applications%rowtype;
  v_event public.box_events%rowtype;
  v_prog public.trc_gift_programmes%rowtype;
  v_beneficiary uuid;
  v_posted_by uuid := v_uid;
  v_host uuid := null;
  v_host_page_type text := null;
  v_host_page_id uuid := null;
  v_box_event_id uuid := null;
  v_ordinary_bal numeric(24,4);
  v_platform_amt numeric(24,4);
  v_host_amt numeric(24,4) := 0;
  v_ben_amt numeric(24,4);
  v_ref text;
  v_txn jsonb;
  v_txn_id uuid;
  v_gift_id uuid;
  v_existing public.trc_gifts%rowtype;
  v_postings jsonb;
  v_payload_ben uuid := nullif(p_payload->>'beneficiary_profile_id', '')::uuid;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if v_idem is null or length(v_idem) < 8 then raise exception 'idempotency key required'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'gift amount must be positive'; end if;

  select * into v_existing from public.trc_gifts where idempotency_key = v_idem;
  if found then
    return jsonb_build_object('gift_id', v_existing.id, 'idempotent', true, 'reference', v_existing.reference);
  end if;

  -- Derive attribution from Box entry when provided (trusted path)
  if v_app_id is not null then
    select * into v_app from public.box_applications where id = v_app_id;
    if not found then raise exception 'contestant entry not found'; end if;
    select * into v_event from public.box_events where id = v_app.event_id;
    if not found then raise exception 'box event not found'; end if;

    v_beneficiary := coalesce(v_app.beneficiary_profile_id, v_app.user_id);
    v_box_event_id := v_event.id;
    v_host_page_type := v_event.host_page_type;
    v_host_page_id := v_event.host_page_id;
    v_content_type := 'box_application';
    v_content_id := v_app.id;

    -- Reject client beneficiary mismatch
    if v_payload_ben is not null and v_payload_ben is distinct from v_beneficiary then
      raise exception 'beneficiary does not match contestant entry';
    end if;

    -- Programme: only programmes bound to this event (or inactive template never auto)
    if v_programme_id is not null then
      select * into v_prog from public.trc_gift_programmes
      where id = v_programme_id and is_active and box_event_id = v_event.id;
      if not found then raise exception 'programme not authorised for this Box Game'; end if;
    else
      select * into v_prog from public.trc_gift_programmes
      where is_active and box_event_id = v_event.id
      order by created_at desc
      limit 1;
      if not found then
        select * into v_prog from public.trc_gift_programmes
        where code = 'standard_member_gift' and is_active
        limit 1;
      end if;
    end if;

    if v_prog.host_share_authorised then
      -- Host derived from event ownership — never client host_user_id
      if v_event.host_page_type = 'affiliate' then
        select owner_id into v_host from public.affiliate_communities where id = v_event.host_page_id;
      elsif v_event.host_page_type = 'gifter' then
        v_host := v_event.host_page_id;
      elsif v_event.host_page_type = 'sponsor' then
        -- Partner profile host, else company sponsor owner-operator wallet
        if exists (
          select 1 from public.profiles p
          where p.id = v_event.host_page_id and p.role = 'partner'
        ) then
          v_host := v_event.host_page_id;
        else
          select o.user_id into v_host
          from public.trc_sponsor_operators o
          where o.sponsor_id = v_event.host_page_id and o.role = 'owner'
          order by o.created_at asc
          limit 1;
        end if;
      elsif v_event.host_page_type = 'main' then
        -- Main platform host share accrues to platform fee account via host_bps=0 programmes only;
        -- if a main-hosted special programme authorises host share, host is official platform profile.
        v_host := public.trc_official_platform_profile_id();
      end if;
      if v_host is null then
        raise exception 'host could not be derived for authorised host share';
      end if;
    end if;
  else
    -- Non-box gift: beneficiary required; no host share unless programme bound without client host spoofing
    v_beneficiary := v_payload_ben;
    if v_beneficiary is null then raise exception 'beneficiary required'; end if;

    if v_programme_id is not null then
      select * into v_prog from public.trc_gift_programmes
      where id = v_programme_id and is_active;
      if not found then raise exception 'gift programme not found'; end if;
      if v_prog.host_share_authorised then
        raise exception 'hosted programme gifts require box_application_id (or bind host_page on programme)';
      end if;
    else
      select * into v_prog from public.trc_gift_programmes
      where code = 'standard_member_gift' and is_active
      limit 1;
    end if;

    -- Ignore client-supplied host_user_id / programme_code for hosted splits
    v_host := null;
  end if;

  if v_prog.id is null then
    raise exception 'gift programme not found';
  end if;
  if v_beneficiary is null then raise exception 'beneficiary required'; end if;
  if v_beneficiary = v_uid then raise exception 'cannot gift yourself'; end if;

  perform public.trc_coin_ensure_member_classifications(v_uid);
  perform public.trc_coin_ensure_member_classifications(v_beneficiary);
  if v_host is not null and v_host is distinct from public.trc_official_platform_profile_id() then
    perform public.trc_coin_ensure_member_classifications(v_host);
  end if;

  select coalesce(p.balance, 0) into v_ordinary_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin'
  for update of a;

  if v_ordinary_bal < v_amount then
    raise exception 'insufficient Ordinary TRC Coin (Promotional and Withdrawable Prize cannot fund gifts)';
  end if;

  v_platform_amt := round(v_amount * v_prog.platform_bps / 10000.0, 4);
  if v_prog.host_share_authorised and v_host is not null then
    v_host_amt := round(v_amount * v_prog.host_bps / 10000.0, 4);
  else
    v_host_amt := 0;
  end if;
  v_ben_amt := v_amount - v_platform_amt - v_host_amt;
  if v_ben_amt < 0 then raise exception 'invalid gift split'; end if;

  v_ref := 'gift:' || v_uid::text || ':' || v_idem;
  v_postings := jsonb_build_array(
    jsonb_build_object(
      'account_code', 'user:' || v_uid::text || ':trc_coin',
      'amount', -v_amount,
      'reason', 'gift_debit'
    ),
    jsonb_build_object(
      'account_code', 'platform:trc_coin:fee',
      'amount', v_platform_amt,
      'reason', 'gift_platform_fee'
    ),
    jsonb_build_object(
      'account_code', 'user:' || v_beneficiary::text || ':trc_coin:withdrawable_prize',
      'amount', v_ben_amt,
      'reason', 'gift_beneficiary'
    )
  );

  if v_host is not null and v_host_amt > 0 then
    if v_host = public.trc_official_platform_profile_id() then
      -- Main-platform authorised host share stays in platform fee account
      v_postings := v_postings || jsonb_build_array(
        jsonb_build_object(
          'account_code', 'platform:trc_coin:fee',
          'amount', v_host_amt,
          'reason', 'gift_host_platform'
        )
      );
    else
      v_postings := v_postings || jsonb_build_array(
        jsonb_build_object(
          'account_code', 'user:' || v_host::text || ':trc_coin:withdrawable_prize',
          'amount', v_host_amt,
          'reason', 'gift_host'
        )
      );
    end if;
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', 'gift:' || v_idem,
    'actor_user_id', v_uid,
    'reason', 'trc_gift',
    'metadata', jsonb_build_object(
      'beneficiary_profile_id', v_beneficiary,
      'posted_by_user_id', v_posted_by,
      'host_user_id', v_host,
      'programme_id', v_prog.id,
      'programme_code', v_prog.code,
      'public_anonymous', v_anon,
      'box_event_id', v_box_event_id,
      'box_application_id', v_app_id,
      'content_type', v_content_type,
      'content_id', v_content_id,
      'host_page_type', v_host_page_type,
      'host_page_id', v_host_page_id,
      -- private audit only; never rely on client host_user_id
      'client_host_ignored', p_payload ? 'host_user_id'
    ),
    'postings', v_postings
  ));

  v_txn_id := (v_txn->>'transaction_id')::uuid;
  if v_txn_id is null then
    select id into v_txn_id from public.trc_coin_transactions where reference = v_ref limit 1;
  end if;

  insert into public.trc_gifts (
    reference, idempotency_key, sender_user_id, beneficiary_profile_id,
    posted_by_user_id, host_user_id, programme_id, content_type, content_id,
    box_event_id, box_application_id, host_page_type, host_page_id,
    gross_amount, platform_fee_amount, host_amount, beneficiary_amount,
    platform_bps, host_bps, beneficiary_bps, public_anonymous, ledger_transaction_id
  ) values (
    v_ref, v_idem, v_uid, v_beneficiary,
    v_posted_by, v_host, v_prog.id,
    v_content_type, v_content_id,
    v_box_event_id, v_app_id, v_host_page_type, v_host_page_id,
    v_amount, v_platform_amt, v_host_amt, v_ben_amt,
    v_prog.platform_bps, case when v_host_amt > 0 then v_prog.host_bps else 0 end, v_prog.beneficiary_bps,
    v_anon, v_txn_id
  )
  on conflict (idempotency_key) do nothing
  returning id into v_gift_id;

  if v_gift_id is null then
    select id into v_gift_id from public.trc_gifts where idempotency_key = v_idem;
  end if;

  if v_app_id is not null then
    insert into public.box_support_events (
      event_id, application_id, source, coin_units, ledger_transaction_id, actor_user_id, metadata
    ) values (
      v_box_event_id, v_app_id, 'trc_gift', v_amount, v_txn_id, v_uid,
      jsonb_build_object('gift_id', v_gift_id, 'beneficiary_amount', v_ben_amt)
    );

    update public.box_applications
    set support_trc_coins = coalesce(support_trc_coins, 0) + v_amount
    where id = v_app_id;
  end if;

  -- Notification: never put sender_user_id in payload when public_anonymous
  perform public.trc_notify(
    v_beneficiary,
    case when v_anon then null else v_uid end,
    'gift_received',
    'You received a TRC gift',
    case when v_anon then 'An anonymous member sent you a gift' else 'You received a TRC Coin gift' end,
    'trc_gifts',
    v_gift_id,
    jsonb_build_object(
      'gross_amount', v_amount,
      'beneficiary_amount', v_ben_amt,
      'public_anonymous', v_anon
    ),
    'gift_notify:' || v_idem
  );

  return jsonb_build_object(
    'gift_id', v_gift_id,
    'reference', v_ref,
    'idempotent', false,
    'platform_fee_amount', v_platform_amt,
    'host_amount', v_host_amt,
    'beneficiary_amount', v_ben_amt,
    'ledger_transaction_id', v_txn_id
  );
end;
$$;

revoke all on function public.trc_send_gift(jsonb) from public, anon;
grant execute on function public.trc_send_gift(jsonb) to authenticated;

-- Raw table: beneficiaries of anonymous gifts must not see sender_user_id
drop policy if exists trc_gifts_select on public.trc_gifts;
create policy trc_gifts_select on public.trc_gifts
  for select to authenticated
  using (
    sender_user_id = auth.uid()
    or host_user_id = auth.uid()
    or private.is_staff()
    or (
      beneficiary_profile_id = auth.uid()
      and not coalesce(public_anonymous, false)
    )
  );

-- Redacting view (security barrier) so anonymous gift recipients can still see amounts
drop view if exists public.trc_gifts_public;
create view public.trc_gifts_public
with (security_barrier = true, security_invoker = false)
as
select
  g.id,
  g.reference,
  case
    when g.public_anonymous
         and g.sender_user_id is distinct from auth.uid()
         and not private.is_staff()
      then null
    else g.sender_user_id
  end as sender_user_id,
  g.beneficiary_profile_id,
  case
    when g.public_anonymous
         and g.sender_user_id is distinct from auth.uid()
         and not private.is_staff()
      then null
    else g.posted_by_user_id
  end as posted_by_user_id,
  g.host_user_id,
  g.programme_id,
  g.content_type,
  g.content_id,
  g.box_event_id,
  g.box_application_id,
  g.host_page_type,
  g.host_page_id,
  g.gross_amount,
  g.platform_fee_amount,
  g.host_amount,
  g.beneficiary_amount,
  g.platform_bps,
  g.host_bps,
  g.beneficiary_bps,
  g.public_anonymous,
  case
    when g.public_anonymous
         and g.sender_user_id is distinct from auth.uid()
         and not private.is_staff()
      then null
    else g.ledger_transaction_id
  end as ledger_transaction_id,
  g.created_at
from public.trc_gifts g
where
  g.sender_user_id = auth.uid()
  or g.beneficiary_profile_id = auth.uid()
  or g.host_user_id = auth.uid()
  or private.is_staff();

grant select on public.trc_gifts_public to authenticated;

-- ---------------------------------------------------------------------------
-- B. Hardened raffle sponsorship
-- ---------------------------------------------------------------------------
create or replace function public.trc_raffle_sponsor_contribute(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_draw_id uuid := (p_payload->>'raffle_draw_id')::uuid;
  v_amount numeric(24,4) := round((p_payload->>'amount')::numeric, 4);
  v_idem text := nullif(trim(p_payload->>'idempotency_key'), '');
  v_sponsor_id uuid := nullif(p_payload->>'sponsor_id', '')::uuid;
  v_sponsor_profile uuid := nullif(p_payload->>'sponsor_profile_id', '')::uuid;
  v_funded_by_requested uuid := nullif(p_payload->>'funded_by_user_id', '')::uuid;
  v_funded_by uuid;
  v_role text;
  v_is_destiny boolean := false;
  v_perm text;
  v_bal numeric(24,4);
  v_ref text;
  v_txn jsonb;
  v_txn_id uuid;
  v_id uuid;
  v_draw public.trc_raffle_draws%rowtype;
  v_existing public.trc_raffle_sponsorships%rowtype;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if v_idem is null then raise exception 'idempotency key required'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'amount required'; end if;
  if v_sponsor_id is null and v_sponsor_profile is null then
    raise exception 'sponsor identity required';
  end if;

  select * into v_existing from public.trc_raffle_sponsorships where idempotency_key = v_idem;
  if found then
    return jsonb_build_object(
      'sponsorship_id', v_existing.id,
      'reference', v_existing.reference,
      'amount', v_existing.amount,
      'permission_used', v_existing.permission_used,
      'idempotent', true
    );
  end if;

  select * into v_draw from public.trc_raffle_draws where id = v_draw_id for update;
  if not found then raise exception 'draw not found'; end if;

  perform public.trc_raffle_freeze_fee(v_draw_id);

  select role, coalesce(is_destiny_helper, false)
    into v_role, v_is_destiny
  from public.profiles where id = v_uid;

  if v_role = 'moderator' then
    raise exception 'ordinary moderators cannot post sponsorships';
  end if;

  -- Default: funder is the caller. Another wallet only when explicit intermediary permission exists.
  v_funded_by := v_uid;

  if v_role = 'gifter'
     and (v_sponsor_profile = v_uid or (v_sponsor_profile is null and v_sponsor_id is null)) then
    v_perm := 'sponsor_own';
    v_sponsor_profile := coalesce(v_sponsor_profile, v_uid);
  elsif v_is_destiny
     and (v_sponsor_profile = v_uid or v_sponsor_profile is null) then
    v_perm := 'sponsor_own';
    v_sponsor_profile := coalesce(v_sponsor_profile, v_uid);
  elsif v_role in ('mumcy_imisi', 'chief_moderator', 'gifter') or v_is_destiny then
    v_perm := 'post_for_sponsor';

    if v_role = 'mumcy_imisi' and v_sponsor_profile = v_uid then
      raise exception 'platform host cannot sponsor as themselves';
    end if;

    -- Explicit delegation required for non-owner intermediary (including gifter/destiny posting for another)
    if not (
      v_role = 'mumcy_imisi'
      or exists (
        select 1 from public.trc_raffle_sponsor_permissions p
        where p.actor_user_id = v_uid
          and p.permission = 'post_for_sponsor'
          and p.revoked_at is null
          and (p.scope = 'global' or p.raffle_draw_id = v_draw_id)
      )
    ) then
      -- Platform owner may always post for a sponsor; others need grant
      if v_role is distinct from 'mumcy_imisi' then
        raise exception 'intermediary sponsorship permission not granted';
      end if;
    end if;

    -- funded_by must be the sponsor profile / company operator — never an arbitrary third wallet
    if v_sponsor_profile is not null then
      v_funded_by := v_sponsor_profile;
    elsif v_sponsor_id is not null then
      select user_id into v_funded_by
      from public.trc_sponsor_operators
      where sponsor_id = v_sponsor_id and role = 'owner'
      order by created_at asc
      limit 1;
      if v_funded_by is null then
        raise exception 'sponsor company has no funding operator';
      end if;
    end if;

    if v_funded_by_requested is not null and v_funded_by_requested is distinct from v_funded_by then
      raise exception 'funded_by_user_id does not match authorised sponsor funding wallet';
    end if;
  else
    raise exception 'not authorised to sponsor';
  end if;

  -- Own-name sponsors cannot spoof another funded_by
  if v_perm = 'sponsor_own' and v_funded_by_requested is not null and v_funded_by_requested is distinct from v_uid then
    raise exception 'cannot debit another wallet without intermediary authorisation';
  end if;

  perform public.trc_coin_ensure_member_classifications(v_funded_by);

  select coalesce(p.balance, 0) into v_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_funded_by::text || ':trc_coin'
  for update of a;

  if v_bal < v_amount then
    raise exception 'insufficient Ordinary TRC for sponsorship';
  end if;

  v_ref := 'raffle-sponsor:' || v_draw_id::text || ':' || v_idem;

  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', 'raffle_sponsor:' || v_idem,
    'actor_user_id', v_funded_by,
    'reason', 'raffle_sponsorship',
    'metadata', jsonb_build_object(
      'submitted_by_user_id', v_uid,
      'permission_used', v_perm,
      'sponsor_id', v_sponsor_id,
      'sponsor_profile_id', v_sponsor_profile,
      'raffle_draw_id', v_draw_id
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', 'user:' || v_funded_by::text || ':trc_coin',
        'amount', -v_amount,
        'reason', 'raffle_sponsorship_debit'
      ),
      jsonb_build_object(
        'account_code', 'platform:trc_coin:raffle_pool',
        'amount', v_amount,
        'reason', 'raffle_sponsorship_credit'
      )
    )
  ));

  -- If ledger replayed an existing sponsorship posting, treat as idempotent and do not bump pools
  if coalesce((v_txn->>'replayed')::boolean, false) then
    select * into v_existing from public.trc_raffle_sponsorships where idempotency_key = v_idem;
    if found then
      return jsonb_build_object(
        'sponsorship_id', v_existing.id,
        'reference', v_existing.reference,
        'amount', v_existing.amount,
        'permission_used', v_existing.permission_used,
        'idempotent', true
      );
    end if;
  end if;

  select id into v_txn_id from public.trc_coin_transactions where reference = v_ref limit 1;

  insert into public.trc_raffle_sponsorships (
    raffle_draw_id, sponsor_id, sponsor_profile_id, funded_by_user_id,
    submitted_by_user_id, permission_used, amount, public_anonymous,
    reference, idempotency_key, ledger_transaction_id
  ) values (
    v_draw_id, v_sponsor_id, v_sponsor_profile, v_funded_by,
    v_uid, v_perm, v_amount, coalesce((p_payload->>'public_anonymous')::boolean, false),
    v_ref, v_idem, v_txn_id
  )
  on conflict (idempotency_key) do nothing
  returning id into v_id;

  if v_id is null then
    select * into v_existing from public.trc_raffle_sponsorships where idempotency_key = v_idem;
    return jsonb_build_object(
      'sponsorship_id', v_existing.id,
      'reference', v_existing.reference,
      'amount', v_existing.amount,
      'permission_used', v_existing.permission_used,
      'idempotent', true
    );
  end if;

  -- Only increment pools when a new sponsorship row was inserted
  update public.trc_raffle_draws
  set sponsorship_pool = coalesce(sponsorship_pool, 0) + v_amount,
      prize_pool = coalesce(prize_pool, 0) + v_amount
  where id = v_draw_id;

  perform public.trc_raffle_recompute_lead_sponsors(v_draw_id);

  return jsonb_build_object(
    'sponsorship_id', v_id,
    'reference', v_ref,
    'amount', v_amount,
    'permission_used', v_perm,
    'idempotent', false
  );
end;
$$;

revoke all on function public.trc_raffle_sponsor_contribute(jsonb) from public, anon;
grant execute on function public.trc_raffle_sponsor_contribute(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- C. Campaign public exposure: revoke raw table SELECT from anon/authenticated
-- ---------------------------------------------------------------------------
drop policy if exists trc_promo_campaigns_public_select on public.trc_promotional_campaigns;
revoke select on public.trc_promotional_campaigns from anon, authenticated;
revoke select on public.trc_promotional_campaign_receipts from anon;

-- Staff can still read campaigns
drop policy if exists trc_promo_campaigns_staff_select on public.trc_promotional_campaigns;
create policy trc_promo_campaigns_staff_select on public.trc_promotional_campaigns
  for select to authenticated
  using (private.is_staff() or private.is_platform_owner());

drop policy if exists trc_promo_receipts_select_own on public.trc_promotional_campaign_receipts;
create policy trc_promo_receipts_select_own on public.trc_promotional_campaign_receipts
  for select to authenticated
  using (user_id = auth.uid() or private.is_staff() or private.is_platform_owner());

grant select on public.trc_promotional_campaigns to authenticated;
grant select on public.trc_promotional_campaign_receipts to authenticated;

-- Public must use trc_campaign_public_view only
grant execute on function public.trc_campaign_public_view(uuid) to authenticated, anon;

-- ---------------------------------------------------------------------------
-- D. Keep payments paused
-- ---------------------------------------------------------------------------
update public.trc_coin_finance_settings
set payment_mode = 'paused',
    paystack_enabled = false,
    korapay_enabled = false
where true;
