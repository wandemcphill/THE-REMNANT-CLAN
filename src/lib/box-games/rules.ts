export type BoxIntroMode = "video" | "photo_text";
export type BoxHostPageType = "main" | "affiliate" | "gifter" | "sponsor";
export type BoxWinnerRule = "votes" | "support_target" | "votes_and_target" | "manual";

export const BOX_INTRO_VIDEO_MIN_SECONDS = 30;
export const BOX_INTRO_VIDEO_MAX_SECONDS = 60;

export function isValidIntroVideoDuration(seconds: number | null | undefined): boolean {
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) return false;
  return seconds >= BOX_INTRO_VIDEO_MIN_SECONDS && seconds <= BOX_INTRO_VIDEO_MAX_SECONDS;
}

export function validateContestantIntro(input: {
  introMode: BoxIntroMode;
  introText?: string | null;
  introPhotoUrl?: string | null;
  introVideoUrl?: string | null;
  introVideoDurationSeconds?: number | null;
}): { ok: true } | { ok: false; error: string } {
  if (input.introMode === "video") {
    if (!input.introVideoUrl) {
      return { ok: false, error: "Video introduction required for video mode" };
    }
    if (!isValidIntroVideoDuration(input.introVideoDurationSeconds)) {
      return {
        ok: false,
        error: "Intro video must be between 30 and 60 seconds",
      };
    }
    return { ok: true };
  }

  if (!input.introPhotoUrl && !(input.introText || "").trim()) {
    return { ok: false, error: "Photograph or written introduction required" };
  }
  return { ok: true };
}

/** Eligible support toward a public target: TRC gift units + verified TikTok coin-count units. */
export function eligibleSupportTotal(trcCoins: number | string, tiktokCoins: number | string): number {
  const a = Number(trcCoins) || 0;
  const b = Number(tiktokCoins) || 0;
  return a + b;
}

export function supportProgressPercent(
  trcCoins: number | string,
  tiktokCoins: number | string,
  target: number | string | null | undefined
): number | null {
  const t = Number(target);
  if (!t || t <= 0) return null;
  return Math.min(100, (eligibleSupportTotal(trcCoins, tiktokCoins) / t) * 100);
}

/** Verified uploads and extensionless video URLs stay videos. A photo URL stays a photo. */
export function entryIntroMode(input: {
  mediaUrl?: string | null;
  mediaType?: string | null;
  verificationId?: string | null;
}): BoxIntroMode {
  if (input.verificationId || input.mediaType === "video") return "video";
  if (input.mediaUrl && /\.(mp4|webm|mov)(\?|$)/i.test(input.mediaUrl)) return "video";
  return "photo_text";
}

export function assertHostPageType(value: string): BoxHostPageType {
  if (!["main", "affiliate", "gifter", "sponsor"].includes(value)) {
    throw new Error("invalid host page type");
  }
  return value as BoxHostPageType;
}
