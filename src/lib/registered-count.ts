/**
 * Label for the header's registered-member counter (PRD 6.1).
 * Returns null when the count is unknown, so a failed query hides the badge
 * instead of showing a misleading "0".
 */
export function formatRegisteredCount(count: number | null | undefined): string | null {
  if (typeof count !== "number" || !Number.isFinite(count) || count < 0) {
    return null;
  }
  const whole = Math.floor(count);
  return `${whole.toLocaleString("en-US")} registered`;
}
