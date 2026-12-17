/** JAPA is adult-only. The date of birth is self-declared, stored server-side and locked once set. */

export const JAPA_MIN_AGE_YEARS = 18;

const DOB_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export type DobValidation =
  | { ok: true; dateOfBirth: string }
  | { ok: false; code: 'invalid_format' | 'invalid_date' | 'in_future' | 'too_old' }
  /** Valid date, but under 18. The caller stores it (locked) so the member cannot retry with another date. */
  | { ok: false; code: 'underage'; dateOfBirth: string };

function parseIsoDate(value: string): { y: number; m: number; d: number } | null {
  const match = DOB_PATTERN.exec(value);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) {
    return null;
  }
  return { y, m, d };
}

/** Whole years completed on `now` (UTC calendar days). Returns null for an unparseable date. */
export function computeAgeYears(dateOfBirth: string, now: Date = new Date()): number | null {
  const dob = parseIsoDate(dateOfBirth);
  if (!dob) return null;
  let age = now.getUTCFullYear() - dob.y;
  const beforeBirthday =
    now.getUTCMonth() + 1 < dob.m || (now.getUTCMonth() + 1 === dob.m && now.getUTCDate() < dob.d);
  if (beforeBirthday) age -= 1;
  return age;
}

export function isAdultDateOfBirth(dateOfBirth: string | null | undefined, now: Date = new Date()): boolean {
  if (!dateOfBirth) return false;
  const age = computeAgeYears(dateOfBirth, now);
  return age !== null && age >= JAPA_MIN_AGE_YEARS;
}

export function validateDateOfBirth(input: unknown, now: Date = new Date()): DobValidation {
  if (typeof input !== 'string') return { ok: false, code: 'invalid_format' };
  const value = input.trim();
  if (!DOB_PATTERN.test(value)) return { ok: false, code: 'invalid_format' };
  const parsed = parseIsoDate(value);
  if (!parsed) return { ok: false, code: 'invalid_date' };
  const age = computeAgeYears(value, now);
  if (age === null) return { ok: false, code: 'invalid_date' };
  if (age < 0) return { ok: false, code: 'in_future' };
  if (age > 120) return { ok: false, code: 'too_old' };
  if (age < JAPA_MIN_AGE_YEARS) return { ok: false, code: 'underage', dateOfBirth: value };
  return { ok: true, dateOfBirth: value };
}
