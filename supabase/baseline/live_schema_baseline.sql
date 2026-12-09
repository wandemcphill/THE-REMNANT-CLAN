-- Live schema baseline for building a fresh database.
--
-- Purpose: 31 public tables and several functions are live in production but are not
-- created by any file in supabase/migrations (schema drift found in the 2026-12-09 audit).
-- Apply this file BEFORE the migrations to build an empty database:
--   1. scripts/db/replay-migrations.mjs applies this file, then every migration in order.
--   2. Baseline definitions are the live catalog after the migrations were applied, so
--      migrations re-applied on top are written to be idempotent (if not exists, or
--      create or replace). The replay proves the chain runs; it does not prove each
--      migration's DDL against an empty schema.
--
-- Contents: schema-only (DDL, functions, policies, grants). It contains no table data and
-- no secrets. Do not apply this file to production; production is already at this state.
--
-- Generated from the live catalog (scripts were run read-only). Regenerate rather than hand-edit.
-- Generated from the live catalog. Regenerate and compare; do not edit by hand.
create schema if not exists private;
create schema if not exists public;
do $$ begin if not exists (select 1 from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='public' and t.typname='clan_role') then create type public.clan_role as enum ('mumcy_imisi', 'chief_moderator', 'moderator', 'gifter', 'partner', 'affiliate', 'member'); end if; end $$;

create table if not exists private.counter_hourly_hits (
  kind text not null,
  target_id uuid not null,
  event text not null,
  bucket timestamp with time zone not null,
  hits integer default 0 not null
);
create table if not exists private.trailer_engagement_hourly (
  trailer_id uuid not null,
  event text not null,
  bucket timestamp with time zone not null,
  hits integer default 0 not null
);
create table if not exists private.trc_raffle_draw_secrets (
  draw_id uuid not null,
  seed_hex text not null,
  algorithm_version text not null,
  created_at timestamp with time zone default now() not null,
  revealed_at timestamp with time zone
);
create table if not exists public.ad_campaigns (
  id uuid default gen_random_uuid() not null,
  partner_id uuid,
  brand_name text not null,
  tier text default 'gold'::text not null,
  placement text default 'feed_card'::text not null,
  headline text not null,
  body text not null,
  media_url text,
  cta_label text default 'Explore Offer'::text not null,
  target_url text not null,
  social_platform text default 'tiktok'::text not null,
  impressions_count bigint default 0 not null,
  clicks_count bigint default 0 not null,
  is_active boolean default true not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.ad_inquiries (
  id uuid default gen_random_uuid() not null,
  submitted_by uuid,
  company_or_name text not null,
  contact_method text not null,
  desired_tier text default 'gold'::text not null,
  social_or_website text,
  campaign_goals text not null,
  status text default 'new'::text not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.affiliate_communities (
  id uuid default gen_random_uuid() not null,
  owner_id uuid,
  slug text not null,
  community_name text not null,
  host_name text not null,
  tiktok_handle text not null,
  tiktok_url text not null,
  avatar_url text,
  banner_url text,
  bio text not null,
  what_they_do text not null,
  community_member_count integer default 0 not null,
  weekly_schedule jsonb default '[]'::jsonb not null,
  upcoming_games jsonb default '[]'::jsonb not null,
  is_featured boolean default false not null,
  tiktok_clicks bigint default 0 not null,
  created_at timestamp with time zone default now() not null,
  subscribed_formats text[] default ARRAY['rep_box_battles'::text, 'follow_for_follow'::text, 'quiz_trivia'::text, 'pop_the_balloon'::text, 'hot_seat_debate'::text] not null,
  is_live_now boolean default false not null,
  live_title text,
  live_stream_url text,
  tiktok_followers bigint default 0 not null,
  tiktok_likes bigint default 0 not null,
  tiktok_synced_at timestamp with time zone,
  next_session_at timestamp with time zone,
  live_generation bigint default 0 not null
);
create table if not exists public.affiliate_community_members (
  id uuid default gen_random_uuid() not null,
  affiliate_id uuid not null,
  user_id uuid not null,
  joined_via text default 'self_subscribe'::text not null,
  member_note text,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.affiliate_moderators (
  id uuid default gen_random_uuid() not null,
  affiliate_id uuid not null,
  user_id uuid not null,
  title text default 'Community Moderator'::text not null,
  added_by uuid,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.albums (
  id uuid default gen_random_uuid() not null,
  author_id uuid not null,
  title text not null,
  description text,
  cover_url text,
  created_at timestamp with time zone default now() not null,
  affiliate_id uuid
);
create table if not exists public.birthday_wishes (
  id uuid default gen_random_uuid() not null,
  celebrant_id uuid not null,
  sender_id uuid not null,
  wish_message text not null,
  celebration_year smallint default (EXTRACT(year FROM CURRENT_DATE))::smallint not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.box_applications (
  id uuid default gen_random_uuid() not null,
  event_id uuid not null,
  user_id uuid not null,
  tiktok_handle text not null,
  representing_group text,
  pitch_note text,
  media_url text,
  status text default 'pending'::text not null,
  votes_count integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  full_name text,
  qa_responses jsonb default '[]'::jsonb not null,
  is_published boolean default false not null,
  published_at timestamp with time zone,
  tiktok_caption text,
  intro_mode text default 'photo_text'::text not null,
  intro_text text,
  intro_photo_url text,
  intro_video_url text,
  intro_video_duration_seconds numeric(10,2),
  intro_thumbnail_url text,
  support_target_coins numeric(24,4),
  support_trc_coins numeric(24,4) default 0 not null,
  support_tiktok_coins numeric(24,4) default 0 not null,
  beneficiary_profile_id uuid
);
create table if not exists public.box_categories (
  id uuid default gen_random_uuid() not null,
  slug text not null,
  name text not null,
  subtitle text not null,
  description text not null,
  icon_name text default 'swords'::text not null,
  group_label text default 'Representing'::text not null,
  preset_options jsonb default '[]'::jsonb not null,
  requires_media boolean default false not null,
  is_active boolean default true not null,
  sort_order smallint default 10 not null,
  created_at timestamp with time zone default now() not null,
  application_questions jsonb default '[]'::jsonb not null
);
create table if not exists public.box_entry_features (
  id uuid default gen_random_uuid() not null,
  event_id uuid not null,
  application_id uuid not null,
  host_page_type text not null,
  host_page_id uuid not null,
  featured_by_user_id uuid not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.box_events (
  id uuid default gen_random_uuid() not null,
  category_id uuid not null,
  created_by uuid,
  sponsor_partner_id uuid,
  sponsor_name text,
  title text not null,
  description text not null,
  rules text,
  banner_url text,
  starts_at timestamp with time zone not null,
  status text default 'open'::text not null,
  max_contestants integer default 16 not null,
  prize_pool text,
  tiktok_live_url text default 'https://www.tiktok.com/@mumcyimisi/live'::text,
  winner_name text,
  winner_tiktok text,
  created_at timestamp with time zone default now() not null,
  affiliate_id uuid,
  host_page_type text default 'main'::text,
  host_page_id uuid,
  support_target_coins numeric(24,4),
  winner_rule text default 'votes'::text not null,
  voting_closes_at timestamp with time zone,
  previous_event_id uuid
);
create table if not exists public.box_support_events (
  id uuid default gen_random_uuid() not null,
  event_id uuid not null,
  application_id uuid not null,
  source text not null,
  coin_units numeric(24,4) not null,
  external_event_id text,
  ledger_transaction_id uuid,
  actor_user_id uuid,
  metadata jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null,
  gift_id uuid
);
create table if not exists public.box_votes (
  id uuid default gen_random_uuid() not null,
  event_id uuid not null,
  application_id uuid not null,
  voter_id uuid not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.broadcasts (
  id uuid default gen_random_uuid() not null,
  author_id uuid,
  title text not null,
  body text not null,
  category text default 'general'::text not null,
  action_label text,
  action_url text,
  is_live_ticker boolean default false not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.cashout_settings (
  id text default 'trc'::text not null,
  is_desk_open boolean default true not null,
  rate_ngn_per_1000_coins numeric(12,2) default 15500.00 not null,
  rate_usd_per_1000_coins numeric(12,2) default 10.20 not null,
  rate_gbp_per_1000_coins numeric(12,2) default 8.10 not null,
  service_fee_percent numeric(5,2) default 3.00 not null,
  min_coins integer default 500 not null,
  max_coins integer default 1000000 not null,
  official_receiving_handle text default '@mumcyimisiioluwa'::text not null,
  transfer_instructions text default 'Send the exact TikTok Coins via LIVE gift or official TRC Coin Desk transfer to @mumcyimisiioluwa, then submit your bank details & screenshot below for fast cash payout.'::text not null,
  payout_sla_text text default '10 – 30 Minutes Instant Bank Payout'::text not null,
  updated_at timestamp with time zone default now() not null
);
create table if not exists public.clan_settings (
  id text default 'trc'::text not null,
  clan_name text default 'The Remnant Clan'::text not null,
  short_code text default 'TRC'::text not null,
  founder_name text default 'Mumcy Imisi'::text not null,
  founder_tiktok_handle text default '@mumcyimisi'::text not null,
  founder_tiktok_url text default 'https://www.tiktok.com/@mumcyimisi'::text not null,
  is_live_now boolean default true not null,
  live_title text default 'Mumcy Imisi LIVE — Community Box Games Arena'::text not null,
  live_stream_url text default 'https://www.tiktok.com/@mumcyimisi/live'::text not null,
  baseline_community_reach integer default 48500 not null,
  updated_at timestamp with time zone default now() not null,
  subscribed_formats text[] default ARRAY['rep_box_battles'::text, 'quiz_trivia'::text, 'follow_for_follow'::text, 'spin_and_giveaway'::text, 'talent_showcase'::text, 'prayer_welfare_circle'::text] not null
);
create table if not exists public.coaching_bookings (
  id uuid default gen_random_uuid() not null,
  reference_code text default ('TRC-CLN-'::text || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 6))) not null,
  user_id uuid not null,
  tiktok_handle text not null,
  follower_count integer default 0 not null,
  readiness_score smallint default 0 not null,
  service_type text not null,
  preferred_schedule text,
  whatsapp_or_contact text not null,
  current_challenge text not null,
  status text default 'pending'::text not null,
  scheduled_slot text,
  coach_feedback text,
  reviewed_by uuid,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table if not exists public.coin_cashout_requests (
  id uuid default gen_random_uuid() not null,
  reference_code text default ('TRC-CASH-'::text || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 6))) not null,
  user_id uuid not null,
  source_type text default 'tiktok_coins'::text not null,
  coins_amount integer not null,
  payout_currency text default 'NGN'::text not null,
  applied_rate_per_1000 numeric(12,2) not null,
  gross_amount numeric(14,2) not null,
  fee_amount numeric(14,2) not null,
  net_payout_amount numeric(14,2) not null,
  sender_tiktok_handle text not null,
  payout_bank_name text not null,
  payout_account_number text not null,
  payout_account_name text not null,
  proof_screenshot_url text,
  user_note text,
  status text default 'pending_transfer'::text not null,
  payout_receipt_ref text,
  admin_note text,
  reviewed_by uuid,
  paid_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table if not exists public.coin_listing_contacts (
  listing_id uuid not null,
  user_id uuid not null,
  whatsapp_contact text,
  tiktok_handle text not null,
  trade_instructions text
);
create table if not exists public.coin_listings (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  listing_type text not null,
  is_verified_vendor boolean default false not null,
  title text not null,
  coins_amount integer not null,
  price_amount numeric(12,2) not null,
  currency text default 'NGN'::text not null,
  rate_per_1000 numeric(12,2) not null,
  min_coins integer default 100 not null,
  max_coins integer default 100000 not null,
  delivery_speed text default 'Instant (2–5 mins)'::text not null,
  payment_methods text default 'Bank Transfer'::text not null,
  notes text,
  status text default 'active'::text not null,
  completed_trades integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  unlisted_reason text
);
create table if not exists public.coin_subscription_settings (
  id text default 'trc'::text not null,
  monthly_fee_ngn integer default 3000 not null,
  duration_days integer default 30 not null,
  settlement_bank_name text default 'OPay / Moniepoint (TRC Coin Desk)'::text not null,
  settlement_account_number text default '8012345678'::text not null,
  settlement_account_name text default 'The Remnant Clan Official'::text not null,
  payment_instructions text default 'Transfer ₦3,000 monthly Coin Trading Pass fee to the official account above, then upload your payment receipt image file below to activate 30 days of buying & selling.'::text not null,
  auto_activate_on_receipt boolean default false not null,
  updated_at timestamp with time zone default now() not null
);
create table if not exists public.coin_trade_pings (
  id uuid default gen_random_uuid() not null,
  listing_id uuid not null,
  trader_id uuid not null,
  initiator_id uuid not null,
  initiator_username text not null,
  coins_requested integer default 1000 not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.coin_trader_payments (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  amount_ngn integer default 3000 not null,
  receipt_file_url text not null,
  payment_reference text,
  status text default 'pending'::text not null,
  period_start timestamp with time zone,
  period_end timestamp with time zone,
  reviewed_by uuid,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.coin_trader_subscriptions (
  user_id uuid not null,
  status text default 'active'::text not null,
  monthly_fee_ngn integer default 3000 not null,
  started_at timestamp with time zone default now() not null,
  expires_at timestamp with time zone not null,
  last_receipt_url text,
  last_payment_ref text,
  renewals_count integer default 1 not null,
  updated_at timestamp with time zone default now() not null
);
create table if not exists public.dm_messages (
  id uuid default gen_random_uuid() not null,
  thread_id uuid not null,
  sender_id uuid not null,
  body text not null,
  is_read boolean default false not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.dm_threads (
  id uuid default gen_random_uuid() not null,
  founder_id uuid not null,
  counterpart_id uuid not null,
  subject text,
  last_message_preview text,
  last_message_at timestamp with time zone default now() not null,
  created_at timestamp with time zone default now() not null,
  affiliate_id uuid
);
create table if not exists public.follow_train_entries (
  id uuid default gen_random_uuid() not null,
  affiliate_id uuid,
  user_id uuid not null,
  tiktok_handle text not null,
  display_name text not null,
  current_followers integer default 0 not null,
  goal_label text default 'Road to 1K LIVE Unlock'::text not null,
  niche_tag text default 'Creator & Community'::text not null,
  follows_count integer default 0 not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.follow_train_pledges (
  id uuid default gen_random_uuid() not null,
  entry_id uuid not null,
  follower_user_id uuid not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.giveaway_entries (
  id uuid default gen_random_uuid() not null,
  giveaway_id uuid not null,
  user_id uuid not null,
  tickets_spent integer default 1 not null,
  is_winner boolean default false not null,
  claimed_at timestamp with time zone,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.giveaways (
  id uuid default gen_random_uuid() not null,
  created_by uuid,
  sponsor_partner_id uuid,
  sponsor_name text,
  title text not null,
  description text not null,
  giveaway_type text default 'lucky_draw'::text not null,
  audience_scope text default 'all'::text not null,
  prize_summary text not null,
  winner_count smallint default 1 not null,
  ticket_cost integer default 0 not null,
  entries_count integer default 0 not null,
  ends_at timestamp with time zone not null,
  status text default 'active'::text not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.help_requests (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  category text not null,
  title text not null,
  story text not null,
  location text,
  status text default 'pending'::text not null,
  is_public boolean default true not null,
  admin_note text,
  helped_at timestamp with time zone,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.live_alert_subscribers (
  id uuid default gen_random_uuid() not null,
  user_id uuid,
  device_key text not null,
  notify_2pm boolean default true not null,
  notify_8pm boolean default true not null,
  notify_giveaways boolean default true not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.live_alerts (
  id uuid default gen_random_uuid() not null,
  sent_by uuid,
  show_slot text default 'live_now'::text not null,
  headline text not null,
  body text not null,
  target_url text default 'https://www.tiktok.com/@mumcyimisiioluwa/live'::text not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.live_chat_messages (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  body text not null,
  is_pinned boolean default false not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.live_interactive_sessions (
  id uuid default gen_random_uuid() not null,
  affiliate_id uuid,
  created_by uuid,
  format_id text not null,
  title text not null,
  prompt_or_contestant text not null,
  option_a_label text default 'Keep Balloon 🎈'::text not null,
  option_b_label text default 'Pop It 💥'::text not null,
  votes_a integer default 0 not null,
  votes_b integer default 0 not null,
  streak_count integer default 0 not null,
  balloons_intact integer default 8 not null,
  status text default 'live'::text not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.live_interactive_votes (
  id uuid default gen_random_uuid() not null,
  session_id uuid not null,
  user_id uuid not null,
  choice text not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.member_audience_crm (
  user_id uuid not null,
  gender text,
  age_range text,
  email text,
  whatsapp_phone text,
  opt_in_email boolean default false not null,
  opt_in_whatsapp boolean default false not null,
  unsubscribe_token text default encode(gen_random_bytes(16), 'hex'::text) not null,
  reward_claimed boolean default false not null,
  dismissed_prompt boolean default false not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  phone_e164 text,
  phone_verified_at timestamp with time zone,
  email_verified_at timestamp with time zone
);
create table if not exists public.missions (
  id uuid default gen_random_uuid() not null,
  sponsor_partner_id uuid,
  title text not null,
  description text not null,
  mission_type text default 'daily'::text not null,
  action_label text default 'Complete Mission'::text not null,
  action_url text,
  points_reward integer default 25 not null,
  raffle_reward integer default 0 not null,
  is_active boolean default true not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.movie_trailer_likes (
  trailer_id uuid not null,
  user_id uuid not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.movie_trailers (
  id uuid default gen_random_uuid() not null,
  uploaded_by uuid,
  title text not null,
  genre text default 'Nollywood & Faith Drama'::text not null,
  synopsis text not null,
  starring_or_director text,
  release_badge text default 'Official Trailer'::text not null,
  video_file_url text not null,
  poster_file_url text,
  duration_seconds integer,
  full_movie_url text not null,
  cta_label text default 'Watch Full Movie on YouTube'::text not null,
  is_featured boolean default false not null,
  views_count integer default 0 not null,
  likes_count integer default 0 not null,
  youtube_clicks_count integer default 0 not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.password_reset_requests (
  id uuid default gen_random_uuid() not null,
  username text not null,
  status text default 'pending'::text not null,
  approval_code text,
  created_at timestamp with time zone default now() not null,
  approved_at timestamp with time zone,
  used_at timestamp with time zone
);
create table if not exists public.post_comments (
  id uuid default gen_random_uuid() not null,
  post_id uuid not null,
  author_id uuid not null,
  body text not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.post_likes (
  post_id uuid not null,
  user_id uuid not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.post_media (
  id uuid default gen_random_uuid() not null,
  post_id uuid not null,
  album_id uuid,
  media_url text not null,
  media_type text not null,
  thumbnail_url text,
  duration_seconds numeric,
  storage_provider text default 'supabase'::text not null,
  sort_order smallint default 0 not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.posts (
  id uuid default gen_random_uuid() not null,
  author_id uuid not null,
  album_id uuid,
  caption text default ''::text not null,
  post_type text default 'photo'::text not null,
  is_pinned boolean default false not null,
  sponsor_cta_label text,
  sponsor_cta_url text,
  likes_count integer default 0 not null,
  comments_count integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  affiliate_id uuid
);
create table if not exists public.profiles (
  id uuid not null,
  username text not null,
  display_name text not null,
  tiktok_handle text,
  role clan_role default 'member'::clan_role not null,
  is_subscriber boolean default false not null,
  is_verified boolean default false not null,
  avatar_url text,
  cover_url text,
  bio text,
  birth_day smallint,
  birth_month smallint,
  city text,
  country text default 'Nigeria'::text,
  social_links jsonb default '{}'::jsonb not null,
  business_name text,
  business_category text,
  business_description text,
  business_products jsonb default '[]'::jsonb not null,
  loyalty_points integer default 50 not null,
  raffle_tickets integer default 1 not null,
  daily_streak integer default 1 not null,
  last_checkin_date date,
  top_gifter_rank integer,
  gifter_coins_manual bigint default 0 not null,
  gifter_level integer default 1 not null,
  seal_serial_code text default ('TRC-'::text || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 8))) not null,
  badges jsonb default '["Clan Initiate"]'::jsonb not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  referred_by uuid,
  referrals_count integer default 0 not null,
  tiktok_followers bigint default 0 not null,
  tiktok_likes bigint default 0 not null,
  tiktok_following integer default 0 not null,
  tiktok_bio text,
  tiktok_synced_at timestamp with time zone,
  is_destiny_helper boolean default false not null,
  destiny_helper_coins bigint default 0 not null,
  destiny_helper_blessings_count integer default 0 not null,
  state_of_origin text,
  residence_state text
);
create table if not exists public.quiz_questions (
  id uuid default gen_random_uuid() not null,
  session_id uuid not null,
  sort_order smallint default 0 not null,
  prompt text not null,
  options jsonb default '[]'::jsonb not null,
  correct_index smallint not null,
  fun_fact text,
  points integer default 10 not null
);
create table if not exists public.quiz_responses (
  id uuid default gen_random_uuid() not null,
  question_id uuid not null,
  user_id uuid not null,
  selected_index smallint not null,
  is_correct boolean default false not null,
  points_awarded integer default 0 not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.quiz_scores (
  id uuid default gen_random_uuid() not null,
  session_id uuid not null,
  user_id uuid,
  participant_label text not null,
  correct_count integer default 0 not null,
  total_points integer default 0 not null,
  updated_at timestamp with time zone default now() not null
);
create table if not exists public.quiz_sessions (
  id uuid default gen_random_uuid() not null,
  created_by uuid,
  title text not null,
  theme text not null,
  status text default 'live'::text not null,
  current_question_index integer default 0 not null,
  question_open boolean default true not null,
  reveal_answer boolean default false not null,
  prize_note text,
  winner_username text,
  created_at timestamp with time zone default now() not null,
  affiliate_id uuid
);
create table if not exists public.recharge_pins (
  id uuid default gen_random_uuid() not null,
  giveaway_id uuid not null,
  network text not null,
  denomination text not null,
  secret_pin text not null,
  dial_code text default '*311*PIN#'::text not null,
  winner_user_id uuid,
  is_redeemed boolean default false not null,
  revealed_at timestamp with time zone,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.tiktok_gift_events (
  id uuid default gen_random_uuid() not null,
  sender_user_id uuid,
  sender_tiktok_handle text not null,
  sender_display_name text not null,
  sender_avatar_url text,
  sender_followers bigint default 0 not null,
  sender_likes bigint default 0 not null,
  gift_scope text not null,
  recipient_handle text default '@mumcyimisiioluwa'::text not null,
  people_blessed_count integer default 1 not null,
  gift_name text default 'TikTok Gift'::text not null,
  coins_spent integer not null,
  source text default 'live_connector'::text not null,
  external_event_id text,
  gifted_at timestamp with time zone default now() not null,
  affiliate_id uuid,
  box_allocation_status text,
  box_allocation_error text,
  box_support_event_id uuid
);
create table if not exists public.tiktok_tutorials (
  id uuid default gen_random_uuid() not null,
  author_id uuid not null,
  title text not null,
  category text not null,
  summary text not null,
  key_steps jsonb default '[]'::jsonb not null,
  video_url text not null,
  thumbnail_url text,
  duration_label text default '3:45'::text not null,
  views_count integer default 0 not null,
  is_featured boolean default false not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_affiliate_gifter_placements (
  id uuid default gen_random_uuid() not null,
  affiliate_id uuid not null,
  gifter_profile_id uuid not null,
  sort_order integer default 0 not null,
  social_links jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_campaign_review_events (
  id uuid default gen_random_uuid() not null,
  submission_id uuid not null,
  campaign_id uuid not null,
  actor_user_id uuid,
  event_type text not null,
  from_status text,
  to_status text,
  notes text,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_campaign_status_history (
  id uuid default gen_random_uuid() not null,
  campaign_id uuid not null,
  from_status text,
  to_status text not null,
  reason text,
  actor_user_id uuid,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_campaign_submissions (
  id uuid default gen_random_uuid() not null,
  campaign_id uuid not null,
  user_id uuid not null,
  receipt_id uuid,
  evidence_text text,
  evidence_url text,
  status text default 'pending'::text not null,
  review_notes text,
  reviewed_by uuid,
  reviewed_at timestamp with time zone,
  reward_granted boolean default false not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table if not exists public.trc_coin_accounts (
  id uuid default gen_random_uuid() not null,
  code text not null,
  owner_user_id uuid,
  account_kind text not null,
  asset_unit text default 'trc_coin'::text not null,
  allow_negative boolean default false not null,
  is_active boolean default true not null,
  metadata jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_coin_audit_events (
  id uuid default gen_random_uuid() not null,
  event_type text not null,
  actor_user_id uuid,
  subject_user_id uuid,
  entity_type text,
  entity_id text,
  detail jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_coin_balance_projections (
  account_id uuid not null,
  balance numeric(24,4) default 0 not null,
  updated_at timestamp with time zone default now() not null
);
create table if not exists public.trc_coin_buyback_orders (
  id uuid default gen_random_uuid() not null,
  trader_user_id uuid not null,
  coin_qty numeric(24,4) not null,
  rate_snapshot numeric(24,8) not null,
  fiat_amount numeric(24,2) not null,
  status text default 'reserved'::text not null,
  bank_payment_ref text,
  reservation_txn_id uuid,
  settlement_txn_id uuid,
  idempotency_key text not null,
  confirmed_by uuid,
  created_at timestamp with time zone default now() not null,
  settled_at timestamp with time zone
);
create table if not exists public.trc_coin_entries (
  id uuid default gen_random_uuid() not null,
  transaction_id uuid not null,
  account_id uuid not null,
  asset_unit text default 'trc_coin'::text not null,
  amount numeric(24,4) not null,
  reason text not null,
  source_tag text,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_coin_finance_settings (
  id text default 'trc'::text not null,
  wholesale_sell_rate_ngn numeric(24,8) default 0.80 not null,
  wholesale_buyback_rate_ngn numeric(24,8),
  payment_mode text default 'paused'::text not null,
  paystack_enabled boolean default false not null,
  korapay_enabled boolean default false not null,
  high_value_approval_threshold numeric(24,4),
  manual_bank_name text,
  manual_account_number text,
  manual_account_name text,
  manual_payment_instructions text,
  min_trader_buy_rate numeric(24,8),
  max_trader_buy_rate numeric(24,8),
  min_trader_sell_rate numeric(24,8),
  max_trader_sell_rate numeric(24,8),
  max_spread numeric(24,8),
  min_order_qty numeric(24,4) default 1,
  max_order_qty numeric(24,4),
  rate_change_cooldown_seconds integer default 300 not null,
  updated_at timestamp with time zone default now() not null,
  updated_by uuid
);
create table if not exists public.trc_coin_opening_inventory (
  id text default 'trc'::text not null,
  quantity numeric(24,4) not null,
  approved_by uuid not null,
  ledger_transaction_id uuid not null,
  approval_note text,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_coin_payment_events (
  id uuid default gen_random_uuid() not null,
  provider text not null,
  provider_event_id text,
  provider_reference text,
  payload jsonb default '{}'::jsonb not null,
  processing_status text default 'received'::text not null,
  purchase_order_id uuid,
  error_message text,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_coin_purchase_orders (
  id uuid default gen_random_uuid() not null,
  trader_user_id uuid not null,
  asset_unit text default 'trc_coin'::text not null,
  coin_qty numeric(24,4) not null,
  fiat_amount numeric(24,2) not null,
  wholesale_rate_snapshot numeric(24,8) not null,
  provider text not null,
  internal_reference text not null,
  provider_reference text,
  status text default 'created'::text not null,
  expires_at timestamp with time zone,
  evidence_path text,
  transfer_reference text,
  reservation_txn_id uuid,
  settlement_txn_id uuid,
  payment_mode_snapshot text default 'automatic'::text not null,
  metadata jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null,
  settled_at timestamp with time zone,
  idempotency_key text not null
);
create table if not exists public.trc_coin_transactions (
  id uuid default gen_random_uuid() not null,
  reference text not null,
  idempotency_key text not null,
  status text default 'pending'::text not null,
  reason text not null,
  source_tag text,
  actor_user_id uuid,
  counterparty_user_id uuid,
  external_reference text,
  metadata jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null,
  committed_at timestamp with time zone
);
create table if not exists public.trc_coin_treasury_pending_approvals (
  id uuid default gen_random_uuid() not null,
  requested_by uuid not null,
  to_user_id uuid not null,
  amount numeric(24,4) not null,
  reason text not null,
  as_trader boolean default false not null,
  idempotency_key text not null,
  status text default 'pending'::text not null,
  decided_by uuid,
  decision_note text,
  transfer_txn_id uuid,
  created_at timestamp with time zone default now() not null,
  decided_at timestamp with time zone,
  permission_id uuid,
  approval_threshold_snapshot numeric(24,4),
  max_transaction_snapshot numeric(24,4),
  daily_limit_snapshot numeric(24,4)
);
create table if not exists public.trc_coin_treasury_permissions (
  id uuid default gen_random_uuid() not null,
  grantee_user_id uuid not null,
  can_transfer boolean default false not null,
  can_view_treasury boolean default false not null,
  can_view_history boolean default false not null,
  max_transaction_amount numeric(24,4),
  daily_transfer_limit numeric(24,4),
  approval_threshold numeric(24,4),
  expires_at timestamp with time zone,
  active boolean default true not null,
  revoked_at timestamp with time zone,
  granted_by uuid not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_comm_consent_events (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  category text not null,
  channel text not null,
  opted_in boolean not null,
  consent_version text,
  source text,
  created_at timestamp with time zone default now() not null,
  consent_text text
);
create table if not exists public.trc_comm_messages (
  id uuid default gen_random_uuid() not null,
  recipient_user_id uuid not null,
  event_type text not null,
  category text not null,
  channel text not null,
  template_key text not null,
  template_variables jsonb default '{}'::jsonb not null,
  destination text,
  link_url text,
  scheduled_at timestamp with time zone default now() not null,
  status text default 'pending'::text not null,
  idempotency_key text not null,
  consent_version text,
  provider_message_id text,
  provider_status text,
  attempt_count integer default 0 not null,
  last_error text,
  cost_minor integer,
  permanent_failure boolean default false not null,
  next_attempt_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  queued_at timestamp with time zone,
  sent_at timestamp with time zone,
  delivered_at timestamp with time zone,
  read_at timestamp with time zone,
  failed_at timestamp with time zone,
  is_test boolean default false not null,
  locked_until timestamp with time zone,
  locked_by text,
  provider_accepted_at timestamp with time zone,
  context_id uuid,
  reserved_on date
);
create table if not exists public.trc_comm_phone_challenges (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  phone_e164 text not null,
  code_hash text not null,
  expires_at timestamp with time zone not null,
  consumed_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  attempt_count integer default 0 not null,
  invalidated_at timestamp with time zone
);
create table if not exists public.trc_comm_phone_otp_requests (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  phone_e164 text not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_comm_preferences (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  category text not null,
  channel text not null,
  opted_in boolean default false not null,
  consent_version text,
  consent_text text,
  source text,
  opted_in_at timestamp with time zone,
  opted_out_at timestamp with time zone,
  updated_at timestamp with time zone default now() not null
);
create table if not exists public.trc_comm_rate_card (
  channel text not null,
  category text not null,
  cost_minor integer not null
);
create table if not exists public.trc_comm_settings (
  id text default 'trc'::text not null,
  quiet_start time without time zone default '22:00:00'::time without time zone not null,
  quiet_end time without time zone default '07:00:00'::time without time zone not null,
  daily_budget_minor integer default 0 not null,
  max_per_user_per_day integer default 3 not null,
  test_mode boolean default true not null,
  quiet_timezone text default 'Africa/Lagos'::text not null,
  test_allowlist uuid[] default '{}'::uuid[] not null,
  worker_url text,
  reminder_lead interval default '01:00:00'::interval not null,
  allowed_link_hosts text[] default ARRAY['theremnantclan.com'::text, 'www.theremnantclan.com'::text] not null
);
create table if not exists public.trc_comm_spend_daily (
  spend_day date not null,
  spent_minor integer default 0 not null,
  updated_at timestamp with time zone default now() not null
);
create table if not exists public.trc_comm_user_daily (
  user_id uuid not null,
  spend_day date not null,
  sent_count integer default 0 not null
);
create table if not exists public.trc_company_treasury_events (
  id uuid default gen_random_uuid() not null,
  sponsor_id uuid not null,
  event_type text not null,
  amount numeric(24,4) not null,
  actor_user_id uuid,
  ledger_transaction_id uuid,
  reference text not null,
  idempotency_key text not null,
  metadata jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_daily_promotional_claims (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  claim_day date not null,
  amount numeric(24,4) default 5 not null,
  ledger_transaction_id uuid,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_finance_job_runs (
  id uuid default gen_random_uuid() not null,
  job_name text not null,
  started_at timestamp with time zone default now() not null,
  finished_at timestamp with time zone,
  ok boolean,
  detail jsonb default '{}'::jsonb not null,
  error_text text
);
create table if not exists public.trc_finance_test_accounts (
  user_id uuid not null,
  label text not null,
  created_at timestamp with time zone default now() not null,
  created_by uuid
);
create table if not exists public.trc_gift_programmes (
  id uuid default gen_random_uuid() not null,
  code text not null,
  title text not null,
  host_share_authorised boolean default false not null,
  platform_bps integer default 3000 not null,
  host_bps integer default 0 not null,
  beneficiary_bps integer default 7000 not null,
  host_page_type text,
  host_page_id uuid,
  box_event_id uuid,
  is_active boolean default true not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_gifts (
  id uuid default gen_random_uuid() not null,
  reference text not null,
  idempotency_key text not null,
  sender_user_id uuid not null,
  beneficiary_profile_id uuid not null,
  posted_by_user_id uuid,
  host_user_id uuid,
  programme_id uuid,
  content_type text,
  content_id uuid,
  box_event_id uuid,
  box_application_id uuid,
  host_page_type text,
  host_page_id uuid,
  gross_amount numeric(24,4) not null,
  platform_fee_amount numeric(24,4) not null,
  host_amount numeric(24,4) default 0 not null,
  beneficiary_amount numeric(24,4) not null,
  platform_bps integer not null,
  host_bps integer default 0 not null,
  beneficiary_bps integer not null,
  public_anonymous boolean default false not null,
  ledger_transaction_id uuid,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_media_upload_intents (
  id uuid default gen_random_uuid() not null,
  uploader_user_id uuid not null,
  purpose text not null,
  expected_resource_type text not null,
  asset_public_id text not null,
  provider text default 'cloudinary'::text not null,
  expires_at timestamp with time zone not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_media_verifications (
  id uuid default gen_random_uuid() not null,
  intent_id uuid not null,
  uploader_user_id uuid not null,
  purpose text not null,
  asset_public_id text not null,
  asset_url text,
  resource_type text not null,
  duration_seconds numeric(12,3) not null,
  byte_size bigint default 0 not null,
  verified_at timestamp with time zone default now() not null,
  expires_at timestamp with time zone not null,
  consumed_at timestamp with time zone,
  consumed_by_application_id uuid
);
create table if not exists public.trc_notifications (
  id uuid default gen_random_uuid() not null,
  recipient_user_id uuid not null,
  actor_user_id uuid,
  kind text not null,
  title text not null,
  body text,
  context_type text,
  context_id uuid,
  payload jsonb default '{}'::jsonb not null,
  idempotency_key text not null,
  read_at timestamp with time zone,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_p2p_disputes (
  id uuid default gen_random_uuid() not null,
  order_id uuid not null,
  opened_by uuid not null,
  reason text not null,
  evidence_json jsonb default '{}'::jsonb not null,
  status text default 'open'::text not null,
  resolution text,
  resolver_id uuid,
  resolution_txn_id uuid,
  created_at timestamp with time zone default now() not null,
  resolved_at timestamp with time zone
);
create table if not exists public.trc_p2p_orders (
  id uuid default gen_random_uuid() not null,
  offer_id uuid not null,
  direction text not null,
  trader_user_id uuid not null,
  customer_user_id uuid not null,
  asset_unit text default 'trc_coin'::text not null,
  coin_qty numeric(24,4) not null,
  quoted_rate_ngn numeric(24,8) not null,
  fiat_total numeric(24,2) not null,
  fiat_currency text default 'NGN'::text not null,
  payment_method text,
  status text default 'created'::text not null,
  escrow_owner_user_id uuid not null,
  escrow_account_code text not null,
  payment_window_expires_at timestamp with time zone,
  proof_json jsonb default '{}'::jsonb not null,
  terms_snapshot jsonb default '{}'::jsonb not null,
  lock_txn_id uuid,
  release_txn_id uuid,
  idempotency_key text not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  capacity_restored boolean default false not null
);
create table if not exists public.trc_p2p_ratings (
  id uuid default gen_random_uuid() not null,
  order_id uuid not null,
  rater_user_id uuid not null,
  ratee_user_id uuid not null,
  score integer not null,
  comment text,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_page_follows (
  id uuid default gen_random_uuid() not null,
  follower_user_id uuid not null,
  target_type text not null,
  target_id uuid not null,
  is_mandatory boolean default false not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_promotional_campaign_receipts (
  id uuid default gen_random_uuid() not null,
  campaign_id uuid not null,
  user_id uuid not null,
  action_kind text default 'click'::text not null,
  external_ref text,
  rewarded boolean default false not null,
  reward_amount numeric(24,4),
  ledger_transaction_id uuid,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_promotional_campaigns (
  id uuid default gen_random_uuid() not null,
  code text not null,
  title text not null,
  description text,
  campaign_type text not null,
  reward_amount numeric(24,4) not null,
  budget_total numeric(24,4) not null,
  budget_reserved numeric(24,4) default 0 not null,
  max_recipients integer not null,
  recipients_funded integer default 0 not null,
  status text default 'active'::text not null,
  closed_by uuid,
  closed_at timestamp with time zone,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  instructions text,
  target_url text,
  starts_at timestamp with time zone,
  ends_at timestamp with time zone,
  evidence_requirements text,
  verification_method text default 'manual_evidence'::text not null,
  reward_wallet_class text default 'promotional'::text not null
);
create table if not exists public.trc_push_subscriptions (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  disabled_at timestamp with time zone,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_raffle_draw_instances (
  id uuid default gen_random_uuid() not null,
  template_weekday integer not null,
  draw_id uuid not null,
  local_draw_date date not null
);
create table if not exists public.trc_raffle_draws (
  id uuid default gen_random_uuid() not null,
  weekday integer not null,
  ticket_price numeric(24,4) not null,
  winner_count integer not null,
  draw_time_local time without time zone not null,
  timezone text default 'Africa/Lagos'::text not null,
  distribution text default 'equal'::text not null,
  status text default 'scheduled'::text not null,
  config_frozen boolean default false not null,
  sales_close_at timestamp with time zone,
  draw_at timestamp with time zone,
  seed_commit text,
  seed_reveal text,
  gross_pool numeric(24,4) default 0 not null,
  fee_amount numeric(24,4) default 0 not null,
  prize_pool numeric(24,4) default 0 not null,
  created_at timestamp with time zone default now() not null,
  snapshot_hash text,
  selection_algorithm_version text,
  ranked_splits jsonb,
  platform_fee_bps integer default 1000,
  fee_frozen_at timestamp with time zone,
  sponsorship_pool numeric(24,4) default 0 not null,
  ledger_allocated_gross numeric(24,4) default 0 not null,
  fee_posted_amount numeric(24,4) default 0 not null
);
create table if not exists public.trc_raffle_purchases (
  id uuid default gen_random_uuid() not null,
  draw_id uuid not null,
  user_id uuid not null,
  idempotency_key text not null,
  ticket_count integer not null,
  ticket_price numeric(24,4) not null,
  total_amount numeric(24,4) not null,
  fee_amount numeric(24,4) not null,
  prize_amount numeric(24,4) not null,
  entry_txn_id uuid,
  alloc_txn_id uuid,
  created_at timestamp with time zone default now() not null,
  ordinary_amount numeric(24,4),
  promotional_amount numeric(24,4)
);
create table if not exists public.trc_raffle_results (
  id uuid default gen_random_uuid() not null,
  draw_id uuid not null,
  rank integer not null,
  ticket_id uuid not null,
  winner_user_id uuid not null,
  payout_amount numeric(24,4) not null,
  payout_txn_id uuid,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_raffle_sponsor_permissions (
  id uuid default gen_random_uuid() not null,
  actor_user_id uuid not null,
  permission text not null,
  raffle_draw_id uuid,
  scope text default 'global'::text not null,
  granted_by uuid,
  revoked_at timestamp with time zone,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_raffle_sponsorships (
  id uuid default gen_random_uuid() not null,
  raffle_draw_id uuid not null,
  sponsor_id uuid,
  sponsor_profile_id uuid,
  funded_by_user_id uuid not null,
  submitted_by_user_id uuid not null,
  permission_used text not null,
  amount numeric(24,4) not null,
  public_anonymous boolean default false not null,
  is_lead boolean default false not null,
  reference text not null,
  idempotency_key text not null,
  ledger_transaction_id uuid,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_raffle_templates (
  weekday integer not null,
  ticket_price numeric(24,4) not null,
  winner_count integer not null,
  draw_time_local time without time zone default '20:00:00'::time without time zone not null,
  timezone text default 'Africa/Lagos'::text not null,
  distribution text default 'equal'::text not null,
  ranked_splits jsonb,
  active boolean default true not null,
  updated_at timestamp with time zone default now() not null
);
create table if not exists public.trc_raffle_ticket_snapshots (
  id uuid default gen_random_uuid() not null,
  draw_id uuid not null,
  ticket_id uuid not null,
  user_id uuid not null,
  ordinal integer not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_raffle_tickets (
  id uuid default gen_random_uuid() not null,
  draw_id uuid not null,
  user_id uuid not null,
  ticket_number integer not null,
  purchase_txn_id uuid,
  consent_accepted_at timestamp with time zone not null,
  age_attested_18 boolean not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_share_events (
  id uuid default gen_random_uuid() not null,
  actor_user_id uuid,
  content_type text not null,
  content_id uuid not null,
  page_context text,
  page_id uuid,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_sponsor_operators (
  id uuid default gen_random_uuid() not null,
  sponsor_id uuid not null,
  user_id uuid not null,
  role text default 'operator'::text not null,
  created_at timestamp with time zone default now() not null,
  can_manage_profile boolean default true not null,
  can_spend_treasury boolean default false not null
);
create table if not exists public.trc_sponsors (
  id uuid default gen_random_uuid() not null,
  company_name text not null,
  slug text not null,
  logo_url text,
  description text,
  website text,
  social_links jsonb default '{}'::jsonb not null,
  products jsonb default '[]'::jsonb not null,
  business_details jsonb default '{}'::jsonb not null,
  is_active boolean default true not null,
  created_by uuid,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_trader_documents (
  id uuid default gen_random_uuid() not null,
  trader_profile_id uuid not null,
  doc_type text not null,
  storage_path text not null,
  mime_type text,
  uploaded_at timestamp with time zone default now() not null
);
create table if not exists public.trc_trader_offer_rate_audit (
  id uuid default gen_random_uuid() not null,
  offer_id uuid not null,
  old_rate numeric(24,8),
  new_rate numeric(24,8) not null,
  actor_user_id uuid,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.trc_trader_offers (
  id uuid default gen_random_uuid() not null,
  trader_profile_id uuid not null,
  trader_user_id uuid not null,
  side text not null,
  asset_unit text default 'trc_coin'::text not null,
  tiktok_inventory_status text,
  rate_ngn numeric(24,8) not null,
  available_qty numeric(24,4),
  buy_capacity numeric(24,4),
  min_qty numeric(24,4) default 1 not null,
  max_qty numeric(24,4),
  payment_methods jsonb default '[]'::jsonb not null,
  payment_window_minutes integer default 45 not null,
  terms_text text,
  fiat_currency text default 'NGN'::text not null,
  crypto_networks jsonb default '[]'::jsonb not null,
  status text default 'draft'::text not null,
  completed_orders integer default 0 not null,
  completion_percent numeric(5,2) default 100 not null,
  avg_completion_minutes numeric(10,2),
  rating_avg numeric(3,2),
  last_rate_change_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  admin_closed boolean default false not null
);
create table if not exists public.trc_trader_profiles (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  legal_name text not null,
  username text not null,
  nationality text not null,
  country_of_operation text not null,
  address text,
  contact_json jsonb default '{}'::jsonb not null,
  trading_experience text,
  payment_methods jsonb default '[]'::jsonb not null,
  settlement_json jsonb default '{}'::jsonb not null,
  status text default 'draft'::text not null,
  rejection_reason text,
  reviewed_by uuid,
  reviewed_at timestamp with time zone,
  verified_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
create table if not exists public.trc_trader_review_events (
  id uuid default gen_random_uuid() not null,
  trader_profile_id uuid not null,
  reviewer_id uuid,
  from_status text,
  to_status text not null,
  reason text,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.user_missions (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  mission_id uuid not null,
  completed_date date default CURRENT_DATE not null,
  proof_note text,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.verification_requests (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  request_type text not null,
  tiktok_handle text not null,
  community_member_count integer,
  note text,
  status text default 'pending'::text not null,
  reviewed_by uuid,
  created_at timestamp with time zone default now() not null,
  community_name text,
  subscribed_formats text[] default ARRAY['rep_box_battles'::text, 'follow_for_follow'::text] not null
);

-- Functions that no migration defines
CREATE OR REPLACE FUNCTION private.auto_confirm_trc_auth_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.email like '%@members.theremnantclan.local' then
    new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  end if;
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION private.can_dm_founder()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    (select p.role in ('mumcy_imisi', 'chief_moderator', 'moderator', 'gifter', 'partner', 'affiliate') from public.profiles p where p.id = (select auth.uid())),
    false
  );
$function$
;
CREATE OR REPLACE FUNCTION private.can_post()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    (select p.role in ('mumcy_imisi', 'chief_moderator', 'moderator', 'gifter', 'partner') from public.profiles p where p.id = (select auth.uid())),
    false
  );
$function$
;
CREATE OR REPLACE FUNCTION private.guard_cashout_request_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  new.updated_at := now();
  if (select auth.uid()) is null or (select private.is_admin()) then
    if new.status = 'paid' and old.status <> 'paid' then
      new.paid_at := coalesce(new.paid_at, now());
      update public.profiles set loyalty_points = loyalty_points + 30 where id = new.user_id;
    end if;
    return new;
  end if;

  -- Regular owner can only attach proof_screenshot_url, update user_note, or cancel while pending_transfer
  new.coins_amount := old.coins_amount;
  new.payout_currency := old.payout_currency;
  new.applied_rate_per_1000 := old.applied_rate_per_1000;
  new.gross_amount := old.gross_amount;
  new.fee_amount := old.fee_amount;
  new.net_payout_amount := old.net_payout_amount;
  new.payout_receipt_ref := old.payout_receipt_ref;
  new.admin_note := old.admin_note;
  new.reviewed_by := old.reviewed_by;
  new.paid_at := old.paid_at;

  if new.status <> old.status then
    if old.status = 'pending_transfer' and new.status = 'cancelled' then
      return new;
    else
      new.status := old.status;
    end if;
  end if;

  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION private.guard_coin_listing_vendor_flag()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if (select auth.uid()) is null or (select private.is_admin()) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.is_verified_vendor := false;
    new.completed_trades := 0;
  elsif tg_op = 'UPDATE' then
    new.is_verified_vendor := old.is_verified_vendor;
    new.completed_trades := old.completed_trades;
  end if;
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION private.handle_new_auth_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_username text;
  v_display text;
  v_tiktok text;
  v_city text;
  v_country text;
  v_bio text;
  v_bday smallint;
  v_bmonth smallint;
begin
  v_username := coalesce(
    nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'username', ''), '[^a-zA-Z0-9_.-]', '', 'g'), ''),
    'clan_' || substr(replace(new.id::text, '-', ''), 1, 8)
  );
  v_display := coalesce(nullif(trim(coalesce(new.raw_user_meta_data->>'display_name', '')), ''), v_username);
  v_tiktok := nullif(trim(coalesce(new.raw_user_meta_data->>'tiktok_handle', '')), '');
  v_city := nullif(trim(coalesce(new.raw_user_meta_data->>'city', '')), '');
  v_country := coalesce(nullif(trim(coalesce(new.raw_user_meta_data->>'country', '')), ''), 'Nigeria');
  v_bio := nullif(trim(coalesce(new.raw_user_meta_data->>'bio', '')), '');

  begin
    v_bday := nullif(new.raw_user_meta_data->>'birth_day', '')::smallint;
  exception when others then
    v_bday := null;
  end;

  begin
    v_bmonth := nullif(new.raw_user_meta_data->>'birth_month', '')::smallint;
  exception when others then
    v_bmonth := null;
  end;

  insert into public.profiles (
    id, username, display_name, tiktok_handle, city, country, bio, birth_day, birth_month, role
  ) values (
    new.id, v_username, v_display, coalesce(v_tiktok, '@' || v_username), v_city, v_country, v_bio, v_bday, v_bmonth, 'member'
  )
  on conflict (id) do nothing;

  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION private.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    (select p.role in ('mumcy_imisi', 'chief_moderator') from public.profiles p where p.id = (select auth.uid())),
    false
  );
$function$
;
CREATE OR REPLACE FUNCTION private.is_staff()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    (select p.role in ('mumcy_imisi', 'chief_moderator', 'moderator') from public.profiles p where p.id = (select auth.uid())),
    false
  );
$function$
;
CREATE OR REPLACE FUNCTION private.my_is_subscriber()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    (select p.is_subscriber from public.profiles p where p.id = (select auth.uid())),
    false
  );
$function$
;
CREATE OR REPLACE FUNCTION private.my_role()
 RETURNS clan_role
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid());
$function$
;
CREATE OR REPLACE FUNCTION private.price_cashout_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  s public.cashout_settings;
  v_rate numeric(12,2);
begin
  select * into s from public.cashout_settings where id = 'trc';
  if s.id is null or not s.is_desk_open then
    raise exception 'The Coin Cash Desk is currently closed';
  end if;
  if new.coins_amount < s.min_coins or new.coins_amount > s.max_coins then
    raise exception 'Coins amount must be between % and %', s.min_coins, s.max_coins;
  end if;

  v_rate := case new.payout_currency
    when 'USD' then s.rate_usd_per_1000_coins
    when 'GBP' then s.rate_gbp_per_1000_coins
    else s.rate_ngn_per_1000_coins end;

  new.applied_rate_per_1000 := v_rate;
  new.gross_amount := round((new.coins_amount::numeric / 1000) * v_rate, 2);
  new.fee_amount := round(new.gross_amount * s.service_fee_percent / 100, 2);
  new.net_payout_amount := new.gross_amount - new.fee_amount;
  new.status := 'pending_transfer';
  new.payout_receipt_ref := null;
  new.admin_note := null;
  new.reviewed_by := null;
  new.paid_at := null;
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION private.reward_birthday_wish()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.sender_id <> new.celebrant_id then
    update public.profiles
    set loyalty_points = loyalty_points + 5
    where id = new.sender_id;
  end if;
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION private.sync_box_votes_count()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' then
    update public.box_applications set votes_count = votes_count + 1 where id = new.application_id;
    update public.profiles set loyalty_points = loyalty_points + 15 where id = new.voter_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.box_applications set votes_count = greatest(0, votes_count - 1) where id = old.application_id;
    return old;
  end if;
  return null;
end;
$function$
;
CREATE OR REPLACE FUNCTION private.sync_dm_thread_preview()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update public.dm_threads
  set last_message_preview = left(new.body, 120),
      last_message_at = new.created_at
  where id = new.thread_id;
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION private.sync_post_comments_count()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' then
    update public.posts set comments_count = comments_count + 1 where id = new.post_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.posts set comments_count = greatest(0, comments_count - 1) where id = old.post_id;
    return old;
  end if;
  return null;
end;
$function$
;
CREATE OR REPLACE FUNCTION private.sync_post_likes_count()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' then
    update public.posts set likes_count = likes_count + 1 where id = new.post_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.posts set likes_count = greatest(0, likes_count - 1) where id = old.post_id;
    return old;
  end if;
  return null;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.approve_verification_request(p_request_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_req record;
begin
  if not (select private.is_admin()) then
    raise exception 'Only Mumcy Imisi or Chief Moderators can approve verification requests';
  end if;

  select * into v_req from public.verification_requests where id = p_request_id;
  if v_req.id is null then
    raise exception 'Request not found';
  end if;

  update public.verification_requests
  set status = 'approved',
      reviewed_by = (select auth.uid())
  where id = p_request_id;

  if v_req.request_type = 'subscriber' then
    update public.profiles
    set is_subscriber = true,
        tiktok_handle = coalesce(nullif(v_req.tiktok_handle, ''), tiktok_handle),
        loyalty_points = loyalty_points + 50
    where id = v_req.user_id;
  elsif v_req.request_type in ('affiliate', 'gifter', 'partner') then
    update public.profiles
    set role = v_req.request_type::public.clan_role,
        is_verified = true,
        tiktok_handle = coalesce(nullif(v_req.tiktok_handle, ''), tiktok_handle),
        loyalty_points = loyalty_points + 100
    where id = v_req.user_id;

    if v_req.request_type = 'affiliate' then
      insert into public.affiliate_communities (
        owner_id, slug, community_name, host_name, tiktok_handle, tiktok_url,
        bio, what_they_do, community_member_count
      ) values (
        v_req.user_id,
        lower(regexp_replace(v_req.tiktok_handle, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substr(v_req.id::text, 1, 4),
        v_req.tiktok_handle || ' Community',
        v_req.tiktok_handle,
        case when v_req.tiktok_handle like '@%' then v_req.tiktok_handle else '@' || v_req.tiktok_handle end,
        'https://www.tiktok.com/' || (case when v_req.tiktok_handle like '@%' then v_req.tiktok_handle else '@' || v_req.tiktok_handle end),
        coalesce(v_req.note, 'Official TRC Affiliate Community Host on TikTok.'),
        coalesce(v_req.note, 'Hosts TikTok Box Games & Community Events.'),
        coalesce(v_req.community_member_count, 1000)
      ) on conflict (slug) do nothing;
    end if;
  end if;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.complete_clan_mission(p_mission_id uuid, p_proof text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_pts integer;
  v_tickets integer;
  v_new_pts integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select points_reward, raffle_reward into v_pts, v_tickets
  from public.missions
  where id = p_mission_id and is_active = true;

  if v_pts is null then
    raise exception 'Mission not found or inactive';
  end if;

  insert into public.user_missions (user_id, mission_id, completed_date, proof_note)
  values (v_uid, p_mission_id, current_date, p_proof);

  update public.profiles
  set loyalty_points = loyalty_points + v_pts,
      raffle_tickets = raffle_tickets + coalesce(v_tickets, 0)
  where id = v_uid
  returning loyalty_points into v_new_pts;

  return jsonb_build_object('points_awarded', v_pts, 'raffle_awarded', v_tickets, 'loyalty_points', v_new_pts);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$
;

-- Out-of-band keys and indexes
alter table private.counter_hourly_hits add constraint counter_hourly_hits_event_check CHECK ((event = ANY (ARRAY['impression'::text, 'click'::text])));
alter table private.counter_hourly_hits add constraint counter_hourly_hits_hits_check CHECK ((hits >= 0));
alter table private.counter_hourly_hits add constraint counter_hourly_hits_kind_check CHECK ((kind = ANY (ARRAY['ad_campaign'::text, 'affiliate'::text])));
alter table private.counter_hourly_hits add constraint counter_hourly_hits_pkey PRIMARY KEY (kind, target_id, event, bucket);
alter table private.trailer_engagement_hourly add constraint trailer_engagement_hourly_event_check CHECK ((event = ANY (ARRAY['view'::text, 'youtube_click'::text])));
alter table private.trailer_engagement_hourly add constraint trailer_engagement_hourly_hits_check CHECK ((hits >= 0));
alter table private.trailer_engagement_hourly add constraint trailer_engagement_hourly_pkey PRIMARY KEY (trailer_id, event, bucket);
alter table private.trc_raffle_draw_secrets add constraint trc_raffle_draw_secrets_pkey PRIMARY KEY (draw_id);
alter table public.ad_campaigns add constraint ad_campaigns_placement_check CHECK ((placement = ANY (ARRAY['top_banner'::text, 'feed_card'::text, 'arena_sponsor'::text, 'giveaway_sponsor'::text, 'homepage_hero'::text])));
alter table public.ad_campaigns add constraint ad_campaigns_social_platform_check CHECK ((social_platform = ANY (ARRAY['tiktok'::text, 'instagram'::text, 'whatsapp'::text, 'website'::text])));
alter table public.ad_campaigns add constraint ad_campaigns_tier_check CHECK ((tier = ANY (ARRAY['bronze'::text, 'silver'::text, 'gold'::text, 'platinum'::text])));
alter table public.ad_campaigns add constraint ad_campaigns_pkey PRIMARY KEY (id);
alter table public.ad_inquiries add constraint ad_inquiries_status_check CHECK ((status = ANY (ARRAY['new'::text, 'reviewing'::text, 'approved'::text, 'archived'::text])));
alter table public.ad_inquiries add constraint ad_inquiries_pkey PRIMARY KEY (id);
alter table public.affiliate_communities add constraint affiliate_communities_community_member_count_check CHECK ((community_member_count >= 0));
alter table public.affiliate_communities add constraint affiliate_communities_pkey PRIMARY KEY (id);
alter table public.affiliate_communities add constraint affiliate_communities_slug_key UNIQUE (slug);
alter table public.affiliate_community_members add constraint affiliate_community_members_joined_via_check CHECK ((joined_via = ANY (ARRAY['self_subscribe'::text, 'affiliate_invite'::text, 'share_link'::text])));
alter table public.affiliate_community_members add constraint affiliate_community_members_pkey PRIMARY KEY (id);
alter table public.affiliate_community_members add constraint affiliate_community_members_affiliate_id_user_id_key UNIQUE (affiliate_id, user_id);
alter table public.affiliate_moderators add constraint affiliate_moderators_pkey PRIMARY KEY (id);
alter table public.affiliate_moderators add constraint affiliate_moderators_affiliate_id_user_id_key UNIQUE (affiliate_id, user_id);
alter table public.albums add constraint albums_pkey PRIMARY KEY (id);
alter table public.birthday_wishes add constraint birthday_wishes_wish_message_check CHECK (((char_length(wish_message) >= 1) AND (char_length(wish_message) <= 500)));
alter table public.birthday_wishes add constraint birthday_wishes_pkey PRIMARY KEY (id);
alter table public.box_applications add constraint box_applications_intro_mode_check CHECK ((intro_mode = ANY (ARRAY['video'::text, 'photo_text'::text])));
alter table public.box_applications add constraint box_applications_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'finalist'::text, 'winner'::text, 'rejected'::text])));
alter table public.box_applications add constraint box_applications_pkey PRIMARY KEY (id);
alter table public.box_applications add constraint box_applications_event_id_user_id_key UNIQUE (event_id, user_id);
alter table public.box_categories add constraint box_categories_pkey PRIMARY KEY (id);
alter table public.box_categories add constraint box_categories_slug_key UNIQUE (slug);
alter table public.box_entry_features add constraint box_entry_features_host_page_type_check CHECK ((host_page_type = ANY (ARRAY['main'::text, 'affiliate'::text, 'gifter'::text, 'sponsor'::text])));
alter table public.box_entry_features add constraint box_entry_features_pkey PRIMARY KEY (id);
alter table public.box_entry_features add constraint box_entry_features_application_id_host_page_type_host_page__key UNIQUE (application_id, host_page_type, host_page_id);
alter table public.box_events add constraint box_events_status_check CHECK ((status = ANY (ARRAY['open'::text, 'live'::text, 'voting'::text, 'completed'::text])));
alter table public.box_events add constraint box_events_winner_rule_check CHECK ((winner_rule = ANY (ARRAY['votes'::text, 'support_target'::text, 'votes_and_target'::text, 'manual'::text])));
alter table public.box_events add constraint box_events_pkey PRIMARY KEY (id);
alter table public.box_support_events add constraint box_support_events_coin_units_check CHECK ((coin_units > (0)::numeric));
alter table public.box_support_events add constraint box_support_events_source_check CHECK ((source = ANY (ARRAY['trc_gift'::text, 'tiktok_external'::text])));
alter table public.box_support_events add constraint box_support_events_pkey PRIMARY KEY (id);
alter table public.box_votes add constraint box_votes_pkey PRIMARY KEY (id);
alter table public.box_votes add constraint box_votes_event_id_voter_id_key UNIQUE (event_id, voter_id);
alter table public.broadcasts add constraint broadcasts_category_check CHECK ((category = ANY (ARRAY['general'::text, 'live'::text, 'battle'::text, 'giveaway'::text, 'urgent'::text])));
alter table public.broadcasts add constraint broadcasts_pkey PRIMARY KEY (id);
alter table public.cashout_settings add constraint cashout_settings_service_fee_percent_check CHECK (((service_fee_percent >= (0)::numeric) AND (service_fee_percent <= (25)::numeric)));
alter table public.cashout_settings add constraint cashout_settings_pkey PRIMARY KEY (id);
alter table public.clan_settings add constraint clan_settings_pkey PRIMARY KEY (id);
alter table public.coaching_bookings add constraint coaching_bookings_follower_count_check CHECK ((follower_count >= 0));
alter table public.coaching_bookings add constraint coaching_bookings_readiness_score_check CHECK (((readiness_score >= 0) AND (readiness_score <= 100)));
alter table public.coaching_bookings add constraint coaching_bookings_service_type_check CHECK ((service_type = ANY (ARRAY['go_live_unlock'::text, 'account_audit'::text, 'box_host_training'::text, 'one_on_one_coaching'::text, 'live_ban_appeal_guide'::text])));
alter table public.coaching_bookings add constraint coaching_bookings_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'reviewing'::text, 'scheduled'::text, 'completed'::text, 'declined'::text])));
alter table public.coaching_bookings add constraint coaching_bookings_pkey PRIMARY KEY (id);
alter table public.coaching_bookings add constraint coaching_bookings_reference_code_key UNIQUE (reference_code);
alter table public.coin_cashout_requests add constraint coin_cashout_requests_coins_amount_check CHECK ((coins_amount >= 100));
alter table public.coin_cashout_requests add constraint coin_cashout_requests_payout_currency_check CHECK ((payout_currency = ANY (ARRAY['NGN'::text, 'USD'::text, 'GBP'::text])));
alter table public.coin_cashout_requests add constraint coin_cashout_requests_source_type_check CHECK ((source_type = ANY (ARRAY['tiktok_coins'::text, 'live_diamonds'::text, 'gift_balance'::text])));
alter table public.coin_cashout_requests add constraint coin_cashout_requests_status_check CHECK ((status = ANY (ARRAY['pending_transfer'::text, 'verifying'::text, 'processing_payout'::text, 'paid'::text, 'declined'::text, 'cancelled'::text])));
alter table public.coin_cashout_requests add constraint coin_cashout_requests_pkey PRIMARY KEY (id);
alter table public.coin_cashout_requests add constraint coin_cashout_requests_reference_code_key UNIQUE (reference_code);
alter table public.coin_listing_contacts add constraint coin_listing_contacts_pkey PRIMARY KEY (listing_id);
alter table public.coin_listings add constraint coin_listings_coins_amount_check CHECK ((coins_amount > 0));
alter table public.coin_listings add constraint coin_listings_currency_check CHECK ((currency = ANY (ARRAY['NGN'::text, 'USD'::text, 'GBP'::text, 'EUR'::text])));
alter table public.coin_listings add constraint coin_listings_listing_type_check CHECK ((listing_type = ANY (ARRAY['sell_coins'::text, 'buy_request'::text])));
alter table public.coin_listings add constraint coin_listings_price_amount_check CHECK ((price_amount > (0)::numeric));
alter table public.coin_listings add constraint coin_listings_rate_per_1000_check CHECK ((rate_per_1000 > (0)::numeric));
alter table public.coin_listings add constraint coin_listings_status_check CHECK ((status = ANY (ARRAY['active'::text, 'paused'::text, 'completed'::text])));
alter table public.coin_listings add constraint coin_listings_title_check CHECK (((char_length(title) >= 4) AND (char_length(title) <= 120)));
alter table public.coin_listings add constraint coin_listings_pkey PRIMARY KEY (id);
alter table public.coin_subscription_settings add constraint coin_subscription_settings_duration_days_check CHECK ((duration_days >= 1));
alter table public.coin_subscription_settings add constraint coin_subscription_settings_monthly_fee_ngn_check CHECK ((monthly_fee_ngn > 0));
alter table public.coin_subscription_settings add constraint coin_subscription_settings_pkey PRIMARY KEY (id);
alter table public.coin_trade_pings add constraint coin_trade_pings_pkey PRIMARY KEY (id);
alter table public.coin_trader_payments add constraint coin_trader_payments_amount_ngn_check CHECK ((amount_ngn > 0));
alter table public.coin_trader_payments add constraint coin_trader_payments_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'revoked'::text])));
alter table public.coin_trader_payments add constraint coin_trader_payments_pkey PRIMARY KEY (id);
alter table public.coin_trader_subscriptions add constraint coin_trader_subscriptions_status_check CHECK ((status = ANY (ARRAY['pending_verification'::text, 'active'::text, 'expired'::text, 'suspended'::text])));
alter table public.coin_trader_subscriptions add constraint coin_trader_subscriptions_pkey PRIMARY KEY (user_id);
alter table public.dm_messages add constraint dm_messages_body_check CHECK (((char_length(body) >= 1) AND (char_length(body) <= 2000)));
alter table public.dm_messages add constraint dm_messages_pkey PRIMARY KEY (id);
alter table public.dm_threads add constraint dm_threads_check CHECK ((founder_id <> counterpart_id));
alter table public.dm_threads add constraint dm_threads_pkey PRIMARY KEY (id);
alter table public.dm_threads add constraint dm_threads_founder_id_counterpart_id_key UNIQUE (founder_id, counterpart_id);
alter table public.follow_train_entries add constraint follow_train_entries_current_followers_check CHECK ((current_followers >= 0));
alter table public.follow_train_entries add constraint follow_train_entries_pkey PRIMARY KEY (id);
alter table public.follow_train_pledges add constraint follow_train_pledges_pkey PRIMARY KEY (id);
alter table public.follow_train_pledges add constraint follow_train_pledges_entry_id_follower_user_id_key UNIQUE (entry_id, follower_user_id);
alter table public.giveaway_entries add constraint giveaway_entries_pkey PRIMARY KEY (id);
alter table public.giveaways add constraint giveaways_audience_scope_check CHECK ((audience_scope = ANY (ARRAY['all'::text, 'subscribers_only'::text])));
alter table public.giveaways add constraint giveaways_giveaway_type_check CHECK ((giveaway_type = ANY (ARRAY['lucky_draw'::text, 'recharge_card'::text, 'raffle'::text, 'cash'::text])));
alter table public.giveaways add constraint giveaways_status_check CHECK ((status = ANY (ARRAY['active'::text, 'completed'::text])));
alter table public.giveaways add constraint giveaways_pkey PRIMARY KEY (id);
alter table public.help_requests add constraint help_requests_category_check CHECK ((category = ANY (ARRAY['Medical'::text, 'Business Support'::text, 'Education / Fees'::text, 'Food & Welfare'::text, 'Emergency Rent'::text, 'Other'::text])));
alter table public.help_requests add constraint help_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'queued'::text, 'helped'::text, 'declined'::text])));
alter table public.help_requests add constraint help_requests_story_check CHECK (((char_length(story) >= 10) AND (char_length(story) <= 1500)));
alter table public.help_requests add constraint help_requests_title_check CHECK (((char_length(title) >= 4) AND (char_length(title) <= 120)));
alter table public.help_requests add constraint help_requests_pkey PRIMARY KEY (id);
alter table public.live_alert_subscribers add constraint live_alert_subscribers_pkey PRIMARY KEY (id);
alter table public.live_alert_subscribers add constraint live_alert_subscribers_device_key_key UNIQUE (device_key);
alter table public.live_alerts add constraint live_alerts_show_slot_check CHECK ((show_slot = ANY (ARRAY['live_now'::text, 'afternoon_2pm'::text, 'night_8pm'::text, 'box_battle'::text, 'flash_giveaway'::text])));
alter table public.live_alerts add constraint live_alerts_pkey PRIMARY KEY (id);
alter table public.live_chat_messages add constraint live_chat_messages_body_check CHECK (((char_length(body) >= 1) AND (char_length(body) <= 280)));
alter table public.live_chat_messages add constraint live_chat_messages_pkey PRIMARY KEY (id);
alter table public.live_interactive_sessions add constraint live_interactive_sessions_balloons_intact_check CHECK (((balloons_intact >= 0) AND (balloons_intact <= 8)));
alter table public.live_interactive_sessions add constraint live_interactive_sessions_format_id_check CHECK ((format_id = ANY (ARRAY['pop_the_balloon'::text, 'hot_seat_debate'::text, 'talent_showcase'::text, 'king_of_the_box'::text])));
alter table public.live_interactive_sessions add constraint live_interactive_sessions_status_check CHECK ((status = ANY (ARRAY['live'::text, 'closed'::text])));
alter table public.live_interactive_sessions add constraint live_interactive_sessions_pkey PRIMARY KEY (id);
alter table public.live_interactive_votes add constraint live_interactive_votes_choice_check CHECK ((choice = ANY (ARRAY['a'::text, 'b'::text])));
alter table public.live_interactive_votes add constraint live_interactive_votes_pkey PRIMARY KEY (id);
alter table public.live_interactive_votes add constraint live_interactive_votes_session_id_user_id_key UNIQUE (session_id, user_id);
alter table public.member_audience_crm add constraint member_audience_crm_age_range_check CHECK ((age_range = ANY (ARRAY['18-24'::text, '25-34'::text, '35-44'::text, '45-54'::text, '55+'::text])));
alter table public.member_audience_crm add constraint member_audience_crm_gender_check CHECK ((gender = ANY (ARRAY['male'::text, 'female'::text, 'prefer_not_to_say'::text])));
alter table public.member_audience_crm add constraint member_audience_crm_pkey PRIMARY KEY (user_id);
alter table public.member_audience_crm add constraint member_audience_crm_unsubscribe_token_key UNIQUE (unsubscribe_token);
alter table public.missions add constraint missions_mission_type_check CHECK ((mission_type = ANY (ARRAY['daily'::text, 'live'::text, 'social'::text, 'sponsored'::text])));
alter table public.missions add constraint missions_pkey PRIMARY KEY (id);
alter table public.movie_trailer_likes add constraint movie_trailer_likes_pkey PRIMARY KEY (trailer_id, user_id);
alter table public.movie_trailers add constraint movie_trailers_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 180)));
alter table public.movie_trailers add constraint movie_trailers_pkey PRIMARY KEY (id);
alter table public.password_reset_requests add constraint password_reset_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'used'::text])));
alter table public.password_reset_requests add constraint password_reset_requests_pkey PRIMARY KEY (id);
alter table public.post_comments add constraint post_comments_body_check CHECK (((char_length(body) >= 1) AND (char_length(body) <= 1000)));
alter table public.post_comments add constraint post_comments_pkey PRIMARY KEY (id);
alter table public.post_likes add constraint post_likes_pkey PRIMARY KEY (post_id, user_id);
alter table public.post_media add constraint post_media_duration_seconds_check CHECK (((duration_seconds IS NULL) OR (duration_seconds <= (125)::numeric)));
alter table public.post_media add constraint post_media_media_type_check CHECK ((media_type = ANY (ARRAY['image'::text, 'video'::text])));
alter table public.post_media add constraint post_media_pkey PRIMARY KEY (id);
alter table public.posts add constraint posts_post_type_check CHECK ((post_type = ANY (ARRAY['photo'::text, 'album'::text, 'video'::text, 'announcement'::text, 'sponsored'::text])));
alter table public.posts add constraint posts_pkey PRIMARY KEY (id);
alter table public.profiles add constraint profiles_birth_day_check CHECK (((birth_day IS NULL) OR ((birth_day >= 1) AND (birth_day <= 31))));
alter table public.profiles add constraint profiles_birth_month_check CHECK (((birth_month IS NULL) OR ((birth_month >= 1) AND (birth_month <= 12))));
alter table public.profiles add constraint profiles_display_name_check CHECK (((char_length(display_name) >= 1) AND (char_length(display_name) <= 60)));
alter table public.profiles add constraint profiles_username_check CHECK (((char_length(username) >= 3) AND (char_length(username) <= 32)));
alter table public.profiles add constraint profiles_pkey PRIMARY KEY (id);
alter table public.profiles add constraint profiles_seal_serial_code_key UNIQUE (seal_serial_code);
alter table public.quiz_questions add constraint quiz_questions_correct_index_check CHECK (((correct_index >= 0) AND (correct_index <= 3)));
alter table public.quiz_questions add constraint quiz_questions_pkey PRIMARY KEY (id);
alter table public.quiz_responses add constraint quiz_responses_selected_index_check CHECK (((selected_index >= 0) AND (selected_index <= 3)));
alter table public.quiz_responses add constraint quiz_responses_pkey PRIMARY KEY (id);
alter table public.quiz_responses add constraint quiz_responses_question_id_user_id_key UNIQUE (question_id, user_id);
alter table public.quiz_scores add constraint quiz_scores_pkey PRIMARY KEY (id);
alter table public.quiz_scores add constraint quiz_scores_session_id_participant_label_key UNIQUE (session_id, participant_label);
alter table public.quiz_sessions add constraint quiz_sessions_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'live'::text, 'completed'::text])));
alter table public.quiz_sessions add constraint quiz_sessions_theme_check CHECK ((theme = ANY (ARRAY['bible_quiz'::text, 'general_knowledge'::text, 'naija_culture'::text, 'clan_trivia'::text])));
alter table public.quiz_sessions add constraint quiz_sessions_pkey PRIMARY KEY (id);
alter table public.recharge_pins add constraint recharge_pins_network_check CHECK ((network = ANY (ARRAY['MTN'::text, 'Airtel'::text, 'Glo'::text, '9mobile'::text])));
alter table public.recharge_pins add constraint recharge_pins_pkey PRIMARY KEY (id);
alter table public.tiktok_gift_events add constraint tiktok_gift_events_box_allocation_status_check CHECK (((box_allocation_status IS NULL) OR (box_allocation_status = ANY (ARRAY['pending'::text, 'allocated'::text, 'failed'::text, 'not_applicable'::text]))));
alter table public.tiktok_gift_events add constraint tiktok_gift_events_coins_spent_check CHECK ((coins_spent > 0));
alter table public.tiktok_gift_events add constraint tiktok_gift_events_gift_scope_check CHECK ((gift_scope = ANY (ARRAY['host_stream'::text, 'box_contestant'::text, 'destiny_helper_rain'::text])));
alter table public.tiktok_gift_events add constraint tiktok_gift_events_people_blessed_count_check CHECK ((people_blessed_count >= 1));
alter table public.tiktok_gift_events add constraint tiktok_gift_events_source_check CHECK ((source = ANY (ARRAY['live_connector'::text, 'webhook'::text, 'moderator_log'::text])));
alter table public.tiktok_gift_events add constraint tiktok_gift_events_pkey PRIMARY KEY (id);
alter table public.tiktok_gift_events add constraint tiktok_gift_events_external_event_id_key UNIQUE (external_event_id);
alter table public.tiktok_tutorials add constraint tiktok_tutorials_category_check CHECK ((category = ANY (ARRAY['Withdrawals & Payouts'::text, 'Going LIVE & Box Setup'::text, 'Cheap Coins & Gifting'::text, 'Account Growth & Safety'::text, 'TikTok Monetization'::text])));
alter table public.tiktok_tutorials add constraint tiktok_tutorials_title_check CHECK (((char_length(title) >= 4) AND (char_length(title) <= 150)));
alter table public.tiktok_tutorials add constraint tiktok_tutorials_pkey PRIMARY KEY (id);
alter table public.trc_affiliate_gifter_placements add constraint trc_affiliate_gifter_placements_pkey PRIMARY KEY (id);
alter table public.trc_affiliate_gifter_placements add constraint trc_affiliate_gifter_placemen_affiliate_id_gifter_profile_i_key UNIQUE (affiliate_id, gifter_profile_id);
alter table public.trc_campaign_review_events add constraint trc_campaign_review_events_pkey PRIMARY KEY (id);
alter table public.trc_campaign_status_history add constraint trc_campaign_status_history_pkey PRIMARY KEY (id);
alter table public.trc_campaign_submissions add constraint trc_campaign_submissions_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])));
alter table public.trc_campaign_submissions add constraint trc_campaign_submissions_pkey PRIMARY KEY (id);
alter table public.trc_campaign_submissions add constraint trc_campaign_submissions_campaign_id_user_id_key UNIQUE (campaign_id, user_id);
alter table public.trc_coin_accounts add constraint trc_coin_accounts_asset_unit_check CHECK ((asset_unit = 'trc_coin'::text));
alter table public.trc_coin_accounts add constraint trc_coin_accounts_pkey PRIMARY KEY (id);
alter table public.trc_coin_accounts add constraint trc_coin_accounts_code_key UNIQUE (code);
alter table public.trc_coin_audit_events add constraint trc_coin_audit_events_pkey PRIMARY KEY (id);
alter table public.trc_coin_balance_projections add constraint trc_coin_balance_projections_pkey PRIMARY KEY (account_id);
alter table public.trc_coin_buyback_orders add constraint trc_coin_buyback_orders_coin_qty_check CHECK ((coin_qty > (0)::numeric));
alter table public.trc_coin_buyback_orders add constraint trc_coin_buyback_orders_status_check CHECK ((status = ANY (ARRAY['reserved'::text, 'awaiting_bank_payment'::text, 'paid'::text, 'settled'::text, 'cancelled'::text, 'failed'::text])));
alter table public.trc_coin_buyback_orders add constraint trc_coin_buyback_orders_pkey PRIMARY KEY (id);
alter table public.trc_coin_buyback_orders add constraint trc_coin_buyback_orders_idempotency_key_key UNIQUE (idempotency_key);
alter table public.trc_coin_entries add constraint trc_coin_entries_amount_check CHECK ((amount <> (0)::numeric));
alter table public.trc_coin_entries add constraint trc_coin_entries_asset_unit_check CHECK ((asset_unit = 'trc_coin'::text));
alter table public.trc_coin_entries add constraint trc_coin_entries_pkey PRIMARY KEY (id);
alter table public.trc_coin_finance_settings add constraint trc_coin_finance_settings_id_check CHECK ((id = 'trc'::text));
alter table public.trc_coin_finance_settings add constraint trc_coin_finance_settings_payment_mode_check CHECK ((payment_mode = ANY (ARRAY['automatic'::text, 'manual'::text, 'paused'::text])));
alter table public.trc_coin_finance_settings add constraint trc_coin_finance_settings_wholesale_buyback_rate_ngn_check CHECK (((wholesale_buyback_rate_ngn IS NULL) OR (wholesale_buyback_rate_ngn > (0)::numeric)));
alter table public.trc_coin_finance_settings add constraint trc_coin_finance_settings_wholesale_sell_rate_ngn_check CHECK ((wholesale_sell_rate_ngn > (0)::numeric));
alter table public.trc_coin_finance_settings add constraint trc_coin_finance_settings_pkey PRIMARY KEY (id);
alter table public.trc_coin_opening_inventory add constraint trc_coin_opening_inventory_id_check CHECK ((id = 'trc'::text));
alter table public.trc_coin_opening_inventory add constraint trc_coin_opening_inventory_quantity_check CHECK ((quantity > (0)::numeric));
alter table public.trc_coin_opening_inventory add constraint trc_coin_opening_inventory_pkey PRIMARY KEY (id);
alter table public.trc_coin_payment_events add constraint trc_coin_payment_events_processing_status_check CHECK ((processing_status = ANY (ARRAY['received'::text, 'processed'::text, 'ignored'::text, 'failed'::text])));
alter table public.trc_coin_payment_events add constraint trc_coin_payment_events_pkey PRIMARY KEY (id);
alter table public.trc_coin_payment_events add constraint trc_coin_payment_events_provider_provider_event_id_key UNIQUE (provider, provider_event_id);
alter table public.trc_coin_purchase_orders add constraint trc_coin_purchase_orders_asset_unit_check CHECK ((asset_unit = 'trc_coin'::text));
alter table public.trc_coin_purchase_orders add constraint trc_coin_purchase_orders_coin_qty_check CHECK ((coin_qty > (0)::numeric));
alter table public.trc_coin_purchase_orders add constraint trc_coin_purchase_orders_fiat_amount_check CHECK ((fiat_amount > (0)::numeric));
alter table public.trc_coin_purchase_orders add constraint trc_coin_purchase_orders_provider_check CHECK ((provider = ANY (ARRAY['paystack'::text, 'korapay'::text, 'manual'::text])));
alter table public.trc_coin_purchase_orders add constraint trc_coin_purchase_orders_status_check CHECK ((status = ANY (ARRAY['created'::text, 'inventory_reserved'::text, 'payment_pending'::text, 'payment_verified'::text, 'settled'::text, 'failed'::text, 'expired'::text, 'cancelled'::text, 'reversed'::text, 'manual_review'::text])));
alter table public.trc_coin_purchase_orders add constraint trc_coin_purchase_orders_pkey PRIMARY KEY (id);
alter table public.trc_coin_purchase_orders add constraint trc_coin_purchase_orders_idempotency_key_key UNIQUE (idempotency_key);
alter table public.trc_coin_purchase_orders add constraint trc_coin_purchase_orders_internal_reference_key UNIQUE (internal_reference);
alter table public.trc_coin_transactions add constraint trc_coin_transactions_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'committed'::text, 'failed'::text])));
alter table public.trc_coin_transactions add constraint trc_coin_transactions_pkey PRIMARY KEY (id);
alter table public.trc_coin_transactions add constraint trc_coin_transactions_idempotency_key_key UNIQUE (idempotency_key);
alter table public.trc_coin_transactions add constraint trc_coin_transactions_reference_key UNIQUE (reference);
alter table public.trc_coin_treasury_pending_approvals add constraint trc_coin_treasury_pending_approvals_amount_check CHECK ((amount > (0)::numeric));
alter table public.trc_coin_treasury_pending_approvals add constraint trc_coin_treasury_pending_approvals_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'cancelled'::text])));
alter table public.trc_coin_treasury_pending_approvals add constraint trc_coin_treasury_pending_approvals_pkey PRIMARY KEY (id);
alter table public.trc_coin_treasury_pending_approvals add constraint trc_coin_treasury_pending_approvals_idempotency_key_key UNIQUE (idempotency_key);
alter table public.trc_coin_treasury_permissions add constraint trc_coin_treasury_permissions_pkey PRIMARY KEY (id);
alter table public.trc_coin_treasury_permissions add constraint trc_coin_treasury_permissions_grantee_user_id_key UNIQUE (grantee_user_id);
alter table public.trc_comm_consent_events add constraint trc_comm_consent_events_pkey PRIMARY KEY (id);
alter table public.trc_comm_messages add constraint trc_comm_messages_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'sent'::text, 'delivered'::text, 'read'::text, 'failed'::text, 'suppressed'::text])));
alter table public.trc_comm_messages add constraint trc_comm_messages_pkey PRIMARY KEY (id);
alter table public.trc_comm_messages add constraint trc_comm_messages_idempotency_key_key UNIQUE (idempotency_key);
alter table public.trc_comm_phone_challenges add constraint trc_comm_phone_challenges_pkey PRIMARY KEY (id);
alter table public.trc_comm_phone_otp_requests add constraint trc_comm_phone_otp_requests_pkey PRIMARY KEY (id);
alter table public.trc_comm_preferences add constraint trc_comm_preferences_category_check CHECK ((category = ANY (ARRAY['competition_raffle'::text, 'live_alerts'::text, 'sponsor_marketing'::text])));
alter table public.trc_comm_preferences add constraint trc_comm_preferences_channel_check CHECK ((channel = ANY (ARRAY['in_app'::text, 'push'::text, 'whatsapp'::text, 'sms'::text, 'email'::text])));
alter table public.trc_comm_preferences add constraint trc_comm_preferences_pkey PRIMARY KEY (id);
alter table public.trc_comm_preferences add constraint trc_comm_preferences_user_id_category_channel_key UNIQUE (user_id, category, channel);
alter table public.trc_comm_rate_card add constraint trc_comm_rate_card_cost_minor_check CHECK ((cost_minor >= 0));
alter table public.trc_comm_rate_card add constraint trc_comm_rate_card_pkey PRIMARY KEY (channel, category);
alter table public.trc_comm_settings add constraint trc_comm_settings_pkey PRIMARY KEY (id);
alter table public.trc_comm_spend_daily add constraint trc_comm_spend_daily_pkey PRIMARY KEY (spend_day);
alter table public.trc_comm_user_daily add constraint trc_comm_user_daily_pkey PRIMARY KEY (user_id, spend_day);
alter table public.trc_company_treasury_events add constraint trc_company_treasury_events_event_type_check CHECK ((event_type = ANY (ARRAY['admin_fund'::text, 'raffle_sponsorship'::text, 'gift_debit'::text, 'adjustment'::text])));
alter table public.trc_company_treasury_events add constraint trc_company_treasury_events_pkey PRIMARY KEY (id);
alter table public.trc_company_treasury_events add constraint trc_company_treasury_events_idempotency_key_key UNIQUE (idempotency_key);
alter table public.trc_company_treasury_events add constraint trc_company_treasury_events_reference_key UNIQUE (reference);
alter table public.trc_daily_promotional_claims add constraint trc_daily_promotional_claims_amount_check CHECK ((amount = (5)::numeric));
alter table public.trc_daily_promotional_claims add constraint trc_daily_promotional_claims_pkey PRIMARY KEY (id);
alter table public.trc_daily_promotional_claims add constraint trc_daily_promotional_claims_user_id_claim_day_key UNIQUE (user_id, claim_day);
alter table public.trc_finance_job_runs add constraint trc_finance_job_runs_pkey PRIMARY KEY (id);
alter table public.trc_finance_test_accounts add constraint trc_finance_test_accounts_pkey PRIMARY KEY (user_id);
alter table public.trc_gift_programmes add constraint trc_gift_programmes_beneficiary_bps_check CHECK (((beneficiary_bps >= 0) AND (beneficiary_bps <= 10000)));
alter table public.trc_gift_programmes add constraint trc_gift_programmes_check CHECK ((((platform_bps + host_bps) + beneficiary_bps) = 10000));
alter table public.trc_gift_programmes add constraint trc_gift_programmes_check1 CHECK ((((host_share_authorised = false) AND (host_bps = 0)) OR ((host_share_authorised = true) AND (host_bps > 0))));
alter table public.trc_gift_programmes add constraint trc_gift_programmes_host_bps_check CHECK (((host_bps >= 0) AND (host_bps <= 10000)));
alter table public.trc_gift_programmes add constraint trc_gift_programmes_platform_bps_check CHECK (((platform_bps >= 0) AND (platform_bps <= 10000)));
alter table public.trc_gift_programmes add constraint trc_gift_programmes_pkey PRIMARY KEY (id);
alter table public.trc_gift_programmes add constraint trc_gift_programmes_code_key UNIQUE (code);
alter table public.trc_gifts add constraint trc_gifts_gross_amount_check CHECK ((gross_amount > (0)::numeric));
alter table public.trc_gifts add constraint trc_gifts_pkey PRIMARY KEY (id);
alter table public.trc_gifts add constraint trc_gifts_idempotency_key_key UNIQUE (idempotency_key);
alter table public.trc_gifts add constraint trc_gifts_reference_key UNIQUE (reference);
alter table public.trc_media_upload_intents add constraint trc_media_upload_intents_expected_resource_type_check CHECK ((expected_resource_type = ANY (ARRAY['video'::text, 'image'::text])));
alter table public.trc_media_upload_intents add constraint trc_media_upload_intents_purpose_check CHECK ((purpose = 'battle'::text));
alter table public.trc_media_upload_intents add constraint trc_media_upload_intents_pkey PRIMARY KEY (id);
alter table public.trc_media_upload_intents add constraint trc_media_upload_intents_asset_public_id_key UNIQUE (asset_public_id);
alter table public.trc_media_verifications add constraint trc_media_verifications_purpose_check CHECK ((purpose = 'battle'::text));
alter table public.trc_media_verifications add constraint trc_media_verifications_resource_type_check CHECK ((resource_type = 'video'::text));
alter table public.trc_media_verifications add constraint trc_media_verifications_pkey PRIMARY KEY (id);
alter table public.trc_media_verifications add constraint trc_media_verifications_asset_public_id_key UNIQUE (asset_public_id);
alter table public.trc_notifications add constraint trc_notifications_pkey PRIMARY KEY (id);
alter table public.trc_notifications add constraint trc_notifications_idempotency_key_key UNIQUE (idempotency_key);
alter table public.trc_p2p_disputes add constraint trc_p2p_disputes_status_check CHECK ((status = ANY (ARRAY['open'::text, 'under_review'::text, 'resolved'::text])));
alter table public.trc_p2p_disputes add constraint trc_p2p_disputes_pkey PRIMARY KEY (id);
alter table public.trc_p2p_orders add constraint trc_p2p_orders_asset_unit_check CHECK ((asset_unit = 'trc_coin'::text));
alter table public.trc_p2p_orders add constraint trc_p2p_orders_coin_qty_check CHECK ((coin_qty > (0)::numeric));
alter table public.trc_p2p_orders add constraint trc_p2p_orders_direction_check CHECK ((direction = ANY (ARRAY['user_buys'::text, 'user_sells'::text])));
alter table public.trc_p2p_orders add constraint trc_p2p_orders_status_check CHECK ((status = ANY (ARRAY['created'::text, 'payment_pending'::text, 'proof_submitted'::text, 'released'::text, 'cancelled'::text, 'expired'::text, 'disputed'::text, 'admin_released'::text, 'admin_refunded'::text])));
alter table public.trc_p2p_orders add constraint trc_p2p_orders_pkey PRIMARY KEY (id);
alter table public.trc_p2p_orders add constraint trc_p2p_orders_idempotency_key_key UNIQUE (idempotency_key);
alter table public.trc_p2p_ratings add constraint trc_p2p_ratings_score_check CHECK (((score >= 1) AND (score <= 5)));
alter table public.trc_p2p_ratings add constraint trc_p2p_ratings_pkey PRIMARY KEY (id);
alter table public.trc_p2p_ratings add constraint trc_p2p_ratings_order_id_rater_user_id_key UNIQUE (order_id, rater_user_id);
alter table public.trc_page_follows add constraint trc_page_follows_target_type_check CHECK ((target_type = ANY (ARRAY['platform'::text, 'affiliate'::text, 'gifter'::text, 'sponsor'::text, 'member'::text])));
alter table public.trc_page_follows add constraint trc_page_follows_pkey PRIMARY KEY (id);
alter table public.trc_page_follows add constraint trc_page_follows_follower_user_id_target_type_target_id_key UNIQUE (follower_user_id, target_type, target_id);
alter table public.trc_promotional_campaign_receipts add constraint trc_promotional_campaign_receipts_pkey PRIMARY KEY (id);
alter table public.trc_promotional_campaign_receipts add constraint trc_promotional_campaign_receipts_campaign_id_user_id_key UNIQUE (campaign_id, user_id);
alter table public.trc_promotional_campaigns add constraint trc_promotional_campaigns_budget_total_check CHECK ((budget_total > (0)::numeric));
alter table public.trc_promotional_campaigns add constraint trc_promotional_campaigns_campaign_type_check CHECK ((campaign_type = ANY (ARRAY['website_visit'::text, 'app_discovery'::text, 'social_discovery'::text, 'store_discovery'::text, 'survey'::text, 'registration_task'::text, 'other'::text])));
alter table public.trc_promotional_campaigns add constraint trc_promotional_campaigns_max_recipients_check CHECK ((max_recipients > 0));
alter table public.trc_promotional_campaigns add constraint trc_promotional_campaigns_reward_amount_check CHECK ((reward_amount > (0)::numeric));
alter table public.trc_promotional_campaigns add constraint trc_promotional_campaigns_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'active'::text, 'closed'::text])));
alter table public.trc_promotional_campaigns add constraint trc_promotional_campaigns_pkey PRIMARY KEY (id);
alter table public.trc_promotional_campaigns add constraint trc_promotional_campaigns_code_key UNIQUE (code);
alter table public.trc_push_subscriptions add constraint trc_push_subscriptions_pkey PRIMARY KEY (id);
alter table public.trc_push_subscriptions add constraint trc_push_subscriptions_endpoint_key UNIQUE (endpoint);
alter table public.trc_raffle_draw_instances add constraint trc_raffle_draw_instances_pkey PRIMARY KEY (id);
alter table public.trc_raffle_draw_instances add constraint trc_raffle_draw_instances_draw_id_key UNIQUE (draw_id);
alter table public.trc_raffle_draw_instances add constraint trc_raffle_draw_instances_template_weekday_local_draw_date_key UNIQUE (template_weekday, local_draw_date);
alter table public.trc_raffle_draws add constraint trc_raffle_draws_distribution_check CHECK ((distribution = ANY (ARRAY['equal'::text, 'ranked'::text])));
alter table public.trc_raffle_draws add constraint trc_raffle_draws_status_check CHECK ((status = ANY (ARRAY['scheduled'::text, 'open'::text, 'closed'::text, 'drawn'::text, 'settled'::text, 'cancelled_refunded'::text])));
alter table public.trc_raffle_draws add constraint trc_raffle_draws_ticket_price_check CHECK ((ticket_price > (0)::numeric));
alter table public.trc_raffle_draws add constraint trc_raffle_draws_weekday_check CHECK (((weekday >= 1) AND (weekday <= 7)));
alter table public.trc_raffle_draws add constraint trc_raffle_draws_winner_count_check CHECK ((winner_count >= 1));
alter table public.trc_raffle_draws add constraint trc_raffle_draws_pkey PRIMARY KEY (id);
alter table public.trc_raffle_draws add constraint trc_raffle_draws_weekday_draw_at_key UNIQUE (weekday, draw_at);
alter table public.trc_raffle_purchases add constraint trc_raffle_purchases_ticket_count_check CHECK (((ticket_count >= 1) AND (ticket_count <= 10)));
alter table public.trc_raffle_purchases add constraint trc_raffle_purchases_pkey PRIMARY KEY (id);
alter table public.trc_raffle_purchases add constraint trc_raffle_purchases_idempotency_key_key UNIQUE (idempotency_key);
alter table public.trc_raffle_results add constraint trc_raffle_results_pkey PRIMARY KEY (id);
alter table public.trc_raffle_results add constraint trc_raffle_results_draw_id_rank_key UNIQUE (draw_id, rank);
alter table public.trc_raffle_results add constraint trc_raffle_results_draw_id_winner_user_id_key UNIQUE (draw_id, winner_user_id);
alter table public.trc_raffle_sponsor_permissions add constraint trc_raffle_sponsor_permissions_permission_check CHECK ((permission = ANY (ARRAY['sponsor_own'::text, 'post_for_sponsor'::text, 'grant_chief_mod_intermediary'::text])));
alter table public.trc_raffle_sponsor_permissions add constraint trc_raffle_sponsor_permissions_scope_check CHECK ((scope = ANY (ARRAY['global'::text, 'draw'::text])));
alter table public.trc_raffle_sponsor_permissions add constraint trc_raffle_sponsor_permissions_pkey PRIMARY KEY (id);
alter table public.trc_raffle_sponsorships add constraint trc_raffle_sponsorships_amount_check CHECK ((amount > (0)::numeric));
alter table public.trc_raffle_sponsorships add constraint trc_raffle_sponsorships_check CHECK (((sponsor_id IS NOT NULL) OR (sponsor_profile_id IS NOT NULL)));
alter table public.trc_raffle_sponsorships add constraint trc_raffle_sponsorships_pkey PRIMARY KEY (id);
alter table public.trc_raffle_sponsorships add constraint trc_raffle_sponsorships_idempotency_key_key UNIQUE (idempotency_key);
alter table public.trc_raffle_sponsorships add constraint trc_raffle_sponsorships_reference_key UNIQUE (reference);
alter table public.trc_raffle_templates add constraint trc_raffle_templates_distribution_check CHECK ((distribution = ANY (ARRAY['equal'::text, 'ranked'::text])));
alter table public.trc_raffle_templates add constraint trc_raffle_templates_ticket_price_check CHECK ((ticket_price > (0)::numeric));
alter table public.trc_raffle_templates add constraint trc_raffle_templates_weekday_check CHECK (((weekday >= 1) AND (weekday <= 7)));
alter table public.trc_raffle_templates add constraint trc_raffle_templates_winner_count_check CHECK ((winner_count >= 1));
alter table public.trc_raffle_templates add constraint trc_raffle_templates_pkey PRIMARY KEY (weekday);
alter table public.trc_raffle_ticket_snapshots add constraint trc_raffle_ticket_snapshots_pkey PRIMARY KEY (id);
alter table public.trc_raffle_ticket_snapshots add constraint trc_raffle_ticket_snapshots_draw_id_ordinal_key UNIQUE (draw_id, ordinal);
alter table public.trc_raffle_ticket_snapshots add constraint trc_raffle_ticket_snapshots_draw_id_ticket_id_key UNIQUE (draw_id, ticket_id);
alter table public.trc_raffle_tickets add constraint trc_raffle_tickets_age_attested_18_check CHECK ((age_attested_18 = true));
alter table public.trc_raffle_tickets add constraint trc_raffle_tickets_pkey PRIMARY KEY (id);
alter table public.trc_raffle_tickets add constraint trc_raffle_tickets_draw_id_user_id_ticket_number_key UNIQUE (draw_id, user_id, ticket_number);
alter table public.trc_share_events add constraint trc_share_events_pkey PRIMARY KEY (id);
alter table public.trc_sponsor_operators add constraint trc_sponsor_operators_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'operator'::text])));
alter table public.trc_sponsor_operators add constraint trc_sponsor_operators_pkey PRIMARY KEY (id);
alter table public.trc_sponsor_operators add constraint trc_sponsor_operators_sponsor_id_user_id_key UNIQUE (sponsor_id, user_id);
alter table public.trc_sponsors add constraint trc_sponsors_pkey PRIMARY KEY (id);
alter table public.trc_sponsors add constraint trc_sponsors_slug_key UNIQUE (slug);
alter table public.trc_trader_documents add constraint trc_trader_documents_storage_path_check CHECK (((storage_path !~* '^https?://'::text) AND (POSITION(('..'::text) IN (storage_path)) = 0)));
alter table public.trc_trader_documents add constraint trc_trader_documents_pkey PRIMARY KEY (id);
alter table public.trc_trader_offer_rate_audit add constraint trc_trader_offer_rate_audit_pkey PRIMARY KEY (id);
alter table public.trc_trader_offers add constraint trc_trader_offers_asset_unit_check CHECK ((asset_unit = ANY (ARRAY['trc_coin'::text, 'tiktok_coin'::text])));
alter table public.trc_trader_offers add constraint trc_trader_offers_rate_ngn_check CHECK ((rate_ngn > (0)::numeric));
alter table public.trc_trader_offers add constraint trc_trader_offers_side_check CHECK ((side = ANY (ARRAY['sell'::text, 'buy'::text])));
alter table public.trc_trader_offers add constraint trc_trader_offers_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'active'::text, 'paused'::text, 'admin_paused'::text, 'closed'::text])));
alter table public.trc_trader_offers add constraint trc_trader_offers_tiktok_inventory_status_check CHECK ((tiktok_inventory_status = ANY (ARRAY['trader_reported'::text, 'manually_verified'::text])));
alter table public.trc_trader_offers add constraint trc_trader_offers_pkey PRIMARY KEY (id);
alter table public.trc_trader_offers add constraint trc_trader_offers_trader_profile_id_side_asset_unit_fiat_cu_key UNIQUE (trader_profile_id, side, asset_unit, fiat_currency);
alter table public.trc_trader_profiles add constraint trc_trader_profiles_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'submitted'::text, 'pending_review'::text, 'approved'::text, 'rejected'::text, 'suspended'::text, 'frozen'::text])));
alter table public.trc_trader_profiles add constraint trc_trader_profiles_pkey PRIMARY KEY (id);
alter table public.trc_trader_profiles add constraint trc_trader_profiles_user_id_key UNIQUE (user_id);
alter table public.trc_trader_review_events add constraint trc_trader_review_events_pkey PRIMARY KEY (id);
alter table public.user_missions add constraint user_missions_pkey PRIMARY KEY (id);
alter table public.user_missions add constraint user_missions_user_id_mission_id_completed_date_key UNIQUE (user_id, mission_id, completed_date);
alter table public.verification_requests add constraint verification_requests_community_member_count_check CHECK (((community_member_count IS NULL) OR (community_member_count >= 0)));
alter table public.verification_requests add constraint verification_requests_request_type_check CHECK ((request_type = ANY (ARRAY['subscriber'::text, 'affiliate'::text, 'gifter'::text, 'partner'::text])));
alter table public.verification_requests add constraint verification_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'declined'::text])));
alter table public.verification_requests add constraint verification_requests_pkey PRIMARY KEY (id);
CREATE INDEX IF NOT EXISTS ad_campaigns_partner_id_idx ON public.ad_campaigns USING btree (partner_id);
CREATE INDEX IF NOT EXISTS ad_campaigns_active_idx ON public.ad_campaigns USING btree (is_active, tier);
CREATE INDEX IF NOT EXISTS ad_inquiries_submitted_by_idx ON public.ad_inquiries USING btree (submitted_by);
CREATE INDEX IF NOT EXISTS affiliate_communities_owner_id_idx ON public.affiliate_communities USING btree (owner_id);
CREATE INDEX IF NOT EXISTS albums_author_id_idx ON public.albums USING btree (author_id);
CREATE INDEX IF NOT EXISTS birthday_wishes_celebrant_id_idx ON public.birthday_wishes USING btree (celebrant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS birthday_wishes_sender_id_idx ON public.birthday_wishes USING btree (sender_id);
CREATE INDEX IF NOT EXISTS box_applications_event_id_idx ON public.box_applications USING btree (event_id, votes_count DESC);
CREATE INDEX IF NOT EXISTS box_applications_user_id_idx ON public.box_applications USING btree (user_id);
CREATE INDEX IF NOT EXISTS box_events_category_id_idx ON public.box_events USING btree (category_id);
CREATE INDEX IF NOT EXISTS box_events_created_by_idx ON public.box_events USING btree (created_by);
CREATE INDEX IF NOT EXISTS box_events_sponsor_id_idx ON public.box_events USING btree (sponsor_partner_id);
CREATE INDEX IF NOT EXISTS box_events_starts_at_idx ON public.box_events USING btree (starts_at);
CREATE INDEX IF NOT EXISTS box_votes_application_id_idx ON public.box_votes USING btree (application_id);
CREATE INDEX IF NOT EXISTS box_votes_voter_id_idx ON public.box_votes USING btree (voter_id);
CREATE INDEX IF NOT EXISTS broadcasts_author_id_idx ON public.broadcasts USING btree (author_id);
CREATE INDEX IF NOT EXISTS broadcasts_created_at_idx ON public.broadcasts USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS coin_cashout_user_id_idx ON public.coin_cashout_requests USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS coin_cashout_reviewed_by_idx ON public.coin_cashout_requests USING btree (reviewed_by);
CREATE INDEX IF NOT EXISTS coin_cashout_status_idx ON public.coin_cashout_requests USING btree (status, created_at DESC);
CREATE INDEX IF NOT EXISTS coin_listing_contacts_user_id_idx ON public.coin_listing_contacts USING btree (user_id);
CREATE INDEX IF NOT EXISTS coin_listings_user_id_idx ON public.coin_listings USING btree (user_id);
CREATE INDEX IF NOT EXISTS coin_listings_type_status_idx ON public.coin_listings USING btree (listing_type, status, is_verified_vendor DESC, rate_per_1000);
CREATE INDEX IF NOT EXISTS dm_messages_thread_id_idx ON public.dm_messages USING btree (thread_id, created_at);
CREATE INDEX IF NOT EXISTS dm_messages_sender_id_idx ON public.dm_messages USING btree (sender_id);
CREATE INDEX IF NOT EXISTS dm_threads_founder_id_idx ON public.dm_threads USING btree (founder_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS dm_threads_counterpart_id_idx ON public.dm_threads USING btree (counterpart_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS giveaway_entries_giveaway_id_idx ON public.giveaway_entries USING btree (giveaway_id);
CREATE INDEX IF NOT EXISTS giveaway_entries_user_id_idx ON public.giveaway_entries USING btree (user_id);
CREATE INDEX IF NOT EXISTS giveaways_created_by_idx ON public.giveaways USING btree (created_by);
CREATE INDEX IF NOT EXISTS giveaways_sponsor_id_idx ON public.giveaways USING btree (sponsor_partner_id);
CREATE INDEX IF NOT EXISTS giveaways_status_idx ON public.giveaways USING btree (status, ends_at);
CREATE INDEX IF NOT EXISTS help_requests_user_id_idx ON public.help_requests USING btree (user_id);
CREATE INDEX IF NOT EXISTS help_requests_status_idx ON public.help_requests USING btree (status, created_at);
CREATE INDEX IF NOT EXISTS live_chat_user_id_idx ON public.live_chat_messages USING btree (user_id);
CREATE INDEX IF NOT EXISTS live_chat_created_at_idx ON public.live_chat_messages USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS missions_sponsor_id_idx ON public.missions USING btree (sponsor_partner_id);
CREATE INDEX IF NOT EXISTS post_comments_post_id_idx ON public.post_comments USING btree (post_id, created_at);
CREATE INDEX IF NOT EXISTS post_comments_author_id_idx ON public.post_comments USING btree (author_id);
CREATE INDEX IF NOT EXISTS post_likes_user_id_idx ON public.post_likes USING btree (user_id);
CREATE INDEX IF NOT EXISTS post_media_post_id_idx ON public.post_media USING btree (post_id);
CREATE INDEX IF NOT EXISTS post_media_album_id_idx ON public.post_media USING btree (album_id);
CREATE INDEX IF NOT EXISTS posts_created_at_idx ON public.posts USING btree (is_pinned DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS posts_author_id_idx ON public.posts USING btree (author_id);
CREATE INDEX IF NOT EXISTS posts_album_id_idx ON public.posts USING btree (album_id);
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_idx ON public.profiles USING btree (lower(username));
CREATE INDEX IF NOT EXISTS profiles_role_idx ON public.profiles USING btree (role);
CREATE INDEX IF NOT EXISTS profiles_is_subscriber_idx ON public.profiles USING btree (is_subscriber) WHERE (is_subscriber = true);
CREATE INDEX IF NOT EXISTS profiles_top_gifter_idx ON public.profiles USING btree (top_gifter_rank, gifter_coins_manual DESC);
CREATE INDEX IF NOT EXISTS recharge_pins_giveaway_id_idx ON public.recharge_pins USING btree (giveaway_id);
CREATE INDEX IF NOT EXISTS recharge_pins_winner_id_idx ON public.recharge_pins USING btree (winner_user_id);
CREATE INDEX IF NOT EXISTS tiktok_tutorials_author_id_idx ON public.tiktok_tutorials USING btree (author_id);
CREATE INDEX IF NOT EXISTS tiktok_tutorials_featured_idx ON public.tiktok_tutorials USING btree (is_featured DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS user_missions_user_id_idx ON public.user_missions USING btree (user_id);
CREATE INDEX IF NOT EXISTS user_missions_mission_id_idx ON public.user_missions USING btree (mission_id);
CREATE INDEX IF NOT EXISTS verification_requests_user_id_idx ON public.verification_requests USING btree (user_id);
CREATE INDEX IF NOT EXISTS verification_requests_reviewed_by_idx ON public.verification_requests USING btree (reviewed_by);
CREATE INDEX IF NOT EXISTS verification_requests_status_idx ON public.verification_requests USING btree (status, created_at DESC);

-- Out-of-band policies and triggers
create policy "ad_campaigns_insert_partner_or_admin" on public.ad_campaigns as permissive for insert to authenticated with check ((((( SELECT auth.uid() AS uid) = partner_id) AND (( SELECT private.my_role() AS my_role) = 'partner'::clan_role)) OR ( SELECT private.is_admin() AS is_admin)));
create policy "ad_campaigns_select" on public.ad_campaigns as permissive for select to anon, authenticated using (true);
create policy "ad_campaigns_update_partner_or_admin" on public.ad_campaigns as permissive for update to authenticated using (((( SELECT auth.uid() AS uid) = partner_id) OR ( SELECT private.is_admin() AS is_admin))) with check (((( SELECT auth.uid() AS uid) = partner_id) OR ( SELECT private.is_admin() AS is_admin)));
create policy "ad_inquiries_insert_anyone" on public.ad_inquiries as permissive for insert to anon, authenticated with check (((char_length(company_or_name) >= 2) AND (char_length(contact_method) >= 3)));
create policy "ad_inquiries_select_admin" on public.ad_inquiries as permissive for select to authenticated using ((( SELECT private.is_admin() AS is_admin) OR (( SELECT auth.uid() AS uid) = submitted_by)));
create policy "ad_inquiries_update_admin" on public.ad_inquiries as permissive for update to authenticated using (( SELECT private.is_admin() AS is_admin)) with check (( SELECT private.is_admin() AS is_admin));
create policy "affiliates_insert_owner_or_admin" on public.affiliate_communities as permissive for insert to authenticated with check ((((( SELECT auth.uid() AS uid) = owner_id) AND (( SELECT private.my_role() AS my_role) = 'affiliate'::clan_role)) OR ( SELECT private.is_admin() AS is_admin)));
create policy "affiliates_select" on public.affiliate_communities as permissive for select to anon, authenticated using (true);
create policy "albums_delete_own_or_admin" on public.albums as permissive for delete to authenticated using (((( SELECT auth.uid() AS uid) = author_id) OR ( SELECT private.is_admin() AS is_admin)));
create policy "albums_select" on public.albums as permissive for select to anon, authenticated using (true);
create policy "albums_update_own_or_admin" on public.albums as permissive for update to authenticated using (((( SELECT auth.uid() AS uid) = author_id) OR ( SELECT private.is_admin() AS is_admin))) with check (((( SELECT auth.uid() AS uid) = author_id) OR ( SELECT private.is_admin() AS is_admin)));
create policy "birthday_wishes_delete" on public.birthday_wishes as permissive for delete to authenticated using (((( SELECT auth.uid() AS uid) = sender_id) OR (( SELECT auth.uid() AS uid) = celebrant_id) OR ( SELECT private.is_staff() AS is_staff)));
create policy "birthday_wishes_insert" on public.birthday_wishes as permissive for insert to authenticated with check ((( SELECT auth.uid() AS uid) = sender_id));
create policy "birthday_wishes_select" on public.birthday_wishes as permissive for select to anon, authenticated using (true);
create policy "box_applications_insert" on public.box_applications as permissive for insert to authenticated with check ((( SELECT auth.uid() AS uid) = user_id));
create policy "box_applications_select" on public.box_applications as permissive for select to anon, authenticated using (true);
create policy "box_categories_select" on public.box_categories as permissive for select to anon, authenticated using (true);
create policy "box_categories_update_admin" on public.box_categories as permissive for update to authenticated using (( SELECT private.is_admin() AS is_admin)) with check (( SELECT private.is_admin() AS is_admin));
create policy "box_categories_write_admin" on public.box_categories as permissive for insert to authenticated with check (( SELECT private.is_admin() AS is_admin));
create policy "box_events_select" on public.box_events as permissive for select to anon, authenticated using (true);
create policy "broadcasts_delete_staff" on public.broadcasts as permissive for delete to authenticated using (( SELECT private.is_staff() AS is_staff));
create policy "broadcasts_insert_staff" on public.broadcasts as permissive for insert to authenticated with check (( SELECT private.is_staff() AS is_staff));
create policy "broadcasts_select" on public.broadcasts as permissive for select to anon, authenticated using (true);
create policy "cashout_settings_select" on public.cashout_settings as permissive for select to anon, authenticated using (true);
create policy "cashout_settings_update_admin" on public.cashout_settings as permissive for update to authenticated using (( SELECT private.is_admin() AS is_admin)) with check (( SELECT private.is_admin() AS is_admin));
create policy "clan_settings_select" on public.clan_settings as permissive for select to anon, authenticated using (true);
create policy "clan_settings_update" on public.clan_settings as permissive for update to authenticated using (( SELECT private.is_admin() AS is_admin)) with check (( SELECT private.is_admin() AS is_admin));
create policy "cashout_requests_insert_own" on public.coin_cashout_requests as permissive for insert to authenticated with check ((( SELECT auth.uid() AS uid) = user_id));
create policy "cashout_requests_select_own_or_admin" on public.coin_cashout_requests as permissive for select to authenticated using (((( SELECT auth.uid() AS uid) = user_id) OR ( SELECT private.is_admin() AS is_admin)));
create policy "cashout_requests_update_own_or_admin" on public.coin_cashout_requests as permissive for update to authenticated using (((( SELECT auth.uid() AS uid) = user_id) OR ( SELECT private.is_admin() AS is_admin))) with check (((( SELECT auth.uid() AS uid) = user_id) OR ( SELECT private.is_admin() AS is_admin)));
create policy "coin_contacts_insert_own" on public.coin_listing_contacts as permissive for insert to authenticated with check ((( SELECT auth.uid() AS uid) = user_id));
create policy "coin_contacts_update_own_or_admin" on public.coin_listing_contacts as permissive for update to authenticated using (((( SELECT auth.uid() AS uid) = user_id) OR ( SELECT private.is_admin() AS is_admin))) with check (((( SELECT auth.uid() AS uid) = user_id) OR ( SELECT private.is_admin() AS is_admin)));
create policy "coin_listings_delete" on public.coin_listings as permissive for delete to authenticated using (((( SELECT auth.uid() AS uid) = user_id) OR ( SELECT private.is_admin() AS is_admin)));
create policy "coin_listings_insert" on public.coin_listings as permissive for insert to authenticated with check ((( SELECT auth.uid() AS uid) = user_id));
create policy "coin_listings_select" on public.coin_listings as permissive for select to anon, authenticated using (true);
create policy "coin_listings_update" on public.coin_listings as permissive for update to authenticated using (((( SELECT auth.uid() AS uid) = user_id) OR ( SELECT private.is_admin() AS is_admin))) with check (((( SELECT auth.uid() AS uid) = user_id) OR ( SELECT private.is_admin() AS is_admin)));
create policy "dm_messages_select" on public.dm_messages as permissive for select to authenticated using ((EXISTS ( SELECT 1
   FROM dm_threads t
  WHERE ((t.id = dm_messages.thread_id) AND ((( SELECT auth.uid() AS uid) = t.founder_id) OR (( SELECT auth.uid() AS uid) = t.counterpart_id))))));
create policy "dm_threads_select" on public.dm_threads as permissive for select to authenticated using (((( SELECT auth.uid() AS uid) = founder_id) OR (( SELECT auth.uid() AS uid) = counterpart_id)));
create policy "dm_threads_update" on public.dm_threads as permissive for update to authenticated using (((( SELECT auth.uid() AS uid) = founder_id) OR (( SELECT auth.uid() AS uid) = counterpart_id))) with check (((( SELECT auth.uid() AS uid) = founder_id) OR (( SELECT auth.uid() AS uid) = counterpart_id)));
create policy "giveaway_entries_insert" on public.giveaway_entries as permissive for insert to authenticated with check ((( SELECT auth.uid() AS uid) = user_id));
create policy "giveaway_entries_select" on public.giveaway_entries as permissive for select to anon, authenticated using (true);
create policy "giveaways_insert_admin" on public.giveaways as permissive for insert to authenticated with check (( SELECT private.is_admin() AS is_admin));
create policy "giveaways_select" on public.giveaways as permissive for select to anon, authenticated using (true);
create policy "giveaways_update_admin" on public.giveaways as permissive for update to authenticated using (( SELECT private.is_admin() AS is_admin)) with check (( SELECT private.is_admin() AS is_admin));
create policy "help_requests_insert" on public.help_requests as permissive for insert to authenticated with check ((( SELECT auth.uid() AS uid) = user_id));
create policy "help_requests_select" on public.help_requests as permissive for select to anon using ((is_public = true));
create policy "help_requests_select_own_or_staff" on public.help_requests as permissive for select to authenticated using (((is_public = true) OR (( SELECT auth.uid() AS uid) = user_id) OR ( SELECT private.is_staff() AS is_staff)));
create policy "help_requests_update_staff" on public.help_requests as permissive for update to authenticated using (( SELECT private.is_staff() AS is_staff)) with check (( SELECT private.is_staff() AS is_staff));
create policy "live_chat_delete_staff" on public.live_chat_messages as permissive for delete to authenticated using (((( SELECT auth.uid() AS uid) = user_id) OR ( SELECT private.is_staff() AS is_staff)));
create policy "live_chat_insert" on public.live_chat_messages as permissive for insert to authenticated with check ((( SELECT auth.uid() AS uid) = user_id));
create policy "live_chat_select" on public.live_chat_messages as permissive for select to anon, authenticated using (true);
create policy "missions_insert_admin" on public.missions as permissive for insert to authenticated with check (( SELECT private.is_admin() AS is_admin));
create policy "missions_select" on public.missions as permissive for select to anon, authenticated using (true);
create policy "post_comments_delete" on public.post_comments as permissive for delete to authenticated using (((( SELECT auth.uid() AS uid) = author_id) OR ( SELECT private.is_staff() AS is_staff)));
create policy "post_comments_insert" on public.post_comments as permissive for insert to authenticated with check ((( SELECT auth.uid() AS uid) = author_id));
create policy "post_comments_select" on public.post_comments as permissive for select to anon, authenticated using (true);
create policy "post_likes_delete" on public.post_likes as permissive for delete to authenticated using ((( SELECT auth.uid() AS uid) = user_id));
create policy "post_likes_insert" on public.post_likes as permissive for insert to authenticated with check ((( SELECT auth.uid() AS uid) = user_id));
create policy "post_likes_select" on public.post_likes as permissive for select to anon, authenticated using (true);
create policy "post_media_delete_staff" on public.post_media as permissive for delete to authenticated using ((EXISTS ( SELECT 1
   FROM posts p
  WHERE ((p.id = post_media.post_id) AND ((p.author_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_staff() AS is_staff))))));
create policy "post_media_select" on public.post_media as permissive for select to anon, authenticated using (true);
create policy "posts_select" on public.posts as permissive for select to anon, authenticated using (true);
create policy "profiles_insert_own" on public.profiles as permissive for insert to authenticated with check ((( SELECT auth.uid() AS uid) = id));
create policy "profiles_select" on public.profiles as permissive for select to anon, authenticated using (true);
create policy "profiles_update_own_or_admin" on public.profiles as permissive for update to authenticated using (((( SELECT auth.uid() AS uid) = id) OR ( SELECT private.is_admin() AS is_admin))) with check (((( SELECT auth.uid() AS uid) = id) OR ( SELECT private.is_admin() AS is_admin)));
create policy "recharge_pins_insert_admin" on public.recharge_pins as permissive for insert to authenticated with check (( SELECT private.is_admin() AS is_admin));
create policy "recharge_pins_select_winner_or_admin" on public.recharge_pins as permissive for select to authenticated using (((( SELECT auth.uid() AS uid) = winner_user_id) OR ( SELECT private.is_admin() AS is_admin)));
create policy "recharge_pins_update_winner_or_admin" on public.recharge_pins as permissive for update to authenticated using (((( SELECT auth.uid() AS uid) = winner_user_id) OR ( SELECT private.is_admin() AS is_admin))) with check (((( SELECT auth.uid() AS uid) = winner_user_id) OR ( SELECT private.is_admin() AS is_admin)));
create policy "tiktok_tutorials_delete_admin" on public.tiktok_tutorials as permissive for delete to authenticated using (( SELECT private.is_admin() AS is_admin));
create policy "tiktok_tutorials_select" on public.tiktok_tutorials as permissive for select to anon, authenticated using (true);
create policy "tiktok_tutorials_update_admin" on public.tiktok_tutorials as permissive for update to authenticated using (( SELECT private.is_admin() AS is_admin)) with check (( SELECT private.is_admin() AS is_admin));
create policy "tiktok_tutorials_write_admin" on public.tiktok_tutorials as permissive for insert to authenticated with check (( SELECT private.is_admin() AS is_admin));
create policy "user_missions_insert_own" on public.user_missions as permissive for insert to authenticated with check ((( SELECT auth.uid() AS uid) = user_id));
create policy "user_missions_select_own" on public.user_missions as permissive for select to authenticated using (((( SELECT auth.uid() AS uid) = user_id) OR ( SELECT private.is_admin() AS is_admin)));
create policy "verification_requests_insert" on public.verification_requests as permissive for insert to authenticated with check ((( SELECT auth.uid() AS uid) = user_id));
create policy "verification_requests_select" on public.verification_requests as permissive for select to authenticated using (((( SELECT auth.uid() AS uid) = user_id) OR ( SELECT private.is_admin() AS is_admin)));
create policy "verification_requests_update_admin" on public.verification_requests as permissive for update to authenticated using (( SELECT private.is_admin() AS is_admin)) with check (( SELECT private.is_admin() AS is_admin));
CREATE TRIGGER trg_reward_birthday_wish AFTER INSERT ON public.birthday_wishes FOR EACH ROW EXECUTE FUNCTION private.reward_birthday_wish();
CREATE TRIGGER trg_box_votes_count AFTER INSERT OR DELETE ON public.box_votes FOR EACH ROW EXECUTE FUNCTION private.sync_box_votes_count();
CREATE TRIGGER trg_guard_cashout_request BEFORE UPDATE ON public.coin_cashout_requests FOR EACH ROW EXECUTE FUNCTION private.guard_cashout_request_fields();
CREATE TRIGGER trg_price_cashout_request BEFORE INSERT ON public.coin_cashout_requests FOR EACH ROW EXECUTE FUNCTION private.price_cashout_request();
CREATE TRIGGER trg_guard_coin_vendor_flag BEFORE INSERT OR UPDATE ON public.coin_listings FOR EACH ROW EXECUTE FUNCTION private.guard_coin_listing_vendor_flag();
CREATE TRIGGER trg_sync_dm_preview AFTER INSERT ON public.dm_messages FOR EACH ROW EXECUTE FUNCTION private.sync_dm_thread_preview();
CREATE TRIGGER trg_post_comments_count AFTER INSERT OR DELETE ON public.post_comments FOR EACH ROW EXECUTE FUNCTION private.sync_post_comments_count();
CREATE TRIGGER trg_post_likes_count AFTER INSERT OR DELETE ON public.post_likes FOR EACH ROW EXECUTE FUNCTION private.sync_post_likes_count();

-- Foreign keys
alter table private.trailer_engagement_hourly add constraint trailer_engagement_hourly_trailer_id_fkey FOREIGN KEY (trailer_id) REFERENCES movie_trailers(id) ON DELETE CASCADE;
alter table private.trc_raffle_draw_secrets add constraint trc_raffle_draw_secrets_draw_id_fkey FOREIGN KEY (draw_id) REFERENCES trc_raffle_draws(id) ON DELETE RESTRICT;
alter table public.ad_campaigns add constraint ad_campaigns_partner_id_fkey FOREIGN KEY (partner_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.ad_inquiries add constraint ad_inquiries_submitted_by_fkey FOREIGN KEY (submitted_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.affiliate_communities add constraint affiliate_communities_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.affiliate_community_members add constraint affiliate_community_members_affiliate_id_fkey FOREIGN KEY (affiliate_id) REFERENCES affiliate_communities(id) ON DELETE CASCADE;
alter table public.affiliate_community_members add constraint affiliate_community_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.affiliate_moderators add constraint affiliate_moderators_added_by_fkey FOREIGN KEY (added_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.affiliate_moderators add constraint affiliate_moderators_affiliate_id_fkey FOREIGN KEY (affiliate_id) REFERENCES affiliate_communities(id) ON DELETE CASCADE;
alter table public.affiliate_moderators add constraint affiliate_moderators_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.albums add constraint albums_affiliate_id_fkey FOREIGN KEY (affiliate_id) REFERENCES affiliate_communities(id) ON DELETE CASCADE;
alter table public.albums add constraint albums_author_id_fkey FOREIGN KEY (author_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.birthday_wishes add constraint birthday_wishes_celebrant_id_fkey FOREIGN KEY (celebrant_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.birthday_wishes add constraint birthday_wishes_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.box_applications add constraint box_applications_beneficiary_profile_id_fkey FOREIGN KEY (beneficiary_profile_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.box_applications add constraint box_applications_event_id_fkey FOREIGN KEY (event_id) REFERENCES box_events(id) ON DELETE CASCADE;
alter table public.box_applications add constraint box_applications_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.box_entry_features add constraint box_entry_features_application_id_fkey FOREIGN KEY (application_id) REFERENCES box_applications(id) ON DELETE CASCADE;
alter table public.box_entry_features add constraint box_entry_features_event_id_fkey FOREIGN KEY (event_id) REFERENCES box_events(id) ON DELETE CASCADE;
alter table public.box_entry_features add constraint box_entry_features_featured_by_user_id_fkey FOREIGN KEY (featured_by_user_id) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.box_events add constraint box_events_affiliate_id_fkey FOREIGN KEY (affiliate_id) REFERENCES affiliate_communities(id) ON DELETE CASCADE;
alter table public.box_events add constraint box_events_category_id_fkey FOREIGN KEY (category_id) REFERENCES box_categories(id) ON DELETE CASCADE;
alter table public.box_events add constraint box_events_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.box_events add constraint box_events_sponsor_partner_id_fkey FOREIGN KEY (sponsor_partner_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.box_support_events add constraint box_support_events_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.box_support_events add constraint box_support_events_application_id_fkey FOREIGN KEY (application_id) REFERENCES box_applications(id) ON DELETE CASCADE;
alter table public.box_support_events add constraint box_support_events_event_id_fkey FOREIGN KEY (event_id) REFERENCES box_events(id) ON DELETE CASCADE;
alter table public.box_support_events add constraint box_support_events_gift_id_fkey FOREIGN KEY (gift_id) REFERENCES trc_gifts(id) ON DELETE SET NULL;
alter table public.box_votes add constraint box_votes_application_id_fkey FOREIGN KEY (application_id) REFERENCES box_applications(id) ON DELETE CASCADE;
alter table public.box_votes add constraint box_votes_event_id_fkey FOREIGN KEY (event_id) REFERENCES box_events(id) ON DELETE CASCADE;
alter table public.box_votes add constraint box_votes_voter_id_fkey FOREIGN KEY (voter_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.broadcasts add constraint broadcasts_author_id_fkey FOREIGN KEY (author_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.coaching_bookings add constraint coaching_bookings_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.coaching_bookings add constraint coaching_bookings_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.coin_cashout_requests add constraint coin_cashout_requests_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.coin_cashout_requests add constraint coin_cashout_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.coin_listing_contacts add constraint coin_listing_contacts_listing_id_fkey FOREIGN KEY (listing_id) REFERENCES coin_listings(id) ON DELETE CASCADE;
alter table public.coin_listing_contacts add constraint coin_listing_contacts_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.coin_listings add constraint coin_listings_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.coin_trade_pings add constraint coin_trade_pings_initiator_id_fkey FOREIGN KEY (initiator_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.coin_trade_pings add constraint coin_trade_pings_listing_id_fkey FOREIGN KEY (listing_id) REFERENCES coin_listings(id) ON DELETE CASCADE;
alter table public.coin_trade_pings add constraint coin_trade_pings_trader_id_fkey FOREIGN KEY (trader_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.coin_trader_payments add constraint coin_trader_payments_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.coin_trader_payments add constraint coin_trader_payments_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.coin_trader_subscriptions add constraint coin_trader_subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.dm_messages add constraint dm_messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.dm_messages add constraint dm_messages_thread_id_fkey FOREIGN KEY (thread_id) REFERENCES dm_threads(id) ON DELETE CASCADE;
alter table public.dm_threads add constraint dm_threads_affiliate_id_fkey FOREIGN KEY (affiliate_id) REFERENCES affiliate_communities(id) ON DELETE SET NULL;
alter table public.dm_threads add constraint dm_threads_counterpart_id_fkey FOREIGN KEY (counterpart_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.dm_threads add constraint dm_threads_founder_id_fkey FOREIGN KEY (founder_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.follow_train_entries add constraint follow_train_entries_affiliate_id_fkey FOREIGN KEY (affiliate_id) REFERENCES affiliate_communities(id) ON DELETE CASCADE;
alter table public.follow_train_entries add constraint follow_train_entries_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.follow_train_pledges add constraint follow_train_pledges_entry_id_fkey FOREIGN KEY (entry_id) REFERENCES follow_train_entries(id) ON DELETE CASCADE;
alter table public.follow_train_pledges add constraint follow_train_pledges_follower_user_id_fkey FOREIGN KEY (follower_user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.giveaway_entries add constraint giveaway_entries_giveaway_id_fkey FOREIGN KEY (giveaway_id) REFERENCES giveaways(id) ON DELETE CASCADE;
alter table public.giveaway_entries add constraint giveaway_entries_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.giveaways add constraint giveaways_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.giveaways add constraint giveaways_sponsor_partner_id_fkey FOREIGN KEY (sponsor_partner_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.help_requests add constraint help_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.live_alert_subscribers add constraint live_alert_subscribers_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.live_alerts add constraint live_alerts_sent_by_fkey FOREIGN KEY (sent_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.live_chat_messages add constraint live_chat_messages_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.live_interactive_sessions add constraint live_interactive_sessions_affiliate_id_fkey FOREIGN KEY (affiliate_id) REFERENCES affiliate_communities(id) ON DELETE CASCADE;
alter table public.live_interactive_sessions add constraint live_interactive_sessions_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.live_interactive_votes add constraint live_interactive_votes_session_id_fkey FOREIGN KEY (session_id) REFERENCES live_interactive_sessions(id) ON DELETE CASCADE;
alter table public.live_interactive_votes add constraint live_interactive_votes_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.member_audience_crm add constraint member_audience_crm_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.missions add constraint missions_sponsor_partner_id_fkey FOREIGN KEY (sponsor_partner_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.movie_trailer_likes add constraint movie_trailer_likes_trailer_id_fkey FOREIGN KEY (trailer_id) REFERENCES movie_trailers(id) ON DELETE CASCADE;
alter table public.movie_trailer_likes add constraint movie_trailer_likes_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.movie_trailers add constraint movie_trailers_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.post_comments add constraint post_comments_author_id_fkey FOREIGN KEY (author_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.post_comments add constraint post_comments_post_id_fkey FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE;
alter table public.post_likes add constraint post_likes_post_id_fkey FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE;
alter table public.post_likes add constraint post_likes_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.post_media add constraint post_media_album_id_fkey FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE SET NULL;
alter table public.post_media add constraint post_media_post_id_fkey FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE;
alter table public.posts add constraint posts_affiliate_id_fkey FOREIGN KEY (affiliate_id) REFERENCES affiliate_communities(id) ON DELETE CASCADE;
alter table public.posts add constraint posts_album_id_fkey FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE SET NULL;
alter table public.posts add constraint posts_author_id_fkey FOREIGN KEY (author_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.profiles add constraint profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.profiles add constraint profiles_referred_by_fkey FOREIGN KEY (referred_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.quiz_questions add constraint quiz_questions_session_id_fkey FOREIGN KEY (session_id) REFERENCES quiz_sessions(id) ON DELETE CASCADE;
alter table public.quiz_responses add constraint quiz_responses_question_id_fkey FOREIGN KEY (question_id) REFERENCES quiz_questions(id) ON DELETE CASCADE;
alter table public.quiz_responses add constraint quiz_responses_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.quiz_scores add constraint quiz_scores_session_id_fkey FOREIGN KEY (session_id) REFERENCES quiz_sessions(id) ON DELETE CASCADE;
alter table public.quiz_scores add constraint quiz_scores_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.quiz_sessions add constraint quiz_sessions_affiliate_id_fkey FOREIGN KEY (affiliate_id) REFERENCES affiliate_communities(id) ON DELETE CASCADE;
alter table public.quiz_sessions add constraint quiz_sessions_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.recharge_pins add constraint recharge_pins_giveaway_id_fkey FOREIGN KEY (giveaway_id) REFERENCES giveaways(id) ON DELETE CASCADE;
alter table public.recharge_pins add constraint recharge_pins_winner_user_id_fkey FOREIGN KEY (winner_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.tiktok_gift_events add constraint tiktok_gift_events_affiliate_id_fkey FOREIGN KEY (affiliate_id) REFERENCES affiliate_communities(id) ON DELETE CASCADE;
alter table public.tiktok_gift_events add constraint tiktok_gift_events_sender_user_id_fkey FOREIGN KEY (sender_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.tiktok_tutorials add constraint tiktok_tutorials_author_id_fkey FOREIGN KEY (author_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_affiliate_gifter_placements add constraint trc_affiliate_gifter_placements_affiliate_id_fkey FOREIGN KEY (affiliate_id) REFERENCES affiliate_communities(id) ON DELETE CASCADE;
alter table public.trc_affiliate_gifter_placements add constraint trc_affiliate_gifter_placements_gifter_profile_id_fkey FOREIGN KEY (gifter_profile_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_campaign_review_events add constraint trc_campaign_review_events_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_campaign_review_events add constraint trc_campaign_review_events_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES trc_promotional_campaigns(id) ON DELETE CASCADE;
alter table public.trc_campaign_review_events add constraint trc_campaign_review_events_submission_id_fkey FOREIGN KEY (submission_id) REFERENCES trc_campaign_submissions(id) ON DELETE CASCADE;
alter table public.trc_campaign_status_history add constraint trc_campaign_status_history_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_campaign_status_history add constraint trc_campaign_status_history_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES trc_promotional_campaigns(id) ON DELETE CASCADE;
alter table public.trc_campaign_submissions add constraint trc_campaign_submissions_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES trc_promotional_campaigns(id) ON DELETE CASCADE;
alter table public.trc_campaign_submissions add constraint trc_campaign_submissions_receipt_id_fkey FOREIGN KEY (receipt_id) REFERENCES trc_promotional_campaign_receipts(id) ON DELETE SET NULL;
alter table public.trc_campaign_submissions add constraint trc_campaign_submissions_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_campaign_submissions add constraint trc_campaign_submissions_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_coin_accounts add constraint trc_coin_accounts_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_coin_audit_events add constraint trc_coin_audit_events_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_coin_audit_events add constraint trc_coin_audit_events_subject_user_id_fkey FOREIGN KEY (subject_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_coin_balance_projections add constraint trc_coin_balance_projections_account_id_fkey FOREIGN KEY (account_id) REFERENCES trc_coin_accounts(id) ON DELETE CASCADE;
alter table public.trc_coin_buyback_orders add constraint trc_coin_buyback_orders_confirmed_by_fkey FOREIGN KEY (confirmed_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_coin_buyback_orders add constraint trc_coin_buyback_orders_reservation_txn_id_fkey FOREIGN KEY (reservation_txn_id) REFERENCES trc_coin_transactions(id);
alter table public.trc_coin_buyback_orders add constraint trc_coin_buyback_orders_settlement_txn_id_fkey FOREIGN KEY (settlement_txn_id) REFERENCES trc_coin_transactions(id);
alter table public.trc_coin_buyback_orders add constraint trc_coin_buyback_orders_trader_user_id_fkey FOREIGN KEY (trader_user_id) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_coin_entries add constraint trc_coin_entries_account_id_fkey FOREIGN KEY (account_id) REFERENCES trc_coin_accounts(id) ON DELETE RESTRICT;
alter table public.trc_coin_entries add constraint trc_coin_entries_transaction_id_fkey FOREIGN KEY (transaction_id) REFERENCES trc_coin_transactions(id) ON DELETE RESTRICT;
alter table public.trc_coin_finance_settings add constraint trc_coin_finance_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_coin_opening_inventory add constraint trc_coin_opening_inventory_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_coin_opening_inventory add constraint trc_coin_opening_inventory_ledger_transaction_id_fkey FOREIGN KEY (ledger_transaction_id) REFERENCES trc_coin_transactions(id) ON DELETE RESTRICT;
alter table public.trc_coin_payment_events add constraint trc_coin_payment_events_purchase_order_id_fkey FOREIGN KEY (purchase_order_id) REFERENCES trc_coin_purchase_orders(id) ON DELETE SET NULL;
alter table public.trc_coin_purchase_orders add constraint trc_coin_purchase_orders_reservation_txn_id_fkey FOREIGN KEY (reservation_txn_id) REFERENCES trc_coin_transactions(id);
alter table public.trc_coin_purchase_orders add constraint trc_coin_purchase_orders_settlement_txn_id_fkey FOREIGN KEY (settlement_txn_id) REFERENCES trc_coin_transactions(id);
alter table public.trc_coin_purchase_orders add constraint trc_coin_purchase_orders_trader_user_id_fkey FOREIGN KEY (trader_user_id) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_coin_transactions add constraint trc_coin_transactions_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_coin_transactions add constraint trc_coin_transactions_counterparty_user_id_fkey FOREIGN KEY (counterparty_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_coin_treasury_pending_approvals add constraint trc_coin_treasury_pending_approvals_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_coin_treasury_pending_approvals add constraint trc_coin_treasury_pending_approvals_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES trc_coin_treasury_permissions(id) ON DELETE SET NULL;
alter table public.trc_coin_treasury_pending_approvals add constraint trc_coin_treasury_pending_approvals_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_coin_treasury_pending_approvals add constraint trc_coin_treasury_pending_approvals_to_user_id_fkey FOREIGN KEY (to_user_id) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_coin_treasury_pending_approvals add constraint trc_coin_treasury_pending_approvals_transfer_txn_id_fkey FOREIGN KEY (transfer_txn_id) REFERENCES trc_coin_transactions(id);
alter table public.trc_coin_treasury_permissions add constraint trc_coin_treasury_permissions_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_coin_treasury_permissions add constraint trc_coin_treasury_permissions_grantee_user_id_fkey FOREIGN KEY (grantee_user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_comm_consent_events add constraint trc_comm_consent_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_comm_messages add constraint trc_comm_messages_recipient_user_id_fkey FOREIGN KEY (recipient_user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_comm_phone_challenges add constraint trc_comm_phone_challenges_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_comm_phone_otp_requests add constraint trc_comm_phone_otp_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_comm_preferences add constraint trc_comm_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_comm_user_daily add constraint trc_comm_user_daily_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_company_treasury_events add constraint trc_company_treasury_events_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_company_treasury_events add constraint trc_company_treasury_events_ledger_transaction_id_fkey FOREIGN KEY (ledger_transaction_id) REFERENCES trc_coin_transactions(id) ON DELETE RESTRICT;
alter table public.trc_company_treasury_events add constraint trc_company_treasury_events_sponsor_id_fkey FOREIGN KEY (sponsor_id) REFERENCES trc_sponsors(id) ON DELETE RESTRICT;
alter table public.trc_daily_promotional_claims add constraint trc_daily_promotional_claims_ledger_transaction_id_fkey FOREIGN KEY (ledger_transaction_id) REFERENCES trc_coin_transactions(id) ON DELETE RESTRICT;
alter table public.trc_daily_promotional_claims add constraint trc_daily_promotional_claims_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_finance_test_accounts add constraint trc_finance_test_accounts_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_finance_test_accounts add constraint trc_finance_test_accounts_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_gift_programmes add constraint trc_gift_programmes_box_event_id_fkey FOREIGN KEY (box_event_id) REFERENCES box_events(id) ON DELETE SET NULL;
alter table public.trc_gifts add constraint trc_gifts_beneficiary_profile_id_fkey FOREIGN KEY (beneficiary_profile_id) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_gifts add constraint trc_gifts_box_application_id_fkey FOREIGN KEY (box_application_id) REFERENCES box_applications(id) ON DELETE SET NULL;
alter table public.trc_gifts add constraint trc_gifts_box_event_id_fkey FOREIGN KEY (box_event_id) REFERENCES box_events(id) ON DELETE SET NULL;
alter table public.trc_gifts add constraint trc_gifts_host_user_id_fkey FOREIGN KEY (host_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_gifts add constraint trc_gifts_ledger_transaction_id_fkey FOREIGN KEY (ledger_transaction_id) REFERENCES trc_coin_transactions(id) ON DELETE RESTRICT;
alter table public.trc_gifts add constraint trc_gifts_posted_by_user_id_fkey FOREIGN KEY (posted_by_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_gifts add constraint trc_gifts_programme_id_fkey FOREIGN KEY (programme_id) REFERENCES trc_gift_programmes(id) ON DELETE SET NULL;
alter table public.trc_gifts add constraint trc_gifts_sender_user_id_fkey FOREIGN KEY (sender_user_id) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_media_upload_intents add constraint trc_media_upload_intents_uploader_user_id_fkey FOREIGN KEY (uploader_user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_media_verifications add constraint trc_media_verifications_consumed_by_application_id_fkey FOREIGN KEY (consumed_by_application_id) REFERENCES box_applications(id) ON DELETE SET NULL;
alter table public.trc_media_verifications add constraint trc_media_verifications_intent_id_fkey FOREIGN KEY (intent_id) REFERENCES trc_media_upload_intents(id) ON DELETE RESTRICT;
alter table public.trc_media_verifications add constraint trc_media_verifications_uploader_user_id_fkey FOREIGN KEY (uploader_user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_notifications add constraint trc_notifications_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_notifications add constraint trc_notifications_recipient_user_id_fkey FOREIGN KEY (recipient_user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_p2p_disputes add constraint trc_p2p_disputes_opened_by_fkey FOREIGN KEY (opened_by) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_p2p_disputes add constraint trc_p2p_disputes_order_id_fkey FOREIGN KEY (order_id) REFERENCES trc_p2p_orders(id) ON DELETE CASCADE;
alter table public.trc_p2p_disputes add constraint trc_p2p_disputes_resolution_txn_id_fkey FOREIGN KEY (resolution_txn_id) REFERENCES trc_coin_transactions(id);
alter table public.trc_p2p_disputes add constraint trc_p2p_disputes_resolver_id_fkey FOREIGN KEY (resolver_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_p2p_orders add constraint trc_p2p_orders_customer_user_id_fkey FOREIGN KEY (customer_user_id) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_p2p_orders add constraint trc_p2p_orders_lock_txn_id_fkey FOREIGN KEY (lock_txn_id) REFERENCES trc_coin_transactions(id);
alter table public.trc_p2p_orders add constraint trc_p2p_orders_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES trc_trader_offers(id) ON DELETE RESTRICT;
alter table public.trc_p2p_orders add constraint trc_p2p_orders_release_txn_id_fkey FOREIGN KEY (release_txn_id) REFERENCES trc_coin_transactions(id);
alter table public.trc_p2p_orders add constraint trc_p2p_orders_trader_user_id_fkey FOREIGN KEY (trader_user_id) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_p2p_ratings add constraint trc_p2p_ratings_order_id_fkey FOREIGN KEY (order_id) REFERENCES trc_p2p_orders(id) ON DELETE CASCADE;
alter table public.trc_p2p_ratings add constraint trc_p2p_ratings_ratee_user_id_fkey FOREIGN KEY (ratee_user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_p2p_ratings add constraint trc_p2p_ratings_rater_user_id_fkey FOREIGN KEY (rater_user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_page_follows add constraint trc_page_follows_follower_user_id_fkey FOREIGN KEY (follower_user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_promotional_campaign_receipts add constraint trc_promotional_campaign_receipts_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES trc_promotional_campaigns(id) ON DELETE CASCADE;
alter table public.trc_promotional_campaign_receipts add constraint trc_promotional_campaign_receipts_ledger_transaction_id_fkey FOREIGN KEY (ledger_transaction_id) REFERENCES trc_coin_transactions(id) ON DELETE SET NULL;
alter table public.trc_promotional_campaign_receipts add constraint trc_promotional_campaign_receipts_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_promotional_campaigns add constraint trc_promotional_campaigns_closed_by_fkey FOREIGN KEY (closed_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_promotional_campaigns add constraint trc_promotional_campaigns_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_push_subscriptions add constraint trc_push_subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_raffle_draw_instances add constraint trc_raffle_draw_instances_draw_id_fkey FOREIGN KEY (draw_id) REFERENCES trc_raffle_draws(id) ON DELETE RESTRICT;
alter table public.trc_raffle_draw_instances add constraint trc_raffle_draw_instances_template_weekday_fkey FOREIGN KEY (template_weekday) REFERENCES trc_raffle_templates(weekday);
alter table public.trc_raffle_purchases add constraint trc_raffle_purchases_alloc_txn_id_fkey FOREIGN KEY (alloc_txn_id) REFERENCES trc_coin_transactions(id);
alter table public.trc_raffle_purchases add constraint trc_raffle_purchases_draw_id_fkey FOREIGN KEY (draw_id) REFERENCES trc_raffle_draws(id) ON DELETE RESTRICT;
alter table public.trc_raffle_purchases add constraint trc_raffle_purchases_entry_txn_id_fkey FOREIGN KEY (entry_txn_id) REFERENCES trc_coin_transactions(id);
alter table public.trc_raffle_purchases add constraint trc_raffle_purchases_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_raffle_results add constraint trc_raffle_results_draw_id_fkey FOREIGN KEY (draw_id) REFERENCES trc_raffle_draws(id) ON DELETE CASCADE;
alter table public.trc_raffle_results add constraint trc_raffle_results_payout_txn_id_fkey FOREIGN KEY (payout_txn_id) REFERENCES trc_coin_transactions(id);
alter table public.trc_raffle_results add constraint trc_raffle_results_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES trc_raffle_tickets(id) ON DELETE RESTRICT;
alter table public.trc_raffle_results add constraint trc_raffle_results_winner_user_id_fkey FOREIGN KEY (winner_user_id) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_raffle_sponsor_permissions add constraint trc_raffle_sponsor_permissions_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_raffle_sponsor_permissions add constraint trc_raffle_sponsor_permissions_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_raffle_sponsorships add constraint trc_raffle_sponsorships_funded_by_user_id_fkey FOREIGN KEY (funded_by_user_id) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_raffle_sponsorships add constraint trc_raffle_sponsorships_ledger_transaction_id_fkey FOREIGN KEY (ledger_transaction_id) REFERENCES trc_coin_transactions(id) ON DELETE RESTRICT;
alter table public.trc_raffle_sponsorships add constraint trc_raffle_sponsorships_raffle_draw_id_fkey FOREIGN KEY (raffle_draw_id) REFERENCES trc_raffle_draws(id) ON DELETE RESTRICT;
alter table public.trc_raffle_sponsorships add constraint trc_raffle_sponsorships_sponsor_id_fkey FOREIGN KEY (sponsor_id) REFERENCES trc_sponsors(id) ON DELETE SET NULL;
alter table public.trc_raffle_sponsorships add constraint trc_raffle_sponsorships_sponsor_profile_id_fkey FOREIGN KEY (sponsor_profile_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_raffle_sponsorships add constraint trc_raffle_sponsorships_submitted_by_user_id_fkey FOREIGN KEY (submitted_by_user_id) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_raffle_ticket_snapshots add constraint trc_raffle_ticket_snapshots_draw_id_fkey FOREIGN KEY (draw_id) REFERENCES trc_raffle_draws(id) ON DELETE RESTRICT;
alter table public.trc_raffle_ticket_snapshots add constraint trc_raffle_ticket_snapshots_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES trc_raffle_tickets(id) ON DELETE RESTRICT;
alter table public.trc_raffle_ticket_snapshots add constraint trc_raffle_ticket_snapshots_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_raffle_tickets add constraint trc_raffle_tickets_draw_id_fkey FOREIGN KEY (draw_id) REFERENCES trc_raffle_draws(id) ON DELETE RESTRICT;
alter table public.trc_raffle_tickets add constraint trc_raffle_tickets_purchase_txn_id_fkey FOREIGN KEY (purchase_txn_id) REFERENCES trc_coin_transactions(id);
alter table public.trc_raffle_tickets add constraint trc_raffle_tickets_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE RESTRICT;
alter table public.trc_share_events add constraint trc_share_events_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_sponsor_operators add constraint trc_sponsor_operators_sponsor_id_fkey FOREIGN KEY (sponsor_id) REFERENCES trc_sponsors(id) ON DELETE CASCADE;
alter table public.trc_sponsor_operators add constraint trc_sponsor_operators_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_sponsors add constraint trc_sponsors_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_trader_documents add constraint trc_trader_documents_trader_profile_id_fkey FOREIGN KEY (trader_profile_id) REFERENCES trc_trader_profiles(id) ON DELETE CASCADE;
alter table public.trc_trader_offer_rate_audit add constraint trc_trader_offer_rate_audit_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_trader_offer_rate_audit add constraint trc_trader_offer_rate_audit_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES trc_trader_offers(id) ON DELETE CASCADE;
alter table public.trc_trader_offers add constraint trc_trader_offers_trader_profile_id_fkey FOREIGN KEY (trader_profile_id) REFERENCES trc_trader_profiles(id) ON DELETE CASCADE;
alter table public.trc_trader_offers add constraint trc_trader_offers_trader_user_id_fkey FOREIGN KEY (trader_user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_trader_profiles add constraint trc_trader_profiles_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_trader_profiles add constraint trc_trader_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.trc_trader_review_events add constraint trc_trader_review_events_reviewer_id_fkey FOREIGN KEY (reviewer_id) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.trc_trader_review_events add constraint trc_trader_review_events_trader_profile_id_fkey FOREIGN KEY (trader_profile_id) REFERENCES trc_trader_profiles(id) ON DELETE CASCADE;
alter table public.user_missions add constraint user_missions_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES missions(id) ON DELETE CASCADE;
alter table public.user_missions add constraint user_missions_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.verification_requests add constraint verification_requests_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.verification_requests add constraint verification_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;

-- Row level security
alter table private.counter_hourly_hits enable row level security;
alter table private.trailer_engagement_hourly enable row level security;
alter table public.ad_campaigns enable row level security;
alter table public.ad_inquiries enable row level security;
alter table public.affiliate_communities enable row level security;
alter table public.affiliate_community_members enable row level security;
alter table public.affiliate_moderators enable row level security;
alter table public.albums enable row level security;
alter table public.birthday_wishes enable row level security;
alter table public.box_applications enable row level security;
alter table public.box_categories enable row level security;
alter table public.box_entry_features enable row level security;
alter table public.box_events enable row level security;
alter table public.box_support_events enable row level security;
alter table public.box_votes enable row level security;
alter table public.broadcasts enable row level security;
alter table public.cashout_settings enable row level security;
alter table public.clan_settings enable row level security;
alter table public.coaching_bookings enable row level security;
alter table public.coin_cashout_requests enable row level security;
alter table public.coin_listing_contacts enable row level security;
alter table public.coin_listings enable row level security;
alter table public.coin_subscription_settings enable row level security;
alter table public.coin_trade_pings enable row level security;
alter table public.coin_trader_payments enable row level security;
alter table public.coin_trader_subscriptions enable row level security;
alter table public.dm_messages enable row level security;
alter table public.dm_threads enable row level security;
alter table public.follow_train_entries enable row level security;
alter table public.follow_train_pledges enable row level security;
alter table public.giveaway_entries enable row level security;
alter table public.giveaways enable row level security;
alter table public.help_requests enable row level security;
alter table public.live_alert_subscribers enable row level security;
alter table public.live_alerts enable row level security;
alter table public.live_chat_messages enable row level security;
alter table public.live_interactive_sessions enable row level security;
alter table public.live_interactive_votes enable row level security;
alter table public.member_audience_crm enable row level security;
alter table public.missions enable row level security;
alter table public.movie_trailer_likes enable row level security;
alter table public.movie_trailers enable row level security;
alter table public.password_reset_requests enable row level security;
alter table public.post_comments enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_media enable row level security;
alter table public.posts enable row level security;
alter table public.profiles enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_responses enable row level security;
alter table public.quiz_scores enable row level security;
alter table public.quiz_sessions enable row level security;
alter table public.recharge_pins enable row level security;
alter table public.tiktok_gift_events enable row level security;
alter table public.tiktok_tutorials enable row level security;
alter table public.trc_affiliate_gifter_placements enable row level security;
alter table public.trc_campaign_review_events enable row level security;
alter table public.trc_campaign_status_history enable row level security;
alter table public.trc_campaign_submissions enable row level security;
alter table public.trc_coin_accounts enable row level security;
alter table public.trc_coin_audit_events enable row level security;
alter table public.trc_coin_balance_projections enable row level security;
alter table public.trc_coin_buyback_orders enable row level security;
alter table public.trc_coin_entries enable row level security;
alter table public.trc_coin_finance_settings enable row level security;
alter table public.trc_coin_opening_inventory enable row level security;
alter table public.trc_coin_payment_events enable row level security;
alter table public.trc_coin_purchase_orders enable row level security;
alter table public.trc_coin_transactions enable row level security;
alter table public.trc_coin_treasury_pending_approvals enable row level security;
alter table public.trc_coin_treasury_permissions enable row level security;
alter table public.trc_comm_consent_events enable row level security;
alter table public.trc_comm_messages enable row level security;
alter table public.trc_comm_phone_challenges enable row level security;
alter table public.trc_comm_phone_otp_requests enable row level security;
alter table public.trc_comm_preferences enable row level security;
alter table public.trc_comm_rate_card enable row level security;
alter table public.trc_comm_settings enable row level security;
alter table public.trc_comm_spend_daily enable row level security;
alter table public.trc_comm_user_daily enable row level security;
alter table public.trc_company_treasury_events enable row level security;
alter table public.trc_daily_promotional_claims enable row level security;
alter table public.trc_finance_job_runs enable row level security;
alter table public.trc_finance_test_accounts enable row level security;
alter table public.trc_gift_programmes enable row level security;
alter table public.trc_gifts enable row level security;
alter table public.trc_media_upload_intents enable row level security;
alter table public.trc_media_verifications enable row level security;
alter table public.trc_notifications enable row level security;
alter table public.trc_p2p_disputes enable row level security;
alter table public.trc_p2p_orders enable row level security;
alter table public.trc_p2p_ratings enable row level security;
alter table public.trc_page_follows enable row level security;
alter table public.trc_promotional_campaign_receipts enable row level security;
alter table public.trc_promotional_campaigns enable row level security;
alter table public.trc_push_subscriptions enable row level security;
alter table public.trc_raffle_draw_instances enable row level security;
alter table public.trc_raffle_draws enable row level security;
alter table public.trc_raffle_purchases enable row level security;
alter table public.trc_raffle_results enable row level security;
alter table public.trc_raffle_sponsor_permissions enable row level security;
alter table public.trc_raffle_sponsorships enable row level security;
alter table public.trc_raffle_templates enable row level security;
alter table public.trc_raffle_ticket_snapshots enable row level security;
alter table public.trc_raffle_tickets enable row level security;
alter table public.trc_share_events enable row level security;
alter table public.trc_sponsor_operators enable row level security;
alter table public.trc_sponsors enable row level security;
alter table public.trc_trader_documents enable row level security;
alter table public.trc_trader_offer_rate_audit enable row level security;
alter table public.trc_trader_offers enable row level security;
alter table public.trc_trader_profiles enable row level security;
alter table public.trc_trader_review_events enable row level security;
alter table public.user_missions enable row level security;
alter table public.verification_requests enable row level security;

