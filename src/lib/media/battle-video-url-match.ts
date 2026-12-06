/**
 * Mirrors private.trc_media_urls_match for unit tests and client-side
 * preflight. Exact equality with the server-stored canonical secure URL.
 */
export function mediaUrlsMatch(
  verifiedUrl: string | null | undefined,
  publicId: string | null | undefined,
  submittedUrl: string | null | undefined
): boolean {
  if (!verifiedUrl || !submittedUrl || !publicId) return false;
  return verifiedUrl === submittedUrl;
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
