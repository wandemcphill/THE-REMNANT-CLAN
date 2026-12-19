import type {
  AchievementProgress,
  DailyProgress,
  HostId,
  LocalStats,
  StudioNameplateId,
  StudioOutfitId,
} from '../types';

export type CosmeticRarity = 'Starter' | 'Standard' | 'Signature' | 'Champion' | 'Mythic';

export interface CosmeticProgressReading {
  current: number;
  target: number;
  label: string;
}

export interface StudioHostProfile {
  id: HostId;
  name: string;
  title: string;
  archetype:
    | 'Jovial Entertainer'
    | 'Stern Quizmaster'
    | 'Charismatic Showman'
    | 'Witty Analyst';
  personalityTag: string;
  stagePosture: string;
  animationStyle: string;
  bio: string;
  accentHex: string;
  portraitSrc: string;
  sampleQuote: string;
}

export const STUDIO_HOSTS: readonly StudioHostProfile[] = [
  {
    id: 'chidi',
    name: 'Chidi',
    title: 'Showtime Emcee',
    archetype: 'Jovial Entertainer',
    personalityTag: 'Jovial & High-Energy',
    stagePosture: 'Wide celebratory stance, open hands, warm prime-time smile',
    animationStyle: 'Upbeat bounce & energetic applause beat',
    bio: 'Warm, infectious Saturday-night showman who celebrates rapid-fire speed runs, cheers comebacks, and keeps studio voltage sky-high.',
    accentHex: '#F5B731',
    portraitSrc: '/games/trc-quiz-arena/images/ara_host_chidi_1797640181089.jpg',
    sampleQuote:
      'Lights up, studio family! Every second counts on the clock — answer fast and accurate for the full +200 prime-time magic tonight!',
  },
  {
    id: 'amina',
    name: 'Amina',
    title: 'Chief Quiz Arbiter',
    archetype: 'Stern Quizmaster',
    personalityTag: 'Stern & Disciplined',
    stagePosture: 'Upright commanding stance, sharp gaze, poised clipboard focus',
    animationStyle: 'Crisp authoritative nod & measured timing cadence',
    bio: 'Formal, demanding, and razor-sharp. Respects precision and nerves of steel, and never sugarcoats a reckless −150 slip.',
    accentHex: '#38BDF8',
    portraitSrc: '/games/trc-quiz-arena/images/ara_host_amina_1797670140028.jpg',
    sampleQuote:
      'Silence on the stage. Precision within five seconds earns +200; guesswork costs −150. Lock your decision with discipline. Begin.',
  },
  {
    id: 'babatunde',
    name: 'Babatunde',
    title: 'Grand Stage Master',
    archetype: 'Charismatic Showman',
    personalityTag: 'Charismatic & Theatrical',
    stagePosture: 'Tailored gala silhouette, sweeping broadcast gesture, velvet poise',
    animationStyle: 'Dramatic spotlight lean & grand championship flourish',
    bio: 'Velvet-voiced prime-time legend delivering dramatic suspense, spotlight-worthy phrasing, and unforgettable tournament crescendos.',
    accentHex: '#A855F7',
    portraitSrc: '/games/trc-quiz-arena/images/ara_host_babatunde_1797670142543.jpg',
    sampleQuote:
      'Step beneath the chandelier, contenders. Swift brilliance within five seconds separates legends from footnotes tonight!',
  },
  {
    id: 'ngozi',
    name: 'Ngozi',
    title: 'Studio Strategist',
    archetype: 'Witty Analyst',
    personalityTag: 'Witty & Analytical',
    stagePosture: 'Composed inquisitive tilt, bright analytical expression, crisp framing',
    animationStyle: 'Clever brow raise & tactical insight cue',
    bio: 'Clever, sharp-eyed observer who pairs dry studio wit with tactical reads on response times, streaks, nominations, and late-round strategy.',
    accentHex: '#10B981',
    portraitSrc: '/games/trc-quiz-arena/images/ara_host_ngozi_1797670141334.jpg',
    sampleQuote:
      'Statistically speaking, locking in within five seconds maximizes +200 — provided you verify the prompt before submitting.',
  },
];

export const STUDIO_HOST_MAP: Record<HostId, StudioHostProfile> = Object.fromEntries(
  STUDIO_HOSTS.map((h) => [h.id, h])
) as Record<HostId, StudioHostProfile>;

export function getStudioHost(hostId?: HostId): StudioHostProfile {
  return STUDIO_HOST_MAP[hostId ?? 'chidi'] ?? STUDIO_HOST_MAP.chidi;
}

export interface CosmeticUnlockContext {
  stats: LocalStats;
  achievements: AchievementProgress;
  dailyProgress: DailyProgress;
  isGuest?: boolean;
  tournamentsWon?: number;
  tournamentsFinalist?: number;
  ladderMatchesWon?: number;
  categoriesMastered?: number;
  adminGrantedOutfitIds?: StudioOutfitId[];
  adminGrantedNameplateIds?: StudioNameplateId[];
}

export interface StudioOutfitDef {
  id: StudioOutfitId;
  name: string;
  editionLabel: string;
  collection: string;
  rarity: CosmeticRarity;
  description: string;
  unlockRequirement: string;
  accentHex: string;
  ringGradient: string;
  collarBadge: string;
  podiumTintClass: string;
  adminGrantable?: boolean;
  isStarter?: boolean;
  getProgress: (ctx: CosmeticUnlockContext) => CosmeticProgressReading;
  isUnlocked: (ctx: CosmeticUnlockContext) => boolean;
}

function checkOutfitEntitlement(
  id: StudioOutfitId,
  ctx: CosmeticUnlockContext,
  earnedCondition: boolean,
  isStarter = false
): boolean {
  if (isStarter) return true;
  if (ctx.isGuest) return false;
  if (ctx.adminGrantedOutfitIds?.includes(id)) return true;
  return earnedCondition;
}

export const STUDIO_OUTFITS: readonly StudioOutfitDef[] = [
  {
    id: 'classic-navy',
    name: 'Classic Game Show Suit',
    editionLabel: 'Starter',
    collection: 'Studio Essentials',
    rarity: 'Starter',
    description: 'Tailored midnight-navy studio blazer with crisp sapphire lapel trim.',
    unlockRequirement: 'Unlocked by default for all contestants',
    accentHex: '#38BDF8',
    ringGradient: 'linear-gradient(135deg, #38BDF8 0%, #1D4ED8 100%)',
    collarBadge: 'STUDIO',
    podiumTintClass: 'border-[#38BDF8]/80 bg-[#0F204A]/95',
    isStarter: true,
    getProgress: () => ({ current: 1, target: 1, label: 'Unlocked by default' }),
    isUnlocked: () => true,
  },
  {
    id: 'midnight-host-jacket',
    name: 'Midnight Host-Style Jacket',
    editionLabel: 'On Air',
    collection: 'Broadcast Signature',
    rarity: 'Standard',
    description: 'Satin-shawl midnight tuxedo jacket inspired by prime-time studio hosts.',
    unlockRequirement: 'Complete 3 Quiz Arena games',
    accentHex: '#60A5FA',
    ringGradient: 'linear-gradient(135deg, #93C5FD 0%, #1E3A8A 100%)',
    collarBadge: 'HOST',
    podiumTintClass: 'border-blue-400/80 bg-[#0D1A3E]/95',
    getProgress: (ctx) => ({
      current: Math.min(3, ctx.stats.gamesPlayed),
      target: 3,
      label: `Complete 3 Quiz Arena games (${Math.min(3, ctx.stats.gamesPlayed)}/3)`,
    }),
    isUnlocked: (ctx) =>
      checkOutfitEntitlement('midnight-host-jacket', ctx, ctx.stats.gamesPlayed >= 3),
  },
  {
    id: 'royal-gold',
    name: 'Gold Champion Outfit',
    editionLabel: 'Prime Time',
    collection: 'Championship Gala',
    rarity: 'Signature',
    description: 'Champagne-gold embroidered studio lapels illuminated for main-stage winners.',
    unlockRequirement: 'Complete 1 arena match',
    accentHex: '#F5B731',
    ringGradient: 'linear-gradient(135deg, #FDE68A 0%, #D97706 100%)',
    collarBadge: 'GOLD',
    podiumTintClass: 'border-[#F5B731]/85 bg-[#231B0E]/95',
    getProgress: (ctx) => ({
      current: Math.min(1, ctx.stats.gamesPlayed),
      target: 1,
      label: `Complete 1 Quiz Arena match (${Math.min(1, ctx.stats.gamesPlayed)}/1)`,
    }),
    isUnlocked: (ctx) =>
      checkOutfitEntitlement(
        'royal-gold',
        ctx,
        ctx.stats.gamesPlayed >= 1 || ctx.achievements.unlockedIds.length >= 1
      ),
  },
  {
    id: 'cyber-cobalt',
    name: 'Electric Blue Arena Outfit',
    editionLabel: 'Momentum',
    collection: 'Neon Circuit',
    rarity: 'Signature',
    description: 'High-contrast electric cobalt and violet piping engineered for hot streaks.',
    unlockRequirement: 'Reach a 3+ correct answer streak',
    accentHex: '#A855F7',
    ringGradient: 'linear-gradient(135deg, #38BDF8 0%, #7C3AED 100%)',
    collarBadge: 'BOLT',
    podiumTintClass: 'border-purple-400/80 bg-[#1B123A]/95',
    getProgress: (ctx) => ({
      current: Math.min(3, ctx.stats.bestStreak),
      target: 3,
      label: `Reach a 3-answer streak (${Math.min(3, ctx.stats.bestStreak)}/3)`,
    }),
    isUnlocked: (ctx) =>
      checkOutfitEntitlement(
        'cyber-cobalt',
        ctx,
        ctx.stats.bestStreak >= 3 || ctx.achievements.unlockedIds.includes('streak-3')
      ),
  },
  {
    id: 'royal-purple-studio',
    name: 'Royal Purple Studio Outfit',
    editionLabel: 'Velvet Stage',
    collection: 'Grand Theatre',
    rarity: 'Signature',
    description: 'Deep imperial velvet jacket with gold-braid cuffs for seasoned studio performers.',
    unlockRequirement: 'Complete 10 Quiz Arena games',
    accentHex: '#C084FC',
    ringGradient: 'linear-gradient(135deg, #E879F9 0%, #581C87 100%)',
    collarBadge: 'ROYAL',
    podiumTintClass: 'border-fuchsia-400/80 bg-[#22103B]/95',
    getProgress: (ctx) => ({
      current: Math.min(10, ctx.stats.gamesPlayed),
      target: 10,
      label: `Complete 10 Quiz Arena games (${Math.min(10, ctx.stats.gamesPlayed)}/10)`,
    }),
    isUnlocked: (ctx) =>
      checkOutfitEntitlement('royal-purple-studio', ctx, ctx.stats.gamesPlayed >= 10),
  },
  {
    id: 'executive-formal',
    name: 'Executive Formal Wear',
    editionLabel: 'Precision',
    collection: 'Studio Prestige',
    rarity: 'Standard',
    description: 'Crisp obsidian-and-silver tailored formal suit favored by high-accuracy players.',
    unlockRequirement: 'Answer 25 total questions correctly',
    accentHex: '#94A3B8',
    ringGradient: 'linear-gradient(135deg, #E2E8F0 0%, #334155 100%)',
    collarBadge: 'EXEC',
    podiumTintClass: 'border-slate-300/75 bg-[#121A30]/95',
    getProgress: (ctx) => ({
      current: Math.min(25, ctx.stats.totalCorrect),
      target: 25,
      label: `Answer 25 questions correctly (${Math.min(25, ctx.stats.totalCorrect)}/25)`,
    }),
    isUnlocked: (ctx) =>
      checkOutfitEntitlement('executive-formal', ctx, ctx.stats.totalCorrect >= 25),
  },
  {
    id: 'contemporary-streetwear',
    name: 'Contemporary Streetwear',
    editionLabel: 'Studio Fresh',
    collection: 'Lagos Modern',
    rarity: 'Standard',
    description: 'Layered geometric studio bomber with teal accent stitching and modern cut.',
    unlockRequirement: 'Complete 1 Daily Challenge',
    accentHex: '#14B8A6',
    ringGradient: 'linear-gradient(135deg, #2DD4BF 0%, #0F766E 100%)',
    collarBadge: 'FRESH',
    podiumTintClass: 'border-teal-400/80 bg-[#0A2528]/95',
    getProgress: (ctx) => ({
      current: Math.min(1, ctx.dailyProgress.completedDateKeys.length),
      target: 1,
      label: `Complete 1 Daily Challenge (${Math.min(1, ctx.dailyProgress.completedDateKeys.length)}/1)`,
    }),
    isUnlocked: (ctx) =>
      checkOutfitEntitlement(
        'contemporary-streetwear',
        ctx,
        ctx.dailyProgress.completedDateKeys.length >= 1
      ),
  },
  {
    id: 'emerald-gala',
    name: 'National Celebration Collection',
    editionLabel: 'Heritage',
    collection: 'National Pride',
    rarity: 'Champion',
    description: 'Regal emerald-and-ivory celebration attire honoring victorious contenders.',
    unlockRequirement: 'Win 1 Quiz Arena match (First Win badge)',
    accentHex: '#10B981',
    ringGradient: 'linear-gradient(135deg, #34D399 0%, #047857 100%)',
    collarBadge: 'VICTOR',
    podiumTintClass: 'border-emerald-400/80 bg-[#0A2520]/95',
    getProgress: (ctx) => {
      const won = ctx.achievements.unlockedIds.includes('first-win') ? 1 : 0;
      return {
        current: won,
        target: 1,
        label: `Win 1 arena match (${won}/1)`,
      };
    },
    isUnlocked: (ctx) =>
      checkOutfitEntitlement(
        'emerald-gala',
        ctx,
        ctx.achievements.unlockedIds.includes('first-win')
      ),
  },
  {
    id: 'crimson-spotlight',
    name: 'Special Tournament Edition',
    editionLabel: 'Tournament',
    collection: 'Tournament Honours',
    rarity: 'Champion',
    description: 'Scarlet spotlight velvet blazer awarded to decorated finalists and event winners.',
    unlockRequirement: 'Unlock 4+ broadcast badges or receive a TRC Tournament Award',
    accentHex: '#FB7185',
    ringGradient: 'linear-gradient(135deg, #FB7185 0%, #BE123C 100%)',
    collarBadge: 'FINAL',
    podiumTintClass: 'border-rose-400/80 bg-[#2A101E]/95',
    adminGrantable: true,
    getProgress: (ctx) => ({
      current: Math.min(4, ctx.achievements.unlockedIds.length),
      target: 4,
      label: `Unlock 4 broadcast badges (${Math.min(4, ctx.achievements.unlockedIds.length)}/4)`,
    }),
    isUnlocked: (ctx) =>
      checkOutfitEntitlement(
        'crimson-spotlight',
        ctx,
        ctx.achievements.unlockedIds.length >= 4 || (ctx.tournamentsFinalist ?? 0) >= 1
      ),
  },
  {
    id: 'sovereign-crown',
    name: 'Premium Championship Outfit',
    editionLabel: 'Mythic',
    collection: 'Hall of Champions',
    rarity: 'Mythic',
    description: 'Iridescent gold-and-platinum championship regalia reserved for TRC legends.',
    unlockRequirement: 'Win a Ladder/Tournament Championship, defeat Champion AI, or earn 6+ badges',
    accentHex: '#FDE68A',
    ringGradient: 'linear-gradient(135deg, #FEF08A 0%, #F59E0B 50%, #38BDF8 100%)',
    collarBadge: 'CROWN',
    podiumTintClass: 'border-amber-300/90 bg-[#22190D]/95',
    adminGrantable: true,
    getProgress: (ctx) => ({
      current: Math.min(6, ctx.achievements.unlockedIds.length),
      target: 6,
      label: `Earn 6 badges or win Championship (${Math.min(6, ctx.achievements.unlockedIds.length)}/6)`,
    }),
    isUnlocked: (ctx) =>
      checkOutfitEntitlement(
        'sovereign-crown',
        ctx,
        ctx.achievements.unlockedIds.length >= 6 ||
          ctx.achievements.unlockedIds.includes('beat-champion') ||
          ctx.achievements.unlockedIds.includes('beat-grandmaster') ||
          (ctx.tournamentsWon ?? 0) >= 1 ||
          (ctx.ladderMatchesWon ?? 0) >= 1
      ),
  },
];

export const STUDIO_OUTFIT_MAP: Record<StudioOutfitId, StudioOutfitDef> = Object.fromEntries(
  STUDIO_OUTFITS.map((o) => [o.id, o])
) as Record<StudioOutfitId, StudioOutfitDef>;

export interface StudioNameplateDef {
  id: StudioNameplateId;
  name: string;
  editionLabel: string;
  collection: string;
  rarity: CosmeticRarity;
  unlockRequirement: string;
  accentHex: string;
  emblemText: string;
  bannerClass: string;
  textClass: string;
  adminGrantable?: boolean;
  isStarter?: boolean;
  getProgress: (ctx: CosmeticUnlockContext) => CosmeticProgressReading;
  isUnlocked: (ctx: CosmeticUnlockContext) => boolean;
}

function checkNameplateEntitlement(
  id: StudioNameplateId,
  ctx: CosmeticUnlockContext,
  earnedCondition: boolean,
  isStarter = false
): boolean {
  if (isStarter) return true;
  if (ctx.isGuest) return false;
  if (ctx.adminGrantedNameplateIds?.includes(id)) return true;
  return earnedCondition;
}

export const STUDIO_NAMEPLATES: readonly StudioNameplateDef[] = [
  {
    id: 'studio-standard',
    name: 'Classic Arena',
    editionLabel: 'Starter',
    collection: 'Studio Essentials',
    rarity: 'Starter',
    unlockRequirement: 'Unlocked by default for all contestants',
    accentHex: '#38BDF8',
    emblemText: 'ARENA',
    bannerClass: 'bg-gradient-to-r from-[#0E1E44] via-[#132959] to-[#0E1E44] border-[#38BDF8]/55',
    textClass: 'text-white',
    isStarter: true,
    getProgress: () => ({ current: 1, target: 1, label: 'Unlocked by default' }),
    isUnlocked: () => true,
  },
  {
    id: 'electric-cyan',
    name: 'Rising Star',
    editionLabel: 'On Air',
    collection: 'Broadcast Signature',
    rarity: 'Standard',
    unlockRequirement: 'Complete 1 Quiz Arena match',
    accentHex: '#22D3EE',
    emblemText: 'STAR',
    bannerClass: 'bg-gradient-to-r from-cyan-950 via-sky-900/90 to-indigo-950 border-cyan-400/75',
    textClass: 'text-cyan-100',
    getProgress: (ctx) => ({
      current: Math.min(1, ctx.stats.gamesPlayed),
      target: 1,
      label: `Complete 1 arena match (${Math.min(1, ctx.stats.gamesPlayed)}/1)`,
    }),
    isUnlocked: (ctx) =>
      checkNameplateEntitlement(
        'electric-cyan',
        ctx,
        ctx.stats.gamesPlayed >= 1 || ctx.achievements.unlockedIds.length >= 1
      ),
  },
  {
    id: 'gold-contender',
    name: 'Gold Contender',
    editionLabel: 'Contender',
    collection: 'Championship Gala',
    rarity: 'Standard',
    unlockRequirement: 'Complete 3 Quiz Arena games',
    accentHex: '#FBBF24',
    emblemText: 'GOLD',
    bannerClass: 'bg-gradient-to-r from-amber-950 via-amber-900/70 to-slate-900 border-amber-400/75',
    textClass: 'text-amber-100',
    getProgress: (ctx) => ({
      current: Math.min(3, ctx.stats.gamesPlayed),
      target: 3,
      label: `Complete 3 Quiz Arena games (${Math.min(3, ctx.stats.gamesPlayed)}/3)`,
    }),
    isUnlocked: (ctx) =>
      checkNameplateEntitlement('gold-contender', ctx, ctx.stats.gamesPlayed >= 3),
  },
  {
    id: 'knowledge-seeker',
    name: 'Knowledge Seeker',
    editionLabel: 'Scholar',
    collection: 'Studio Prestige',
    rarity: 'Standard',
    unlockRequirement: 'Answer 20 questions correctly',
    accentHex: '#34D399',
    emblemText: 'SEEKER',
    bannerClass: 'bg-gradient-to-r from-emerald-950 via-teal-900/80 to-slate-950 border-emerald-400/75',
    textClass: 'text-emerald-100',
    getProgress: (ctx) => ({
      current: Math.min(20, ctx.stats.totalCorrect),
      target: 20,
      label: `Answer 20 questions correctly (${Math.min(20, ctx.stats.totalCorrect)}/20)`,
    }),
    isUnlocked: (ctx) =>
      checkNameplateEntitlement('knowledge-seeker', ctx, ctx.stats.totalCorrect >= 20),
  },
  {
    id: 'gilded-champion',
    name: 'Champion',
    editionLabel: 'Victor',
    collection: 'Hall of Champions',
    rarity: 'Signature',
    unlockRequirement: 'Win 1 Quiz Arena match (First Win badge)',
    accentHex: '#F5B731',
    emblemText: 'CHAMP',
    bannerClass: 'bg-gradient-to-r from-amber-950 via-yellow-900/80 to-amber-950 border-[#F5B731]/85',
    textClass: 'text-[#FDE68A]',
    getProgress: (ctx) => {
      const won = ctx.achievements.unlockedIds.includes('first-win') ? 1 : 0;
      return {
        current: won,
        target: 1,
        label: `Win 1 arena match (${won}/1)`,
      };
    },
    isUnlocked: (ctx) =>
      checkNameplateEntitlement(
        'gilded-champion',
        ctx,
        ctx.achievements.unlockedIds.includes('first-win')
      ),
  },
  {
    id: 'crimson-prime',
    name: 'Elite Competitor',
    editionLabel: 'Elite',
    collection: 'Neon Circuit',
    rarity: 'Signature',
    unlockRequirement: 'Reach a 3+ answer streak',
    accentHex: '#F97360',
    emblemText: 'ELITE',
    bannerClass: 'bg-gradient-to-r from-rose-950 via-red-900/85 to-orange-950 border-rose-400/80',
    textClass: 'text-rose-100',
    getProgress: (ctx) => ({
      current: Math.min(3, ctx.stats.bestStreak),
      target: 3,
      label: `Reach a 3-answer streak (${Math.min(3, ctx.stats.bestStreak)}/3)`,
    }),
    isUnlocked: (ctx) =>
      checkNameplateEntitlement(
        'crimson-prime',
        ctx,
        ctx.stats.bestStreak >= 3 || ctx.achievements.unlockedIds.includes('streak-3')
      ),
  },
  {
    id: 'streak-legend',
    name: 'Streak Legend',
    editionLabel: 'Unstoppable',
    collection: 'Neon Circuit',
    rarity: 'Champion',
    unlockRequirement: 'Reach a 5+ consecutive answer streak',
    accentHex: '#FB923C',
    emblemText: 'STREAK',
    bannerClass: 'bg-gradient-to-r from-orange-950 via-amber-800/80 to-rose-950 border-orange-400/85',
    textClass: 'text-orange-100',
    getProgress: (ctx) => ({
      current: Math.min(5, ctx.stats.bestStreak),
      target: 5,
      label: `Reach a 5-answer streak (${Math.min(5, ctx.stats.bestStreak)}/5)`,
    }),
    isUnlocked: (ctx) =>
      checkNameplateEntitlement(
        'streak-legend',
        ctx,
        ctx.stats.bestStreak >= 5 || ctx.achievements.unlockedIds.includes('streak-5')
      ),
  },
  {
    id: 'quiz-master',
    name: 'Quiz Master',
    editionLabel: 'Mastery',
    collection: 'Studio Prestige',
    rarity: 'Champion',
    unlockRequirement: 'Complete 10 Quiz Arena games or answer 60 questions correctly',
    accentHex: '#818CF8',
    emblemText: 'MASTER',
    bannerClass: 'bg-gradient-to-r from-indigo-950 via-blue-900/85 to-violet-950 border-indigo-400/85',
    textClass: 'text-indigo-100',
    getProgress: (ctx) => ({
      current: Math.min(10, ctx.stats.gamesPlayed),
      target: 10,
      label: `Complete 10 Quiz Arena games (${Math.min(10, ctx.stats.gamesPlayed)}/10)`,
    }),
    isUnlocked: (ctx) =>
      checkNameplateEntitlement(
        'quiz-master',
        ctx,
        ctx.stats.gamesPlayed >= 10 || ctx.stats.totalCorrect >= 60
      ),
  },
  {
    id: 'sovereign-prism',
    name: 'Tournament Finalist',
    editionLabel: 'Finalist',
    collection: 'Tournament Honours',
    rarity: 'Champion',
    unlockRequirement: 'Unlock 4+ broadcast badges or reach a Tournament Final',
    accentHex: '#C084FC',
    emblemText: 'FINALIST',
    bannerClass: 'bg-gradient-to-r from-purple-950 via-fuchsia-900/75 to-sky-950 border-purple-400/80',
    textClass: 'text-purple-100',
    adminGrantable: true,
    getProgress: (ctx) => ({
      current: Math.min(4, ctx.achievements.unlockedIds.length),
      target: 4,
      label: `Unlock 4 broadcast badges (${Math.min(4, ctx.achievements.unlockedIds.length)}/4)`,
    }),
    isUnlocked: (ctx) =>
      checkNameplateEntitlement(
        'sovereign-prism',
        ctx,
        ctx.achievements.unlockedIds.length >= 4 || (ctx.tournamentsFinalist ?? 0) >= 1
      ),
  },
  {
    id: 'broadcast-legend',
    name: 'Global Trivia Explorer',
    editionLabel: 'Mythic',
    collection: 'Hall of Champions',
    rarity: 'Mythic',
    unlockRequirement: 'Unlock 7+ badges, reach a 3-day Daily streak, or receive TRC Award',
    accentHex: '#FDE68A',
    emblemText: 'GLOBAL',
    bannerClass: 'bg-gradient-to-r from-amber-900/90 via-yellow-700/75 to-emerald-900/85 border-amber-300',
    textClass: 'text-amber-50',
    adminGrantable: true,
    getProgress: (ctx) => ({
      current: Math.min(7, ctx.achievements.unlockedIds.length),
      target: 7,
      label: `Unlock 7 broadcast badges (${Math.min(7, ctx.achievements.unlockedIds.length)}/7)`,
    }),
    isUnlocked: (ctx) =>
      checkNameplateEntitlement(
        'broadcast-legend',
        ctx,
        ctx.achievements.unlockedIds.length >= 7 || ctx.dailyProgress.bestStreak >= 3
      ),
  },
];

export const STUDIO_NAMEPLATE_MAP: Record<StudioNameplateId, StudioNameplateDef> = Object.fromEntries(
  STUDIO_NAMEPLATES.map((n) => [n.id, n])
) as Record<StudioNameplateId, StudioNameplateDef>;

export function getUnlockedOutfitIds(ctx: CosmeticUnlockContext): StudioOutfitId[] {
  return STUDIO_OUTFITS.filter((o) => o.isUnlocked(ctx)).map((o) => o.id);
}

export function getUnlockedNameplateIds(ctx: CosmeticUnlockContext): StudioNameplateId[] {
  return STUDIO_NAMEPLATES.filter((n) => n.isUnlocked(ctx)).map((n) => n.id);
}
