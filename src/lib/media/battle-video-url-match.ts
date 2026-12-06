/**
 * Mirrors private.trc_media_urls_match for unit tests and client-side
 * preflight. Exact canonical URL, or Cloudinary delivery path with the
 * public_id as a path segment (not a free substring / query-only match).
 */
export function mediaUrlsMatch(
  verifiedUrl: string | null | undefined,
  publicId: string | null | undefined,
  submittedUrl: string | null | undefined
): boolean {
  if (!verifiedUrl || !submittedUrl || !publicId) return false;
  if (verifiedUrl === submittedUrl) return true;

  const lowerSubmitted = submittedUrl.toLowerCase();
  if (!lowerSubmitted.includes("/upload/")) return false;

  const pathNeedle = `/${publicId}`;
  const idx = submittedUrl.indexOf(pathNeedle);
  if (idx < 0) {
    // Allow /{public_id}.ext form
    const extIdx = submittedUrl.indexOf(`/${publicId}.`);
    if (extIdx < 0) return false;
    return true;
  }

  const after = submittedUrl.slice(idx + pathNeedle.length);
  // Next char must be end, '.', '/', or '?' — reject accidental prefix of a longer id
  if (after.length === 0) return true;
  const next = after[0];
  return next === "." || next === "/" || next === "?";
}

export function assertBattleDurationSeconds(durationSeconds: number): void {
  if (
    !Number.isFinite(durationSeconds) ||
    durationSeconds < 30 ||
    durationSeconds > 60
  ) {
    throw new Error("intro video must be between 30 and 60 seconds");
  }
}
