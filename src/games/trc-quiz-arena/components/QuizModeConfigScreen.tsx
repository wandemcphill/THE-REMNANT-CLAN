import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Gauge,
  Globe,
  Play,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Star,
  Timer,
  Users,
} from 'lucide-react';
import type {
  AiLevel,
  ContestantCount,
  Difficulty,
  GameConfig,
  LocalStats,
  QuizCategoryId,
  RoundLength,
  SpecificCategoryId,
} from '../types';
import {
  AI_LEVEL_META,
  AI_LEVEL_ORDER,
  DIFFICULTY_META,
  QUIZ_CATEGORIES,
  ROUND_LENGTH_OPTIONS,
} from '../data/categories';
import { COUNTRY_SUBTOPICS } from '../data/countrySubtopics';
import {
  QUIZ_ARENA_SCORING,
  SUPPORTED_RESPONSE_DEADLINES,
  clampResponseDeadlineSeconds,
} from '../config/scoringConfig';
import { createInitialContestants } from '../engine/opponentSimulation';
import { getProgressionTier } from '../engine/questionSelector';
import { TrcBrandLockup } from './TrcBrandLockup';
import { ContestantAvatar } from './ContestantPodiums';
import { AraAvatarPicker } from './AraAvatarPicker';

interface QuizModeConfigScreenProps {
  config: GameConfig;
  stats: LocalStats;
  categoryCounts: Record<SpecificCategoryId, number>;
  totalBankCount: number;
  onUpdateConfig: (patch: Partial<GameConfig>) => void;
  onSwitchMode: () => void;
  onOpenProfileStudio: () => void;
  onOpenCountriesExplorer: () => void;
  onEnterStudio: (skipIntro: boolean) => void;
  onBack: () => void;
  lockedCategory?: SpecificCategoryId;
}

const CONTESTANT_COUNTS: ContestantCount[] = [2, 3, 4];

export const QuizModeConfigScreen: React.FC<QuizModeConfigScreenProps> = ({
  config,
  stats,
  categoryCounts,
  totalBankCount,
  onUpdateConfig,
  onSwitchMode,
  onOpenProfileStudio,
  onOpenCountriesExplorer,
  onEnterStudio,
  onBack,
  lockedCategory,
}) => {
  const visibleCategories = lockedCategory
    ? QUIZ_CATEGORIES.filter((category) => category.id === lockedCategory)
    : QUIZ_CATEGORIES;
  const visibleCategoryCount = lockedCategory
    ? categoryCounts[lockedCategory] ?? 0
    : totalBankCount;
  const isSpeedChallenge = config.competitiveMode === 'SPEED_CHALLENGE';
  const responseDeadlineSeconds = clampResponseDeadlineSeconds(
    config.responseDeadlineSeconds
  );
  const previewContestants = createInitialContestants(
    config.playerName,
    config.aiLevel,
    config.contestantCount,
    config.playerAvatarId,
    {
      studioOutfitId: config.studioOutfitId,
      studioNameplateId: config.studioNameplateId,
    }
  );
  const progressionTier = getProgressionTier(stats.gamesPlayed);
  const aiMeta = AI_LEVEL_META[config.aiLevel];

  return (
    <div
      data-testid="mode-config-screen"
      className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-6xl flex-col justify-between px-4 py-4 sm:px-6 sm:py-6"
    >
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div className="shrink-0">
          <TrcBrandLockup compact />
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            data-testid="config-switch-mode-btn"
            onClick={onSwitchMode}
            aria-label={
              isSpeedChallenge
                ? 'Switch to Risk & Reward'
                : 'Switch to Speed Challenge'
            }
            className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[40px] rounded-xl px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-sky-300 cursor-pointer whitespace-nowrap"
          >
            {isSpeedChallenge ? (
              <>
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Switch to Risk &amp; Reward</span>
                <span className="sm:hidden">Switch</span>
              </>
            ) : (
              <>
                <Gauge className="w-4 h-4 shrink-0 text-[#F5B731]" aria-hidden="true" />
                <span className="hidden sm:inline">Switch to Speed Challenge</span>
                <span className="sm:hidden">Switch</span>
              </>
            )}
          </button>
          <button
            type="button"
            data-testid="config-back-btn"
            onClick={onBack}
            className="trc-btn-ghost inline-flex items-center gap-1 min-h-[40px] rounded-xl px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Modes</span>
          </button>
        </div>
      </header>

      <main className="my-4 sm:my-5 flex flex-col gap-4 trc-panel-enter">
        {/* Selected Mode Rules Header */}
        <section
          className={`rounded-2xl border-2 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
            isSpeedChallenge
              ? 'border-[#F5B731]/80 bg-gradient-to-r from-[#281B12]/96 via-[#141738]/96 to-[#0C1330]/96'
              : 'border-[#38BDF8]/80 bg-gradient-to-r from-[#0E234E]/96 via-[#0D183D]/96 to-[#09112C]/96'
          }`}
        >
          <div>
            <div
              className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.2em] ${
                isSpeedChallenge ? 'text-[#F5B731]' : 'text-sky-300'
              }`}
            >
              {isSpeedChallenge ? (
                <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Selected Competitive Format</span>
            </div>
            <h1 className="trc-display mt-1 text-2xl sm:text-3xl font-extrabold text-white">
              {isSpeedChallenge
                ? 'SPEED CHALLENGE — SIMULTANEOUS RACE'
                : 'RISK & REWARD — ANSWER OR SKIP'}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-200 max-w-2xl">
              {isSpeedChallenge
                ? `Everyone gets the same question on a shared count-up stopwatch (${responseDeadlineSeconds}s limit) · 0–${QUIZ_ARENA_SCORING.fullPointsWindowSeconds}s = +${QUIZ_ARENA_SCORING.correctAnswerBasePoints} pts, then −${QUIZ_ARENA_SCORING.pointsDecayPerSecond}/s · Wrong = −${QUIZ_ARENA_SCORING.wrongAnswerPenalty} pts · Timeout = 0 · No Skip.`
                : `Simultaneous play on the shared count-up stopwatch (${responseDeadlineSeconds}s limit) · 0–${QUIZ_ARENA_SCORING.fullPointsWindowSeconds}s = +${QUIZ_ARENA_SCORING.correctAnswerBasePoints} pts, then −${QUIZ_ARENA_SCORING.pointsDecayPerSecond}/s · Wrong = −${QUIZ_ARENA_SCORING.wrongAnswerPenalty} pts · Skip = 0 pts.`}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              data-testid="config-enter-studio-btn"
              data-start="true"
              onClick={() => onEnterStudio(false)}
              className="trc-btn-gold inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl px-5 py-2.5 text-sm font-extrabold cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>Enter Studio</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="config-quick-start-btn"
              onClick={() => onEnterStudio(true)}
              className="trc-btn-ghost inline-flex items-center justify-center gap-1.5 min-h-[48px] rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              <SkipForward className="w-4 h-4 text-sky-300" aria-hidden="true" />
              <span>Quick Start</span>
            </button>
          </div>
        </section>

        {/* Configuration Controls Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Contestants, AI Tier, Round Length, Response Deadline, Difficulty */}
          <div className="lg:col-span-6 flex flex-col gap-4">
            {/* Contestant Count (2, 3, or 4) + Ara 3D Roster Preview */}
            <section className="trc-panel-strong rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-200">
                  <Users className="w-4 h-4 text-sky-300" aria-hidden="true" />
                  <span>Contestants on Stage</span>
                </div>
                <span className="text-xs text-slate-400">
                  You + {config.contestantCount - 1} Simulated AI{' '}
                  {config.contestantCount - 1 === 1 ? 'Rival' : 'Rivals'}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="Number of contestants"
                className="mt-3 grid grid-cols-3 gap-2.5"
              >
                {CONTESTANT_COUNTS.map((count) => {
                  const active = config.contestantCount === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`contestant-count-${count}`}
                      onClick={() => onUpdateConfig({ contestantCount: count })}
                      className={`trc-topic-card min-h-[54px] rounded-xl border px-3 py-2 text-left cursor-pointer ${
                        active
                          ? 'border-[#38BDF8] bg-[#13295E] text-white'
                          : 'border-slate-700/70 bg-[#0B122E]/90 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="trc-display text-sm font-bold">
                        {count} Players
                      </div>
                      <div className="text-[11px] text-sky-300">
                        You vs {count - 1} AI
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Ara 3D Lineup Preview */}
              <div className="mt-3.5 flex flex-wrap items-center gap-2.5 pt-3 border-t border-white/10">
                {previewContestants.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center gap-2 rounded-xl border border-slate-700/60 bg-[#09112A]/90 px-2.5 py-1.5"
                  >
                    <ContestantAvatar
                      avatarId={c.avatarId}
                      accentHex={c.accentHex}
                      size={28}
                      label={c.name}
                    />
                    <span className="text-xs font-semibold text-slate-100">
                      {c.name}
                    </span>
                  </div>
                ))}
              </div>

              {/* Compact Ara 3D Character Picker + Profile Studio Link */}
              <div className="mt-3.5 pt-3 border-t border-white/10 flex flex-col gap-2.5">
                <AraAvatarPicker
                  selectedAvatarId={config.playerAvatarId}
                  onSelectAvatar={(avatarId) =>
                    onUpdateConfig({ playerAvatarId: avatarId })
                  }
                  compact
                />
                <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
                  <span>
                    TRC Account: <strong className="text-white">{config.playerName}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={onOpenProfileStudio}
                    className="inline-flex items-center gap-1 font-bold text-[#F5B731] hover:text-[#FDE68A] cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Outfits, Nameplate &amp; Host</span>
                  </button>
                </div>
              </div>
            </section>

            {/* AI Level + Round Length + Response Deadline + Difficulty */}
            <section className="trc-panel-strong rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
              {/* AI Level */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-200">
                    <Bot className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                    <span>Computer AI Skill</span>
                  </div>
                  <span
                    className="text-xs font-semibold"
                    style={{ color: aiMeta.accentHex }}
                  >
                    {aiMeta.accuracyPercentLabel} accuracy
                  </span>
                </div>
                <div
                  role="radiogroup"
                  aria-label="Computer AI level"
                  className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2"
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
                        data-testid={`config-ai-${level}`}
                        onClick={() => onUpdateConfig({ aiLevel: level as AiLevel })}
                        style={
                          active
                            ? {
                                borderColor: meta.accentHex,
                                background: `linear-gradient(160deg, ${meta.accentHex}24 0%, rgba(10,16,40,0.96) 80%)`,
                              }
                            : undefined
                        }
                        className={`trc-topic-card min-h-[52px] rounded-xl border px-2.5 py-2 text-left cursor-pointer ${
                          active
                            ? 'text-white'
                            : 'border-slate-700/70 bg-[#0B122E]/90 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <div className="flex items-center gap-0.5 mb-0.5">
                          {Array.from({ length: 4 }).map((_, i) => (
                            <Star
                              key={i}
                              className="w-2.5 h-2.5"
                              style={{
                                color:
                                  i < meta.stars
                                    ? meta.accentHex
                                    : 'rgba(148,163,184,0.28)',
                                fill:
                                  i < meta.stars
                                    ? meta.accentHex
                                    : 'transparent',
                              }}
                              aria-hidden="true"
                            />
                          ))}
                        </div>
                        <div className="trc-display text-xs font-bold leading-tight">
                          {meta.shortLabel}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Round Length */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  Round Length
                </div>
                <div
                  role="radiogroup"
                  aria-label="Select round length"
                  className="mt-2 grid grid-cols-3 gap-2.5"
                >
                  {ROUND_LENGTH_OPTIONS.map((opt) => {
                    const active = config.roundLength === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        data-testid={`round-length-${opt.value}`}
                        onClick={() =>
                          onUpdateConfig({ roundLength: opt.value as RoundLength })
                        }
                        className={`trc-topic-card min-h-[50px] rounded-xl border px-3 py-2 text-left cursor-pointer ${
                          active
                            ? 'border-[#38BDF8] bg-[#13295E] text-white'
                            : 'border-slate-700/70 bg-[#0B122E]/90 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <div className="trc-display text-sm font-bold leading-tight">
                          {opt.label}
                        </div>
                        <div className="trc-mono mt-0.5 text-xs text-sky-300">
                          {opt.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Response Deadline (Universal Configurable Default: 30s) */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-200">
                    <Timer className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
                    <span>Response Deadline</span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Timeout = 0 pts (no penalty)
                  </span>
                </div>
                <div
                  role="radiogroup"
                  aria-label="Select response deadline"
                  className="mt-2 grid grid-cols-4 gap-2"
                >
                  {SUPPORTED_RESPONSE_DEADLINES.map((secs) => {
                    const active = responseDeadlineSeconds === secs;
                    return (
                      <button
                        key={secs}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        data-testid={`deadline-${secs}`}
                        onClick={() =>
                          onUpdateConfig({ responseDeadlineSeconds: secs })
                        }
                        className={`trc-topic-card min-h-[44px] rounded-xl border px-2.5 py-1.5 text-center cursor-pointer ${
                          active
                            ? 'border-[#F5B731] bg-[#292112] text-white'
                            : 'border-slate-700/70 bg-[#0B122E]/90 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <div className="trc-mono text-sm font-extrabold">
                          {secs}s
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {secs === 30 ? 'Default' : secs < 30 ? 'Fast' : 'Extended'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Difficulty */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-200">
                    Question Difficulty
                  </div>
                  <span className="text-[11px] text-[#FDE68A]">
                    Tier {progressionTier.level}: {progressionTier.label}
                  </span>
                </div>
                <div
                  role="radiogroup"
                  aria-label="Select difficulty"
                  className="mt-2 grid grid-cols-3 gap-2.5"
                >
                  {(['easy', 'standard', 'challenge'] as Difficulty[]).map(
                    (diff) => {
                      const active = config.difficulty === diff;
                      const meta = DIFFICULTY_META[diff];
                      return (
                        <button
                          key={diff}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          data-testid={`difficulty-${diff}`}
                          onClick={() => onUpdateConfig({ difficulty: diff })}
                          className={`trc-topic-card min-h-[48px] rounded-xl border px-3 py-2 text-left cursor-pointer ${
                            active
                              ? 'border-[#F5B731] bg-[#292112] text-white'
                              : 'border-slate-700/70 bg-[#0B122E]/90 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          <div className="trc-display text-sm font-bold leading-tight">
                            {meta.label}
                          </div>
                          <div className="text-[11px] text-slate-300 truncate">
                            {diff === 'easy'
                              ? 'Accessible mix'
                              : diff === 'standard'
                                ? 'Balanced broadcast'
                                : 'Hardest clues'}
                          </div>
                        </button>
                      );
                    }
                  )}
                </div>
              </div>
            </section>
          </div>

          {/* Right: Trivia Categories Grid */}
          <section
            aria-label="Choose trivia category"
            className="lg:col-span-6 trc-panel-strong rounded-2xl p-4 sm:p-5 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-white/10">
                <h2 className="trc-display text-base font-bold text-white">
                  {lockedCategory ? 'IELTS Prep Quiz Practice Area' : 'Trivia Category'}
                </h2>
                <span className="trc-mono text-xs text-slate-400">
                  {visibleCategoryCount.toLocaleString()} {lockedCategory ? 'English Questions' : 'Verified Questions'}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="Select trivia topic"
                className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2"
              >
                {visibleCategories.map((cat) => {
                  const active = config.category === cat.id;
                  const count =
                    cat.id === 'mixed'
                      ? totalBankCount
                      : categoryCounts[cat.id as SpecificCategoryId] ?? 0;

                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`config-category-${cat.id}`}
                      onClick={() =>
                        onUpdateConfig({
                          category: cat.id as QuizCategoryId,
                          countrySubtopic:
                            cat.id === 'countries' ? config.countrySubtopic : undefined,
                        })
                      }
                      style={
                        active
                          ? {
                              borderColor: cat.accentHex,
                              background: `linear-gradient(155deg, ${cat.accentHex}24 0%, rgba(10,16,40,0.96) 80%)`,
                            }
                          : undefined
                      }
                      className={`trc-topic-card min-h-[60px] rounded-xl border px-3 py-2 text-left cursor-pointer ${
                        active
                          ? 'text-white'
                          : 'border-slate-700/70 bg-[#0B122E]/90 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className="h-2 w-2 rounded-sm shrink-0"
                          style={{ backgroundColor: cat.accentHex }}
                          aria-hidden="true"
                        />
                        <span className="trc-mono text-[10px] text-slate-400">
                          {count.toLocaleString()}Q
                        </span>
                      </div>
                      <div className="trc-display mt-1 text-xs sm:text-sm font-bold leading-snug">
                        {cat.shortLabel}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Optional Subtopic Filter when Unified Countries & World Geography is selected */}
              {config.category === 'countries' && (
                <div
                  data-testid="countries-subtopic-bar"
                  className="mt-3 rounded-xl border border-emerald-400/45 bg-[#09201D]/90 p-3 flex flex-col gap-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      Countries &amp; World Subtopic Focus (195 Countries)
                    </span>
                    <button
                      type="button"
                      data-testid="config-open-countries-atlas-btn"
                      onClick={onOpenCountriesExplorer}
                      className="inline-flex items-center gap-1 text-xs font-bold text-sky-300 hover:text-white cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Explore 195 Flags &amp; Atlas</span>
                    </button>
                  </div>
                  <select
                    aria-label="Filter Countries and World Geography subtopic"
                    data-testid="config-country-subtopic-select"
                    value={config.countrySubtopic ?? ''}
                    onChange={(e) =>
                      onUpdateConfig({
                        countrySubtopic: e.target.value || undefined,
                      })
                    }
                    className="min-h-[38px] rounded-lg border border-emerald-500/45 bg-[#07141C] px-3 text-xs font-semibold text-white"
                  >
                    <option value="">All 16 Subtopics (Balanced 195-Country Mix)</option>
                    {COUNTRY_SUBTOPICS.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="mt-4 pt-3.5 border-t border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                onClick={() => onEnterStudio(false)}
                className="trc-btn-gold inline-flex flex-1 items-center justify-center gap-2 min-h-[48px] rounded-xl px-5 py-2.5 text-sm font-extrabold cursor-pointer whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Enter Studio — {config.roundLength} Questions</span>
              </button>
            </div>
          </section>
        </div>
      </main>

      <footer className="text-center text-xs text-slate-400 py-1">
        Simulated Computer Contestants · Local Demo Session · Universal Speed Scoring
      </footer>
    </div>
  );
};
