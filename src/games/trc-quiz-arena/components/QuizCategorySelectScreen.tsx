import React, { useEffect } from 'react';
import {
  ArrowLeft,
  Atom,
  BookOpen,
  Bot,
  ChevronRight,
  CircleDot,
  Cpu,
  Film,
  Flag,
  Flame,
  Globe,
  Landmark,
  Languages,
  Layers,
  MapPin,
  Music,
  Play,
  Shield,
  Sparkles,
  Star,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import type {
  AiLevel,
  GameConfig,
  LocalStats,
  QuizCategoryId,
  RoundLength,
} from '../types';
import {
  AI_LEVEL_META,
  AI_LEVEL_ORDER,
  DIFFICULTY_META,
  QUIZ_CATEGORIES,
  ROUND_LENGTH_OPTIONS,
} from '../data/categories';
import { getProgressionTier } from '../engine/questionSelector';
import { TrcBrandLockup } from './TrcBrandLockup';

interface QuizCategorySelectScreenProps {
  config: GameConfig;
  stats: LocalStats;
  categoryCounts: Record<string, number>;
  totalBankCount: number;
  onUpdateConfig: (patch: Partial<GameConfig>) => void;
  onEnterStudio: (skipIntro: boolean) => void;
  onBack: () => void;
  lockedCategory?: import('../types').SpecificCategoryId;
}

const CATEGORY_ICON_MAP: Record<
  QuizCategoryId,
  React.ComponentType<{
    className?: string;
    style?: React.CSSProperties;
    'aria-hidden'?: boolean;
  }>
> = {
  mixed: Layers,
  countries: Flag,
  football: CircleDot,
  'bible-quiz': BookOpen,
  'science-education': Atom,
  'pop-culture': Sparkles,
  history: Landmark,
  'tech-gaming': Cpu,
  'nigeria-general': Shield,
  'lagos-culture': MapPin,
  'afrobeats-music': Music,
  'nollywood-entertainment': Film,
  sports: Trophy,
  'world-knowledge': Globe,
  'english-language': Languages,
};

export const QuizCategorySelectScreen: React.FC<QuizCategorySelectScreenProps> = ({
  config,
  stats,
  categoryCounts,
  totalBankCount,
  onUpdateConfig,
  onEnterStudio,
  onBack,
  lockedCategory,
}) => {
  // Ensure mobile & desktop users land at the top of the topic picker
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const visibleCategories = lockedCategory
    ? QUIZ_CATEGORIES.filter((category) => category.id === lockedCategory)
    : QUIZ_CATEGORIES;
  const visibleQuestionCount = lockedCategory
    ? categoryCounts[lockedCategory] ?? 0
    : totalBankCount;

  const tier = getProgressionTier(stats.gamesPlayed);
  const progressPct =
    tier.nextGamesTarget !== null
      ? Math.min(
          100,
          Math.round(
            ((stats.gamesPlayed - tier.minGames) /
              Math.max(1, tier.nextGamesTarget - tier.minGames)) *
              100
          )
        )
      : 100;
  const selectedAi = AI_LEVEL_META[config.aiLevel];
  const selectedCat =
    QUIZ_CATEGORIES.find((c) => c.id === config.category) ?? QUIZ_CATEGORIES[0];

  return (
    <div
      data-testid="category-select-screen"
      className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-6xl flex-col justify-between px-4 py-3.5 sm:px-6 sm:py-5 trc-panel-enter"
    >
      <div>
        {/* Top Broadcast Navigation Bar */}
        <header className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              data-testid="category-back-btn"
              onClick={onBack}
              className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[40px] rounded-xl px-3 text-xs sm:text-sm font-semibold text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-sky-300" aria-hidden="true" />
              <span className="hidden sm:inline">Lobby</span>
            </button>
            <TrcBrandLockup compact />
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-300 shrink-0">
            <TrendingUp className="w-4 h-4 text-[#F5B731]" aria-hidden="true" />
            <span className="font-semibold text-[#FDE68A] whitespace-nowrap">
              Tier {tier.level}: {tier.label}
            </span>
          </div>
        </header>

        {/* Hero Title + Progressive Difficulty Escalation Meter */}
        <div className="mt-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-sky-300">
              Pre-Game Studio Setup
            </div>
            <h1 className="trc-display mt-0.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              {lockedCategory ? 'Choose Your English Practice Area' : 'Choose Your Trivia Topic'}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              Pick a spotlight topic, set your computer opponent level, and enter Studio One. Questions escalate as you play more rounds.
            </p>
          </div>

          {/* Progressive Difficulty Card */}
          <div
            data-testid="progression-tier-card"
            className="lg:col-span-5 trc-panel-gold rounded-2xl px-4 py-3 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#F5B731]">
                <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Escalating Difficulty · Level {tier.level}</span>
              </div>
              <span className="trc-mono text-[11px] text-slate-300">
                {stats.gamesPlayed} {stats.gamesPlayed === 1 ? 'show' : 'shows'} played
              </span>
            </div>

            <div className="mt-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="trc-display text-sm sm:text-base font-bold text-white">
                  {tier.label}
                </span>
                <span className="text-[11px] text-slate-300">
                  {tier.nextGamesTarget !== null
                    ? `Next tier in ${tier.nextGamesTarget - stats.gamesPlayed} ${tier.nextGamesTarget - stats.gamesPlayed === 1 ? 'game' : 'games'}`
                    : 'Max difficulty unlocked'}
                </span>
              </div>

              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#090F26] border border-white/10">
                <div
                  className="trc-progress-shimmer h-full rounded-full transition-all duration-300"
                  style={{ width: `${Math.max(8, progressPct)}%` }}
                />
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-300 trc-mono">
                <span className="text-emerald-300">
                  Easy {Math.round(tier.difficultyWeights.easy * 100)}%
                </span>
                <span className="text-sky-300">
                  Std {Math.round(tier.difficultyWeights.standard * 100)}%
                </span>
                <span className="text-[#FCA5A5]">
                  Challenge {Math.round(tier.difficultyWeights.challenge * 100)}%
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Main Category Grid */}
        <section aria-label="Select trivia category" className="mt-4">
          <div className="flex items-baseline justify-between gap-2 mb-2.5">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-300">
              {lockedCategory ? `IELTS Prep Quiz · English Practice Bank (${visibleQuestionCount.toLocaleString()} Questions)` : `Trivia Categories (${totalBankCount} Verified Questions)`}
            </h2>
            <span className="text-xs text-sky-300 font-semibold">
              Selected: {selectedCat.label}
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Trivia topic cards"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5"
          >
            {visibleCategories.map((cat) => {
              const active = config.category === cat.id;
              const Icon = CATEGORY_ICON_MAP[cat.id];
              const qCount =
                cat.id === 'mixed'
                  ? totalBankCount
                  : categoryCounts[cat.id] ?? 21;

              return (
                <button
                  key={cat.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`select-topic-${cat.id}`}
                  style={
                    active
                      ? {
                          borderColor: cat.accentHex,
                          boxShadow: `0 10px 26px ${cat.accentHex}30, inset 0 0 0 1px ${cat.accentHex}40, inset 0 1px 0 rgba(255,255,255,0.2)`,
                          background: `linear-gradient(155deg, rgba(22, 30, 68, 0.98) 0%, rgba(10, 15, 36, 0.99) 100%)`,
                        }
                      : undefined
                  }
                  onClick={() =>
                    onUpdateConfig({ category: cat.id as QuizCategoryId })
                  }
                  className={`trc-topic-card group relative flex flex-col justify-between rounded-2xl border p-3 sm:p-3.5 text-left cursor-pointer min-h-[96px] overflow-hidden ${
                    active
                      ? 'text-white'
                      : 'trc-panel text-slate-200 hover:border-slate-500/80'
                  }`}
                >
                  {/* Subtle non-transparent accent strip on top edge of active card */}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-1"
                      style={{ backgroundColor: cat.accentHex }}
                    />
                  )}

                  <div className="flex items-start justify-between gap-2">
                    <div
                      className="flex h-9 w-9 items-center justify-center rounded-xl border bg-[#080E26] shrink-0"
                      style={{ borderColor: `${cat.accentHex}85` }}
                    >
                      <Icon
                        className="w-4 h-4"
                        style={{ color: cat.accentHex }}
                        aria-hidden={true}
                      />
                    </div>
                    <span className="trc-mono text-[11px] font-semibold text-slate-400 group-hover:text-slate-200">
                      {qCount} Qs
                    </span>
                  </div>

                  <div className="mt-2">
                    <div className="trc-display text-sm font-bold leading-snug text-white">
                      {cat.label}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-300 leading-snug line-clamp-2">
                      {cat.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Bottom Configuration Bar: Computer Opponent Tier + Round Length + CTA */}
      <section className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        {/* Computer Opponent Levels */}
        <div className="lg:col-span-7 trc-panel-strong rounded-2xl p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-200">
              <Bot className="w-4 h-4 text-sky-300" aria-hidden="true" />
              <span>Play Against Computer · AI Strength</span>
            </div>
            <span
              className="text-xs font-bold"
              style={{ color: selectedAi.accentHex }}
            >
              {selectedAi.label} ({selectedAi.accuracyPercentLabel})
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Computer opponent difficulty level"
            className="grid grid-cols-2 sm:grid-cols-4 gap-2"
          >
            {AI_LEVEL_ORDER.map((level) => {
              const meta = AI_LEVEL_META[level];
              const active = config.aiLevel === level;
              return (
                <button
                  key={level}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`ai-level-${level}`}
                  onClick={() => onUpdateConfig({ aiLevel: level as AiLevel })}
                  style={
                    active
                      ? {
                          borderColor: meta.accentHex,
                          background:
                            'linear-gradient(160deg, rgba(22, 32, 70, 0.98) 0%, rgba(10, 15, 36, 0.99) 100%)',
                          boxShadow: `0 6px 20px ${meta.accentHex}28, inset 0 0 0 1px ${meta.accentHex}40`,
                        }
                      : undefined
                  }
                  className={`trc-topic-card flex flex-col items-start rounded-xl border px-3 py-2 text-left cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'border-slate-700/70 bg-[#0A122E] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div className="flex items-center gap-0.5 mb-0.5">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <Star
                        key={i}
                        className="w-3 h-3"
                        style={{
                          color:
                            i < meta.stars
                              ? meta.accentHex
                              : 'rgba(148,163,184,0.28)',
                          fill:
                            i < meta.stars ? meta.accentHex : 'transparent',
                        }}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                  <div className="trc-display text-sm font-bold leading-tight">
                    {meta.shortLabel}
                  </div>
                  <div className="trc-mono mt-0.5 text-[11px] text-slate-400">
                    {meta.accuracyPercentLabel} acc.
                  </div>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-slate-400">
            {selectedAi.tagline} Opponents Adaeze, Tunde &amp; Zuri respond independently in real time.
          </p>
        </div>

        {/* Round Length + Enter Studio */}
        <div className="lg:col-span-5 trc-panel-strong rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-200">
                Round Length
              </div>
              <span className="trc-mono text-[11px] text-slate-300">
                Clock: {DIFFICULTY_META[config.difficulty].secondsPerQuestion}s / Q
              </span>
            </div>
            <div
              role="radiogroup"
              aria-label="Round length"
              className="grid grid-cols-3 gap-2"
            >
              {ROUND_LENGTH_OPTIONS.map((opt) => {
                const active = config.roundLength === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`cat-round-${opt.value}`}
                    onClick={() =>
                      onUpdateConfig({ roundLength: opt.value as RoundLength })
                    }
                    className={`min-h-[46px] rounded-xl border px-2 py-1.5 text-center cursor-pointer transition-colors ${
                      active
                        ? 'border-[#38BDF8] bg-[#142D69] text-white shadow-[0_0_18px_rgba(56,189,248,0.22)]'
                        : 'border-slate-700/70 bg-[#0A122E] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <div className="trc-display text-sm font-bold leading-none">
                      {opt.value} Qs
                    </div>
                    <div className="mt-0.5 text-[10px] text-sky-300">
                      {opt.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            data-testid="enter-studio-btn"
            onClick={() => onEnterStudio(false)}
            className="trc-btn-gold inline-flex w-full items-center justify-center gap-2 min-h-[48px] rounded-xl px-5 py-2.5 text-sm sm:text-base font-extrabold cursor-pointer whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            <span>Enter Studio</span>
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </section>
    </div>
  );
};
