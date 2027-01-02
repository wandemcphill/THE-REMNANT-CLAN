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

export function sanitizeBirthdayMediaItems(raw: unknown): BirthdayMediaItem[] {
  if (!Array.isArray(raw)) return [];
  const items: BirthdayMediaItem[] = [];
  for (const entry of raw.slice(0, 8)) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const url = typeof obj.url === "string" ? obj.url.trim() : "";
    if (!url || !/^https?:\/\//i.test(url)) continue;
    const mediaType = obj.mediaType === "video" ? "video" : "image";
    const caption =
      typeof obj.caption === "string" ? obj.caption.trim().slice(0, 240) : undefined;
    items.push(caption ? { url, mediaType, caption } : { url, mediaType });
  }
  return items;
}
