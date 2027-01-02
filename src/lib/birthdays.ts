import type { Profile } from "@/types/database";

export interface BirthdayMediaItem {
  url: string;
  mediaType: "image" | "video";
  caption?: string;
}

export interface BirthdayCelebrationPost {
  id: string;
  celebrant_user_id: string;
  created_by_user_id: string;
  celebration_date: string;
  timezone: "Africa/Lagos";
  publish_at: string;
  published_at: string | null;
  status: "SCHEDULED" | "PUBLISHED" | "CANCELLED";
  title: string;
  caption: string;
  media_items: BirthdayMediaItem[];
  idempotency_key: string;
  created_at: string;
  updated_at: string;
  celebrant?: Pick<Profile, "id" | "username" | "display_name" | "avatar_url" | "tiktok_handle"> | null;
  author?: Pick<Profile, "id" | "username" | "display_name" | "role"> | null;
}

/**
 * Extracts Africa/Lagos calendar date parts (year, month 1-12, day 1-31)
 * without relying on the server or browser host timezone.
 */
export function getLagosCalendarDateParts(now: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  isoDate: string;
} {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(now);
  const year = Number(parts.find((p) => p.type === "year")?.value ?? now.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === "month")?.value ?? now.getUTCMonth() + 1);
  const day = Number(parts.find((p) => p.type === "day")?.value ?? now.getUTCDate());
  const isoDate = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { year, month, day, isoDate };
}

/**
 * Converts an Africa/Lagos local date (YYYY-MM-DD) to its 00:00 Africa/Lagos
 * UTC ISO instant (Africa/Lagos is UTC+1 year-round, no DST).
 */
export function lagosMidnightIsoForDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) {
    throw new Error("Invalid YYYY-MM-DD celebration date");
  }
  const [, y, m, d] = match;
  // 00:00:00+01:00 in Africa/Lagos
  return new Date(`${y}-${m}-${d}T00:00:00+01:00`).toISOString();
}

export function splitTodayAndUpcomingBirthdays(
  profiles: Profile[],
  now: Date = new Date()
) {
  const { month: todayMonth, day: todayDay } = getLagosCalendarDateParts(now);

  const withBirthdays = profiles.filter(
    (p) => p.birth_day !== null && p.birth_month !== null
  );

  const todaysCelebrants = withBirthdays.filter(
    (p) => p.birth_month === todayMonth && p.birth_day === todayDay
  );

  const upcomingCelebrants = withBirthdays
    .filter((p) => !(p.birth_month === todayMonth && p.birth_day === todayDay))
    .sort((a, b) => {
      const scoreA =
        ((a.birth_month! - todayMonth + 12) % 12) * 32 +
        (a.birth_month === todayMonth && a.birth_day! < todayDay
          ? a.birth_day! + 384
          : a.birth_day!);
      const scoreB =
        ((b.birth_month! - todayMonth + 12) % 12) * 32 +
        (b.birth_month === todayMonth && b.birth_day! < todayDay
          ? b.birth_day! + 384
          : b.birth_day!);
      return scoreA - scoreB;
    });

  return { todaysCelebrants, upcomingCelebrants };
}

export function sanitizeBirthdayMediaItems(raw: unknown, uploaderUserId?: string): BirthdayMediaItem[] {
  if (!Array.isArray(raw)) return [];
  const items: BirthdayMediaItem[] = [];
  for (const entry of raw.slice(0, 8)) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const url = typeof obj.url === "string" ? obj.url.trim() : "";
    if (!url) continue;

    // Birthday media must originate from the TRC server-side upload pipeline:
    // Cloudinary delivery URLs or same-origin server proxy paths for R2/Supabase.
    const isSafeProxyPath =
      /^\/api\/media\/(?:r2|supabase)\/[A-Za-z0-9._/-]+$/.test(url) &&
      !url.split("/").includes("..");
    let isCloudinaryUrl = false;
    try {
      const parsed = new URL(url);
      isCloudinaryUrl =
        parsed.protocol === "https:" &&
        parsed.hostname === "res.cloudinary.com" &&
        (parsed.pathname.includes("/image/upload/") ||
          parsed.pathname.includes("/video/upload/")) &&
        !parsed.username &&
        !parsed.password;
    } catch {
      isCloudinaryUrl = false;
    }
    if (!isSafeProxyPath && !isCloudinaryUrl) continue;

    const mediaType = obj.mediaType === "video" ? "video" : "image";
    if (
      isCloudinaryUrl &&
      ((mediaType === "video" && !url.includes("/video/upload/")) ||
        (mediaType === "image" && !url.includes("/image/upload/")))
    ) continue;

    if (uploaderUserId) {
      const cloudinaryOwnerPrefix = `/trc/birthday_spotlight/${uploaderUserId.slice(0, 8)}-birthday_spotlight-`;
      const proxyOwnerPrefix = `/api/media/`;
      const belongsToUploader =
        (isCloudinaryUrl && new URL(url).pathname.includes(cloudinaryOwnerPrefix)) ||
        (isSafeProxyPath &&
          (url.startsWith(`${proxyOwnerPrefix}r2/${uploaderUserId}/birthday_spotlight-`) ||
            url.startsWith(`${proxyOwnerPrefix}supabase/${uploaderUserId}/birthday_spotlight-`)));
      if (!belongsToUploader) continue;
    }
    if (isSafeProxyPath && url.includes("/api/media/r2/") && !/\.(?:jpe?g|png|webp|gif|avif|mp4|webm|mov)$/i.test(url)) {
      // R2 object keys generated by /api/upload always include the normalized
      // extension, so malformed arbitrary proxy paths are rejected.
      continue;
    }
    const caption =
      typeof obj.caption === "string" ? obj.caption.trim().slice(0, 240) : undefined;
    items.push(caption ? { url, mediaType, caption } : { url, mediaType });
  }
  return items;
}
