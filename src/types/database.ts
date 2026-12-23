export type ClanRole =
  | "mumcy_imisi"
  | "chief_moderator"
  | "moderator"
  | "gifter"
  | "partner"
  | "affiliate"
  | "member";

export interface BusinessProduct {
  name: string;
  price?: string;
  url?: string;
}

export interface SocialLinks {
  tiktok?: string;
  instagram?: string;
  whatsapp?: string;
  website?: string;
}

export interface ProfilePrivacySettings {
  show_age: boolean;
  show_education: boolean;
  show_profession: boolean;
  show_activity: boolean;
  show_gifts: boolean;
  discoverable: boolean;
  allow_dm_requests: boolean;
  mute_reactions: boolean;
  show_birthday: boolean;
}

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  tiktok_handle: string | null;
  role: ClanRole;
  is_subscriber: boolean;
  is_verified: boolean;
  avatar_url: string | null;
  cover_url: string | null;
  bio: string | null;
  birth_day: number | null;
  birth_month: number | null;
  state_of_origin?: string | null;
  residence_state?: string | null;
  city: string | null;
  country: string | null;
  social_links: SocialLinks;
  business_name: string | null;
  business_category: string | null;
  business_description: string | null;
  business_products: BusinessProduct[];
  loyalty_points: number;
  raffle_tickets: number;
  daily_streak: number;
  last_checkin_date: string | null;
  top_gifter_rank: number | null;
  gifter_coins_manual: number;
  gifter_level: number;
  seal_serial_code: string;
  badges: string[];
  referred_by?: string | null;
  referrals_count?: number;
  tiktok_followers?: number;
  tiktok_likes?: number;
  tiktok_following?: number;
  tiktok_bio?: string | null;
  tiktok_synced_at?: string | null;
  is_destiny_helper?: boolean;
  destiny_helper_coins?: number;
  destiny_helper_blessings_count?: number;
  age_display?: string | null;
  education_level?: string | null;
  profession?: string | null;
  interests?: string[];
  privacy_settings?: Partial<ProfilePrivacySettings>;
  player_level?: number;
  gifter_tier?: number;
  gifter_eligible_spend_trc?: number;
  follower_count?: number;
  following_count?: number;
  profile_photo_flagged?: boolean;
  hide_from_leaderboards?: boolean;
  created_at: string;
}

export interface ClanSettings {
  id: string;
  clan_name: string;
  short_code: string;
  founder_name: string;
  founder_tiktok_handle: string;
  founder_tiktok_url: string;
  is_live_now: boolean;
  live_title: string;
  live_stream_url: string;
  baseline_community_reach: number;
  subscribed_formats?: string[];
  updated_at: string;
}

export interface PostMedia {
  id: string;
  post_id: string;
  album_id: string | null;
  media_url: string;
  media_type: "image" | "video";
  thumbnail_url: string | null;
  duration_seconds: number | null;
  storage_provider: "r2" | "supabase" | "external" | "cloudinary";
  sort_order: number;
}

export interface PostComment {
  id: string;
  post_id: string;
  author_id: string;
  body: string;
  created_at: string;
  sticker_id?: string | null;
  sticker?: { id: string; phrase: string; asset_url: string; animated_asset_url?: string | null } | null;
  author?: Pick<Profile, "username" | "display_name" | "avatar_url" | "role" | "is_verified">;
}

export interface Post {
  id: string;
  author_id: string;
  affiliate_id?: string | null;
  album_id: string | null;
  caption: string;
  post_type: "photo" | "album" | "video" | "announcement" | "sponsored";
  is_pinned: boolean;
  sponsor_cta_label: string | null;
  sponsor_cta_url: string | null;
  likes_count: number;
  comments_count: number;
  created_at: string;
  author?: Profile;
  media?: PostMedia[];
  album?: { id: string; title: string } | null;
}

export interface Broadcast {
  id: string;
  author_id: string | null;
  title: string;
  body: string;
  category: "general" | "live" | "battle" | "giveaway" | "urgent";
  action_label: string | null;
  action_url: string | null;
  is_live_ticker: boolean;
  created_at: string;
}

export interface BoxQaItem {
  question: string;
  answer: string;
}

export interface BoxCategory {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  description: string;
  icon_name: string;
  group_label: string;
  preset_options: string[];
  application_questions?: string[];
  requires_media: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface BoxApplication {
  id: string;
  event_id: string;
  user_id: string;
  full_name?: string | null;
  tiktok_handle: string;
  representing_group: string | null;
  pitch_note: string | null;
  media_url: string | null;
  intro_mode?: "video" | "photo_text";
  intro_text?: string | null;
  intro_photo_url?: string | null;
  intro_video_url?: string | null;
  intro_video_duration_seconds?: number | null;
  intro_thumbnail_url?: string | null;
  support_target_coins?: number | string | null;
  support_trc_coins?: number | string;
  support_tiktok_coins?: number | string;
  beneficiary_profile_id?: string | null;
  qa_responses?: BoxQaItem[];
  is_published?: boolean;
  published_at?: string | null;
  tiktok_caption?: string | null;
  status: "pending" | "approved" | "finalist" | "winner" | "rejected";
  votes_count: number;
  created_at: string;
  applicant?: Pick<Profile, "username" | "display_name" | "avatar_url" | "city" | "country">;
}

export interface BoxEvent {
  id: string;
  affiliate_id?: string | null;
  category_id: string;
  created_by: string | null;
  sponsor_partner_id: string | null;
  sponsor_name: string | null;
  title: string;
  description: string;
  rules: string | null;
  banner_url: string | null;
  starts_at: string;
  status: "open" | "live" | "voting" | "completed";
  voting_closes_at?: string | null;
  previous_event_id?: string | null;
  max_contestants: number;
  prize_pool: string | null;
  tiktok_live_url: string | null;
  winner_name: string | null;
  winner_tiktok: string | null;
  host_page_type?: "main" | "affiliate" | "gifter" | "sponsor" | null;
  host_page_id?: string | null;
  support_target_coins?: number | string | null;
  winner_rule?: string | null;
  created_at: string;
  category?: BoxCategory;
  applications?: BoxApplication[];
}

export interface Giveaway {
  id: string;
  created_by: string | null;
  sponsor_partner_id: string | null;
  sponsor_name: string | null;
  title: string;
  description: string;
  giveaway_type: "lucky_draw" | "recharge_card" | "raffle" | "cash";
  audience_scope: "all" | "subscribers_only";
  prize_summary: string;
  winner_count: number;
  ticket_cost: number;
  entries_count: number;
  ends_at: string;
  status: "active" | "completed";
  created_at: string;
}

export interface RechargePin {
  id: string;
  giveaway_id: string;
  network: "MTN" | "Airtel" | "Glo" | "9mobile";
  denomination: string;
  secret_pin: string;
  dial_code: string;
  winner_user_id: string | null;
  is_redeemed: boolean;
  revealed_at: string | null;
}

export interface HelpRequest {
  id: string;
  user_id: string;
  category: "Medical" | "Business Support" | "Education / Fees" | "Food & Welfare" | "Emergency Rent" | "Other";
  title: string;
  story: string;
  location: string | null;
  status: "pending" | "queued" | "helped" | "declined";
  is_public: boolean;
  admin_note: string | null;
  helped_at: string | null;
  created_at: string;
  requester?: Pick<Profile, "username" | "display_name" | "avatar_url">;
}

export interface Mission {
  id: string;
  sponsor_partner_id: string | null;
  title: string;
  description: string;
  mission_type: "daily" | "live" | "social" | "sponsored";
  action_label: string;
  action_url: string | null;
  points_reward: number;
  raffle_reward: number;
  is_active: boolean;
}

export interface AffiliateCommunity {
  id: string;
  owner_id: string | null;
  slug: string;
  community_name: string;
  host_name: string;
  tiktok_handle: string;
  tiktok_url: string;
  avatar_url: string | null;
  banner_url: string | null;
  bio: string;
  what_they_do: string;
  community_member_count: number;
  weekly_schedule: { day: string; time: string; show: string }[];
  upcoming_games: { title: string; date: string }[];
  subscribed_formats?: string[];
  is_live_now?: boolean;
  live_title?: string | null;
  live_stream_url?: string | null;
  next_session_at?: string | null;
  tiktok_followers?: number;
  tiktok_likes?: number;
  tiktok_synced_at?: string | null;
  is_featured: boolean;
  tiktok_clicks: number;
}

export interface AffiliateModerator {
  id: string;
  affiliate_id: string;
  user_id: string;
  title: string;
  added_by: string | null;
  created_at: string;
  moderator?: Profile;
}

export interface AffiliateCommunityMember {
  id: string;
  affiliate_id: string;
  user_id: string;
  joined_via: "self_subscribe" | "affiliate_invite" | "share_link";
  member_note: string | null;
  created_at: string;
  member?: Profile;
  affiliate?: Pick<
    AffiliateCommunity,
    "id" | "slug" | "community_name" | "avatar_url" | "host_name" | "tiktok_handle"
  >;
}

export interface AdCampaign {
  id: string;
  partner_id: string | null;
  brand_name: string;
  tier: "bronze" | "silver" | "gold" | "platinum";
  placement: "top_banner" | "feed_card" | "arena_sponsor" | "giveaway_sponsor" | "homepage_hero";
  headline: string;
  body: string;
  media_url: string | null;
  cta_label: string;
  target_url: string;
  social_platform: "tiktok" | "instagram" | "whatsapp" | "website";
  impressions_count: number;
  clicks_count: number;
  is_active: boolean;
}

export interface BirthdayWish {
  id: string;
  celebrant_id: string;
  sender_id: string;
  wish_message: string;
  celebration_year: number;
  created_at: string;
  sender?: Pick<Profile, "username" | "display_name" | "avatar_url" | "role">;
  celebrant?: Pick<Profile, "username" | "display_name" | "tiktok_handle">;
}

export interface CoinListing {
  id: string;
  user_id: string;
  listing_type: "sell_coins" | "buy_request";
  is_verified_vendor: boolean;
  title: string;
  coins_amount: number;
  price_amount: number;
  currency: "NGN" | "USD" | "GBP" | "EUR";
  rate_per_1000: number;
  min_coins: number;
  max_coins: number;
  delivery_speed: string;
  payment_methods: string;
  notes: string | null;
  status: "active" | "paused" | "completed";
  unlisted_reason?: string | null;
  completed_trades: number;
  created_at: string;
  trader?: Pick<Profile, "username" | "display_name" | "avatar_url" | "role" | "is_verified" | "seal_serial_code">;
}

export interface CoinSubscriptionSettings {
  id: string;
  monthly_fee_ngn: number;
  duration_days: number;
  settlement_bank_name: string;
  settlement_account_number: string;
  settlement_account_name: string;
  payment_instructions: string;
  auto_activate_on_receipt: boolean;
  updated_at: string;
}

export interface CoinTraderSubscription {
  user_id: string;
  status: "pending_verification" | "active" | "expired" | "suspended";
  monthly_fee_ngn: number;
  started_at: string;
  expires_at: string;
  last_receipt_url: string | null;
  last_payment_ref: string | null;
  renewals_count: number;
  updated_at: string;
}

export interface CoinTraderPayment {
  id: string;
  user_id: string;
  amount_ngn: number;
  receipt_file_url: string;
  payment_reference: string | null;
  status: "pending" | "approved" | "revoked";
  period_start: string | null;
  period_end: string | null;
  reviewed_by: string | null;
  created_at: string;
  payer?: Pick<Profile, "username" | "display_name" | "role">;
}

export interface CoinListingContact {
  listing_id: string;
  user_id: string;
  whatsapp_contact: string | null;
  tiktok_handle: string;
  trade_instructions: string | null;
}

export interface TikTokTutorial {
  id: string;
  author_id: string;
  title: string;
  category:
    | "Withdrawals & Payouts"
    | "Going LIVE & Box Setup"
    | "Cheap Coins & Gifting"
    | "Account Growth & Safety"
    | "TikTok Monetization";
  summary: string;
  key_steps: string[];
  video_url: string;
  thumbnail_url: string | null;
  duration_label: string;
  views_count: number;
  is_featured: boolean;
  created_at: string;
  author?: Pick<Profile, "username" | "display_name" | "avatar_url">;
}

export interface CashoutSettings {
  id: string;
  is_desk_open: boolean;
  rate_ngn_per_1000_coins: number;
  rate_usd_per_1000_coins: number;
  rate_gbp_per_1000_coins: number;
  service_fee_percent: number;
  min_coins: number;
  max_coins: number;
  official_receiving_handle: string;
  transfer_instructions: string;
  payout_sla_text: string;
  updated_at: string;
}

export type CashoutStatus =
  | "pending_transfer"
  | "verifying"
  | "processing_payout"
  | "paid"
  | "declined"
  | "cancelled";

export interface CoinCashoutRequest {
  id: string;
  reference_code: string;
  user_id: string;
  source_type: "tiktok_coins" | "live_diamonds" | "gift_balance";
  coins_amount: number;
  payout_currency: "NGN" | "USD" | "GBP";
  applied_rate_per_1000: number;
  gross_amount: number;
  fee_amount: number;
  net_payout_amount: number;
  sender_tiktok_handle: string;
  payout_bank_name: string;
  payout_account_number: string;
  payout_account_name: string;
  proof_screenshot_url: string | null;
  user_note: string | null;
  status: CashoutStatus;
  payout_receipt_ref: string | null;
  admin_note: string | null;
  reviewed_by: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
  requester?: Pick<Profile, "username" | "display_name" | "avatar_url">;
}

export type CoachingServiceType =
  | "go_live_unlock"
  | "account_audit"
  | "box_host_training"
  | "one_on_one_coaching"
  | "live_ban_appeal_guide";

export type CoachingBookingStatus =
  | "pending"
  | "reviewing"
  | "scheduled"
  | "completed"
  | "declined";

export interface CoachingBooking {
  id: string;
  reference_code: string;
  user_id: string;
  tiktok_handle: string;
  follower_count: number;
  readiness_score: number;
  service_type: CoachingServiceType;
  preferred_schedule: string | null;
  whatsapp_or_contact: string;
  current_challenge: string;
  status: CoachingBookingStatus;
  scheduled_slot: string | null;
  coach_feedback: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
  creator?: Pick<Profile, "username" | "display_name" | "avatar_url" | "role">;
}

export type LiveAlertSlot =
  | "live_now"
  | "afternoon_2pm"
  | "night_8pm"
  | "box_battle"
  | "flash_giveaway";

export interface LiveAlert {
  id: string;
  sent_by: string | null;
  show_slot: LiveAlertSlot;
  headline: string;
  body: string;
  target_url: string;
  created_at: string;
}

export type GiftScope = "host_stream" | "box_contestant" | "destiny_helper_rain";

export interface TikTokGiftEvent {
  id: string;
  affiliate_id?: string | null;
  sender_user_id: string | null;
  sender_tiktok_handle: string;
  sender_display_name: string;
  sender_avatar_url: string | null;
  sender_followers: number;
  sender_likes: number;
  gift_scope: GiftScope;
  recipient_handle: string;
  people_blessed_count: number;
  gift_name: string;
  coins_spent: number;
  source: "live_connector" | "webhook" | "moderator_log";
  external_event_id: string | null;
  gifted_at: string;
}

export interface MemberAudienceCrm {
  user_id: string;
  gender: "male" | "female" | "prefer_not_to_say" | null;
  age_range: "18-24" | "25-34" | "35-44" | "45-54" | "55+" | null;
  email: string | null;
  whatsapp_phone: string | null;
  opt_in_email: boolean;
  opt_in_whatsapp: boolean;
  phone_e164?: string | null;
  phone_verified_at?: string | null;
  email_verified_at?: string | null;
  unsubscribe_token: string;
  reward_claimed: boolean;
  dismissed_prompt: boolean;
  created_at: string;
  updated_at: string;
}

export type QuizTheme =
  | "bible_quiz"
  | "general_knowledge"
  | "naija_culture"
  | "clan_trivia"
  | "mathematics"
  | "science_physics"
  | "science_chemistry"
  | "science_biology"
  | "astronomy_space"
  | "world_geography"
  | "world_history"
  | "computing_tech"
  | "english_literature"
  | "business_finance"
  | "sports_athletics"
  | "music_film_arts"
  | "law_civics"
  | "logic_puzzles";

export interface QuizSession {
  id: string;
  affiliate_id?: string | null;
  created_by: string | null;
  title: string;
  theme: QuizTheme;
  status: "draft" | "live" | "completed";
  current_question_index: number;
  question_open: boolean;
  reveal_answer: boolean;
  prize_note: string | null;
  winner_username: string | null;
  created_at: string;
}

export interface QuizQuestion {
  id: string;
  session_id: string;
  sort_order: number;
  prompt: string;
  options: string[];
  correct_index?: number;
  fun_fact?: string | null;
  points: number;
}

export interface QuizScore {
  id: string;
  session_id: string;
  user_id: string | null;
  participant_label: string;
  correct_count: number;
  total_points: number;
  updated_at: string;
}

export interface DmThread {
  id: string;
  founder_id: string;
  counterpart_id: string;
  affiliate_id?: string | null;
  subject: string | null;
  last_message_preview: string | null;
  last_message_at: string;
  created_at?: string;
  thread_kind?: "protected_tier" | "member_social";
  request_status?: "pending" | "accepted" | "declined";
  requester_user_id?: string | null;
  recipient_user_id?: string | null;
  access_mode?: "protected_role" | "earned_stage" | "paid_timed" | "paid_permanent";
  access_expires_at?: string | null;
  accepted_at?: string | null;
  declined_at?: string | null;
  founder?: Profile;
  counterpart?: Profile;
  affiliate?: Pick<AffiliateCommunity, "id" | "slug" | "community_name">;
}

export interface DmMessage {
  id: string;
  thread_id: string;
  sender_id: string;
  body: string;
  is_read: boolean;
  created_at: string;
  message_kind?: "text" | "sticker" | "gift_notice" | "sticker_pack_gift_notice" | "system";
  sticker_id?: string | null;
  gift_id?: string | null;
  metadata?: Record<string, unknown>;
}

export interface FollowTrainEntry {
  id: string;
  affiliate_id: string | null;
  user_id: string;
  tiktok_handle: string;
  display_name: string;
  current_followers: number;
  goal_label: string;
  niche_tag: string;
  follows_count: number;
  created_at: string;
}

export interface LiveInteractiveSession {
  id: string;
  affiliate_id: string | null;
  created_by: string | null;
  format_id:
    | "pop_the_balloon"
    | "hot_seat_debate"
    | "talent_showcase"
    | "king_of_the_box";
  title: string;
  prompt_or_contestant: string;
  option_a_label: string;
  option_b_label: string;
  votes_a: number;
  votes_b: number;
  streak_count: number;
  balloons_intact: number;
  status: "live" | "closed";
  created_at: string;
}

export interface MovieTrailer {
  id: string;
  uploaded_by: string | null;
  title: string;
  genre: string;
  synopsis: string;
  starring_or_director: string | null;
  release_badge: string;
  video_file_url: string;
  poster_file_url: string | null;
  duration_seconds: number | null;
  full_movie_url: string;
  cta_label: string;
  is_featured: boolean;
  views_count: number;
  likes_count: number;
  youtube_clicks_count: number;
  created_at: string;
  uploader?: Pick<Profile, "username" | "display_name" | "avatar_url" | "role">;
}

export type TrcPageFollowTargetType =
  | "platform"
  | "affiliate"
  | "gifter"
  | "sponsor"
  | "member";

export interface TrcPageFollow {
  id: string;
  follower_user_id: string;
  target_type: TrcPageFollowTargetType;
  target_id: string;
  is_mandatory: boolean;
  created_at: string;
}

export type BoxHostPageType = "main" | "affiliate" | "gifter" | "sponsor";

export type BoxIntroMode = "video" | "photo_text";

export interface BoxEntryFeature {
  id: string;
  event_id: string;
  application_id: string;
  host_page_type: BoxHostPageType;
  host_page_id: string;
  featured_by_user_id: string;
  created_at: string;
}

export interface TrcNotification {
  id: string;
  recipient_user_id: string;
  actor_user_id: string | null;
  kind: string;
  title: string;
  body: string | null;
  context_type: string | null;
  context_id: string | null;
  payload: Record<string, unknown>;
  idempotency_key: string;
  read_at: string | null;
  created_at: string;
}

export interface TrcSponsor {
  id: string;
  company_name: string;
  slug: string;
  logo_url: string | null;
  description: string | null;
  website: string | null;
  social_links: SocialLinks;
  products?: unknown;
  business_details?: unknown;
  is_active: boolean;
  created_by?: string | null;
  created_at: string;
}

export interface TrcSponsorOperator {
  id: string;
  sponsor_id: string;
  user_id: string;
  role: "owner" | "operator";
  created_at: string;
}

export interface TrcPromotionalCampaign {
  id: string;
  code: string;
  title: string;
  description: string | null;
  campaign_type: string;
  reward_amount: number | string;
  budget_total: number | string;
  budget_reserved: number | string;
  max_recipients: number;
  recipients_funded: number;
  status: "draft" | "active" | "closed";
  created_by?: string | null;
  created_at: string;
}




