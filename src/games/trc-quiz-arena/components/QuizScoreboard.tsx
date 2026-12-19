import React from 'react';
import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import type { AiLevel, CompetitiveMode, Contestant } from '../types';
import { AI_LEVEL_META } from '../data/categories';
import { formatScoreValue, formatSignedPoints } from '../engine/scoring';
import { ContestantAvatar, statusLabel, statusTextClass } from './ContestantPodiums';

interface QuizScoreboardProps {
  contestants: Contestant[];
  aiLevel?: AiLevel;
  competitiveMode?: CompetitiveMode;
}

export const QuizScoreboard: React.FC<QuizScoreboardProps> = ({
  contestants,
  aiLevel = 'contender',
  competitiveMode = 'SPEED_CHALLENGE',
}) => {
  const sorted = [...contestants].sort((a, b) => a.rank - b.rank);
  const aiMeta = AI_LEVEL_META[aiLevel];

  return (
    <aside
      data-testid="live-scoreboard"
      aria-label="Live simulated scoreboard"
      className="trc-panel rounded-2xl p-4"
    >
      <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-slate-700/50">
        <div>
          <h2 className="trc-display text-sm font-bold text-white tracking-wide">
            Live Standings
          </h2>
          <div className="text-[10px] uppercase tracking-wider text-slate-400">
            {competitiveMode === 'SPEED_CHALLENGE'
              ? 'Speed Challenge · Simultaneous'
              : 'Risk & Reward · Answer or Skip'}
          </div>
        </div>
        <span
          className="text-[11px] font-semibold"
          style={{ color: aiMeta.accentHex }}
        >
          AI: {aiMeta.shortLabel}
        </span>
      </div>

      <ol className="mt-3 space-y-2.5">
        {sorted.map((c) => {
          const rankChange = c.previousRank - c.rank;
          const isNeg = c.score < 0;
          const isAnswering = c.status === 'answering';

          return (
            <li
              key={c.id}
              data-testid={`scoreboard-row-${c.id}`}
              className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 border transition-all duration-200 ${
                isAnswering
                  ? 'bg-[#2B200C]/95 border-[#F5B731]'
                  : c.isHuman
                    ? 'bg-[#122658]/95 border-[#38BDF8]/70'
                    : 'bg-[#0A122E]/85 border-slate-800/80'
              }`}
            >
              <span
                className={`trc-mono w-5 text-center text-sm font-bold shrink-0 ${
                  c.rank === 1
                    ? 'text-[#F5B731]'
                    : c.rank === 2
                      ? 'text-slate-200'
                      : c.rank === 3
                        ? 'text-amber-500'
                        : 'text-slate-400'
                }`}
              >
                {c.rank}
              </span>

              <ContestantAvatar
                avatarId={c.avatarId}
                accentHex={isAnswering ? '#F5B731' : c.accentHex}
                size={36}
                label={c.name}
              />

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-semibold text-white truncate">
                    {c.name}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className={`font-medium ${statusTextClass(c.status)}`}>
                    {statusLabel(c.status)}
                  </span>
                  {c.perfectSpeedCount > 0 && (
                    <>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span className="text-[#FDE68A]">
                        {c.perfectSpeedCount}× +200
                      </span>
                    </>
                  )}
                  {competitiveMode === 'RISK_REWARD' && c.skippedCount > 0 && (
                    <>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span className="text-slate-400">
                        {c.skippedCount} skip{c.skippedCount === 1 ? '' : 's'}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="text-right shrink-0">
                <div
                  data-testid={`scoreboard-score-${c.id}`}
                  className={`trc-mono text-sm font-bold ${
                    isNeg ? 'text-[#F97360]' : 'text-white'
                  }`}
                >
                  {formatScoreValue(c.score)}
                </div>
                <div className="flex items-center justify-end gap-1 text-[11px]">
                  {c.lastPointsDelta !== 0 ? (
                    <span
                      className={`trc-mono font-bold ${
                        c.lastPointsDelta > 0
                          ? 'text-emerald-300'
                          : 'text-[#F97360]'
                      }`}
                    >
                      {formatSignedPoints(c.lastPointsDelta)}
                    </span>
                  ) : rankChange > 0 ? (
                    <span className="inline-flex items-center text-emerald-400">
                      <ArrowUp className="w-3 h-3" aria-hidden="true" />
                      {rankChange}
                    </span>
                  ) : rankChange < 0 ? (
                    <span className="inline-flex items-center text-[#F97360]">
                      <ArrowDown className="w-3 h-3" aria-hidden="true" />
                      {Math.abs(rankChange)}
                    </span>
                  ) : (
                    <span className="inline-flex items-center text-slate-500">
                      <Minus className="w-3 h-3" aria-hidden="true" />
                    </span>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </aside>
  );
};
