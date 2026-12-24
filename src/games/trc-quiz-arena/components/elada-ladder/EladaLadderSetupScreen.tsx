import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Info,
  Layers,
  Play,
  ShieldAlert,
  Trophy,
  Users,
} from 'lucide-react';
import {
  DIFFICULTY_META,
  QUIZ_CATEGORIES,
  SPECIFIC_CATEGORY_IDS,
} from '../../data/categories';
import {
  SUPPORTED_RESPONSE_DEADLINES,
  TRC_QUIZ_ARENA_SCORING,
} from '../../config/scoringConfig';
import {
  ELADA_MULTIPLAYER_POLICY_MESSAGE,
  ELADA_SUPPORTED_CONTESTANT_COUNTS,
  getStage1TileCount,
  getStage2TileCount,
} from '../../modes/elada-ladder/EladaLadderEngine';
import { getStudioHost } from '../../engine/cosmetics';
import type {
  ContestantCount,
  Difficulty,
  HostId,
  SpecificCategoryId,
  TrcUserIdentity,
} from '../../types';
import { TrcBrandLockup } from '../TrcBrandLockup';

export interface EladaLaunchConfig {
  contestantCount: ContestantCount;
  selectedCategories: SpecificCategoryId[];
  categoryDisplayLabel: string;
  difficulty: Difficulty;
  responseDeadlineSeconds: number;
  officialHostId: HostId;
  isDevelopmentSimulation: boolean;
}

interface EladaLadderSetupScreenProps {
  activeUser: TrcUserIdentity;
  selectedHostId: HostId;
  lockedCategory?: SpecificCategoryId;
  onLaunchMatch: (config: EladaLaunchConfig) => void;
  onOpenTournaments: () => void;
  onBack: () => void;
}

export const EladaLadderSetupScreen: React.FC<EladaLadderSetupScreenProps> = ({
  activeUser,
  selectedHostId,
  lockedCategory,
  onLaunchMatch,
  onOpenTournaments,
  onBack,
}) => {
  const [contestantCount, setContestantCount] = useState<ContestantCount>(4);
  const [categoryMode, setCategoryMode] = useState<'mixed' | 'custom'>(lockedCategory ? 'custom' : 'mixed');
  const [selectedCategories, setSelectedCategories] = useState<SpecificCategoryId[]>(
    lockedCategory ? [lockedCategory] : ['countries', 'football', 'science-education']
  );
  const [difficulty, setDifficulty] = useState<Difficulty>('standard');
  const [responseDeadlineSeconds, setResponseDeadlineSeconds] = useState<number>(
    TRC_QUIZ_ARENA_SCORING.responseDeadlineSeconds
  );

  const host = getStudioHost(selectedHostId);
  const specificCategories = QUIZ_CATEGORIES.filter(
    (category) => category.id !== 'mixed' && (!lockedCategory || category.id === lockedCategory)
  );

  const toggleCategory = (catId: SpecificCategoryId) => {
    setSelectedCategories((prev) => {
      if (prev.includes(catId)) {
        return prev.length > 1 ? prev.filter((id) => id !== catId) : prev;
      }
      return [...prev, catId];
    });
  };

  const effectiveCategories: SpecificCategoryId[] = lockedCategory
    ? [lockedCategory]
    : categoryMode === 'mixed'
      ? [...SPECIFIC_CATEGORY_IDS]
      : selectedCategories;

  const categoryDisplayLabel = lockedCategory
    ? 'IELTS Prep Quiz'
    : categoryMode === 'mixed'
      ? `Mixed (All ${SPECIFIC_CATEGORY_IDS.length} Categories)`
      : selectedCategories.length === 1
        ? QUIZ_CATEGORIES.find((c) => c.id === selectedCategories[0])?.label ?? selectedCategories[0]
        : `${selectedCategories.length} Selected Categories`;

  const stage1Tiles = getStage1TileCount(contestantCount);
  const stage2Tiles = getStage2TileCount(contestantCount);

  return (
    <div
      data-testid="elada-setup-screen"
      className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-5xl flex-col justify-between px-4 py-4 sm:px-6 sm:py-6 trc-panel-enter"
    >
      <div>
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
          <div className="flex items-center gap-3">
            <button
              type="button"
              data-testid="elada-setup-back-btn"
              onClick={onBack}
              className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[40px] rounded-xl px-3.5 text-xs sm:text-sm font-semibold text-slate-200 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-sky-300" aria-hidden="true" />
              <span>Back to Lobby</span>
            </button>
            <TrcBrandLockup compact />
          </div>

          <button
            type="button"
            data-testid="elada-open-tournaments-btn"
            onClick={onOpenTournaments}
            className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-[#F5B731]/60 bg-[#251C0C]/90 px-3.5 text-xs font-extrabold text-[#FDE68A] hover:bg-[#332610] cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
            <span>Ladder Tournaments</span>
          </button>
        </header>

        {/* Title & Rules Summary */}
        <div className="mt-4">
          <div className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#F5B731]">
            Official Competitive Mode 3 · 12-Rung Briefcase Climb · Universal Speed Scoring
          </div>
          <h1 className="trc-display mt-1 text-2xl sm:text-3xl font-black text-white">
            ELADA MATCH — LADDER MATCH
          </h1>
          <p className="mt-1 text-sm text-slate-200">
            Choose your questions. Challenge your opponents. Climb the ladders with universal speed
            points. Be the first to grab the TRC briefcase!
          </p>
        </div>

        {/* Strict Multiplayer Policy & Development Simulation Disclosure */}
        <div
          data-testid="elada-multiplayer-policy-banner"
          className="mt-4 rounded-2xl border border-amber-400/55 bg-[#231A0B]/95 p-4 flex flex-col sm:flex-row sm:items-start gap-3"
        >
          <ShieldAlert className="w-5 h-5 text-[#F5B731] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs sm:text-sm text-slate-200 space-y-1">
            <div className="font-extrabold text-[#FDE68A]">
              {ELADA_MULTIPLAYER_POLICY_MESSAGE}
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              In production multiplayer, every seat is filled by a real TRC member. Inside this AI
              Studio preview, launching a local room runs a clearly labeled{' '}
              <strong className="text-white">Development Simulation</strong> so you can play and
              inspect all 3 stages (Individual Selection → Opponent Nomination → Simultaneous Sudden
              Death) end-to-end.
            </p>
          </div>
        </div>

        {/* 3-Stage Blueprint Cards */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-2xl border border-sky-400/40 bg-[#0B1638]/90 p-3.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-sky-300">
              Stage 1 · Individual Climb
            </div>
            <p className="mt-1 text-xs text-slate-200 leading-relaxed">
              <strong>{stage1Tiles} hidden tiles</strong> (7 turns each). Correct{' '}
              <strong className="text-emerald-300">+1 rung &amp; up to +200 pts</strong>, Wrong{' '}
              <strong className="text-[#F97360]">−1 rung &amp; −150 pts</strong>, Skip or Timeout{' '}
              <strong className="text-slate-100">0</strong>. Max rung is 7.
            </p>
          </div>
          <div className="rounded-2xl border border-[#F5B731]/50 bg-[#1F180B]/90 p-3.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#F5B731]">
              Stage 2 · Challenge Opponent
            </div>
            <p className="mt-1 text-xs text-slate-200 leading-relaxed">
              Fresh <strong>{stage2Tiles}-tile board</strong> (5 turns each). Pick a tile &amp;
              nominate any rival ({responseDeadlineSeconds}s limit, <strong>no Skip</strong>).
              Target right → Target +1 rung &amp; speed pts. Target wrong/timeout → Target −1 rung
              (−150 pts) &amp; Selector +1 rung!
            </p>
          </div>
          <div className="rounded-2xl border border-rose-400/50 bg-[#26111B]/90 p-3.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-rose-300">
              Stage 3 · Simultaneous Sudden Death
            </div>
            <p className="mt-1 text-xs text-slate-200 leading-relaxed">
              Everyone answers the same fresh question independently on a shared count-up timer (
              <strong>no Skip</strong>). Correct +1 rung &amp; speed pts; Wrong −1 rung &amp; −150
              pts; Timeout 0. Multiple Rung-12 finishers break ties by fastest accepted timestamp (or
              a simultaneous tie-break question)!
            </p>
          </div>
        </div>

        {/* Configuration Controls */}
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Contestant Count, Difficulty & Response Deadline */}
          <div className="lg:col-span-5 trc-panel-strong rounded-2xl p-4 space-y-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Multiplayer Ladder Format</span>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {ELADA_SUPPORTED_CONTESTANT_COUNTS.map((count) => {
                  const active = contestantCount === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      data-testid={`elada-count-${count}`}
                      onClick={() => setContestantCount(count)}
                      className={`rounded-xl border py-2.5 text-center transition-all cursor-pointer ${
                        active
                          ? 'border-[#F5B731] bg-[#291E0B] text-white'
                          : 'border-slate-700/70 bg-[#0A112A] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="trc-mono text-base font-black">{count}P</div>
                      <div className="text-[10px] text-slate-400">{count} Ladders</div>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                Stage 1: {stage1Tiles} tiles · Stage 2: {stage2Tiles} fresh tiles · Stage 3:
                unlimited simultaneous sudden-death pool.
              </p>
            </div>

            <div className="pt-3 border-t border-white/10">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Question Difficulty
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(['easy', 'standard', 'challenge'] as Difficulty[]).map((diff) => {
                  const active = difficulty === diff;
                  return (
                    <button
                      key={diff}
                      type="button"
                      data-testid={`elada-diff-${diff}`}
                      onClick={() => setDifficulty(diff)}
                      className={`rounded-xl border px-2 py-2 text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? 'border-sky-400 bg-[#0F2352] text-white'
                          : 'border-slate-700/70 bg-[#0A112A] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {DIFFICULTY_META[diff].label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-white/10">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                <Clock className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
                <span>Response Deadline (Shared Count-Up Timer)</span>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {SUPPORTED_RESPONSE_DEADLINES.map((sec) => {
                  const active = responseDeadlineSeconds === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      data-testid={`elada-deadline-${sec}`}
                      onClick={() => setResponseDeadlineSeconds(sec)}
                      className={`rounded-xl border px-2 py-2 trc-mono text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? 'border-[#F5B731] bg-[#291E0B] text-white'
                          : 'border-slate-700/70 bg-[#0A112A] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {sec}s
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">
                0–5s = +200 pts · −10 pts/sec after 5s · Wrong = −150 pts.
              </p>
            </div>

            <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs text-slate-300">
              <span>
                Host: <strong style={{ color: host.accentHex }}>{host.name}</strong> ({host.archetype})
              </span>
              <span className="trc-mono text-slate-400">
                Seat 1: {activeUser.isAuthenticated ? activeUser.displayName : 'Guest Player'}
              </span>
            </div>
          </div>

          {/* Category Pool Selection (Single, Multi, or Mixed) */}
          <div className="lg:col-span-7 trc-panel-strong rounded-2xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#F5B731]">
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Shared Fresh Question Pool</span>
              </div>
              {!lockedCategory && <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="elada-cat-mode-mixed"
                  onClick={() => setCategoryMode('mixed')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
                    categoryMode === 'mixed'
                      ? 'bg-[#F5B731] text-[#070B1A]'
                      : 'border border-white/15 bg-[#0A1330] text-slate-300'
                  }`}
                >
                  Mixed (All 13)
                </button>
                <button
                  type="button"
                  data-testid="elada-cat-mode-custom"
                  onClick={() => setCategoryMode('custom')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
                    categoryMode === 'custom'
                      ? 'bg-[#F5B731] text-[#070B1A]'
                      : 'border border-white/15 bg-[#0A1330] text-slate-300'
                  }`}
                >
                  Pick 1 or More
                </button>
              </div>}
            </div>

            {categoryMode === 'mixed' ? (
              <div className="mt-3 rounded-xl border border-sky-400/35 bg-[#0A1636]/90 p-3.5 text-xs text-slate-200 flex items-start gap-2.5">
                <Info className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <strong className="text-white">All {SPECIFIC_CATEGORY_IDS.length} Official Categories Active</strong> — Draws
                  fresh non-repeating questions across Countries &amp; World Geography (unified
                  Capitals, Languages &amp; Flags), Football, Bible Quiz, Science, Pop Culture,
                  History, Tech &amp; Gaming, Nigeria, Lagos, Afrobeats, Nollywood, Sports &amp;
                  World Knowledge.
                </div>
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
                {specificCategories.map((cat) => {
                  const id = cat.id as SpecificCategoryId;
                  const checked = selectedCategories.includes(id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      data-testid={`elada-cat-toggle-${cat.id}`}
                      onClick={() => toggleCategory(id)}
                      className={`flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition-colors cursor-pointer ${
                        checked
                          ? 'border-emerald-400/80 bg-emerald-950/45 text-white'
                          : 'border-slate-700/70 bg-[#0A112A] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <span className="truncate">{cat.shortLabel}</span>
                      {checked && <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
              <div className="text-xs text-slate-300">
                Active Pool: <strong className="text-white">{categoryDisplayLabel}</strong>
              </div>
              <button
                type="button"
                data-testid="launch-elada-match-btn"
                onClick={() =>
                  onLaunchMatch({
                    contestantCount,
                    selectedCategories: effectiveCategories,
                    categoryDisplayLabel,
                    difficulty,
                    responseDeadlineSeconds,
                    officialHostId: selectedHostId,
                    isDevelopmentSimulation: true,
                  })
                }
                className="trc-btn-gold inline-flex items-center gap-2 min-h-[48px] rounded-xl px-6 py-2.5 text-sm font-extrabold cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Start Elada Match (Dev Simulation)</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <footer className="mt-6 text-center text-xs text-slate-400 py-1">
        ELADA MATCH — LADDER MATCH · Single Suspended TRC Briefcase · 12 Rungs · Universal Speed
        Scoring
      </footer>
    </div>
  );
};
