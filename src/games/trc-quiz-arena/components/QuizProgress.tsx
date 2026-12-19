import React from 'react';
import { Flame } from 'lucide-react';
import { formatScoreValue, getStreakBonus } from '../engine/scoring';

interface QuizProgressProps {
  currentIndex: number;
  totalQuestions: number;
  score: number;
  streak: number;
  rank: number;
  modeLabel?: string;
}

export const QuizProgress: React.FC<QuizProgressProps> = ({
  currentIndex,
  totalQuestions,
  score,
  streak,
  rank,
  modeLabel,
}) => {
  const questionNumber = Math.min(totalQuestions, currentIndex + 1);
  const pct =
    totalQuestions > 0 ? Math.round((questionNumber / totalQuestions) * 100) : 0;
  const { tier } = getStreakBonus(streak);
  const isNegative = score < 0;

  return (
    <div className="trc-panel rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {modeLabel && (
            <>
              <span className="hidden md:inline text-xs font-bold uppercase tracking-wider text-[#F5B731] whitespace-nowrap">
                {modeLabel}
              </span>
              <span aria-hidden="true" className="hidden md:inline text-slate-600">
                ·
              </span>
            </>
          )}
          <span className="trc-display text-xs sm:text-sm font-bold tracking-wider uppercase text-sky-300 whitespace-nowrap">
            <span className="sm:hidden">Q{questionNumber}/{totalQuestions}</span>
            <span className="hidden sm:inline">
              Question {questionNumber} of {totalQuestions}
            </span>
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="trc-mono text-xs sm:text-sm text-slate-200 whitespace-nowrap">
            Rank #{rank}
          </span>
        </div>

        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <div className="flex items-center gap-1">
            <Flame
              className={`w-4 h-4 ${
                tier === 'unstoppable'
                  ? 'text-[#F5B731]'
                  : tier === 'fire'
                    ? 'text-[#F97360]'
                    : streak >= 3
                      ? 'text-amber-300'
                      : 'text-slate-500'
              }`}
              aria-hidden="true"
            />
            <span className="trc-mono text-xs sm:text-sm font-semibold text-slate-200 whitespace-nowrap">
              {streak}
              <span className="hidden sm:inline"> Streak</span>
            </span>
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="text-[11px] sm:text-xs text-slate-400">Score</span>
            <span
              data-testid="hud-player-score"
              className={`trc-mono text-base sm:text-xl font-bold ${
                isNegative ? 'text-[#F97360]' : 'text-[#F5B731]'
              }`}
            >
              {formatScoreValue(score)}
            </span>
          </div>
        </div>
      </div>

      {/* Smooth compositor progress track */}
      <div
        role="progressbar"
        aria-label="Round progress"
        aria-valuenow={questionNumber}
        aria-valuemin={1}
        aria-valuemax={totalQuestions}
        className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90"
      >
        <div
          className="h-full origin-left rounded-full bg-gradient-to-r from-[#2563EB] via-[#38BDF8] to-[#F5B731] transition-transform duration-300"
          style={{ transform: `scaleX(${pct / 100})` }}
        />
      </div>
    </div>
  );
};
