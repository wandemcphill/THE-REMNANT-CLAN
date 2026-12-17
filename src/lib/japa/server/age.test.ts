import { describe, expect, it } from 'vitest';
import { computeAgeYears, isAdultDateOfBirth, validateDateOfBirth } from './age';

const NOW = new Date('2026-12-16T12:00:00Z');

describe('JAPA age gate', () => {
  it('counts whole years and respects birthdays', () => {
    expect(computeAgeYears('2008-12-16', NOW)).toBe(18);
    expect(computeAgeYears('2008-12-17', NOW)).toBe(17);
    expect(computeAgeYears('1990-01-01', NOW)).toBe(36);
    expect(computeAgeYears('2000-02-29', NOW)).toBe(26);
  });

  it('treats exactly 18 as adult and one day short as not', () => {
    expect(isAdultDateOfBirth('2008-12-16', NOW)).toBe(true);
    expect(isAdultDateOfBirth('2008-12-17', NOW)).toBe(false);
    expect(isAdultDateOfBirth(null, NOW)).toBe(false);
    expect(isAdultDateOfBirth('not a date', NOW)).toBe(false);
  });

  it('accepts a valid adult date of birth', () => {
    expect(validateDateOfBirth(' 1995-06-30 ', NOW)).toEqual({ ok: true, dateOfBirth: '1995-06-30' });
  });

  it('rejects malformed, impossible, future, ancient and underage dates', () => {
    expect(validateDateOfBirth(undefined, NOW)).toEqual({ ok: false, code: 'invalid_format' });
    expect(validateDateOfBirth('30/06/1995', NOW)).toEqual({ ok: false, code: 'invalid_format' });
    expect(validateDateOfBirth('1995-02-31', NOW)).toEqual({ ok: false, code: 'invalid_date' });
    expect(validateDateOfBirth('2030-01-01', NOW)).toEqual({ ok: false, code: 'in_future' });
    expect(validateDateOfBirth('1850-01-01', NOW)).toEqual({ ok: false, code: 'too_old' });
    expect(validateDateOfBirth('2012-05-05', NOW)).toEqual({ ok: false, code: 'underage', dateOfBirth: '2012-05-05' });
  });
});
