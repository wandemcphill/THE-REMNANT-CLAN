/** Pure age + geography helpers. Ages are ALWAYS derived server-side from the stored date of birth. */

const DOB_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseDob(dob: string): { y: number; m: number; d: number } | null {
  const m = DOB_RE.exec(dob);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { y, m: mo, d };
}

/** Whole years completed on `now` (UTC). Returns -1 for an unparseable or future date. */
export function ageOn(dob: string, now: number): number {
  const p = parseDob(dob);
  if (!p) return -1;
  const n = new Date(now);
  let age = n.getUTCFullYear() - p.y;
  const beforeBirthday = n.getUTCMonth() + 1 < p.m || (n.getUTCMonth() + 1 === p.m && n.getUTCDate() < p.d);
  if (beforeBirthday) age -= 1;
  return age >= 0 ? age : -1;
}

export const isAdultDob = (dob: string, now: number, minAge = 18) => ageOn(dob, now) >= minAge;

// ------------------------------------------------------------------------------- geography
const R_KM = 6371.0088;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Rounds a coordinate to a ~2 km grid cell. Exact coordinates are never persisted. */
export const cellOf = (v: number) => Math.round(v / 0.02) * 0.02;
export const roundCell = (v: number) => Number(cellOf(v).toFixed(3));

export interface BoundingBox { minLat: number; maxLat: number; minLng: number; maxLng: number }
export function boundingBox(lat: number, lng: number, radiusKm: number): BoundingBox {
  const dLat = (radiusKm / R_KM) * (180 / Math.PI);
  const dLng = dLat / Math.max(0.01, Math.cos(rad(lat)));
  return { minLat: lat - dLat, maxLat: lat + dLat, minLng: lng - dLng, maxLng: lng + dLng };
}

export const RADIUS_PRESETS_KM = [5, 10, 15, 25, 50] as const;
export function normaliseRadius(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(20000, Math.round(n));
}

/**
 * Display-safe distance: never finer than a coarse bucket, so repeated queries from different points cannot
 * trilaterate a member. Returns null when the member hides distance.
 */
export function approximateDistanceLabel(km: number | null, show: boolean): string | null {
  if (km == null || !show) return null;
  if (km < 2) return "Less than 2 km away";
  if (km <= 10) return `About ${Math.round(km)} km away`;
  if (km <= 50) return `About ${Math.round(km / 5) * 5} km away`;
  if (km <= 200) return `About ${Math.round(km / 25) * 25} km away`;
  return `Over ${Math.round(km / 100) * 100} km away`;
}

/** Distance between two members' stored cells (never exact positions). */
export function cellDistanceKm(
  a: { latCell: number | null; lngCell: number | null },
  b: { latCell: number | null; lngCell: number | null },
): number | null {
  if (a.latCell == null || a.lngCell == null || b.latCell == null || b.lngCell == null) return null;
  return haversineKm(a.latCell, a.lngCell, b.latCell, b.lngCell);
}
