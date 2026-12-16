import { describe, expect, it } from 'vitest';
import {
  assertCitySelectableAsStart,
  getCity,
  listAvailableStartCities,
  listCityRoster,
} from './cities';
import { CityNotFoundError } from './types';

describe('JAPA city catalogue (Phase 0–1)', () => {
  it('lists Lagos, London, Atlanta, and US pending in the roster', () => {
    const ids = listCityRoster().map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['lagos', 'london', 'atlanta', 'us_pending']));
  });

  it('exposes Studio-ready cities as start options', () => {
    const starts = listAvailableStartCities();
    expect(starts.every((c) => c.available && c.playableDistrictReady)).toBe(true);
    expect(starts.map((c) => c.id).sort()).toEqual(['atlanta', 'lagos', 'london']);
    expect(starts.some((c) => c.id === 'us_pending')).toBe(false);
  });

  it('rejects unavailable start cities', () => {
    expect(() => assertCitySelectableAsStart('us_pending')).toThrow(/not available/i);
    expect(assertCitySelectableAsStart('lagos').id).toBe('lagos');
    expect(assertCitySelectableAsStart('london').id).toBe('london');
    expect(assertCitySelectableAsStart('atlanta').id).toBe('atlanta');
  });

  it('loads city configs with jurisdiction and travel links', () => {
    const lagos = getCity('lagos');
    expect(lagos.jurisdiction).toBe('NG-LA');
    expect(lagos.travelLinks).toEqual(expect.arrayContaining(['london', 'atlanta', 'us_pending']));
    expect(getCity('atlanta').jurisdiction).toBe('US-GA');
    expect(() => getCity('atlantis')).toThrow(CityNotFoundError);
  });
});
