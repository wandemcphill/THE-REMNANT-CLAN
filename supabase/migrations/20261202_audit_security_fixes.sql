-- =============================================================================
-- 20261202: Audit security fixes
--
-- Run after 20261201_pgcron_affiliate_sync_and_rls_hardening.sql.
-- That file grants anon execute on apply_synced_affiliate_tiktok. This file
-- revokes it. Re-running 20261201 after this file would grant anon again;
-- run this file last.
--
-- Does not DROP tables, DELETE rows, or TRUNCATE. Policy changes and column
-- privilege changes do not remove stored rows.
--
-- Not done here, because this repo cannot do it safely:
--   * Leadership password rotation. No seed in these migrations writes those
--     passwords, and this connection cannot update auth.users. Remove the
--     public password block in the app, then rotate the three leadership
--     accounts in the Supabase dashboard.
--   * complete_clan_mission already exists on the live project (anon execute
--     is denied) but its body is not in this repo. It is not replaced.
--   * A self-service password reset. Accounts use @members.theremnantclan.local,
--     which is not a mailbox.
--   * TikTok LIVE bridge calls need a new TRC_LIVE_BRIDGE_TOKEN (never the
--     value that was committed) and SUPABASE_SERVICE_ROLE_KEY. Neither is in
--     .env.local. Staff who are signed in can still record gifts and sync.
-- =============================================================================

-- 1. Profile guard must not treat a missing auth.uid() as trusted.
create or replace function private.guard_profile_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select private.is_admin())
     or coalesce(current_setting('trc.trusted_rpc', true), '') = '1' then
    new.updated_at := now();
    return new;
  end if;

  new.username := old.username;
  new.role := old.role;
  new.is_subscriber := old.is_subscriber;
  new.is_verified := old.is_verified;
  new.loyalty_points := old.loyalty_points;
  new.raffle_tickets := old.raffle_tickets;
  new.daily_streak := old.daily_streak;
  new.last_checkin_date := old.last_checkin_date;
  new.top_gifter_rank := old.top_gifter_rank;
  new.gifter_coins_manual := old.gifter_coins_manual;
  new.gifter_level := old.gifter_level;
  new.seal_serial_code := old.seal_serial_code;
  new.badges := old.badges;
  new.referred_by := old.referred_by;
  new.referrals_count := old.referrals_count;
  new.tiktok_followers := old.tiktok_followers;
  new.tiktok_likes := old.tiktok_likes;
  new.tiktok_following := old.tiktok_following;
  new.tiktok_synced_at := old.tiktok_synced_at;
  new.is_destiny_helper := old.is_destiny_helper;
  new.destiny_helper_coins := old.destiny_helper_coins;
  new.destiny_helper_blessings_count := old.destiny_helper_blessings_count;
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function private.guard_profile_privileged_fields() from public, anon, authenticated;

-- 2. TikTok stat writes: staff, the profile owner, affiliate staff, or service role.
create or replace function public.apply_synced_tiktok_profile(
  p_profile_id uuid,
  p_followers bigint,
  p_likes bigint,
  p_following integer,
  p_bio text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() is distinct from 'service_role'
     and not (select private.is_staff())
     and (select auth.uid()) is distinct from p_profile_id then
    raise exception 'You can only sync your own TikTok profile';
  end if;
  if (select auth.uid()) is null and auth.role() is distinct from 'service_role' then
    raise exception 'Sign in required';
  end if;
  if p_profile_id is null then
    return;
  end if;

  perform set_config('trc.trusted_rpc', '1', true);

  update public.profiles
  set tiktok_followers = greatest(0, coalesce(p_followers, 0)),
      tiktok_likes = greatest(0, coalesce(p_likes, 0)),
      tiktok_following = greatest(0, coalesce(p_following, 0)),
      tiktok_bio = coalesce(p_bio, tiktok_bio),
      tiktok_synced_at = now()
  where id = p_profile_id;
end;
$$;

revoke execute on function public.apply_synced_tiktok_profile(uuid, bigint, bigint, integer, text) from public, anon;
grant execute on function public.apply_synced_tiktok_profile(uuid, bigint, bigint, integer, text) to authenticated, service_role;

create or replace function public.apply_synced_affiliate_tiktok(
  p_affiliate_id uuid,
  p_followers bigint,
  p_likes bigint,
  p_avatar_url text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_affiliate_id is null
     or coalesce(p_followers, -1) < 0
     or coalesce(p_likes, -1) < 0 then
    return;
  end if;

  if auth.role() is distinct from 'service_role'
     and not (select private.is_staff())
     and not (select private.is_affiliate_staff(p_affiliate_id)) then
    raise exception 'Only affiliate staff can sync this hub';
  end if;
  if (select auth.uid()) is null and auth.role() is distinct from 'service_role' then
    raise exception 'Sign in required';
  end if;

  update public.affiliate_communities
  set
    tiktok_followers = p_followers,
    tiktok_likes = p_likes,
    tiktok_synced_at = timezone('utc', now()),
    avatar_url = coalesce(avatar_url, nullif(btrim(p_avatar_url), ''))
  where id = p_affiliate_id;
end;
$$;

revoke execute on function public.apply_synced_affiliate_tiktok(uuid, bigint, bigint, text) from public, anon;
grant execute on function public.apply_synced_affiliate_tiktok(uuid, bigint, bigint, text) to authenticated, service_role;

-- 3. Gift RPCs ignore any client-supplied bridge token. Callers must be staff or service_role.
create or replace function public.record_tiktok_gift_event(
  p_sender_handle text,
  p_sender_display_name text,
  p_coins_spent integer,
  p_gift_scope text default 'host_stream',
  p_recipient_handle text default '@mumcyimisiioluwa',
  p_people_blessed integer default 1,
  p_gift_name text default 'TikTok Gift',
  p_sender_followers bigint default 0,
  p_sender_likes bigint default 0,
  p_sender_avatar_url text default null,
  p_source text default 'moderator_log',
  p_external_event_id text default null,
  p_webhook_bridge_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean_handle text;
  v_bare text;
  v_matched_user uuid;
  v_event_id uuid;
begin
  -- p_webhook_bridge_token is ignored. The retired published token must not authorize writes.
  if auth.role() is distinct from 'service_role'
     and not (
       (select auth.uid()) is not null
       and (select private.is_staff())
     ) then
    raise exception 'Only TRC staff can record gift events';
  end if;

  v_bare := lower(trim(both '@' from coalesce(p_sender_handle, '')));
  if v_bare = '' or coalesce(p_coins_spent, 0) <= 0 then
    raise exception 'Valid sender handle and positive coins_spent required';
  end if;
  v_clean_handle := '@' || v_bare;

  select id into v_matched_user
  from public.profiles
  where lower(trim(both '@' from coalesce(tiktok_handle, ''))) = v_bare
     or lower(username) = v_bare
  limit 1;

  insert into public.tiktok_gift_events (
    sender_user_id,
    sender_tiktok_handle,
    sender_display_name,
    sender_avatar_url,
    sender_followers,
    sender_likes,
    gift_scope,
    recipient_handle,
    people_blessed_count,
    gift_name,
    coins_spent,
    source,
    external_event_id
  )
  values (
    v_matched_user,
    v_clean_handle,
    coalesce(nullif(trim(p_sender_display_name), ''), v_clean_handle),
    p_sender_avatar_url,
    greatest(0, coalesce(p_sender_followers, 0)),
    greatest(0, coalesce(p_sender_likes, 0)),
    case when p_gift_scope in ('host_stream', 'box_contestant', 'destiny_helper_rain') then p_gift_scope else 'host_stream' end,
    coalesce(nullif(trim(p_recipient_handle), ''), '@mumcyimisiioluwa'),
    greatest(1, coalesce(p_people_blessed, 1)),
    coalesce(nullif(trim(p_gift_name), ''), 'TikTok Gift'),
    p_coins_spent,
    case when p_source in ('live_connector', 'webhook', 'moderator_log') then p_source else 'moderator_log' end,
    nullif(trim(coalesce(p_external_event_id, '')), '')
  )
  on conflict (external_event_id) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    return jsonb_build_object('recorded', false, 'reason', 'duplicate_event');
  end if;

  if v_matched_user is not null then
    perform set_config('trc.trusted_rpc', '1', true);

    if p_gift_scope = 'host_stream' then
      update public.profiles
      set gifter_coins_manual = gifter_coins_manual + p_coins_spent,
          tiktok_followers = case when p_sender_followers > 0 then p_sender_followers else tiktok_followers end,
          tiktok_likes = case when p_sender_likes > 0 then p_sender_likes else tiktok_likes end
      where id = v_matched_user;
    else
      update public.profiles
      set is_destiny_helper = true,
          destiny_helper_coins = destiny_helper_coins + p_coins_spent,
          destiny_helper_blessings_count = destiny_helper_blessings_count + greatest(1, coalesce(p_people_blessed, 1)),
          tiktok_followers = case when p_sender_followers > 0 then p_sender_followers else tiktok_followers end,
          tiktok_likes = case when p_sender_likes > 0 then p_sender_likes else tiktok_likes end
      where id = v_matched_user;
    end if;
  end if;

  return jsonb_build_object(
    'recorded', true,
    'event_id', v_event_id,
    'matched_profile_id', v_matched_user
  );
end;
$$;

revoke execute on function public.record_tiktok_gift_event(
  text, text, integer, text, text, integer, text, bigint, bigint, text, text, text, text
) from public, anon;
grant execute on function public.record_tiktok_gift_event(
  text, text, integer, text, text, integer, text, bigint, bigint, text, text, text, text
) to authenticated, service_role;

create or replace function public.record_affiliate_gift_event(
  p_affiliate_id uuid,
  p_sender_handle text,
  p_sender_display_name text,
  p_coins_spent integer,
  p_gift_name text default 'TikTok Gift',
  p_source text default 'moderator_log',
  p_webhook_bridge_token text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bare text;
  v_clean text;
  v_recipient text;
  v_matched_user uuid;
  v_event_id uuid;
begin
  if p_affiliate_id is null then
    raise exception 'affiliate_id is required';
  end if;

  if auth.role() is distinct from 'service_role'
     and not (select private.is_staff())
     and not (select private.is_affiliate_staff(p_affiliate_id)) then
    raise exception 'Only affiliate staff can log affiliate gifts';
  end if;
  if (select auth.uid()) is null and auth.role() is distinct from 'service_role' then
    raise exception 'Sign in required';
  end if;

  v_bare := lower(trim(both '@' from coalesce(p_sender_handle, '')));
  if v_bare = '' or coalesce(p_coins_spent, 0) <= 0 then
    raise exception 'Valid sender TikTok handle and positive coins_spent required.';
  end if;
  v_clean := '@' || v_bare;

  select tiktok_handle into v_recipient
  from public.affiliate_communities
  where id = p_affiliate_id;

  select id into v_matched_user
  from public.profiles
  where lower(trim(both '@' from coalesce(tiktok_handle, ''))) = v_bare
     or lower(username) = v_bare
  limit 1;

  insert into public.tiktok_gift_events (
    affiliate_id,
    sender_user_id,
    sender_tiktok_handle,
    sender_display_name,
    gift_scope,
    recipient_handle,
    gift_name,
    coins_spent,
    source
  )
  values (
    p_affiliate_id,
    v_matched_user,
    v_clean,
    coalesce(nullif(btrim(p_sender_display_name), ''), v_clean),
    'host_stream',
    coalesce(v_recipient, '@affiliate'),
    coalesce(nullif(btrim(p_gift_name), ''), 'TikTok Gift'),
    p_coins_spent,
    case when p_source in ('live_connector', 'webhook', 'moderator_log') then p_source else 'moderator_log' end
  )
  returning id into v_event_id;

  return v_event_id;
end;
$$;

revoke execute on function public.record_affiliate_gift_event(uuid, text, text, integer, text, text, text) from public, anon;
grant execute on function public.record_affiliate_gift_event(uuid, text, text, integer, text, text, text) to authenticated, service_role;

-- 4. Coin receipts never activate a pass. Leadership reviews them.
alter table public.coin_subscription_settings
  alter column auto_activate_on_receipt set default false;

alter table public.coin_trader_payments
  alter column status set default 'pending';

update public.coin_subscription_settings
set auto_activate_on_receipt = false,
    updated_at = now()
where id = 'trc';

create or replace function public.lock_coin_auto_activate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.auto_activate_on_receipt := false;
  return new;
end;
$$;

drop trigger if exists lock_coin_auto_activate on public.coin_subscription_settings;
create trigger lock_coin_auto_activate
  before insert or update on public.coin_subscription_settings
  for each row execute function public.lock_coin_auto_activate();

create or replace function public.submit_coin_trader_subscription(
  p_receipt_file_url text,
  p_payment_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_cfg record;
  v_existing record;
  v_payment_id uuid;
begin
  if v_uid is null then
    raise exception 'Please sign in first to subscribe.';
  end if;

  if coalesce(btrim(p_receipt_file_url), '') = '' then
    raise exception 'Please upload your actual payment receipt image file.';
  end if;

  select * into v_cfg
  from public.coin_subscription_settings
  where id = 'trc';

  select * into v_existing
  from public.coin_trader_subscriptions
  where user_id = v_uid;

  insert into public.coin_trader_payments (
    user_id,
    amount_ngn,
    receipt_file_url,
    payment_reference,
    status
  )
  values (
    v_uid,
    coalesce(v_cfg.monthly_fee_ngn, 3000),
    btrim(p_receipt_file_url),
    nullif(btrim(p_payment_reference), ''),
    'pending'
  )
  returning id into v_payment_id;

  insert into public.coin_trader_subscriptions (
    user_id,
    status,
    monthly_fee_ngn,
    started_at,
    expires_at,
    last_receipt_url,
    last_payment_ref,
    renewals_count,
    updated_at
  )
  values (
    v_uid,
    'pending_verification',
    coalesce(v_cfg.monthly_fee_ngn, 3000),
    now(),
    coalesce(v_existing.expires_at, now()),
    btrim(p_receipt_file_url),
    nullif(btrim(p_payment_reference), ''),
    coalesce(v_existing.renewals_count, 0),
    now()
  )
  on conflict (user_id) do update
    set status = case
          when public.coin_trader_subscriptions.expires_at > now()
               and public.coin_trader_subscriptions.status = 'active'
            then 'active'
          else 'pending_verification'
        end,
        last_receipt_url = excluded.last_receipt_url,
        last_payment_ref = excluded.last_payment_ref,
        updated_at = now();

  return jsonb_build_object(
    'status', 'pending_verification',
    'payment_id', v_payment_id
  );
end;
$$;

revoke execute on function public.submit_coin_trader_subscription(text, text) from public, anon;
grant execute on function public.submit_coin_trader_subscription(text, text) to authenticated, service_role;

-- 5. Quiz answers and spoiler facts are not readable by the browser roles.
--    A table-level SELECT grant overrides a column revoke, so SELECT is revoked
--    and then granted back only for the columns the website needs.
--    Grading stays inside submit_quiz_answer (security definer, table owner).
revoke select on public.quiz_questions from public, anon, authenticated;
grant select (id, session_id, sort_order, prompt, options, points)
  on public.quiz_questions to anon, authenticated;

create or replace function public.quiz_question_feedback(p_question_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_correct smallint;
  v_fact text;
  v_reveal boolean := false;
  v_found boolean := false;
  v_answered boolean := false;
begin
  select q.correct_index, q.fun_fact, coalesce(s.reveal_answer, false)
    into v_correct, v_fact, v_reveal
  from public.quiz_questions q
  join public.quiz_sessions s on s.id = q.session_id
  where q.id = p_question_id;

  v_found := found;
  if not v_found then
    return jsonb_build_object('correct_index', null, 'fun_fact', null);
  end if;

  v_answered := v_uid is not null and exists (
    select 1
    from public.quiz_responses r
    where r.question_id = p_question_id
      and r.user_id = v_uid
  );

  if not v_reveal and not v_answered then
    return jsonb_build_object('correct_index', null, 'fun_fact', null);
  end if;

  return jsonb_build_object(
    'correct_index', case when v_reveal then v_correct else null end,
    'fun_fact', v_fact
  );
end;
$$;

revoke execute on function public.quiz_question_feedback(uuid) from public;
grant execute on function public.quiz_question_feedback(uuid) to anon, authenticated, service_role;

-- 6. Cash-out amounts are computed from cashout_settings. Client numbers are ignored.
create or replace function public.enforce_cashout_amounts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg record;
  v_rate numeric;
  v_gross numeric;
  v_fee numeric;
begin
  if tg_op = 'INSERT' then
    if (select auth.uid()) is null then
      raise exception 'Sign in to request a cash-out';
    end if;
    if new.user_id is distinct from (select auth.uid())
       and not (select private.is_admin()) then
      raise exception 'Cash-out user mismatch';
    end if;

    select * into v_cfg
    from public.cashout_settings
    where id = 'trc';

    if v_cfg.id is null then
      raise exception 'Cash-out desk settings are not configured';
    end if;
    if not coalesce(v_cfg.is_desk_open, false) and not (select private.is_admin()) then
      raise exception 'The Coin Cash Desk is closed';
    end if;
    if new.coins_amount < v_cfg.min_coins or new.coins_amount > v_cfg.max_coins then
      raise exception 'Coin amount is outside the desk limits';
    end if;
    if new.payout_currency not in ('NGN', 'USD', 'GBP') then
      raise exception 'Unsupported payout currency';
    end if;

    v_rate := case new.payout_currency
      when 'USD' then v_cfg.rate_usd_per_1000_coins
      when 'GBP' then v_cfg.rate_gbp_per_1000_coins
      else v_cfg.rate_ngn_per_1000_coins
    end;
    v_gross := (new.coins_amount::numeric / 1000) * v_rate;
    v_fee := v_gross * (v_cfg.service_fee_percent::numeric / 100);

    new.applied_rate_per_1000 := v_rate;
    new.gross_amount := round(v_gross, 2);
    new.fee_amount := round(v_fee, 2);
    new.net_payout_amount := round(v_gross - v_fee, 2);
    new.status := 'pending_transfer';
    return new;
  end if;

  if auth.role() is distinct from 'service_role' and not (select private.is_admin()) then
    new.user_id := old.user_id;
    new.coins_amount := old.coins_amount;
    new.payout_currency := old.payout_currency;
    new.applied_rate_per_1000 := old.applied_rate_per_1000;
    new.gross_amount := old.gross_amount;
    new.fee_amount := old.fee_amount;
    new.net_payout_amount := old.net_payout_amount;
    if new.status is distinct from old.status
       and not (old.status = 'pending_transfer' and new.status = 'cancelled') then
      new.status := old.status;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_cashout_amounts on public.coin_cashout_requests;
create trigger enforce_cashout_amounts
  before insert or update on public.coin_cashout_requests
  for each row execute function public.enforce_cashout_amounts();

create or replace function public.submit_coin_cashout(
  p_source_type text,
  p_coins_amount integer,
  p_payout_currency text,
  p_sender_tiktok_handle text,
  p_payout_bank_name text,
  p_payout_account_number text,
  p_payout_account_name text,
  p_proof_screenshot_url text default null,
  p_user_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.coin_cashout_requests;
begin
  if v_uid is null then
    raise exception 'Sign in to request a cash-out';
  end if;
  if p_source_type not in ('tiktok_coins', 'live_diamonds', 'gift_balance') then
    raise exception 'Unsupported coin source';
  end if;
  if coalesce(btrim(p_sender_tiktok_handle), '') = ''
     or coalesce(btrim(p_payout_bank_name), '') = ''
     or coalesce(btrim(p_payout_account_number), '') = ''
     or coalesce(btrim(p_payout_account_name), '') = '' then
    raise exception 'Bank details and TikTok handle are required';
  end if;

  insert into public.coin_cashout_requests (
    user_id,
    source_type,
    coins_amount,
    payout_currency,
    applied_rate_per_1000,
    gross_amount,
    fee_amount,
    net_payout_amount,
    sender_tiktok_handle,
    payout_bank_name,
    payout_account_number,
    payout_account_name,
    proof_screenshot_url,
    user_note,
    status
  )
  values (
    v_uid,
    p_source_type,
    p_coins_amount,
    p_payout_currency,
    0,
    0,
    0,
    0,
    btrim(p_sender_tiktok_handle),
    btrim(p_payout_bank_name),
    btrim(p_payout_account_number),
    btrim(p_payout_account_name),
    nullif(btrim(p_proof_screenshot_url), ''),
    nullif(btrim(p_user_note), ''),
    'pending_transfer'
  )
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

revoke execute on function public.submit_coin_cashout(text, integer, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.submit_coin_cashout(text, integer, text, text, text, text, text, text, text) to authenticated, service_role;

-- 7. Recharge PIN rows stay. Reads and writes are restricted.
--    A restrictive policy is AND-ed with any older permissive policy.
alter table public.recharge_pins enable row level security;
revoke all on public.recharge_pins from anon;
grant select, insert, update, delete on public.recharge_pins to authenticated;

drop policy if exists recharge_pins_restrict_select on public.recharge_pins;
create policy recharge_pins_restrict_select
  on public.recharge_pins
  as restrictive
  for select
  to authenticated
  using (
    (select private.is_staff())
    or winner_user_id = (select auth.uid())
    or exists (
      select 1
      from public.giveaways g
      where g.id = recharge_pins.giveaway_id
        and g.created_by = (select auth.uid())
    )
  );

drop policy if exists recharge_pins_restrict_write on public.recharge_pins;
create policy recharge_pins_restrict_write
  on public.recharge_pins
  as restrictive
  for all
  to authenticated
  using (
    (select private.is_staff())
    or exists (
      select 1
      from public.giveaways g
      where g.id = recharge_pins.giveaway_id
        and g.created_by = (select auth.uid())
    )
  )
  with check (
    (select private.is_staff())
    or exists (
      select 1
      from public.giveaways g
      where g.id = recharge_pins.giveaway_id
        and g.created_by = (select auth.uid())
    )
  );

-- Permissive counterparts so a table that previously had no policy still works
-- for winners and staff after RLS is enabled. They do not widen the restrictive rules.
drop policy if exists recharge_pins_select_winner_or_staff on public.recharge_pins;
create policy recharge_pins_select_winner_or_staff
  on public.recharge_pins
  for select
  to authenticated
  using (
    (select private.is_staff())
    or winner_user_id = (select auth.uid())
    or exists (
      select 1
      from public.giveaways g
      where g.id = recharge_pins.giveaway_id
        and g.created_by = (select auth.uid())
    )
  );

drop policy if exists recharge_pins_write_staff_or_host on public.recharge_pins;
create policy recharge_pins_write_staff_or_host
  on public.recharge_pins
  for insert
  to authenticated
  with check (
    (select private.is_staff())
    or exists (
      select 1
      from public.giveaways g
      where g.id = giveaway_id
        and g.created_by = (select auth.uid())
    )
  );

drop policy if exists recharge_pins_update_staff_or_host on public.recharge_pins;
create policy recharge_pins_update_staff_or_host
  on public.recharge_pins
  for update
  to authenticated
  using (
    (select private.is_staff())
    or exists (
      select 1
      from public.giveaways g
      where g.id = recharge_pins.giveaway_id
        and g.created_by = (select auth.uid())
    )
  )
  with check (
    (select private.is_staff())
    or exists (
      select 1
      from public.giveaways g
      where g.id = recharge_pins.giveaway_id
        and g.created_by = (select auth.uid())
    )
  );

-- 8. Allow Cloudinary on post_media without deleting media rows.
do $$
declare
  r record;
  col_type text;
  enum_type text;
begin
  select c.data_type, c.udt_name
    into col_type, enum_type
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = 'post_media'
    and c.column_name = 'storage_provider';

  if col_type is null then
    raise notice 'post_media.storage_provider was not found; cloudinary check was not added';
    return;
  end if;

  if col_type = 'USER-DEFINED' then
    execute format('alter type %I add value if not exists %L', enum_type, 'cloudinary');
    return;
  end if;

  for r in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'post_media'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%storage_provider%'
  loop
    execute format('alter table public.post_media drop constraint %I', r.conname);
  end loop;

  if not exists (
    select 1
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'post_media'
      and con.conname = 'post_media_storage_provider_check'
  ) then
    alter table public.post_media
      add constraint post_media_storage_provider_check
      check (storage_provider in ('r2', 'supabase', 'external', 'cloudinary'));
  end if;
end $$;

notify pgrst, 'reload schema';
