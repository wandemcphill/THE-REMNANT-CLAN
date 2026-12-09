-- ============================================================================
-- THE REMNANT CLAN (TRC) — Full TikTok Sync, Gift & Destiny Helper Ledger,
-- Subtle Audience CRM, WhatsApp/Email Automation, Quiz Studio & Box Q&A Profiles
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. MULTI-ROLE TIKTOK SYNC & DESTINY HELPER METRICS ON PROFILES
alter table public.profiles
  add column if not exists tiktok_followers bigint not null default 0,
  add column if not exists tiktok_likes bigint not null default 0,
  add column if not exists tiktok_following integer not null default 0,
  add column if not exists tiktok_bio text,
  add column if not exists tiktok_synced_at timestamptz,
  add column if not exists is_destiny_helper boolean not null default false,
  add column if not exists destiny_helper_coins bigint not null default 0,
  add column if not exists destiny_helper_blessings_count integer not null default 0;

create index if not exists profiles_destiny_helper_idx
  on public.profiles (destiny_helper_coins desc)
  where is_destiny_helper = true or destiny_helper_coins > 0;

-- Protect synced TikTok & Destiny Helper fields from client-side tampering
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

-- Trusted server/staff RPC to apply synced TikTok metrics onto a profile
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

grant execute on function public.apply_synced_tiktok_profile(uuid, bigint, bigint, integer, text) to anon, authenticated;

-- 2. AUTOMATED TIKTOK LIVE GIFT & DESTINY HELPER LEDGER
create table if not exists public.tiktok_gift_events (
  id uuid primary key default gen_random_uuid(),
  sender_user_id uuid references public.profiles(id) on delete set null,
  sender_tiktok_handle text not null,
  sender_display_name text not null,
  sender_avatar_url text,
  sender_followers bigint not null default 0,
  sender_likes bigint not null default 0,
  gift_scope text not null check (
    gift_scope in ('host_stream', 'box_contestant', 'destiny_helper_rain')
  ),
  recipient_handle text not null default '@mumcyimisiioluwa',
  people_blessed_count integer not null default 1 check (people_blessed_count >= 1),
  gift_name text not null default 'TikTok Gift',
  coins_spent integer not null check (coins_spent > 0),
  source text not null default 'live_connector' check (
    source in ('live_connector', 'webhook', 'moderator_log')
  ),
  external_event_id text unique,
  gifted_at timestamptz not null default now()
);

create index if not exists tiktok_gift_events_sender_user_id_idx
  on public.tiktok_gift_events (sender_user_id);

create index if not exists tiktok_gift_events_scope_gifted_at_idx
  on public.tiktok_gift_events (gift_scope, gifted_at desc);

create index if not exists tiktok_gift_events_handle_idx
  on public.tiktok_gift_events (lower(sender_tiktok_handle));

alter table public.tiktok_gift_events enable row level security;

grant select on public.tiktok_gift_events to anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'tiktok_gift_events' and policyname = 'tiktok_gift_events_select_public'
  ) then
    create policy tiktok_gift_events_select_public
      on public.tiktok_gift_events
      for select
      to anon, authenticated
      using (true);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tiktok_gift_events'
  ) then
    alter publication supabase_realtime add table public.tiktok_gift_events;
  end if;
end $$;

-- Automated Gift / Destiny Helper Ingestion RPC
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
  v_bridge_secret text := 'trc-live-bridge-2026';
begin
  if not (select private.is_staff())
     and coalesce(p_webhook_bridge_token, '') <> v_bridge_secret then
    raise exception 'Only TRC Moderators or the authorized TikTok LIVE Connector can record gift events';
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

grant execute on function public.record_tiktok_gift_event(
  text, text, integer, text, text, integer, text, bigint, bigint, text, text, text, text
) to anon, authenticated;

-- 3. SUBTLE AUDIENCE DEMOGRAPHICS & OPT-IN CAMPAIGN CRM (NO EDUCATION FIELD)
create table if not exists public.member_audience_crm (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  gender text check (gender in ('male', 'female', 'prefer_not_to_say')),
  age_range text check (age_range in ('18-24', '25-34', '35-44', '45-54', '55+')),
  email text,
  whatsapp_phone text,
  opt_in_email boolean not null default true,
  opt_in_whatsapp boolean not null default true,
  unsubscribe_token text not null unique default encode(extensions.gen_random_bytes(16), 'hex'),
  reward_claimed boolean not null default false,
  dismissed_prompt boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.member_audience_crm enable row level security;

grant select, insert, update on public.member_audience_crm to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'member_audience_crm' and policyname = 'member_audience_crm_select_own_or_admin'
  ) then
    create policy member_audience_crm_select_own_or_admin
      on public.member_audience_crm
      for select
      to authenticated
      using ((select auth.uid()) = user_id or (select private.is_admin()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'member_audience_crm' and policyname = 'member_audience_crm_insert_own'
  ) then
    create policy member_audience_crm_insert_own
      on public.member_audience_crm
      for insert
      to authenticated
      with check ((select auth.uid()) = user_id or (select private.is_admin()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'member_audience_crm' and policyname = 'member_audience_crm_update_own_or_admin'
  ) then
    create policy member_audience_crm_update_own_or_admin
      on public.member_audience_crm
      for update
      to authenticated
      using ((select auth.uid()) = user_id or (select private.is_admin()))
      with check ((select auth.uid()) = user_id or (select private.is_admin()));
  end if;
end $$;

create or replace function public.save_audience_preferences(
  p_gender text default null,
  p_age_range text default null,
  p_email text default null,
  p_whatsapp_phone text default null,
  p_opt_in_email boolean default true,
  p_opt_in_whatsapp boolean default true,
  p_dismissed boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_already_rewarded boolean := false;
  v_grant_bonus boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select reward_claimed into v_already_rewarded
  from public.member_audience_crm
  where user_id = v_uid;

  if not coalesce(v_already_rewarded, false)
     and (coalesce(p_email, '') <> '' or coalesce(p_whatsapp_phone, '') <> '')
     and coalesce(p_age_range, '') <> '' then
    v_grant_bonus := true;
  end if;

  insert into public.member_audience_crm (
    user_id, gender, age_range, email, whatsapp_phone,
    opt_in_email, opt_in_whatsapp, reward_claimed, dismissed_prompt, updated_at
  )
  values (
    v_uid,
    case when p_gender in ('male', 'female', 'prefer_not_to_say') then p_gender else null end,
    case when p_age_range in ('18-24', '25-34', '35-44', '45-54', '55+') then p_age_range else null end,
    nullif(trim(coalesce(p_email, '')), ''),
    nullif(trim(coalesce(p_whatsapp_phone, '')), ''),
    coalesce(p_opt_in_email, true),
    coalesce(p_opt_in_whatsapp, true),
    coalesce(v_already_rewarded, false) or v_grant_bonus,
    coalesce(p_dismissed, false),
    now()
  )
  on conflict (user_id) do update
    set gender = coalesce(excluded.gender, public.member_audience_crm.gender),
        age_range = coalesce(excluded.age_range, public.member_audience_crm.age_range),
        email = coalesce(excluded.email, public.member_audience_crm.email),
        whatsapp_phone = coalesce(excluded.whatsapp_phone, public.member_audience_crm.whatsapp_phone),
        opt_in_email = excluded.opt_in_email,
        opt_in_whatsapp = excluded.opt_in_whatsapp,
        reward_claimed = public.member_audience_crm.reward_claimed or v_grant_bonus,
        dismissed_prompt = excluded.dismissed_prompt,
        updated_at = now();

  if v_grant_bonus then
    perform set_config('trc.trusted_rpc', '1', true);
    update public.profiles
    set loyalty_points = loyalty_points + 50,
        raffle_tickets = raffle_tickets + 1
    where id = v_uid;
  end if;

  return jsonb_build_object(
    'saved', true,
    'bonus_awarded', v_grant_bonus
  );
end;
$$;

revoke execute on function public.save_audience_preferences(text, text, text, text, boolean, boolean, boolean) from public, anon;
grant execute on function public.save_audience_preferences(text, text, text, text, boolean, boolean, boolean) to authenticated;

-- 1-Click Public Unsubscribe / Opt-Out via Unique Token (Zero login required)
create or replace function public.opt_out_audience_alerts(
  p_token text,
  p_channel text default 'all'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
begin
  update public.member_audience_crm
  set opt_in_email = case when p_channel in ('all', 'email') then false else opt_in_email end,
      opt_in_whatsapp = case when p_channel in ('all', 'whatsapp') then false else opt_in_whatsapp end,
      updated_at = now()
  where unsubscribe_token = trim(coalesce(p_token, ''));

  get diagnostics v_updated = row_count;
  return jsonb_build_object('opted_out', v_updated > 0);
end;
$$;

grant execute on function public.opt_out_audience_alerts(text, text) to anon, authenticated;

-- 4. COIN MARKETPLACE TRADER INSTANT PING TABLE
create table if not exists public.coin_trade_pings (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.coin_listings(id) on delete cascade,
  trader_id uuid not null references public.profiles(id) on delete cascade,
  initiator_id uuid not null references public.profiles(id) on delete cascade,
  initiator_username text not null,
  coins_requested integer not null default 1000,
  created_at timestamptz not null default now()
);

create index if not exists coin_trade_pings_listing_id_idx on public.coin_trade_pings (listing_id);
create index if not exists coin_trade_pings_trader_id_idx on public.coin_trade_pings (trader_id, created_at desc);
create index if not exists coin_trade_pings_initiator_id_idx on public.coin_trade_pings (initiator_id);

alter table public.coin_trade_pings enable row level security;
grant select, insert on public.coin_trade_pings to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'coin_trade_pings' and policyname = 'coin_trade_pings_select_participants'
  ) then
    create policy coin_trade_pings_select_participants
      on public.coin_trade_pings
      for select
      to authenticated
      using ((select auth.uid()) in (trader_id, initiator_id) or (select private.is_admin()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'coin_trade_pings' and policyname = 'coin_trade_pings_insert_own'
  ) then
    create policy coin_trade_pings_insert_own
      on public.coin_trade_pings
      for insert
      to authenticated
      with check ((select auth.uid()) = initiator_id);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'coin_trade_pings'
  ) then
    alter publication supabase_realtime add table public.coin_trade_pings;
  end if;
end $$;

-- 5. AUTOMATED BIBLE & GENERAL KNOWLEDGE QUIZ STUDIO (/quizzes)
create table if not exists public.quiz_sessions (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references public.profiles(id) on delete set null,
  title text not null,
  theme text not null check (
    theme in ('bible_quiz', 'general_knowledge', 'naija_culture', 'clan_trivia')
  ),
  status text not null default 'live' check (status in ('draft', 'live', 'completed')),
  current_question_index integer not null default 0,
  question_open boolean not null default true,
  reveal_answer boolean not null default false,
  prize_note text,
  winner_username text,
  created_at timestamptz not null default now()
);

create index if not exists quiz_sessions_created_by_idx on public.quiz_sessions (created_by);

create table if not exists public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.quiz_sessions(id) on delete cascade,
  sort_order smallint not null default 0,
  prompt text not null,
  options jsonb not null default '[]'::jsonb,
  correct_index smallint not null check (correct_index between 0 and 3),
  fun_fact text,
  points integer not null default 10
);

create index if not exists quiz_questions_session_id_idx on public.quiz_questions (session_id, sort_order);

create table if not exists public.quiz_responses (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.quiz_questions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  selected_index smallint not null check (selected_index between 0 and 3),
  is_correct boolean not null default false,
  points_awarded integer not null default 0,
  created_at timestamptz not null default now(),
  unique (question_id, user_id)
);

create index if not exists quiz_responses_user_id_idx on public.quiz_responses (user_id);

create table if not exists public.quiz_scores (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.quiz_sessions(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  participant_label text not null,
  correct_count integer not null default 0,
  total_points integer not null default 0,
  updated_at timestamptz not null default now(),
  unique (session_id, participant_label)
);

create index if not exists quiz_scores_session_points_idx on public.quiz_scores (session_id, total_points desc);
create index if not exists quiz_scores_user_id_idx on public.quiz_scores (user_id);

alter table public.quiz_sessions enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_responses enable row level security;
alter table public.quiz_scores enable row level security;

grant select on public.quiz_sessions, public.quiz_questions, public.quiz_scores to anon, authenticated;
grant insert, update, delete on public.quiz_sessions, public.quiz_questions, public.quiz_scores to authenticated;
grant select, insert on public.quiz_responses to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'quiz_sessions' and policyname = 'quiz_sessions_select_all') then
    create policy quiz_sessions_select_all on public.quiz_sessions for select to anon, authenticated using (true);
  end if;
  -- The affiliate migration (20261130_affiliate_autonomy...) may already have created the write policy.
  -- Keep this block replayable on a fresh database.
  if not exists (select 1 from pg_policies where tablename = 'quiz_sessions' and policyname = 'quiz_sessions_write_staff') then
    create policy quiz_sessions_write_staff on public.quiz_sessions for all to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
  end if;

  if not exists (select 1 from pg_policies where tablename = 'quiz_questions' and policyname = 'quiz_questions_select_all') then
    create policy quiz_questions_select_all on public.quiz_questions for select to anon, authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'quiz_questions' and policyname = 'quiz_questions_write_staff') then
    create policy quiz_questions_write_staff on public.quiz_questions for all to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
  end if;

  if not exists (select 1 from pg_policies where tablename = 'quiz_scores' and policyname = 'quiz_scores_select_all') then
    create policy quiz_scores_select_all on public.quiz_scores for select to anon, authenticated using (true);
    create policy quiz_scores_write_staff on public.quiz_scores for all to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
  end if;

  if not exists (select 1 from pg_policies where tablename = 'quiz_responses' and policyname = 'quiz_responses_select_own_or_staff') then
    create policy quiz_responses_select_own_or_staff on public.quiz_responses for select to authenticated using ((select auth.uid()) = user_id or (select private.is_staff()));
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'quiz_sessions') then
    alter publication supabase_realtime add table public.quiz_sessions;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'quiz_scores') then
    alter publication supabase_realtime add table public.quiz_scores;
  end if;
end $$;

create or replace function public.submit_quiz_answer(
  p_question_id uuid,
  p_selected_index smallint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_uname text;
  v_session_id uuid;
  v_correct smallint;
  v_pts integer;
  v_open boolean;
  v_is_right boolean;
  v_awarded integer;
begin
  if v_uid is null then
    raise exception 'Sign in free to play & earn points on the Quiz Scoreboard';
  end if;

  select username into v_uname from public.profiles where id = v_uid;

  select q.session_id, q.correct_index, q.points, s.question_open
    into v_session_id, v_correct, v_pts, v_open
  from public.quiz_questions q
  join public.quiz_sessions s on s.id = q.session_id
  where q.id = p_question_id;

  if v_session_id is null then
    raise exception 'Question not found';
  end if;
  if not coalesce(v_open, false) then
    raise exception 'Answers are locked for this question';
  end if;

  if exists (
    select 1 from public.quiz_responses
    where question_id = p_question_id and user_id = v_uid
  ) then
    return jsonb_build_object('already_answered', true);
  end if;

  v_is_right := (p_selected_index = v_correct);
  v_awarded := case when v_is_right then coalesce(v_pts, 10) else 0 end;

  insert into public.quiz_responses (
    question_id, user_id, selected_index, is_correct, points_awarded
  ) values (
    p_question_id, v_uid, p_selected_index, v_is_right, v_awarded
  );

  insert into public.quiz_scores (
    session_id, user_id, participant_label, correct_count, total_points, updated_at
  )
  values (
    v_session_id,
    v_uid,
    '@' || v_uname,
    case when v_is_right then 1 else 0 end,
    v_awarded,
    now()
  )
  on conflict (session_id, participant_label) do update
    set correct_count = public.quiz_scores.correct_count + (case when v_is_right then 1 else 0 end),
        total_points = public.quiz_scores.total_points + v_awarded,
        updated_at = now();

  if v_is_right then
    perform set_config('trc.trusted_rpc', '1', true);
    update public.profiles
    set loyalty_points = loyalty_points + 5
    where id = v_uid;
  end if;

  return jsonb_build_object(
    'already_answered', false,
    'is_correct', v_is_right,
    'points_awarded', v_awarded
  );
end;
$$;

revoke execute on function public.submit_quiz_answer(uuid, smallint) from public, anon;
grant execute on function public.submit_quiz_answer(uuid, smallint) to authenticated;

-- 6. INTRIGUE-DRIVEN BOX GAME CONTESTANT Q&A & SPOTLIGHT PROFILES
alter table public.box_categories
  add column if not exists application_questions jsonb not null default '[]'::jsonb;

alter table public.box_applications
  add column if not exists full_name text,
  add column if not exists qa_responses jsonb not null default '[]'::jsonb,
  add column if not exists is_published boolean not null default false,
  add column if not exists published_at timestamptz,
  add column if not exists tiktok_caption text;

create index if not exists box_applications_published_idx
  on public.box_applications (event_id, is_published, votes_count desc);

-- Populate tailored 4-question Intrigue Prompts across Box Battle Categories
update public.box_categories
set application_questions = jsonb_build_array(
  'What do you love most about your State?',
  'What are the best hangout spots or must-visit places in your State?',
  'What will first-time visitors enjoy most when they visit your State?',
  'What unique food, tradition, or pride makes your State special?'
)
where slug ilike '%state%' or name ilike '%state%';

update public.box_categories
set application_questions = jsonb_build_array(
  'What do you love most about worshipping in your Church denomination?',
  'What hymn, chorus, or praise tradition is your Church famous for?',
  'What will a first-time guest experience when they attend your service?',
  'Why will your Church carry the crown in tonight''s Box Battle?'
)
where slug ilike '%church%' or name ilike '%church%';

update public.box_categories
set application_questions = jsonb_build_array(
  'Introduce yourself — what makes your personality stand out?',
  'What is one fun thing the TRC Clan would be surprised to learn about you?',
  'What is your favorite hangout spot or weekend vibe in your city?',
  'Why should viewers on @mumcyimisiioluwa LIVE vote for you tonight?'
)
where application_questions = '[]'::jsonb;

-- 7. SEED INITIAL GIFT EVENTS (HOST + DESTINY HELPERS), CRM DEMOGRAPHICS, QUIZZES & PUBLISHED CONTESTANT SPOTLIGHTS
do $$
declare
  v_founder uuid;
  v_mod uuid;
  v_gifter uuid;
  v_partner uuid;
  v_sub1 uuid;
  v_sub2 uuid;
  v_sub3 uuid;
  v_sub4 uuid;
  v_bible_session uuid;
  v_gk_session uuid;
  r record;
begin
  perform set_config('trc.trusted_rpc', '1', true);

  select id into v_founder from public.profiles where username = 'mumcyimisi' limit 1;
  select id into v_mod from public.profiles where username = 'chiefmod_ade' limit 1;
  select id into v_gifter from public.profiles where username = 'gifter_bayo' limit 1;
  select id into v_partner from public.profiles where username = 'partner_apex' limit 1;
  select id into v_sub1 from public.profiles where username = 'sub_eniola' limit 1;
  select id into v_sub2 from public.profiles where username = 'sub_segun' limit 1;
  select id into v_sub3 from public.profiles where username = 'sub_amaka' limit 1;
  select id into v_sub4 from public.profiles where username = 'sub_kola' limit 1;

  -- Seed Host Stream Gift Events & Destiny Helper Gift Events (Weekly, Monthly & All-Time)
  if not exists (select 1 from public.tiktok_gift_events) then
    insert into public.tiktok_gift_events (
      sender_user_id, sender_tiktok_handle, sender_display_name, sender_followers, sender_likes,
      gift_scope, recipient_handle, people_blessed_count, gift_name, coins_spent, source, gifted_at
    ) values
      (v_gifter, '@bayo_oilandgas', 'Chief Bayo Adeleke', 18400, 210000, 'host_stream', '@mumcyimisiioluwa', 1, 'TikTok Universe', 44999, 'live_connector', now() - interval '2 days'),
      (v_gifter, '@bayo_oilandgas', 'Chief Bayo Adeleke', 18400, 210000, 'destiny_helper_rain', 'All 6 State Box Finalists', 6, 'Lion Rain Across Boxes', 29999, 'live_connector', now() - interval '3 days'),
      (v_partner, '@apexlogistics_ng', 'Apex Global Cargo', 12900, 95000, 'host_stream', '@mumcyimisiioluwa', 1, 'Falcon & Castle', 22500, 'live_connector', now() - interval '5 days'),
      (null, '@destiny_angel_london', 'Lady Titi (UK Destiny Helper)', 24600, 340000, 'destiny_helper_rain', 'Surprise Church Box Drop', 8, 'Interstellar Box Rain', 38500, 'live_connector', now() - interval '1 day'),
      (null, '@king_dapo_houston', 'Engr. Dapo (Texas)', 9200, 88000, 'box_contestant', '@eniolagold_ & @amakapearl', 4, 'Sports Car Gift Drop', 19800, 'live_connector', now() - interval '12 days'),
      (null, '@omo_oba_toronto', 'Prince Kunle Canada', 15100, 174000, 'host_stream', '@mumcyimisiioluwa', 1, 'Golden Dragon', 31000, 'live_connector', now() - interval '18 days'),
      (null, '@mama_ibeji_dublin', 'Iya Ibeji Dublin', 7800, 64000, 'destiny_helper_rain', 'Bible Quiz Finalists', 5, 'Money Gun Rain', 14500, 'live_connector', now() - interval '45 days');

    if v_gifter is not null then
      update public.profiles
      set is_destiny_helper = true,
          destiny_helper_coins = 29999,
          destiny_helper_blessings_count = 6,
          tiktok_followers = 18400,
          tiktok_likes = 210000,
          tiktok_synced_at = now()
      where id = v_gifter;
    end if;
  end if;

  -- Seed Initial Opted-In Audience Demographics for Analytics Preview
  if v_sub1 is not null then
    insert into public.member_audience_crm (user_id, gender, age_range, email, whatsapp_phone, opt_in_email, opt_in_whatsapp, reward_claimed)
    values (v_sub1, 'female', '25-34', 'eniola.member@example.com', '+2348094412201', true, true, true)
    on conflict (user_id) do nothing;
  end if;
  if v_sub2 is not null then
    insert into public.member_audience_crm (user_id, gender, age_range, email, whatsapp_phone, opt_in_email, opt_in_whatsapp, reward_claimed)
    values (v_sub2, 'male', '25-34', 'segun.vibez@example.com', '+2348031234567', true, true, true)
    on conflict (user_id) do nothing;
  end if;
  if v_sub3 is not null then
    insert into public.member_audience_crm (user_id, gender, age_range, email, whatsapp_phone, opt_in_email, opt_in_whatsapp, reward_claimed)
    values (v_sub3, 'female', '18-24', 'amaka.sings@example.com', '+2348135528890', true, true, true)
    on conflict (user_id) do nothing;
  end if;
  if v_sub4 is not null then
    insert into public.member_audience_crm (user_id, gender, age_range, email, whatsapp_phone, opt_in_email, opt_in_whatsapp, reward_claimed)
    values (v_sub4, 'male', '35-44', 'kola.trades@example.com', '+2348029981122', true, false, true)
    on conflict (user_id) do nothing;
  end if;

  -- Seed Bible Quiz & General Knowledge Quiz Sessions
  if not exists (select 1 from public.quiz_sessions) then
    insert into public.quiz_sessions (
      created_by, title, theme, status, current_question_index, question_open, reveal_answer, prize_note
    ) values (
      v_founder,
      'Mumcy Imisi LIVE Bible Quiz Arena',
      'bible_quiz',
      'live',
      0,
      true,
      false,
      '₦20,000 Cash + 200 TRC Points for Top Scorer!'
    ) returning id into v_bible_session;

    insert into public.quiz_questions (session_id, sort_order, prompt, options, correct_index, fun_fact, points)
    values
      (v_bible_session, 0, 'Who interpreted King Nebuchadnezzar''s troubled dream in Babylon?', '["Moses", "Daniel", "Joseph", "Elijah"]'::jsonb, 1, 'Daniel 2 — God revealed both the dream and its interpretation to Daniel!', 10),
      (v_bible_session, 1, 'How many loaves of bread and fishes fed the 5,000?', '["7 loaves & 3 fishes", "5 loaves & 2 fishes", "12 loaves & 5 fishes", "3 loaves & 7 fishes"]'::jsonb, 1, 'Matthew 14:17 — Five loaves and two fish with 12 baskets left over!', 10),
      (v_bible_session, 2, 'Which book comes right after the four Gospels in the New Testament?', '["Romans", "Acts of the Apostles", "Hebrews", "Revelation"]'::jsonb, 1, 'Acts chronicles the birth and spread of the early Church!', 10),
      (v_bible_session, 3, 'Who was the mother of Prophet Samuel who prayed earnestly at Shiloh?', '["Ruth", "Esther", "Hannah", " Deborah"]'::jsonb, 2, '1 Samuel 1 — Hannah''s prayer gave birth to Samuel!', 10),
      (v_bible_session, 4, 'What is the shortest verse in the English Bible?', '["Rejoice evermore", "Pray without ceasing", "Jesus wept", "God is love"]'::jsonb, 2, 'John 11:35 — "Jesus wept."', 10);

    insert into public.quiz_sessions (
      created_by, title, theme, status, current_question_index, question_open, reveal_answer, prize_note
    ) values (
      v_founder,
      'Fun General Knowledge & Naija Everyday Trivia',
      'general_knowledge',
      'live',
      0,
      true,
      false,
      'MTN / Airtel ₦5,000 Recharge Card + VIP Badge!'
    ) returning id into v_gk_session;

    insert into public.quiz_questions (session_id, sort_order, prompt, options, correct_index, fun_fact, points)
    values
      (v_gk_session, 0, 'Which Nigerian state carries the official slogan "Centre of Excellence"?', '["Abuja FCT", "Rivers State", "Lagos State", "Ogun State"]'::jsonb, 2, 'Lagos State is the Centre of Excellence!', 10),
      (v_gk_session, 1, 'Which continent has the largest number of countries in the world?', '["Asia", "Africa", "Europe", "South America"]'::jsonb, 1, 'Africa leads the world with 54 recognized countries!', 10),
      (v_gk_session, 2, 'Which Nigerian city is famously known as the "Ancient Brown Roof City"?', '["Kano", "Benin City", "Ibadan", "Abeokuta"]'::jsonb, 2, 'Ibadan in Oyo State is famous across West Africa for its historic skyline!', 10),
      (v_gk_session, 3, 'How many days are there in a Leap Year?', '["364", "365", "366", "368"]'::jsonb, 2, 'February gets an extra 29th day making 366 days!', 10),
      (v_gk_session, 4, 'Which popular West African dish sparks the biggest friendly rivalry between Nigeria and Ghana?', '["Pounded Yam", "Jollof Rice", "Suya", "Moi Moi"]'::jsonb, 1, 'The legendary West African Jollof Wars!', 10);

    insert into public.quiz_scores (session_id, user_id, participant_label, correct_count, total_points)
    values
      (v_bible_session, v_sub1, '@sub_eniola', 4, 40),
      (v_bible_session, v_sub3, '@sub_amaka', 3, 30),
      (v_gk_session, v_sub2, '@sub_segun', 4, 40);
  end if;

  -- Enrich existing State Box Game Contestants with Published Intrigue Q&A Profiles!
  for r in (
    select ba.id, ba.tiktok_handle, ba.representing_group
    from public.box_applications ba
    where ba.status in ('approved', 'finalist', 'winner')
      and ba.qa_responses = '[]'::jsonb
  ) loop
    update public.box_applications
    set full_name = initcap(replace(trim(both '@' from r.tiktok_handle), '_', ' ')),
        is_published = true,
        published_at = now(),
        qa_responses = jsonb_build_array(
          jsonb_build_object(
            'question', 'What do you love most about representing ' || coalesce(r.representing_group, 'your team') || '?',
            'answer', 'The unmatched hospitality, entrepreneurial energy, and rich heritage — wherever we show up, we bring pure joy and excellence!'
          ),
          jsonb_build_object(
            'question', 'What are the best hangout spots or must-visit places there?',
            'answer', 'Weekend cultural lounges, scenic hills & resorts, vibrant night food markets, and iconic historic landmarks everyone loves photographing.'
          ),
          jsonb_build_object(
            'question', 'What will first-time visitors enjoy most?',
            'answer', 'Authentic local delicacies straight off the fire, warm friendly people who treat guests like royalty, and unforgettable music!'
          ),
          jsonb_build_object(
            'question', 'Why should the TRC Clan vote for you on Mumcy Imisi LIVE?',
            'answer', 'Because I am bringing 100% energy, real stories, and full pride for ' || coalesce(r.representing_group, 'the Clan') || ' — tap Vote for me now!'
          )
        ),
        tiktok_caption = '🔥 Meet ' || r.tiktok_handle || ' representing ' || coalesce(r.representing_group, 'TRC') || ' in Mumcy Imisi''s Box Battle Arena! Swipe through their Q&A answers & go vote for your favorite candidate on TRC HQ! #TheRemnantClan #MumcyImisi #BoxBattle #TikTokNigeria'
    where id = r.id;
  end loop;
end $$;

notify pgrst, 'reload schema';
