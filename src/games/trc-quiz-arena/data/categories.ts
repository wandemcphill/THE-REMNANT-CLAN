import type {
  AiLevel,
  CategoryMeta,
  Difficulty,
  RoundLength,
  SpecificCategoryId,
} from '../types';

export const QUIZ_CATEGORIES: CategoryMeta[] = [
  {
    id: 'mixed',
    label: 'Mixed Categories',
    shortLabel: 'Mixed Show',
    description: 'Balanced studio mix across all fourteen arena topics.',
    accentHex: '#38BDF8',
  },
  {
    id: 'countries',
    label: 'Countries & World Geography',
    shortLabel: 'Countries & World',
    description: 'All 195 sovereign countries: capitals, flags, languages, populations, geography, borders, leaders & heritage.',
    accentHex: '#34D399',
  },
  {
    id: 'football',
    label: 'Football',
    shortLabel: 'Football',
    description: 'World Cup, AFCON, current football laws, offside and deliberate-play scenarios, restart decisions, Nigerian Olympic milestones & global competitions.',
    accentHex: '#4ADE80',
  },
  {
    id: 'bible-quiz',
    label: 'Bible Quiz',
    shortLabel: 'Bible Quiz',
    description: 'Bible books, the Pentateuch, Gospels, Acts, prophets, parables, psalms, epistles & Scripture literacy.',
    accentHex: '#FCD34D',
  },
  {
    id: 'science-education',
    label: 'Science',
    shortLabel: 'Science',
    description: 'Physics, chemistry, mathematics, astronomy, plant biology, water cycles, geology, animal life, ecosystems & space discovery.',
    accentHex: '#C084FC',
  },
  {
    id: 'pop-culture',
    label: 'Pop Culture',
    shortLabel: 'Pop Culture',
    description: 'Books and literature, music theory, instrument families, visual arts, opera, blockbusters, global music, TV & comic legends.',
    accentHex: '#F472B6',
  },
  {
    id: 'history',
    label: 'History',
    shortLabel: 'History',
    description: 'Ancient empires, Aksum, Timbuktu, Great Zimbabwe, African royalty, revolutions & heritage milestones.',
    accentHex: '#FBBF24',
  },
  {
    id: 'tech-gaming',
    label: 'Technology',
    shortLabel: 'Technology',
    description: 'Internet foundations, DNS, TCP/IP, web standards, computing, African fintech, esports, consoles & AI.',
    accentHex: '#22D3EE',
  },
  {
    id: 'nigeria-general',
    label: 'Nigeria & General Knowledge',
    shortLabel: 'Nigeria GK',
    description: 'States, national borders, plateaus, river systems, landmarks, heritage, constitutional structure, public institutions, rights & civic facts.',
    accentHex: '#10B981',
  },
  {
    id: 'lagos-culture',
    label: 'Lagos & Nigerian Culture',
    shortLabel: 'Lagos & Culture',
    description: 'Lagos islands, festivals, heritage, food & iconic traditions.',
    accentHex: '#F5B731',
  },
  {
    id: 'afrobeats-music',
    label: 'Afrobeats & Music',
    shortLabel: 'Afrobeats',
    description: 'Pioneers, producers, albums, awards & global rhythms.',
    accentHex: '#A855F7',
  },
  {
    id: 'nollywood-entertainment',
    label: 'Nollywood & Entertainment',
    shortLabel: 'Nollywood',
    description: 'Cinema milestones, directors, classics, comedy & screen culture.',
    accentHex: '#F97360',
  },
  {
    id: 'sports',
    label: 'Sports',
    shortLabel: 'Sports',
    description: 'Olympic history, athletics, basketball, tennis, volleyball, cricket, rugby, boxing & champions.',
    accentHex: '#22C55E',
  },
  {
    id: 'world-knowledge',
    label: 'World Knowledge',
    shortLabel: 'World',
    description: 'Animals and their young, animal groups, wildlife, continents, oceans, mountains, rivers, financial literacy, critical thinking and global knowledge.',
    accentHex: '#60A5FA',
  },
  {
    id: 'english-language',
    label: 'IELTS Prep Quiz',
    shortLabel: 'IELTS Prep',
    description: 'IELTS-style Listening, Reading, Writing & Speaking practice, grammar, vocabulary, pronunciation and everyday conversation.',
    accentHex: '#A78BFA',
  },
];

export const SPECIFIC_CATEGORY_IDS: SpecificCategoryId[] = [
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
  'english-language',
];

export const CATEGORY_LABEL_MAP: Record<string, CategoryMeta> = Object.fromEntries(
  QUIZ_CATEGORIES.map((cat) => [cat.id, cat])
);

export const DIFFICULTY_META: Record<
  Difficulty,
  { label: string; secondsPerQuestion: number; description: string }
> = {
  easy: {
    label: 'Easy',
    secondsPerQuestion: 20,
    description: 'Approachable questions · 20s timer',
  },
  standard: {
    label: 'Standard',
    secondsPerQuestion: 16,
    description: 'Balanced studio show · 16s timer',
  },
  challenge: {
    label: 'Challenge',
    secondsPerQuestion: 13,
    description: 'Championship pace · 13s timer',
  },
};

export interface AiLevelMeta {
  id: AiLevel;
  label: string;
  shortLabel: string;
  tagline: string;
  accuracyPercentLabel: string;
  stars: 1 | 2 | 3 | 4;
  accentHex: string;
  accuracyMultiplier: number;
  accuracyOffset: number;
  speedScale: number; // < 1 = faster responses
  streakBoostScale: number;
}

export const AI_LEVEL_META: Record<AiLevel, AiLevelMeta> = {
  rookie: {
    id: 'rookie',
    label: 'Rookie AI',
    shortLabel: 'Rookie',
    tagline: 'Relaxed studio warm-up with slower responses.',
    accuracyPercentLabel: '~45%',
    stars: 1,
    accentHex: '#34D399',
    accuracyMultiplier: 0.72,
    accuracyOffset: -0.1,
    speedScale: 1.32,
    streakBoostScale: 0.5,
  },
  contender: {
    id: 'contender',
    label: 'Contender AI',
    shortLabel: 'Contender',
    tagline: 'Balanced broadcast rivals built for close finishes.',
    accuracyPercentLabel: '~65%',
    stars: 2,
    accentHex: '#38BDF8',
    accuracyMultiplier: 1.0,
    accuracyOffset: 0.0,
    speedScale: 1.0,
    streakBoostScale: 1.0,
  },
  champion: {
    id: 'champion',
    label: 'Champion AI',
    shortLabel: 'Champion',
    tagline: 'Sharp trivia pros who punish slow hesitation.',
    accuracyPercentLabel: '~80%',
    stars: 3,
    accentHex: '#F5B731',
    accuracyMultiplier: 1.15,
    accuracyOffset: 0.08,
    speedScale: 0.8,
    streakBoostScale: 1.2,
  },
  grandmaster: {
    id: 'grandmaster',
    label: 'Grandmaster AI',
    shortLabel: 'Grandmaster',
    tagline: 'Relentless lightning responses for arena masters.',
    accuracyPercentLabel: '~90%',
    stars: 4,
    accentHex: '#C084FC',
    accuracyMultiplier: 1.24,
    accuracyOffset: 0.14,
    speedScale: 0.65,
    streakBoostScale: 1.4,
  },
};

export const AI_LEVEL_ORDER: AiLevel[] = [
  'rookie',
  'contender',
  'champion',
  'grandmaster',
];

export const ROUND_LENGTH_OPTIONS: Array<{
  value: RoundLength;
  label: string;
  subtitle: string;
}> = [
  { value: 5, label: 'Quick Play', subtitle: '5 Questions' },
  { value: 10, label: 'Classic Show', subtitle: '10 Questions' },
  { value: 15, label: 'Marathon', subtitle: '15 Questions' },
];
