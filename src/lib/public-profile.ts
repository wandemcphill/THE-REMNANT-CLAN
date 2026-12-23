import type { ClanRole, Profile, ProfilePrivacySettings } from "@/types/database";

/**
 * Profile columns that anonymous and authenticated clients may read directly.
 *
 * The targeted security migration grants only this allowlist to client roles.
 * Privacy-controlled values (age, education, profession) and privacy settings are
 * returned through the profile-card RPC or the self-only profile RPC, never raw table reads.
 */
export const CORE_PUBLIC_PROFILE_FIELDS = [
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
] as const;

export const EXPANSION_PUBLIC_PROFILE_FIELDS = [
  "interests",
  "player_level",
  "gifter_tier",
  "follower_count",
  "following_count",
  "hide_from_leaderboards",
] as const;

export const PUBLIC_PROFILE_FIELDS = [
  ...CORE_PUBLIC_PROFILE_FIELDS,
  ...EXPANSION_PUBLIC_PROFILE_FIELDS,
] as const;

export const HIDDEN_PROFILE_FIELDS = [
  "birth_day",
  "education_level",
  "profession",
  "privacy_settings",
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

/** Baseline public columns present before migration 20261293 is applied. */
export const CORE_PUBLIC_PROFILE_COLUMNS = CORE_PUBLIC_PROFILE_FIELDS.join(
  ", ",
) as CommaJoin<typeof CORE_PUBLIC_PROFILE_FIELDS>;

let expansionColumnsMissingUntilMs = 0;

export function isMissingProfileExpansionColumnError(
  error: { message?: string; code?: string; details?: string } | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  const msg = `${error.code ?? ""} ${error.message ?? ""} ${error.details ?? ""}`.toLowerCase();
  return (
    (msg.includes("does not exist") || msg.includes("could not find")) &&
    EXPANSION_PUBLIC_PROFILE_FIELDS.some((col) => msg.includes(col))
  );
}

/**
 * Executes a PostgREST query using `PUBLIC_PROFILE_COLUMNS` and transparently
 * falls back to `CORE_PUBLIC_PROFILE_COLUMNS` when an environment has not yet
 * applied migration `20261293`, preventing null profile/avatar joins for other users.
 */
export async function withPublicProfileColumns<
  TResult extends {
    error?: { message?: string; code?: string; details?: string } | null;
  },
>(
  runQuery: (cols: typeof PUBLIC_PROFILE_COLUMNS) => PromiseLike<TResult>,
): Promise<TResult> {
  const coreAsPublic = CORE_PUBLIC_PROFILE_COLUMNS as unknown as typeof PUBLIC_PROFILE_COLUMNS;
  if (Date.now() < expansionColumnsMissingUntilMs) {
    return await runQuery(coreAsPublic);
  }
  const primary = await runQuery(PUBLIC_PROFILE_COLUMNS);
  if (isMissingProfileExpansionColumnError(primary.error)) {
    expansionColumnsMissingUntilMs = Date.now() + 60_000;
    return await runQuery(coreAsPublic);
  }
  return primary;
}

/**
 * Rewrites unreachable private S3-endpoint R2 URLs or recovers a first-party
 * `/api/media/...` fallback URL when a third-party storage host fails on a viewer's network.
 */
export function resolvePublicMediaUrl(rawUrl: string | null | undefined): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  // Never render browser-local blob: URLs stored accidentally; they only work for the uploader tab.
  if (trimmed.startsWith("blob:")) return null;

  // Rewrite private Cloudflare R2 S3 API URLs (not publicly readable in browsers) to our public proxy.
  const r2ApiMatch = trimmed.match(
    /^https:\/\/[a-z0-9]+\.r2\.cloudflarestorage\.com\/(?:[^/]+\/)?([0-9a-f-]{36}\/[a-zA-Z0-9._-]+)$/i,
  );
  if (r2ApiMatch?.[1]) {
    return `/api/media/r2/${r2ApiMatch[1]}`;
  }
  return trimmed;
}

export function deriveFallbackMediaUrl(rawUrl: string | null | undefined): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith("/api/media/")) return null;

  const supaMatch = trimmed.match(
    /\/storage\/v1\/object\/public\/trc-media\/([0-9a-f-]{36}\/[a-zA-Z0-9._-]+)(?:\?.*)?$/i,
  );
  if (supaMatch?.[1]) {
    return `/api/media/supabase/${supaMatch[1]}`;
  }

  const r2Match = trimmed.match(
    /^https:\/\/[^/]+\.r2\.dev\/([0-9a-f-]{36}\/[a-zA-Z0-9._-]+)(?:\?.*)?$/i,
  );
  if (r2Match?.[1]) {
    return `/api/media/r2/${r2Match[1]}`;
  }

  return null;
}

export const DEFAULT_PROFILE_PRIVACY: ProfilePrivacySettings = {
  show_age: false,
  show_education: true,
  show_profession: true,
  show_activity: true,
  show_gifts: true,
  discoverable: true,
  allow_dm_requests: true,
  mute_reactions: false,
  show_birthday: false,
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
    show_birthday: Boolean(raw?.show_birthday ?? DEFAULT_PROFILE_PRIVACY.show_birthday),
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
    badgeClass: "border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] text-[var(--trc-ink-muted)]",
  },
  1: {
    tier: 1,
    label: "Supporter",
    badgeClass: "border-sky-500/40 bg-sky-500/15 text-sky-300",
  },
  2: {
    tier: 2,
    label: "Generous Heart",
    badgeClass: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  },
  3: {
    tier: 3,
    label: "Big Gifter",
    badgeClass: "border-[var(--trc-blue)]/45 bg-[var(--trc-blue-soft)] text-[var(--trc-blue)]",
  },
  4: {
    tier: 4,
    label: "VIP Supporter",
    badgeClass: "border-amber-500/50 bg-amber-500/15 text-amber-300",
  },
  5: {
    tier: 5,
    label: "Elite Gifter",
    badgeClass: "border-orange-500/55 bg-orange-500/15 text-orange-300",
  },
  6: {
    tier: 6,
    label: "Legend Gifter",
    badgeClass: "border-amber-500/70 bg-amber-500/20 text-amber-200",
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
