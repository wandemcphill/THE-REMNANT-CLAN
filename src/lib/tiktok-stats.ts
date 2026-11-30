export interface MumcyTikTokStats {
  handle: string;
  profileUrl: string;
  nickname: string;
  followerCount: number;
  heartCount: number;
  followingCount: number;
  signature?: string;
  avatarUrl?: string | null;
  isLiveSynced: boolean;
  fetchedAt: string;
}

const DEFAULT_HANDLE = "mumcyimisiioluwa";

export const FALLBACK_TIKTOK_STATS: MumcyTikTokStats = {
  handle: `@${DEFAULT_HANDLE}`,
  profileUrl: `https://www.tiktok.com/@${DEFAULT_HANDLE}`,
  nickname: "Mumcy Imisi",
  followerCount: 82_200,
  heartCount: 1_100_000,
  followingCount: 1_945,
  isLiveSynced: false,
  fetchedAt: new Date().toISOString(),
};

/**
 * Formats large TikTok counts in crisp creator notation (e.g. 82.2K, 1.1M).
 */
export function formatTikTokCompact(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "0";
  if (value >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
  }
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  }
  return value.toLocaleString();
}

/**
 * Universal zero-API-key TikTok Creator Profile Sync for ANY public @handle
 * (Mumcy Imisi, Chief Moderators, Moderators, Official Gifters & Destiny Helpers).
 * Uses TikTok's official public Creator Embed endpoint with 15-minute server caching.
 */
export async function fetchPublicTikTokProfile(
  rawHandle: string
): Promise<MumcyTikTokStats | null> {
  const cleanHandle = rawHandle.replace(/^@/, "").trim();
  if (!cleanHandle || !/^[a-zA-Z0-9_.-]{2,40}$/.test(cleanHandle)) {
    return null;
  }

  const embedUrl = `https://www.tiktok.com/embed/@${cleanHandle}`;

  try {
    const fetchPromise = fetch(embedUrl, {
      next: { revalidate: 900, tags: [`tiktok-profile-${cleanHandle.toLowerCase()}`] },
    }).then(async (res) => {
      if (!res.ok) return null;
      return res.text();
    });

    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), 3800)
    );

    const html = await Promise.race([fetchPromise, timeoutPromise]);
    if (!html) return null;

    const match = html.match(
      /<script id="__FRONTITY_CONNECT_STATE__"[^>]*>([\s\S]*?)<\/script>/
    );
    if (!match?.[1]) return null;

    const parsed = JSON.parse(match[1]);
    const routeKey = `/embed/@${cleanHandle}`;
    const userInfo =
      parsed?.source?.data?.[routeKey]?.userInfo ??
      parsed?.source?.data?.[`${routeKey}/`]?.userInfo;

    const followerCount = Number(userInfo?.followerCount);
    const heartCount = Number(userInfo?.heartCount);
    const followingCount = Number(userInfo?.followingCount);

    if (!Number.isFinite(followerCount) || !Number.isFinite(heartCount)) {
      return null;
    }

    return {
      handle: `@${userInfo?.uniqueId || cleanHandle}`,
      profileUrl: `https://www.tiktok.com/@${userInfo?.uniqueId || cleanHandle}`,
      nickname: userInfo?.nickname || cleanHandle,
      followerCount,
      heartCount,
      followingCount: Number.isFinite(followingCount) ? followingCount : 0,
      signature: userInfo?.signature || undefined,
      avatarUrl: userInfo?.avatarThumbUrl || null,
      isLiveSynced: true,
      fetchedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/**
 * Fetches Mumcy Imisi's public TikTok follower & total like counts,
 * falling back gracefully to verified baseline if offline.
 */
export async function getMumcyTikTokStats(
  rawHandle: string = DEFAULT_HANDLE
): Promise<MumcyTikTokStats> {
  const cleanHandle = rawHandle.replace(/^@/, "").trim() || DEFAULT_HANDLE;
  const live = await fetchPublicTikTokProfile(cleanHandle);
  if (live) return live;

  return {
    ...FALLBACK_TIKTOK_STATS,
    handle: `@${cleanHandle}`,
    profileUrl: `https://www.tiktok.com/@${cleanHandle}`,
  };
}
