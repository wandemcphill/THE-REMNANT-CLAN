export interface MumcyTikTokStats {
  handle: string;
  profileUrl: string;
  nickname: string;
  followerCount: number;
  heartCount: number;
  followingCount: number;
  isLiveSynced: boolean;
  fetchedAt: string;
}

const DEFAULT_HANDLE = "mumcyimisiioluwa";

export const FALLBACK_TIKTOK_STATS: MumcyTikTokStats = {
  handle: `@${DEFAULT_HANDLE}`,
  profileUrl: `https://www.tiktok.com/@${DEFAULT_HANDLE}`,
  nickname: "Mumcy Imisi",
  followerCount: 81_500,
  heartCount: 1_100_000,
  followingCount: 1_945,
  isLiveSynced: false,
  fetchedAt: new Date().toISOString(),
};

/**
 * Formats large TikTok counts in crisp creator notation (e.g. 81.5K, 1.1M).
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
 * Fetches Mumcy Imisi's public TikTok follower & total like counts from
 * TikTok's official public Creator Profile Embed endpoint, revalidating every 15 minutes.
 * Automatically falls back to the latest verified baseline if unreachable.
 */
export async function getMumcyTikTokStats(
  rawHandle: string = DEFAULT_HANDLE
): Promise<MumcyTikTokStats> {
  const cleanHandle = rawHandle.replace(/^@/, "").trim() || DEFAULT_HANDLE;
  const embedUrl = `https://www.tiktok.com/embed/@${cleanHandle}`;

  try {
    const fetchPromise = fetch(embedUrl, {
      next: { revalidate: 900, tags: ["mumcy-tiktok-stats"] },
    }).then(async (res) => {
      if (!res.ok) return null;
      return res.text();
    });

    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), 4000)
    );

    const html = await Promise.race([fetchPromise, timeoutPromise]);
    if (!html) {
      return {
        ...FALLBACK_TIKTOK_STATS,
        handle: `@${cleanHandle}`,
        profileUrl: `https://www.tiktok.com/@${cleanHandle}`,
      };
    }

    const match = html.match(
      /<script id="__FRONTITY_CONNECT_STATE__"[^>]*>([\s\S]*?)<\/script>/
    );
    if (!match?.[1]) {
      return {
        ...FALLBACK_TIKTOK_STATS,
        handle: `@${cleanHandle}`,
        profileUrl: `https://www.tiktok.com/@${cleanHandle}`,
      };
    }

    const parsed = JSON.parse(match[1]);
    const routeKey = `/embed/@${cleanHandle}`;
    const userInfo =
      parsed?.source?.data?.[routeKey]?.userInfo ??
      parsed?.source?.data?.[`${routeKey}/`]?.userInfo;

    const followerCount = Number(userInfo?.followerCount);
    const heartCount = Number(userInfo?.heartCount);
    const followingCount = Number(userInfo?.followingCount);

    if (!Number.isFinite(followerCount) || !Number.isFinite(heartCount)) {
      return {
        ...FALLBACK_TIKTOK_STATS,
        handle: `@${cleanHandle}`,
        profileUrl: `https://www.tiktok.com/@${cleanHandle}`,
      };
    }

    return {
      handle: `@${userInfo?.uniqueId || cleanHandle}`,
      profileUrl: `https://www.tiktok.com/@${userInfo?.uniqueId || cleanHandle}`,
      nickname: userInfo?.nickname || "Mumcy Imisi",
      followerCount,
      heartCount,
      followingCount: Number.isFinite(followingCount)
        ? followingCount
        : FALLBACK_TIKTOK_STATS.followingCount,
      isLiveSynced: true,
      fetchedAt: new Date().toISOString(),
    };
  } catch {
    return {
      ...FALLBACK_TIKTOK_STATS,
      handle: `@${cleanHandle}`,
      profileUrl: `https://www.tiktok.com/@${cleanHandle}`,
    };
  }
}
