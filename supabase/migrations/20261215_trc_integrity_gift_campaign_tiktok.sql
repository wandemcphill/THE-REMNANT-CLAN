-- ============================================================================
-- P1: gift idempotency + Affiliate-only 30/30/40
-- P1: campaign upsert cannot close except platform owner
-- P1: TikTok support must bind canonical gift event
-- ============================================================================

alter table public.box_support_events
  add column if not exists gift_id uuid references public.trc_gifts(id) on delete set null;

create unique index if not exists box_support_events_gift_uidx
  on public.box_support_events (gift_id)
  where gift_id is not null;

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
  v_lock_key bigint;
  v_host_share_ok boolean := false;
  v_support_id uuid;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if v_idem is null or length(v_idem) < 8 then raise exception 'idempotency key required'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'gift amount must be positive'; end if;

  v_lock_key := ('x' || substr(md5('gift:' || v_uid::text || ':' || v_idem), 1, 16))::bit(64)::bigint;
  perform pg_advisory_xact_lock(v_lock_key);

  select * into v_existing from public.trc_gifts where idempotency_key = v_idem;
  if found then
    if v_existing.sender_user_id is distinct from v_uid then
      raise exception 'idempotency key belongs to another sender';
    end if;
    return jsonb_build_object(
      'gift_id', v_existing.id,
      'idempotent', true,
      'reference', v_existing.reference,
      'platform_fee_amount', v_existing.platform_fee_amount,
      'host_amount', v_existing.host_amount,
      'beneficiary_amount', v_existing.beneficiary_amount,
      'ledger_transaction_id', v_existing.ledger_transaction_id
    );
  end if;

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

    if v_payload_ben is not null and v_payload_ben is distinct from v_beneficiary then
      raise exception 'beneficiary does not match contestant entry';
    end if;

    if v_programme_id is not null then
      select * into v_prog from public.trc_gift_programmes
      where id = v_programme_id and is_active and box_event_id = v_event.id;
      if not found then raise exception 'programme not authorised for this Box Game'; end if;
    else
      select * into v_prog from public.trc_gift_programmes
      where is_active and box_event_id = v_event.id
      order by created_at desc limit 1;
      if not found then
        select * into v_prog from public.trc_gift_programmes
        where code = 'standard_member_gift' and is_active limit 1;
      end if;
    end if;

    -- Special 30/30/40 ONLY for Affiliate-hosted + host_share_authorised programme
    v_host_share_ok := coalesce(v_prog.host_share_authorised, false)
      and v_event.host_page_type = 'affiliate';

    if v_host_share_ok then
      select owner_id into v_host
      from public.affiliate_communities
      where id = v_event.host_page_id;
      if v_host is null then
        raise exception 'affiliate host could not be derived';
      end if;
    else
      -- Main / gifter / sponsor / unauthorised: force standard 30/70 (no host share)
      v_host := null;
    end if;
  else
    v_beneficiary := v_payload_ben;
    if v_beneficiary is null then raise exception 'beneficiary required'; end if;
    if v_programme_id is not null then
      select * into v_prog from public.trc_gift_programmes
      where id = v_programme_id and is_active;
      if not found then raise exception 'gift programme not found'; end if;
      if v_prog.host_share_authorised then
        raise exception 'hosted programme gifts require box_application_id';
      end if;
    else
      select * into v_prog from public.trc_gift_programmes
      where code = 'standard_member_gift' and is_active limit 1;
    end if;
    v_host := null;
  end if;

  if v_prog.id is null then raise exception 'gift programme not found'; end if;
  if v_beneficiary is null then raise exception 'beneficiary required'; end if;
  if v_beneficiary = v_uid then raise exception 'cannot gift yourself'; end if;

  perform public.trc_coin_ensure_member_classifications(v_uid);
  perform public.trc_coin_ensure_member_classifications(v_beneficiary);
  if v_host is not null then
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
  if v_host_share_ok and v_host is not null then
    v_host_amt := round(v_amount * v_prog.host_bps / 10000.0, 4);
  else
    v_host_amt := 0;
  end if;
  v_ben_amt := v_amount - v_platform_amt - v_host_amt;
  if v_ben_amt < 0 then raise exception 'invalid gift split'; end if;

  v_ref := 'gift:' || v_uid::text || ':' || v_idem;
  v_postings := jsonb_build_array(
    jsonb_build_object('account_code', 'user:' || v_uid::text || ':trc_coin', 'amount', -v_amount, 'reason', 'gift_debit'),
    jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_platform_amt, 'reason', 'gift_platform_fee'),
    jsonb_build_object(
      'account_code', 'user:' || v_beneficiary::text || ':trc_coin:withdrawable_prize',
      'amount', v_ben_amt, 'reason', 'gift_beneficiary'
    )
  );
  if v_host is not null and v_host_amt > 0 then
    v_postings := v_postings || jsonb_build_array(jsonb_build_object(
      'account_code', 'user:' || v_host::text || ':trc_coin:withdrawable_prize',
      'amount', v_host_amt, 'reason', 'gift_host'
    ));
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
      'host_page_type', v_host_page_type,
      'host_page_id', v_host_page_id,
      'host_share_applied', v_host_share_ok
    ),
    'postings', v_postings
  ));

  if coalesce((v_txn->>'replayed')::boolean, false) then
    select * into v_existing from public.trc_gifts where idempotency_key = v_idem;
    if found then
      return jsonb_build_object(
        'gift_id', v_existing.id, 'idempotent', true, 'reference', v_existing.reference,
        'platform_fee_amount', v_existing.platform_fee_amount,
        'host_amount', v_existing.host_amount,
        'beneficiary_amount', v_existing.beneficiary_amount,
        'ledger_transaction_id', v_existing.ledger_transaction_id
      );
    end if;
    raise exception 'ledger gift replay without gift record — manual recovery required';
  end if;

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
    v_prog.platform_bps,
    case when v_host_amt > 0 then v_prog.host_bps else 0 end,
    v_prog.beneficiary_bps,
    v_anon, v_txn_id
  )
  on conflict (idempotency_key) do nothing
  returning id into v_gift_id;

  -- Only first inserter performs side effects
  if v_gift_id is null then
    select * into v_existing from public.trc_gifts where idempotency_key = v_idem;
    return jsonb_build_object(
      'gift_id', v_existing.id, 'idempotent', true, 'reference', v_existing.reference,
      'platform_fee_amount', v_existing.platform_fee_amount,
      'host_amount', v_existing.host_amount,
      'beneficiary_amount', v_existing.beneficiary_amount,
      'ledger_transaction_id', v_existing.ledger_transaction_id
    );
  end if;

  if v_app_id is not null then
    insert into public.box_support_events (
      event_id, application_id, source, coin_units, ledger_transaction_id,
      actor_user_id, gift_id, metadata
    ) values (
      v_box_event_id, v_app_id, 'trc_gift', v_amount, v_txn_id,
      v_uid, v_gift_id,
      jsonb_build_object('gift_id', v_gift_id, 'beneficiary_amount', v_ben_amt)
    )
    on conflict (gift_id) where (gift_id is not null) do nothing
    returning id into v_support_id;

    if v_support_id is not null then
      update public.box_applications
      set support_trc_coins = coalesce(support_trc_coins, 0) + v_amount
      where id = v_app_id;
    end if;
  end if;

  perform public.trc_notify(
    v_beneficiary,
    case when v_anon then null else v_uid end,
    'gift_received',
    'You received a TRC gift',
    case when v_anon then 'An anonymous member sent you a gift' else 'You received a TRC Coin gift' end,
    'trc_gifts', v_gift_id,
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
    'ledger_transaction_id', v_txn_id,
    'host_share_applied', v_host_share_ok
  );
end;
$$;

revoke all on function public.trc_send_gift(jsonb) from public, anon;
grant execute on function public.trc_send_gift(jsonb) to authenticated;

