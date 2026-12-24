export type CountrySubtopicId =
  | 'capitals'
  | 'languages'
  | 'flags'
  | 'country-populations'
  | 'cities-populations'
  | 'continents-regions'
  | 'mountains-volcanoes'
  | 'oceans-rivers-lakes'
  | 'borders-locations'
  | 'peoples-ethnic-groups'
  | 'presidents-heads-of-state'
  | 'famous-people'
  | 'national-cultural-heritage'
  | 'spellings-place-names'
  | 'national-symbols'
  | 'historical-civilisations';

export interface CountrySubtopicMeta {
  id: CountrySubtopicId;
  label: string;
  shortLabel: string;
  description: string;
}

export const COUNTRY_SUBTOPICS: readonly CountrySubtopicMeta[] = [
  {
    id: 'capitals',
    label: 'Countries & Capitals',
    shortLabel: 'Capitals',
    description: 'Official, administrative, constitutional, and historical capitals.',
  },
  {
    id: 'languages',
    label: 'Countries & Languages',
    shortLabel: 'Languages',
    description: 'Official, national, regional, and indigenous languages & scripts.',
  },
  {
    id: 'flags',
    label: 'Countries & Flags',
    shortLabel: 'Flags',
    description: 'National flag visual identification, colours, emblems, and ISO codes.',
  },
  {
    id: 'country-populations',
    label: 'Country Populations',
    shortLabel: 'Populations',
    description: 'Dated UN 2024 estimates, rankings, and demographic comparisons.',
  },
  {
    id: 'cities-populations',
    label: 'Cities & Populations',
    shortLabel: 'Cities',
    description: 'Major cities, agglomerations, and metropolitan areas with dated figures.',
  },
  {
    id: 'continents-regions',
    label: 'Continents & Regions',
    shortLabel: 'Regions',
    description: 'UN M49 subregions, continental groupings, and transcontinental states.',
  },
  {
    id: 'mountains-volcanoes',
    label: 'Mountains & Volcanoes',
    shortLabel: 'Peaks & Volcanoes',
    description: 'Highest peaks, mountain ranges, active & dormant volcanoes, Ring of Fire.',
  },
  {
    id: 'oceans-rivers-lakes',
    label: 'Oceans, Rivers & Lakes',
    shortLabel: 'Waters',
    description: 'Deepest trenches, major river basins, watersheds, and great lakes.',
  },
  {
    id: 'borders-locations',
    label: 'Country Borders & Geographic Locations',
    shortLabel: 'Borders',
    description: 'Landlocked states, island nations, neighbours, and strategic straits.',
  },
  {
    id: 'peoples-ethnic-groups',
    label: 'Peoples, Tribes & Ethnic Groups',
    shortLabel: 'Peoples',
    description: 'Indigenous communities, ethnic groups, and linguistic heritage.',
  },
  {
    id: 'presidents-heads-of-state',
    label: 'Presidents & Former Heads of State',
    shortLabel: 'Leaders',
    description: 'Founding leaders, former presidents, prime ministers, and term dates.',
  },
  {
    id: 'famous-people',
    label: 'Famous People & Personalities',
    shortLabel: 'Personalities',
    description: 'Scientists, writers, artists, Nobel laureates, explorers, and icons.',
  },
  {
    id: 'national-cultural-heritage',
    label: 'National & Cultural Heritage',
    shortLabel: 'Heritage',
    description: 'UNESCO World Heritage sites, monuments, traditions, and architecture.',
  },
  {
    id: 'spellings-place-names',
    label: 'Country, City & Place-Name Spellings',
    shortLabel: 'Spellings',
    description: 'Official names, diacritics, demonyms, and historical place names.',
  },
  {
    id: 'national-symbols',
    label: 'National Symbols',
    shortLabel: 'Symbols',
    description: 'Currencies, national emblems, anthems, flora, fauna, and mottos.',
  },
  {
    id: 'historical-civilisations',
    label: 'Historical Events & Civilisations',
    shortLabel: 'Civilisations',
    description: 'Independence milestones, treaties, and ancient civilisations by country.',
  },
];

export const COUNTRY_SUBTOPIC_MAP: Record<CountrySubtopicId, CountrySubtopicMeta> =
  Object.fromEntries(COUNTRY_SUBTOPICS.map((s) => [s.id, s])) as Record<
    CountrySubtopicId,
    CountrySubtopicMeta
  >;

export type LanguageStatusLabel =
  | 'official'
  | 'national'
  | 'recognised'
  | 'regional'
  | 'de-facto-national';

export interface CountryLanguageEntry {
  name: string;
  status: LanguageStatusLabel;
}

export interface CountryRegistryRecord {
  iso2: string;
  iso3: string;
  m49: string;
  standardName: string;
  commonName: string;
  officialName: string;
  sovereigntyStatus: 'un-member' | 'un-observer';
  continent:
    | 'Africa'
    | 'Asia'
    | 'Europe'
    | 'North America'
    | 'South America'
    | 'Oceania';
  unRegion: string;
  unSubregion: string;
  capital: string;
  capitalNote?: string;
  languages: CountryLanguageEntry[];
  population2024Millions: number;
  populationDisplay: string;
  landlocked: boolean;
  islandNation: boolean;
  currency: string;
  demonym: string;
  flagAssetPath: string;
  flagColors: string[];
  flagLayout: 'h3' | 'v3' | 'h2' | 'v2' | 'cross' | 'nordic' | 'canton' | 'disc' | 'triangle' | 'diagonal';
  flagEmblem: string;
  geographyFeature: string;
  borderNote: string;
  profileFact: string;
  independenceOrMilestone: string;
}

export interface QuestionSourceRef {
  sourceId: string;
  recordId: string;
  referenceYear?: number;
  measurementDefinition?: string;
}

export interface PublishedQuizQuestion {
  id: string;
  canonicalFactId: string;
  category: import('../types').SpecificCategoryId;
  subcategory: string;
  topic: string;
  countryCode?: string;
  difficulty: import('../types').Difficulty;
  prompt: string;
  stimulusMode?: 'reading' | 'listening' | 'writing' | 'speaking';
  stimulusText?: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  explanation: string;
  flagAssetPath?: string;
  sourceRef: QuestionSourceRef;
  licence: string;
  attribution: string;
  verificationStatus: 'verified';
  published: true;
}

export interface QuestionBankManifest {
  version: string;
  generatedAtIso: string;
  generatedAt?: string;
  totalPublished: number;
  totalPublishedQuestions?: number;
  totalCountriesCovered: number;
  sovereignCountriesCovered?: number;
  sovereignCountriesTotal?: number;
  categoryCount?: number;
  countsByCategory: Record<string, number>;
  countriesSubtopicCounts: Record<string, number>;
  countryQuestionCounts?: Record<string, number>;
  invalidRejectedCount?: number;
  duplicateRejectedCount?: number;
  shardUrls: Record<string, string>;
  shards?: Record<string, { path: string; count: number }>;
}
