-- D1/N2: Arena prize admin reconcile uses existing post RPC; this migration
-- ensures every successful (or replayed) winner payout writes in-app notify
-- with kind arena_result, and registers arena_winner for the template catalog.

-- ---------------------------------------------------------------------------
-- Notification kind + template map
-- ---------------------------------------------------------------------------
alter table public.trc_notifications
  drop constraint if exists trc_notifications_kind_check;

alter table public.trc_notifications
  add constraint trc_notifications_kind_check check (kind in (
    'gift_received',
    'comment',
    'like',
    'vote',
    'follow',
    'entry_featured',
    'campaign_reward',
    'competition_status',
    'live_alert',
    'raffle_result',
    'arena_result',
    'sponsor_message',
    'communication'
  ));

create or replace function private.trc_comm_template(p_event_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_event_type
    when 'competition_published' then 'trc_competition_published'
    when 'voting_open' then 'trc_voting_open'
    when 'voting_closing' then 'trc_voting_closing'
    when 'voting_closed' then 'trc_voting_closed'
    when 'results_published' then 'trc_round_results'
    when 'next_round' then 'trc_next_round'
    when 'raffle_open' then 'trc_raffle_open'
    when 'raffle_closing' then 'trc_raffle_closing'
    when 'raffle_closed' then 'trc_raffle_closed'
    when 'raffle_winner' then 'trc_raffle_winner'
    when 'raffle_personal' then 'trc_raffle_result'
    when 'arena_winner' then 'trc_arena_winner'
    when 'host_live' then 'trc_host_live'
    when 'platform_live' then 'trc_host_live'
    when 'affiliate_live' then 'trc_affiliate_live'
    when 'session_reminder' then 'trc_session_reminder'
    when 'sponsor_campaign_active' then 'trc_sponsor_offer'
    when 'sponsor_offer' then 'trc_sponsor_offer'
    else null
  end;
$$;

-- Map arena_* outbox events to arena_result inbox kind (worker path).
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
    when v_row.event_type in ('host_live', 'affiliate_live', 'session_reminder') then 'live_alert'
    when v_row.event_type like 'raffle_%' then 'raffle_result'
    when v_row.event_type like 'arena_%' then 'arena_result'
    when v_row.event_type in ('sponsor_campaign_active', 'sponsor_offer') then 'sponsor_message'
    else 'competition_status'
  end;
  v_context := case
    when v_row.event_type in ('affiliate_live', 'session_reminder') then 'affiliate'
    when v_row.event_type = 'host_live' then 'host'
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

-- ---------------------------------------------------------------------------
-- Idempotent in-app notify for Arena prize payouts (N2)
-- ---------------------------------------------------------------------------
create or replace function private.trc_arena_notify_prize_payouts(
  p_match_id uuid,
  p_event_id text,
  p_payouts jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i int;
  v_n int;
  v_user_id uuid;
  v_amount numeric(24, 4);
  v_url text := '/wallet';
  v_title text := 'Arena prize';
  v_body text;
begin
  if p_match_id is null or p_event_id is null then
    return;
  end if;
  if jsonb_typeof(p_payouts) <> 'array' then
    return;
  end if;
  v_n := jsonb_array_length(p_payouts);
  for v_i in 0..v_n - 1 loop
    v_user_id := nullif(p_payouts->v_i->>'user_id', '')::uuid;
    v_amount := nullif(p_payouts->v_i->>'amount_trc', '')::numeric(24, 4);
    if v_user_id is null or v_amount is null or v_amount <= 0 then
      continue;
    end if;
    v_body := 'Your Arena prize of ' || trim(to_char(v_amount, 'FM999999999999990.9999'))
      || ' TRC is in your withdrawable balance.';
    perform public.trc_notify(
      v_user_id,
      null,
      'arena_result',
      v_title,
      v_body,
      'arena_match',
      p_match_id,
      jsonb_build_object(
        'url', v_url,
        'event_type', 'arena_winner',
        'template_key', 'trc_arena_winner',
        'outcome', 'You won',
        'payout', v_amount::text,
        'event_id', p_event_id
      ),
      'arena-inapp:arena_winner:' || p_event_id || ':' || v_user_id::text
    );
  end loop;
end;
$$;

revoke all on function private.trc_arena_notify_prize_payouts(uuid, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Patch post-winner RPC to always notify (including replay)
-- ---------------------------------------------------------------------------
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
