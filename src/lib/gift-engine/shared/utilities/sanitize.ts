/**
 * Safe presentation text utilities.
 * Ensures user-supplied names, optional prices, and metadata render safely
 * without HTML injection or layout overflow.
 */

export function sanitizeDisplayText(value: unknown, maxLength = 48): string {
  if (typeof value !== 'string') return '';
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1)}…` : cleaned;
}

export function sanitizeOptionalPrice(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = sanitizeDisplayText(value, 24);
  return cleaned.length > 0 ? cleaned : undefined;
}

export function formatEventTime(isoOrTimestamp: string | number | Date | undefined): string {
  if (!isoOrTimestamp) return '';
  const date = isoOrTimestamp instanceof Date ? isoOrTimestamp : new Date(isoOrTimestamp);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function createContextKey(contextType: string, contextId: string): string {
  const safeType = sanitizeDisplayText(contextType, 24) || 'custom';
  const safeId = sanitizeDisplayText(contextId, 64) || 'default';
  return `${safeType}:${safeId}`;
}
