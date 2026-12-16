/**
 * JAPA city catalogue helpers — data-driven availability for starting cities.
 */

import cityRegistry from './cities/registry.json';
import lagosCity from './cities/lagos.json';
import londonCity from './cities/london.json';
import atlantaCity from './cities/atlanta.json';
import usPendingCity from './cities/us_pending.json';
import type { JapaCityRecord, JapaCityRegistryFile } from './types';
import { CityNotFoundError } from './types';

const REGISTRY = cityRegistry as JapaCityRegistryFile;

const CITY_CONFIGS: Record<string, JapaCityRecord> = {
  lagos: lagosCity as JapaCityRecord,
  london: londonCity as JapaCityRecord,
  atlanta: atlantaCity as JapaCityRecord,
  us_pending: usPendingCity as JapaCityRecord,
};

export function listCityRoster(): JapaCityRegistryFile['cities'] {
  return REGISTRY.cities;
}

export function getCity(cityId: string): JapaCityRecord {
  const city = CITY_CONFIGS[cityId];
  if (!city) throw new CityNotFoundError(cityId);
  return city;
}

/** Cities a player may choose at character creation / Phase 0 start. */
export function listAvailableStartCities(): JapaCityRecord[] {
  return REGISTRY.cities
    .filter((c) => c.available)
    .map((c) => getCity(c.id))
    .filter((city) => city.available && city.playableDistrictReady);
}

export function assertCitySelectableAsStart(cityId: string): JapaCityRecord {
  const city = getCity(cityId);
  if (!city.available || !city.playableDistrictReady) {
    throw new Error(`City is not available as a starting location: ${cityId}`);
  }
  return city;
}
