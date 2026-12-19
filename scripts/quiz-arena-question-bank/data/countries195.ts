import type { CountryRegistryRecord } from '../../../src/trc-quiz-arena/data/countrySubtopics';
import { COUNTRIES_PART_1_RAW, hydrateCountryTuples } from './countries195Part1';
import { COUNTRIES_PART_2_RAW } from './countries195Part2';

export const COUNTRIES_195: readonly CountryRegistryRecord[] = [
  ...hydrateCountryTuples(COUNTRIES_PART_1_RAW),
  ...hydrateCountryTuples(COUNTRIES_PART_2_RAW),
];

export const COUNTRIES_BY_ISO2: Record<string, CountryRegistryRecord> =
  Object.fromEntries(COUNTRIES_195.map((c) => [c.iso2, c]));
