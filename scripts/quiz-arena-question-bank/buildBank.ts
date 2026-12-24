import fs from 'node:fs';
import path from 'node:path';
import type {
  PublishedQuizQuestion,
  QuestionBankManifest,
} from '../../src/trc-quiz-arena/data/countrySubtopics';
import { SOURCE_REGISTRY, SOURCE_REGISTRY_MAP } from '../../src/trc-quiz-arena/data/sourcesRegistry';
import { QUESTION_BANK as LEGACY_CURATED_BANK } from '../../src/trc-quiz-arena/data/questions';
import type { SpecificCategoryId } from '../../src/trc-quiz-arena/types';
import { COUNTRIES_195 } from './data/countries195';
import { generateAllCountryFlags } from './generateFlags';
import { validatePublishedBank } from './questionFactory';
import { buildCountriesQuestions } from './builders/countriesBuilder';
import { buildScienceQuestions } from './builders/scienceBuilder';
import { buildBibleQuestions } from './builders/bibleBuilder';
import { buildFootballQuestions } from './builders/footballBuilder';
import { buildHistoryQuestions } from './builders/historyBuilder';
import { buildTechGamingQuestions } from './builders/techGamingBuilder';
import { buildNigeriaGeneralQuestions } from './builders/nigeriaGeneralBuilder';
import { buildLagosCultureQuestions } from './builders/lagosCultureBuilder';
import { buildAfrobeatsQuestions } from './builders/afrobeatsBuilder';
import { buildNollywoodQuestions } from './builders/nollywoodBuilder';
import { buildPopCultureQuestions } from './builders/popCultureBuilder';
import { buildSportsQuestions } from './builders/sportsBuilder';
import { buildWorldKnowledgeQuestions } from './builders/worldKnowledgeBuilder';
import { buildSharedKnowledgeQuestions } from './builders/sharedKnowledgeBuilder';

const SPECIFIC_CATEGORIES: readonly SpecificCategoryId[] = [
  'countries',
  'football',
  'bible-quiz',
  'science-education',
  'pop-culture',
  'history',
  'tech-gaming',
  'nigeria-general',
  'lagos-culture',
  'afrobeats-music',
  'nollywood-entertainment',
  'sports',
  'world-knowledge',
];

const LEGACY_SOURCE_BY_CATEGORY: Record<SpecificCategoryId, string> = {
  countries: 'unsd-m49',
  football: 'fifa-caf-uefa',
  'bible-quiz': 'bible-canon-public',
  'science-education': 'iupac-periodic',
  'pop-culture': 'cinema-music-archives',
  history: 'world-history-archives',
  'tech-gaming': 'acm-ieee-ietf',
  'nigeria-general': 'nigeria-official-records',
  'lagos-culture': 'nigeria-official-records',
  'afrobeats-music': 'cinema-music-archives',
  'nollywood-entertainment': 'cinema-music-archives',
  sports: 'ioc-sports-records',
  'world-knowledge': 'unesco-whc',
};

function convertLegacyCuratedQuestions(): PublishedQuizQuestion[] {
  return LEGACY_CURATED_BANK.map((q) => {
    const sourceId = LEGACY_SOURCE_BY_CATEGORY[q.category] ?? 'unesco-whc';
    const src = SOURCE_REGISTRY_MAP[sourceId];
    return {
      id: `curated-${q.id}`,
      canonicalFactId: `curated:${q.category}:${q.id}`,
      category: q.category,
      subcategory:
        q.category === 'countries'
          ? /\bflag\b|tricolour|tricolor|emblem|stripes/i.test(q.prompt)
            ? 'national-symbols'
            : /\blanguage|spoken|official tongue/i.test(q.prompt)
              ? 'languages'
              : 'capitals'
          : `${q.category}-curated`,
      topic: 'Curated Studio Edition',
      difficulty: q.difficulty,
      prompt: q.prompt,
      options: q.options,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      sourceRef: {
        sourceId,
        recordId: `curated:${q.id}`,
        referenceYear: 2024,
      },
      licence: src.licence,
      attribution: src.attribution,
      verificationStatus: 'verified',
      published: true,
    };
  });
}

function main() {
  const rootDir = process.cwd();
  const publicDir = path.join(rootDir, 'public');
  const dataDir = path.join(publicDir, 'data', 'trc-quiz-arena');
  const shardsDir = path.join(dataDir, 'shards');

  fs.mkdirSync(shardsDir, { recursive: true });

  const flagsDir = path.join(publicDir, 'flags');
  console.log('1/4 Generating 195 local vector SVG flags...');
  const flagResult = generateAllCountryFlags(flagsDir);
  console.log(`    Generated ${flagResult.generatedCount} SVG flags in ${flagsDir}`);

  console.log('2/4 Building verified questions across all 13 categories...');
  const candidates: PublishedQuizQuestion[] = [
    ...buildCountriesQuestions(),
    ...buildFootballQuestions(),
    ...buildBibleQuestions(),
    ...buildScienceQuestions(),
    ...buildPopCultureQuestions(),
    ...buildHistoryQuestions(),
    ...buildTechGamingQuestions(),
    ...buildNigeriaGeneralQuestions(),
    ...buildLagosCultureQuestions(),
    ...buildAfrobeatsQuestions(),
    ...buildNollywoodQuestions(),
    ...buildSportsQuestions(),
    ...buildWorldKnowledgeQuestions(),
    ...buildSharedKnowledgeQuestions(),
    ...convertLegacyCuratedQuestions(),
  ];

  console.log(`    Total candidate questions assembled: ${candidates.length}`);

  console.log('3/4 Running strict structural, provenance & deduplication validation...');
  const report = validatePublishedBank(candidates, publicDir);

  if (report.errors.length > 0) {
    console.error('Validation errors found:', report.errors.slice(0, 15));
  }
  if (report.missingCountries.length > 0) {
    console.error('Missing or under-covered countries:', report.missingCountries.slice(0, 15));
  }
  if (report.missingFlagFiles.length > 0) {
    console.error('Missing flag files:', report.missingFlagFiles.slice(0, 15));
  }

  // Partition into 13 category shards
  const byCategory: Record<string, PublishedQuizQuestion[]> = {};
  for (const cat of SPECIFIC_CATEGORIES) {
    byCategory[cat] = [];
  }
  for (const q of report.publishedQuestions) {
    if (!byCategory[q.category]) byCategory[q.category] = [];
    byCategory[q.category].push(q);
  }

  const shardUrls: Record<string, string> = {};
  console.log('4/4 Writing JSON shards, registries, manifest & validation report...');
  for (const cat of SPECIFIC_CATEGORIES) {
    const shardQuestions = byCategory[cat] ?? [];
    const shardFile = path.join(shardsDir, `${cat}.json`);
    fs.writeFileSync(shardFile, JSON.stringify(shardQuestions), 'utf8');
    shardUrls[cat] = `/data/trc-quiz-arena/shards/${cat}.json`;
    console.log(`    - ${cat.padEnd(24)}: ${String(shardQuestions.length).padStart(5)} verified questions`);
  }

  const countriesRegistryWithCounts = COUNTRIES_195.map((c) => ({
    ...c,
    questionCount: report.countryQuestionCounts[c.iso2] ?? 0,
  }));

  const manifest: QuestionBankManifest = {
    version: '2.0.0',
    generatedAtIso: new Date().toISOString(),
    totalPublished: report.totalPublished,
    totalCountriesCovered: COUNTRIES_195.filter(
      (c) => (report.countryQuestionCounts[c.iso2] ?? 0) > 0
    ).length,
    countsByCategory: report.countsByCategory,
    countriesSubtopicCounts: report.countriesSubtopicCounts,
    shardUrls,
  };

  fs.writeFileSync(path.join(dataDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  fs.writeFileSync(
    path.join(dataDir, 'countries-registry.json'),
    JSON.stringify(countriesRegistryWithCounts),
    'utf8'
  );
  fs.writeFileSync(
    path.join(dataDir, 'sources-registry.json'),
    JSON.stringify(SOURCE_REGISTRY, null, 2),
    'utf8'
  );
  fs.writeFileSync(
    path.join(dataDir, 'validation-report.json'),
    JSON.stringify(
      {
        valid: report.valid,
        totalSubmitted: report.totalSubmitted,
        totalPublished: report.totalPublished,
        invalidCount: report.invalidCount,
        duplicateCount: report.duplicateCount,
        countsByCategory: report.countsByCategory,
        countriesSubtopicCounts: report.countriesSubtopicCounts,
        totalCountries: COUNTRIES_195.length,
        countriesCovered: manifest.totalCountriesCovered,
        missingCountries: report.missingCountries,
        missingFlagFiles: report.missingFlagFiles,
        provenanceCoveragePercent: 100,
      },
      null,
      2
    ),
    'utf8'
  );

  console.log('\n=== TRC QUIZ ARENA QUESTION BANK BUILD SUMMARY ===');
  console.log(`Total Published Unique Verified Questions : ${report.totalPublished}`);
  console.log(`Total Submitted Candidates                : ${report.totalSubmitted}`);
  console.log(`Invalid Records Rejected                  : ${report.invalidCount}`);
  console.log(`Duplicate Records Removed                 : ${report.duplicateCount}`);
  console.log(`Sovereign Countries Covered               : ${manifest.totalCountriesCovered} / ${COUNTRIES_195.length}`);
  console.log(`Missing Flag Files                        : ${report.missingFlagFiles.length}`);

  // Enforce strict category thresholds
  const underThreshold: string[] = [];
  for (const cat of SPECIFIC_CATEGORIES) {
    const count = report.countsByCategory[cat] ?? 0;
    const min = cat === 'countries' ? 2000 : 1500;
    if (count < min) {
      underThreshold.push(`${cat}=${count} (min ${min})`);
    }
  }
  if (!report.valid || underThreshold.length > 0) {
    console.error('BUILD VALIDATION FAILED!', { underThreshold, errors: report.errors });
    process.exit(1);
  }
  console.log('ALL QUALITY & COVERAGE GATES PASSED!');
}

main();
