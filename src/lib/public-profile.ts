import type { ClanRole, Profile, ProfilePrivacySettings } from "@/types/database";

/**
 * Profile columns that logged-out (anon) visitors may read.
 *
 * The database grants SELECT on public.profiles to anon for these columns only
 * (20261249_profiles_anon_public_columns.sql + 20261293_trc_social_profile_and_privacy.sql).
 * Any anon query that selects a column outside this list fails with "permission denied",
 * so public queries must use PUBLIC_PROFILE_COLUMNS, not "*".
 */
export const PUBLIC_PROFILE_FIELDS = [
  "id",
  "username",
  "display_name",
  "avatar_url",
  "cover_url",
  "role",
  "is_verified",
  "is_subscriber",
  "tiktok_handle",
  "tiktok_bio",
  "bio",
  "city",
  "country",
  "business_name",
  "business_category",
  "business_description",
  "business_products",
  "social_links",
  "badges",
  "created_at",
  "updated_at",
  "top_gifter_rank",
  "gifter_level",
  "gifter_coins_manual",
  "is_destiny_helper",
  "destiny_helper_coins",
  "destiny_helper_blessings_count",
  "education_level",
  "profession",
  "interests",
  "privacy_settings",
  "player_level",
  "gifter_tier",
  "follower_count",
  "following_count",
] as const;

export const HIDDEN_PROFILE_FIELDS = [
  "birth_day",
  "birth_month",
  "loyalty_points",
  "raffle_tickets",
  "daily_streak",
  "last_checkin_date",
  "referred_by",
  "referrals_count",
  "tiktok_followers",
  "tiktok_likes",
  "tiktok_following",
  "tiktok_synced_at",
  "seal_serial_code",
  "residence_state",
  "state_of_origin",
  "age_display",
  "gifter_eligible_spend_trc",
  "profile_photo_flagged",
] as const;

type CommaJoin<T extends readonly string[]> = T extends readonly [
  infer First extends string,
  ...infer Rest extends readonly string[],
]
  ? Rest extends []
    ? First
    : `${First}, ${CommaJoin<Rest>}`
  : "";

/** Comma-separated column list for PostgREST select strings. */
export const PUBLIC_PROFILE_COLUMNS = PUBLIC_PROFILE_FIELDS.join(
  ", ",
) as CommaJoin<typeof PUBLIC_PROFILE_FIELDS>;

export const DEFAULT_PROFILE_PRIVACY: ProfilePrivacySettings = {
  show_age: false,
  show_education: true,
  show_profession: true,
  show_activity: true,
  show_gifts: true,
  discoverable: true,
  allow_dm_requests: true,
  mute_reactions: false,
};

export function normalizePrivacySettings(
  raw?: Partial<ProfilePrivacySettings> | null,
): ProfilePrivacySettings {
  return {
    show_age: Boolean(raw?.show_age ?? DEFAULT_PROFILE_PRIVACY.show_age),
    show_education:
      raw?.show_education ?? DEFAULT_PROFILE_PRIVACY.show_education,
    show_profession:
      raw?.show_profession ?? DEFAULT_PROFILE_PRIVACY.show_profession,
    show_activity: raw?.show_activity ?? DEFAULT_PROFILE_PRIVACY.show_activity,
    show_gifts: raw?.show_gifts ?? DEFAULT_PROFILE_PRIVACY.show_gifts,
    discoverable: raw?.discoverable ?? DEFAULT_PROFILE_PRIVACY.discoverable,
    allow_dm_requests:
      raw?.allow_dm_requests ?? DEFAULT_PROFILE_PRIVACY.allow_dm_requests,
    mute_reactions: Boolean(
      raw?.mute_reactions ?? DEFAULT_PROFILE_PRIVACY.mute_reactions,
    ),
  };
}

export interface GifterTierVisual {
  tier: number;
  label: string;
  badgeClass: string;
}

export const GIFTER_TIER_BADGES: Record<number, GifterTierVisual> = {
  0: {
    tier: 0,
    label: "No Gifter Tier",
    badgeClass: "border-zinc-700 bg-zinc-900/60 text-zinc-400",
  },
  1: {
    tier: 1,
    label: "Supporter",
    badgeClass: "border-sky-400/40 bg-sky-500/15 text-sky-200",
  },
  2: {
    tier: 2,
    label: "Generous Heart",
    badgeClass: "border-emerald-400/40 bg-emerald-500/15 text-emerald-200",
  },
  3: {
    tier: 3,
    label: "Big Gifter",
    badgeClass: "border-indigo-400/45 bg-indigo-500/20 text-indigo-200",
  },
  4: {
    tier: 4,
    label: "VIP Supporter",
    badgeClass: "border-amber-400/50 bg-amber-500/20 text-amber-200",
  },
  5: {
    tier: 5,
    label: "Elite Gifter",
    badgeClass: "border-orange-400/55 bg-orange-500/20 text-orange-200",
  },
  6: {
    tier: 6,
    label: "Legend Gifter",
    badgeClass: "border-yellow-300/70 bg-yellow-400/25 text-yellow-100",
  },
};

export function getGifterTierBadge(tier?: number | null): GifterTierVisual {
  const safe = Math.max(0, Math.min(6, Math.trunc(Number(tier ?? 0))));
  return GIFTER_TIER_BADGES[safe] ?? GIFTER_TIER_BADGES[0];
}

export interface ProjectedPlayerCard {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  role: ClanRole;
  is_verified: boolean;
  is_subscriber: boolean;
  bio: string | null;
  city: string | null;
  country: string | null;
  tiktok_handle: string | null;
  age_display: string | null;
  education_level: string | null;
  profession: string | null;
  interests: string[];
  player_level: number;
  gifter_tier: number;
  follower_count: number;
  following_count: number;
  badges: string[];
  show_activity: boolean;
  show_gifts: boolean;
  allow_dm_requests: boolean;
  discoverable: boolean;
}

/**
 * Project a profile row strictly respecting member privacy toggles.
 * Never returns birth_day, birth_month, gifter_eligible_spend_trc, KYC, or wallet data.
 */
export function projectPlayerProfileCard(
  profile: Partial<Profile> & { id: string; username: string; display_name: string; role: ClanRole },
  options: { viewerId?: string | null } = {},
): ProjectedPlayerCard {
  const privacy = normalizePrivacySettings(profile.privacy_settings);
  const isSelf = Boolean(options.viewerId && options.viewerId === profile.id);
  const isAuthenticated = Boolean(options.viewerId);

  const showAge = isSelf || (isAuthenticated && privacy.show_age);
  const showEdu = isSelf || privacy.show_education;
  const showProf = isSelf || privacy.show_profession;

  return {
    id: profile.id,
    username: profile.username,
    display_name: profile.display_name,
    avatar_url: profile.profile_photo_flagged ? null : (profile.avatar_url ?? null),
    role: profile.role,
    is_verified: Boolean(profile.is_verified),
    is_subscriber: Boolean(profile.is_subscriber),
    bio: profile.bio ?? null,
    city: profile.city ?? null,
    country: profile.country ?? null,
    tiktok_handle: profile.tiktok_handle ?? null,
    age_display: showAge ? (profile.age_display ?? null) : null,
    education_level: showEdu ? (profile.education_level ?? null) : null,
    profession: showProf ? (profile.profession ?? null) : null,
    interests: Array.isArray(profile.interests) ? profile.interests : [],
    player_level: Math.max(0, Math.min(70, Number(profile.player_level ?? 0))),
    gifter_tier: Math.max(0, Math.min(6, Number(profile.gifter_tier ?? 0))),
    follower_count: Math.max(0, Number(profile.follower_count ?? 0)),
    following_count: Math.max(0, Number(profile.following_count ?? 0)),
    badges: Array.isArray(profile.badges) ? profile.badges : [],
    show_activity: isSelf || privacy.show_activity,
    show_gifts: isSelf || privacy.show_gifts,
    allow_dm_requests: privacy.allow_dm_requests,
    discoverable: privacy.discoverable,
  };
}
