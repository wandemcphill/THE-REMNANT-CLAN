/**
 * Canvas text cannot use Tailwind classes, so it resolves the fonts that the TRC root layout loads through
 * `next/font` (CSS variables `--font-trc-display|sans|mono`) and falls back to system fonts before they exist.
 */
type FontKind = 'display' | 'sans' | 'mono';

const VARS: Record<FontKind, string> = {
  display: '--font-trc-display',
  sans: '--font-trc-sans',
  mono: '--font-trc-mono',
};
const FALLBACK: Record<FontKind, string> = {
  display: 'system-ui, sans-serif',
  sans: 'system-ui, sans-serif',
  mono: 'ui-monospace, monospace',
};

const cache: Partial<Record<FontKind, string>> = {};

export function fontFamily(kind: FontKind): string {
  const hit = cache[kind];
  if (hit) return hit;
  if (typeof document === 'undefined') return FALLBACK[kind];
  const raw = getComputedStyle(document.body).getPropertyValue(VARS[kind]).trim();
  if (!raw) return FALLBACK[kind]; // not loaded yet: do not cache so a later paint can pick it up
  const value = `${raw}, ${FALLBACK[kind]}`;
  cache[kind] = value;
  return value;
}
