import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Crown,
  Gauge,
  Minus,
  Target,
} from 'lucide-react';
import type {
  EladaContestantState,
  EladaMatchStateName,
} from '../../modes/elada-ladder/EladaLadderTypes';
import { STUDIO_NAMEPLATE_MAP, STUDIO_OUTFIT_MAP } from '../../engine/cosmetics';
import { formatScoreValue } from '../../engine/scoring';
import { ContestantAvatar } from '../ContestantPodiums';

interface EladaLadderStageCanvasProps {
  contestants: EladaContestantState[];
  maxRungs: number;
  stateName: EladaMatchStateName;
  activeSelectorId: string | null;
  activeTargetId: string | null;
  stage3EligibleIds?: string[];
  stage3SubmittedIds?: string[];
  isStage3Tiebreak?: boolean;
  winnerId: string | null;
  canHumanNominate: boolean;
  onNominateTarget?: (targetId: string) => void;
}

const RUNGS_TOP_TO_BOTTOM = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0] as const;

export const EladaLadderStageCanvas: React.FC<EladaLadderStageCanvasProps> = ({
  contestants,
  maxRungs,
  stateName,
  activeSelectorId,
  activeTargetId,
  stage3EligibleIds = [],
  stage3SubmittedIds = [],
  isStage3Tiebreak = false,
  winnerId,
  canHumanNominate,
  onNominateTarget,
}) => {
  const sortedSummary = [...contestants].sort((a, b) => {
    if (b.rung !== a.rung) return b.rung - a.rung;
    return b.score - a.score;
  });

  const isStage3Live =
    stateName === 'STAGE_3_QUESTION_ACTIVE' || stateName === 'STAGE_3_TIEBREAK_ACTIVE';

  const gridColsClass =
    contestants.length === 2
      ? 'sm:grid-cols-2 max-w-2xl mx-auto'
      : contestants.length === 3
        ? 'sm:grid-cols-3 max-w-4xl mx-auto'
        : contestants.length === 4
          ? 'sm:grid-cols-4'
          : 'sm:grid-cols-3 lg:grid-cols-6';

  return (
    <section
      data-testid="elada-ladder-canvas"
      aria-label="Contestant 12-rung ladders and match points"
      className="trc-panel-strong rounded-2xl p-3 sm:p-4"
    >
      {/* Compact Relative Standing Strip: Rungs + Universal Speed Points */}
      <div
        data-testid="elada-position-summary"
        className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5 text-xs"
      >
        <span className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-sky-300">
          Live Standings ({contestants.length} Ladders · Rungs 0→{maxRungs} &amp; Match Points)
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {sortedSummary.map((c) => {
            const isLeader = c.rung > 0 && c.rung === sortedSummary[0].rung;
            const isNeg = c.score < 0;
            return (
              <span
                key={c.id}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${
                  winnerId === c.id
                    ? 'border-[#F5B731] bg-[#2D200B] text-[#FDE68A]'
                    : isLeader
                      ? 'border-sky-400/60 bg-sky-950/60 text-sky-100'
                      : 'border-white/10 bg-[#08102A] text-slate-300'
                }`}
              >
                <span className="truncate max-w-[88px]">{c.displayName}</span>
                <span className="trc-mono font-black text-[#F5B731]">
                  {c.rung}/{maxRungs}
                </span>
                <span
                  className={`trc-mono text-[10px] font-bold ${
                    isNeg ? 'text-[#F97360]' : 'text-sky-300'
                  }`}
                >
                  {formatScoreValue(c.score)} pts
                </span>
              </span>
            );
          })}
        </div>
      </div>

      {/* Multi-Ladder Arena Grid */}
      <div className="flex sm:grid gap-3 overflow-x-auto sm:overflow-visible pb-2 sm:pb-0 snap-x snap-mandatory">
        <div className={`flex sm:grid gap-3 w-full ${gridColsClass}`}>
          {contestants.map((c) => {
            const outfit =
              STUDIO_OUTFIT_MAP[c.studioOutfitId] ?? STUDIO_OUTFIT_MAP['classic-navy'];
            const nameplate =
              STUDIO_NAMEPLATE_MAP[c.studioNameplateId] ??
              STUDIO_NAMEPLATE_MAP['studio-standard'];
            const isWinner = winnerId === c.id;
            const isSelector = activeSelectorId === c.id && !winnerId;
            const isTarget = activeTargetId === c.id && !winnerId;
            const isStage3Eligible = isStage3Live && stage3EligibleIds.includes(c.id);
            const isStage3Submitted = isStage3Live && stage3SubmittedIds.includes(c.id);
            const rungsLeft = Math.max(0, maxRungs - c.rung);
            const isNegScore = c.score < 0;
            const isNominatable =
              canHumanNominate &&
              stateName === 'STAGE_2_TARGET_SELECTION' &&
              c.id !== activeSelectorId &&
              !winnerId;

            const avatarBottomPct = Math.min(100, Math.max(0, (c.rung / maxRungs) * 100));

            return (
              <div
                key={c.id}
                data-testid={`elada-ladder-col-${c.id}`}
                data-rung={c.rung}
                data-score={c.score}
                className={`snap-center min-w-[168px] sm:min-w-0 flex-1 flex flex-col justify-between rounded-2xl border-2 p-2.5 transition-all ${
                  isWinner
                    ? 'border-[#F5B731] bg-gradient-to-b from-[#33240B]/95 to-[#12193A]/95 shadow-[0_0_26px_rgba(245,183,49,0.4)]'
                    : isStage3Submitted
                      ? 'border-sky-400 bg-[#0D1E4B]/95'
                      : isStage3Eligible && isStage3Tiebreak
                        ? 'border-[#F5B731] bg-[#211A0C]/95'
                        : isTarget
                          ? 'border-[#F97360] bg-[#29131C]/95'
                          : isSelector
                            ? 'border-sky-400 bg-[#0D1E4B]/95'
                            : isNominatable
                              ? 'border-amber-300/70 bg-[#141C3D]/95 hover:border-[#F5B731]'
                              : outfit.podiumTintClass
                }`}
              >
                {/* Top Status & Rungs Remaining */}
                <div className="text-center mb-2">
                  <div className="flex items-center justify-center gap-1 text-[10px] font-black uppercase tracking-wider min-h-[16px]">
                    {isWinner ? (
                      <span className="inline-flex items-center gap-1 text-[#FDE68A]">
                        <Crown className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
                        BRIEFCASE WON
                      </span>
                    ) : isStage3Submitted ? (
                      <span className="inline-flex items-center gap-1 text-sky-300">
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        ANSWER LOCKED
                      </span>
                    ) : isStage3Eligible && isStage3Tiebreak ? (
                      <span className="inline-flex items-center gap-1 text-[#FDE68A]">
                        <Gauge className="w-3 h-3" aria-hidden="true" />
                        TIE-BREAKER
                      </span>
                    ) : isStage3Eligible ? (
                      <span className="inline-flex items-center gap-1 text-amber-200">
                        <Gauge className="w-3 h-3" aria-hidden="true" />
                        ANSWERING LIVE
                      </span>
                    ) : isTarget && stateName === 'STAGE_2_TARGET_ANSWER' ? (
                      <span className="inline-flex items-center gap-1 text-[#FCA5A5]">
                        <Target className="w-3 h-3" aria-hidden="true" />
                        CHALLENGED
                      </span>
                    ) : isSelector ? (
                      <span className="text-sky-300">ACTIVE TURN</span>
                    ) : (
                      <span className="trc-mono text-slate-300">
                        {rungsLeft} {rungsLeft === 1 ? 'RUNG' : 'RUNGS'} LEFT
                      </span>
                    )}
                  </div>
                </div>

                {/* Vertical 12-Rung Illuminated Ladder Structure */}
                <div className="relative mx-auto h-[230px] sm:h-[250px] w-full max-w-[116px] px-2">
                  <div
                    aria-hidden="true"
                    className={`absolute left-4 top-2 bottom-2 w-1.5 rounded-full ${
                      isWinner
                        ? 'bg-gradient-to-b from-[#FEF08A] via-[#F5B731] to-amber-700'
                        : 'bg-gradient-to-b from-[#F5B731]/80 via-slate-400/60 to-slate-600/80'
                    }`}
                  />
                  <div
                    aria-hidden="true"
                    className={`absolute right-4 top-2 bottom-2 w-1.5 rounded-full ${
                      isWinner
                        ? 'bg-gradient-to-b from-[#FEF08A] via-[#F5B731] to-amber-700'
                        : 'bg-gradient-to-b from-[#F5B731]/80 via-slate-400/60 to-slate-600/80'
                    }`}
                  />

                  <div className="relative flex h-full flex-col justify-between py-2">
                    {RUNGS_TOP_TO_BOTTOM.map((rungNum) => {
                      const reached = c.rung >= rungNum && rungNum > 0;
                      const isCurrent = c.rung === rungNum;
                      return (
                        <div
                          key={rungNum}
                          className="relative flex items-center justify-center h-[12px]"
                        >
                          <span
                            className={`trc-mono absolute -left-1.5 text-[9px] font-bold leading-none ${
                              rungNum === maxRungs
                                ? 'text-[#F5B731]'
                                : isCurrent
                                  ? 'text-white'
                                  : 'text-slate-500'
                            }`}
                          >
                            {rungNum}
                          </span>

                          {rungNum > 0 ? (
                            <div
                              className={`h-[4px] w-[72%] rounded-full transition-colors duration-300 ${
                                rungNum === maxRungs
                                  ? isWinner
                                    ? 'bg-[#FEF08A] shadow-[0_0_10px_#F5B731]'
                                    : 'bg-[#F5B731]/75'
                                  : reached
                                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.55)]'
                                    : 'bg-slate-600/75'
                              }`}
                            />
                          ) : (
                            <div className="h-[5px] w-[84%] rounded-sm bg-slate-500/80" />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Animated Contestant Ara 3D Avatar Climbing the Ladder */}
                  <div
                    className="pointer-events-none absolute left-1/2 z-20 -translate-x-1/2 translate-y-1/2 transition-all duration-500 ease-out"
                    style={{
                      bottom: `calc(8px + ${avatarBottomPct * 0.92}%)`,
                    }}
                  >
                    <ContestantAvatar
                      avatarId={c.avatarId}
                      accentHex={isWinner ? '#F5B731' : c.accentHex}
                      outfitId={c.studioOutfitId}
                      size={42}
                      label={c.displayName}
                    />
                  </div>
                </div>

                {/* Movement Feedback Cue */}
                <div className="mt-2 min-h-[20px] text-center">
                  {c.lastMoveDirection === 'climbed' && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-emerald-300">
                      <ArrowUp className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="truncate max-w-[140px]">{c.lastMoveLabel}</span>
                    </span>
                  )}
                  {c.lastMoveDirection === 'fell' && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-[#F97360]">
                      <ArrowDown className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="truncate max-w-[140px]">{c.lastMoveLabel}</span>
                    </span>
                  )}
                  {c.lastMoveDirection === 'stayed' && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-slate-300">
                      <Minus className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="truncate max-w-[140px]">{c.lastMoveLabel}</span>
                    </span>
                  )}
                  {c.lastMoveDirection === 'none' && (
                    <span className="text-[10px] font-semibold text-slate-400">
                      BASE PLATFORM
                    </span>
                  )}
                </div>

                {/* Contestant Nameplate Plaque + Both Rung Position & Match Points */}
                <div className="mt-1.5 space-y-1">
                  <div className={`rounded-lg border px-2 py-1 ${nameplate.bannerClass}`}>
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`trc-display text-[11px] font-extrabold truncate ${nameplate.textClass}`}
                      >
                        {c.displayName}
                      </span>
                      <span className="trc-mono text-[11px] font-black text-[#F5B731] shrink-0">
                        {c.rung}/{maxRungs}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-md border border-white/10 bg-[#070E25]/90 px-2 py-0.5 text-[10px]">
                    <span className="font-semibold text-slate-400">Match Pts</span>
                    <span
                      data-testid={`elada-col-score-${c.id}`}
                      className={`trc-mono font-black ${
                        isNegScore ? 'text-[#F97360]' : 'text-sky-200'
                      }`}
                    >
                      {formatScoreValue(c.score)}
                    </span>
                  </div>
                </div>

                {/* Direct Stage 2 Nomination Button on Targetable Ladders */}
                {isNominatable && onNominateTarget && (
                  <button
                    type="button"
                    data-testid={`nominate-ladder-btn-${c.id}`}
                    onClick={() => onNominateTarget(c.id)}
                    className="trc-btn-gold mt-2 w-full rounded-lg py-1.5 text-[11px] font-extrabold uppercase tracking-wider cursor-pointer"
                  >
                    Challenge {c.displayName.split(' ')[0]}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
