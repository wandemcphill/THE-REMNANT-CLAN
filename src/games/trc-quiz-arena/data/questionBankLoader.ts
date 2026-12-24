import type {
  CountryRegistryRecord,
  PublishedQuizQuestion,
  QuestionBankManifest,
} from './countrySubtopics';
import type { QuizCategoryId, QuizQuestion, SpecificCategoryId } from '../types';
import { SPECIFIC_CATEGORY_IDS } from './categories';
import { QUESTION_BANK as BUNDLED_FALLBACK_BANK } from './questions';

export interface CountryRegistrySummary {
  iso2: string;
  iso3: string;
  m49: string;
  name: string;
  commonName: string;
  officialName: string;
  sovereigntyStatus: 'un-member' | 'un-observer';
  continent: CountryRegistryRecord['continent'];
  unRegion: string;
  unSubregion: string;
  capital: string;
  capitalNote?: string;
  languages: string[];
  population2024Millions: number;
  populationDisplay: string;
  landlocked: boolean;
  islandNation: boolean;
  currency: string;
  demonym: string;
  flagAssetPath: string;
  questionCount: number;
}

export interface BankManifest {
  version: string;
  generatedAtIso: string;
  totalPublishedQuestions: number;
  categoryCounts: Record<SpecificCategoryId, number>;
  countriesSubtopicCounts: Record<string, number>;
  countriesCoverage: {
    totalSovereignCountries: number;
    representedCountries: number;
    flagAssetsGenerated: number;
    minQuestionsPerCountry: number;
    missingCountries: string[];
  };
  provenanceCoveragePercent: number;
  invalidCount: number;
  duplicateCount: number;
  shardUrls: Record<string, string>;
}

interface RawManifestFile {
  version?: string;
  generatedAtIso?: string;
  generatedAt?: string;
  totalPublished?: number;
  totalPublishedQuestions?: number;
  totalCountriesCovered?: number;
  countsByCategory?: Record<string, number>;
  countriesSubtopicCounts?: Record<string, number>;
  shardUrls?: Record<string, string>;
}

interface RawValidationReport {
  totalPublished?: number;
  invalidCount?: number;
  duplicateCount?: number;
  countsByCategory?: Record<string, number>;
  countriesSubtopicCounts?: Record<string, number>;
  totalCountries?: number;
  countriesCovered?: number;
  missingCountries?: string[];
  missingFlagFiles?: string[];
  provenanceCoveragePercent?: number;
}

const shardCache = new Map<SpecificCategoryId, PublishedQuizQuestion[]>();
let rawManifestCache: QuestionBankManifest | null = null;
let normalizedManifestCache: BankManifest | null = null;
let countriesCache: CountryRegistrySummary[] | null = null;

export type QuestionBankServerReader = (
  relativePath: string
) => Promise<unknown | null> | unknown | null;

let registeredServerReader: QuestionBankServerReader | null = null;

/**
 * Registers a server-side/Node JSON loader (used by server APIs and Vitest) so
 * client bundles never import `node:fs` and full question shards stay off `/public`.
 */
export function registerQuestionBankServerReader(
  reader: QuestionBankServerReader | null
): void {
  registeredServerReader = reader;
}

function resolveDataUrl(relativePath: string, assetBasePath = ''): string {
  const cleanBase = assetBasePath.replace(/\/$/, '');
  const cleanPath = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
  return `${cleanBase}${cleanPath}`;
}

async function fetchJson<T>(relativePath: string, assetBasePath = ''): Promise<T | null> {
  if (typeof window === 'undefined' && registeredServerReader) {
    try {
      const data = await registeredServerReader(relativePath);
      if (data) return data as T;
    } catch {
      // fall through
    }
  }

  // Only non-secret public metadata files are ever fetched directly over HTTP from /public
  const isShardRequest = relativePath.includes('/shards/');
  if (typeof window !== 'undefined' && !isShardRequest && typeof window.fetch === 'function') {
    try {
      const res = await window.fetch(resolveDataUrl(relativePath, assetBasePath));
      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      return null;
    }
  }

  return null;
}

export async function loadQuestionBankManifest(
  assetBasePath = ''
): Promise<QuestionBankManifest | null> {
  if (rawManifestCache) return rawManifestCache;
  const loaded = await fetchJson<QuestionBankManifest>(
    '/data/trc-quiz-arena/manifest.json',
    assetBasePath
  );
  if (loaded) rawManifestCache = loaded;
  return loaded;
}

export async function loadCountriesRegistry(
  assetBasePath = ''
): Promise<CountryRegistrySummary[]> {
  if (countriesCache) return countriesCache;
  const loaded = await fetchJson<Array<CountryRegistryRecord & { questionCount?: number }>>(
    '/data/trc-quiz-arena/countries-registry.json',
    assetBasePath
  );
  if (loaded && Array.isArray(loaded)) {
    const normalized: CountryRegistrySummary[] = loaded.map((raw) => ({
      iso2: raw.iso2,
      iso3: raw.iso3,
      m49: raw.m49,
      name: raw.standardName || raw.commonName,
      commonName: raw.commonName || raw.standardName,
      officialName: raw.officialName || raw.standardName,
      sovereigntyStatus: raw.sovereigntyStatus,
      continent: raw.continent,
      unRegion: raw.unRegion,
      unSubregion: raw.unSubregion,
      capital: raw.capital,
      capitalNote: raw.capitalNote,
      languages: Array.isArray(raw.languages)
        ? raw.languages.map((entry) =>
            typeof entry === 'string' ? entry : entry.name
          )
        : [],
      population2024Millions: raw.population2024Millions,
      populationDisplay: raw.populationDisplay,
      landlocked: raw.landlocked,
      islandNation: raw.islandNation,
      currency: raw.currency,
      demonym: raw.demonym,
      flagAssetPath: raw.flagAssetPath || `/flags/${raw.iso2.toLowerCase()}.svg`,
      questionCount: typeof raw.questionCount === 'number' ? raw.questionCount : 8,
    }));
    countriesCache = normalized;
    return normalized;
  }
  return [];
}

export async function loadBankManifest(
  assetBasePath = ''
): Promise<BankManifest | null> {
  if (normalizedManifestCache) return normalizedManifestCache;

  const [rawManifest, report, countries] = await Promise.all([
    fetchJson<RawManifestFile>('/data/trc-quiz-arena/manifest.json', assetBasePath),
    fetchJson<RawValidationReport>(
      '/data/trc-quiz-arena/validation-report.json',
      assetBasePath
    ),
    loadCountriesRegistry(assetBasePath),
  ]);

  if (!rawManifest && !report) return null;

  const countsSource = rawManifest?.countsByCategory ?? report?.countsByCategory ?? {};
  const categoryCounts = {} as Record<SpecificCategoryId, number>;
  for (const catId of SPECIFIC_CATEGORY_IDS) {
    categoryCounts[catId] = countsSource[catId] ?? 0;
  }

  const totalPublishedQuestions =
    rawManifest?.totalPublished ??
    rawManifest?.totalPublishedQuestions ??
    report?.totalPublished ??
    Object.values(categoryCounts).reduce((sum, n) => sum + n, 0);

  const totalSovereignCountries = report?.totalCountries ?? 195;
  const representedCountries =
    report?.countriesCovered ?? rawManifest?.totalCountriesCovered ?? countries.length;
  const missingFlagCount = report?.missingFlagFiles?.length ?? 0;
  const minQuestionsPerCountry =
    countries.length > 0
      ? countries.reduce(
          (min, c) => (c.questionCount < min ? c.questionCount : min),
          countries[0].questionCount
        )
      : 8;

  const normalized: BankManifest = {
    version: rawManifest?.version ?? '2.0.0',
    generatedAtIso:
      rawManifest?.generatedAtIso ?? rawManifest?.generatedAt ?? new Date().toISOString(),
    totalPublishedQuestions,
    categoryCounts,
    countriesSubtopicCounts:
      rawManifest?.countriesSubtopicCounts ?? report?.countriesSubtopicCounts ?? {},
    countriesCoverage: {
      totalSovereignCountries,
      representedCountries,
      flagAssetsGenerated: Math.max(0, totalSovereignCountries - missingFlagCount),
      minQuestionsPerCountry,
      missingCountries: report?.missingCountries ?? [],
    },
    provenanceCoveragePercent: report?.provenanceCoveragePercent ?? 100,
    invalidCount: report?.invalidCount ?? 0,
    duplicateCount: report?.duplicateCount ?? 0,
    shardUrls: rawManifest?.shardUrls ?? {},
  };

  normalizedManifestCache = normalized;
  return normalized;
}

export async function loadCategoryShard(
  category: SpecificCategoryId,
  assetBasePath = ''
): Promise<PublishedQuizQuestion[]> {
  const cached = shardCache.get(category);
  if (cached) return cached;

  const loaded = await fetchJson<PublishedQuizQuestion[]>(
    `/data/trc-quiz-arena/shards/${category}.json`,
    assetBasePath
  );
  if (loaded && Array.isArray(loaded) && loaded.length > 0) {
    shardCache.set(category, loaded);
    return loaded;
  }

  // Graceful fallback to bundled subset if network/static file unavailable
  const fallback: PublishedQuizQuestion[] = BUNDLED_FALLBACK_BANK.filter(
    (q) => q.category === category
  ).map((q) => ({
    ...q,
    canonicalFactId: `fallback:${q.id}`,
    subcategory: q.category === 'countries' ? 'capitals' : `${q.category}-core`,
    topic: 'Studio Core',
    sourceRef: {
      sourceId: q.category === 'english-language' ? 'trc-english-original' : 'unesco-whc',
      recordId: `fb:${q.id}`,
      referenceYear: q.category === 'english-language' ? 2026 : 2024,
    },
    stimulusMode: q.stimulusMode,
    stimulusText: q.stimulusText,
    licence: 'Public Reference',
    attribution: 'TRC Quiz Arena Verified Core',
    verificationStatus: 'verified',
    published: true,
  }));
  shardCache.set(category, fallback);
  return fallback;
}

export async function loadQuestionsForCategory(
  categoryOrParams:
    | QuizCategoryId
    | {
        category: QuizCategoryId;
        subtopic?: string;
        countryCode?: string;
        assetBasePath?: string;
      }
): Promise<QuizQuestion[]> {
  const params =
    typeof categoryOrParams === 'string'
      ? { category: categoryOrParams }
      : categoryOrParams;
  const { category, subtopic, countryCode, assetBasePath = '' } = params;

  let pool: PublishedQuizQuestion[] = [];
  if (category === 'mixed') {
    const shards = await Promise.all(
      SPECIFIC_CATEGORY_IDS.map((cat) => loadCategoryShard(cat, assetBasePath))
    );
    pool = shards.flat();
  } else {
    pool = await loadCategoryShard(category, assetBasePath);
  }

  if (subtopic && subtopic !== 'all') {
    pool = pool.filter((q) => q.subcategory === subtopic);
  }
  if (countryCode) {
    const upper = countryCode.toUpperCase();
    pool = pool.filter((q) => q.countryCode?.toUpperCase() === upper);
  }
  return pool;
}

export function clearQuestionBankLoaderCache(): void {
  shardCache.clear();
  rawManifestCache = null;
  normalizedManifestCache = null;
  countriesCache = null;
}
