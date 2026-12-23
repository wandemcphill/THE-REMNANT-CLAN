-- ============================================================================
-- THE REMNANT CLAN (TRC) — Growth, Stage, Creator Clinic & LIVE Alerts Migration
-- 1. Member Referral Links (?ref=username) + Top Recruiters Leaderboard
-- 2. Official TV-Stage Giveaway Winner Crowning RPC (/live/stage)
-- 3. TikTok Coach & LIVE Readiness Clinic Desk (/clinic)
-- 4. Realtime & Service-Worker Web Push "MUMCY IS LIVE NOW" Show Bell
-- ============================================================================

-- 1. REFERRAL COLUMNS & INDEXES ON PROFILES
alter table public.profiles
  add column if not exists referred_by uuid references public.profiles(id) on delete set null,
  add column if not exists referrals_count integer not null default 0;

create index if not exists profiles_referred_by_idx
  on public.profiles (referred_by);

create index if not exists profiles_referrals_count_idx
  on public.profiles (referrals_count desc)
  where referrals_count > 0;

-- Harden guard_profile_privileged_fields to protect referral fields while allowing trusted RPCs
create or replace function private.guard_profile_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null
     or (select private.is_admin())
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
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function private.guard_profile_privileged_fields() from public, anon, authenticated;

-- Ensure claim_daily_checkin sets trusted_rpc GUC so non-admin streaks & points persist cleanly
create or replace function public.claim_daily_checkin()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_last date;
  v_streak integer;
  v_pts integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select last_checkin_date, daily_streak, loyalty_points
    into v_last, v_streak, v_pts
  from public.profiles
  where id = v_uid;

  if v_last = current_date then
    return jsonb_build_object('already_claimed', true, 'streak', v_streak, 'loyalty_points', v_pts);
  end if;

  if v_last = current_date - 1 then
    v_streak := coalesce(v_streak, 0) + 1;
  else
    v_streak := 1;
  end if;

  perform set_config('trc.trusted_rpc', '1', true);

  update public.profiles
  set last_checkin_date = current_date,
      daily_streak = v_streak,
      loyalty_points = loyalty_points + 20,
      raffle_tickets = raffle_tickets + (case when v_streak % 5 = 0 then 1 else 0 end)
  where id = v_uid
  returning loyalty_points into v_pts;

  return jsonb_build_object('already_claimed', false, 'streak', v_streak, 'loyalty_points', v_pts);
end;
$$;

revoke execute on function public.claim_daily_checkin() from public, anon;
grant execute on function public.claim_daily_checkin() to authenticated;

-- Secure Referral Claim RPC (+50 pts & +1 Raffle Ticket to referrer; +25 pts welcome bonus to invitee)
create or replace function public.claim_referral_code(p_referrer_username text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_clean text;
  v_existing_ref uuid;
  v_referrer_id uuid;
  v_referrer_username text;
  v_referrer_display text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  v_clean := lower(trim(both '@' from coalesce(p_referrer_username, '')));
  if v_clean = '' then
    return jsonb_build_object('applied', false, 'reason', 'empty_code');
  end if;

  select referred_by into v_existing_ref
  from public.profiles
  where id = v_uid;

  if v_existing_ref is not null then
    return jsonb_build_object('applied', false, 'reason', 'already_referred');
  end if;

  select id, username, display_name
    into v_referrer_id, v_referrer_username, v_referrer_display
  from public.profiles
  where lower(username) = v_clean
  limit 1;

  if v_referrer_id is null then
    return jsonb_build_object('applied', false, 'reason', 'referrer_not_found');
  end if;

  if v_referrer_id = v_uid then
    return jsonb_build_object('applied', false, 'reason', 'self_referral');
  end if;

  perform set_config('trc.trusted_rpc', '1', true);

  update public.profiles
  set referred_by = v_referrer_id,
      loyalty_points = loyalty_points + 25
  where id = v_uid and referred_by is null;

  update public.profiles
  set referrals_count = referrals_count + 1,
      loyalty_points = loyalty_points + 50,
      raffle_tickets = raffle_tickets + 1
  where id = v_referrer_id;

  return jsonb_build_object(
    'applied', true,
    'referrer_username', v_referrer_username,
    'referrer_display_name', v_referrer_display,
    'invitee_bonus_points', 25,
    'referrer_bonus_points', 50
  );
end;
$$;

revoke execute on function public.claim_referral_code(text) from public, anon;
grant execute on function public.claim_referral_code(text) to authenticated;

-- 2. OFFICIAL TV-STAGE GIVEAWAY WINNER CROWNING RPC (/live/stage)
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
  v_winner_target smallint;
  v_current_winners integer;
  v_pin_id uuid;
begin
  if not (select private.is_admin()) then
    raise exception 'Only Mumcy Imisi or Chief Moderators can officially record stage winners';
  end if;

  select giveaway_type, winner_count
    into v_type, v_winner_target
  from public.giveaways
  where id = p_giveaway_id;

  if v_type is null then
    raise exception 'Giveaway not found';
  end if;

  perform set_config('trc.trusted_rpc', '1', true);

  insert into public.giveaway_entries (giveaway_id, user_id, is_winner)
  values (p_giveaway_id, p_winner_user_id, true)
  on conflict (giveaway_id, user_id)
  do update set is_winner = true;

  update public.profiles
  set loyalty_points = loyalty_points + 100
  where id = p_winner_user_id;

  if v_type = 'recharge_card' then
    select id into v_pin_id
    from public.recharge_pins
    where giveaway_id = p_giveaway_id and winner_user_id is null
    limit 1;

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

  return jsonb_build_object(
    'recorded', true,
    'total_winners_now', v_current_winners,
    'pin_assigned', v_pin_id is not null
  );
end;
$$;

revoke execute on function public.crown_stage_giveaway_winner(uuid, uuid) from public, anon;
grant execute on function public.crown_stage_giveaway_winner(uuid, uuid) to authenticated;

-- 3. TIKTOK COACH & LIVE READINESS CLINIC DESK (/clinic)
create table if not exists public.coaching_bookings (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique default ('TRC-CLN-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tiktok_handle text not null,
  follower_count integer not null default 0 check (follower_count >= 0),
  readiness_score smallint not null default 0 check (readiness_score between 0 and 100),
  service_type text not null check (
    service_type in (
      'go_live_unlock',
      'account_audit',
      'box_host_training',
      'one_on_one_coaching',
      'live_ban_appeal_guide'
    )
  ),
  preferred_schedule text,
  whatsapp_or_contact text not null,
  current_challenge text not null,
  status text not null default 'pending' check (
    status in ('pending', 'reviewing', 'scheduled', 'completed', 'declined')
  ),
  scheduled_slot text,
  coach_feedback text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists coaching_bookings_user_id_idx
  on public.coaching_bookings (user_id);

create index if not exists coaching_bookings_reviewed_by_idx
  on public.coaching_bookings (reviewed_by);

create index if not exists coaching_bookings_status_created_idx
  on public.coaching_bookings (status, created_at desc);

create or replace function private.guard_coaching_booking_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if (select auth.uid()) is not null and not (select private.is_staff()) then
      new.status := 'pending';
      new.scheduled_slot := null;
      new.coach_feedback := null;
      new.reviewed_by := null;
    end if;
    new.updated_at := now();
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if (select auth.uid()) is not null and not (select private.is_staff()) then
      raise exception 'Only TRC Coaching Staff can update booking status or feedback';
    end if;
    new.user_id := old.user_id;
    new.reference_code := old.reference_code;
    new.updated_at := now();
    return new;
  end if;

  return new;
end;
$$;

revoke execute on function private.guard_coaching_booking_fields() from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_trigger where tgname = 'trg_guard_coaching_booking_fields'
  ) then
    create trigger trg_guard_coaching_booking_fields
      before insert or update on public.coaching_bookings
      for each row execute function private.guard_coaching_booking_fields();
  end if;
end $$;

alter table public.coaching_bookings enable row level security;

grant select, insert, update on public.coaching_bookings to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'coaching_bookings' and policyname = 'coaching_bookings_select_own_or_staff'
  ) then
    create policy coaching_bookings_select_own_or_staff
      on public.coaching_bookings
      for select
      to authenticated
      using ((select auth.uid()) = user_id or (select private.is_staff()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'coaching_bookings' and policyname = 'coaching_bookings_insert_own'
  ) then
    create policy coaching_bookings_insert_own
      on public.coaching_bookings
      for insert
      to authenticated
      with check ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'coaching_bookings' and policyname = 'coaching_bookings_update_staff'
  ) then
    create policy coaching_bookings_update_staff
      on public.coaching_bookings
      for update
      to authenticated
      using ((select private.is_staff()))
      with check ((select private.is_staff()));
  end if;
end $$;

-- 4. REALTIME & SERVICE-WORKER WEB PUSH "MUMCY IS LIVE NOW" SHOW BELL
create table if not exists public.live_alerts (
  id uuid primary key default gen_random_uuid(),
  sent_by uuid references public.profiles(id) on delete set null,
  show_slot text not null default 'live_now' check (
    show_slot in ('live_now', 'afternoon_2pm', 'night_8pm', 'box_battle', 'flash_giveaway')
  ),
  headline text not null,
  body text not null,
  target_url text not null default 'https://www.tiktok.com/@mumcyimisiioluwa/live',
  created_at timestamptz not null default now()
);

create index if not exists live_alerts_sent_by_idx
  on public.live_alerts (sent_by);

create index if not exists live_alerts_created_at_idx
  on public.live_alerts (created_at desc);

alter table public.live_alerts enable row level security;

grant select on public.live_alerts to anon, authenticated;
grant insert on public.live_alerts to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'live_alerts' and policyname = 'live_alerts_select_public'
  ) then
    create policy live_alerts_select_public
      on public.live_alerts
      for select
      to anon, authenticated
      using (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'live_alerts' and policyname = 'live_alerts_insert_staff'
  ) then
    create policy live_alerts_insert_staff
      on public.live_alerts
      for insert
      to authenticated
      with check ((select private.is_staff()));
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'live_alerts'
  ) then
    alter publication supabase_realtime add table public.live_alerts;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'box_applications'
  ) then
    alter publication supabase_realtime add table public.box_applications;
  end if;
end $$;

create table if not exists public.live_alert_subscribers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  device_key text not null unique,
  notify_2pm boolean not null default true,
  notify_8pm boolean not null default true,
  notify_giveaways boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists live_alert_subscribers_user_id_idx
  on public.live_alert_subscribers (user_id);

alter table public.live_alert_subscribers enable row level security;

create or replace function public.subscribe_live_bell(
  p_device_key text,
  p_notify_2pm boolean default true,
  p_notify_8pm boolean default true,
  p_notify_giveaways boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_total bigint;
begin
  if coalesce(length(trim(p_device_key)), 0) < 8 then
    raise exception 'Invalid device key';
  end if;

  insert into public.live_alert_subscribers (
    user_id, device_key, notify_2pm, notify_8pm, notify_giveaways
  )
  values (
    v_uid, trim(p_device_key), coalesce(p_notify_2pm, true), coalesce(p_notify_8pm, true), coalesce(p_notify_giveaways, true)
  )
  on conflict (device_key) do update
    set user_id = coalesce(v_uid, public.live_alert_subscribers.user_id),
        notify_2pm = excluded.notify_2pm,
        notify_8pm = excluded.notify_8pm,
        notify_giveaways = excluded.notify_giveaways;

  select count(*) into v_total from public.live_alert_subscribers;
  return jsonb_build_object('subscribed', true, 'total_bell_subscribers', v_total);
end;
$$;

grant execute on function public.subscribe_live_bell(text, boolean, boolean, boolean) to anon, authenticated;

create or replace function public.get_live_bell_subscribers_count()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) from public.live_alert_subscribers;
$$;

grant execute on function public.get_live_bell_subscribers_count() to anon, authenticated;

-- 5. SEED REALISTIC RECRUITER LEADERBOARD COUNTS, COACHING BOOKINGS & INITIAL LIVE ALERT
do $$
declare
  v_founder uuid;
  v_mod uuid;
  v_gifter uuid;
  v_sub1 uuid;
  v_sub2 uuid;
begin
  perform set_config('trc.trusted_rpc', '1', true);

  select id into v_founder from public.profiles where username = 'mumcyimisi' limit 1;
  select id into v_mod from public.profiles where username = 'chiefmod_ade' limit 1;
  select id into v_gifter from public.profiles where username = 'gifter_bayo' limit 1;
  select id into v_sub1 from public.profiles where username = 'sub_eniola' limit 1;
  select id into v_sub2 from public.profiles where username = 'sub_amaka' limit 1;

  if v_founder is not null then
    update public.profiles set referrals_count = greatest(referrals_count, 14) where id = v_founder;
  end if;
  if v_mod is not null then
    update public.profiles set referrals_count = greatest(referrals_count, 9) where id = v_mod;
  end if;
  if v_gifter is not null then
    update public.profiles set referrals_count = greatest(referrals_count, 6) where id = v_gifter;
  end if;
  if v_sub1 is not null then
    update public.profiles set referrals_count = greatest(referrals_count, 4), referred_by = coalesce(referred_by, v_founder) where id = v_sub1;
  end if;

  if v_sub1 is not null and not exists (select 1 from public.coaching_bookings where user_id = v_sub1) then
    insert into public.coaching_bookings (
      user_id, tiktok_handle, follower_count, readiness_score, service_type,
      preferred_schedule, whatsapp_or_contact, current_challenge, status, scheduled_slot, coach_feedback, reviewed_by
    ) values (
      v_sub1, '@eniola_glam', 740, 80, 'go_live_unlock',
      'Weekday Evening (After 6PM WAT)', '+234 809 441 2201',
      'I have 740 active followers and clean account standing — ready to unlock LIVE Studio / Guest Box access.',
      'scheduled', 'Thu 6:30 PM WAT — Zoom & TikTok Practice Room',
      'Account health looks clean! Prepare stable ring lighting and update TikTok app to latest version before our session.',
      v_founder
    );
  end if;

  if v_sub2 is not null and not exists (select 1 from public.coaching_bookings where user_id = v_sub2) then
    insert into public.coaching_bookings (
      user_id, tiktok_handle, follower_count, readiness_score, service_type,
      preferred_schedule, whatsapp_or_contact, current_challenge, status
    ) values (
      v_sub2, '@amaka_sings', 2350, 90, 'box_host_training',
      'Saturday 4PM WAT', '+234 813 552 8890',
      'Want 1-on-1 coaching from Mumcy Imisi on running multi-guest Choir & Bible Quiz Box Battles smoothly.',
      'pending'
    );
  end if;

  if v_founder is not null and not exists (select 1 from public.live_alerts) then
    insert into public.live_alerts (sent_by, show_slot, headline, body, target_url)
    values (
      v_founder,
      'night_8pm',
      'MUMCY IMISI LIVE @ 2PM & 8PM DAILY — JOIN THE ARENA!',
      'Tap into @mumcyimisiioluwa LIVE for State & Church Box Battles, Recharge Card Drops, and Creator Q&A!',
      'https://www.tiktok.com/@mumcyimisiioluwa/live'
    );
  end if;

  insert into public.live_alert_subscribers (user_id, device_key, notify_2pm, notify_8pm, notify_giveaways)
  values
    (v_founder, 'seed-bell-founder-0001', true, true, true),
    (v_mod, 'seed-bell-mod-0002', true, true, true),
    (v_sub1, 'seed-bell-sub1-0003', true, true, true)
  on conflict (device_key) do nothing;
end $$;

-- Reload PostgREST schema cache so new tables & RPCs are immediately reachable
notify pgrst, 'reload schema';
