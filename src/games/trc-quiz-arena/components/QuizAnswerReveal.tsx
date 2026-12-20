import React from 'react';
import { ArrowRight, CheckCircle2, Clock, Sparkles, XCircle } from 'lucide-react';
import type { AnswerOutcome, ScoreBreakdown } from '../types';
import { STREAK_THRESHOLDS } from '../engine/scoring';

interface QuizAnswerRevealProps {
  outcome: AnswerOutcome;
  explanation: string;
  breakdown: ScoreBreakdown | null;
  correctOptionText: string;
  isLastQuestion: boolean;
  onContinue: () => void;
}

export const QuizAnswerReveal: React.FC<QuizAnswerRevealProps> = ({
  outcome,
  explanation,
  breakdown,
  correctOptionText,
  isLastQuestion,
  onContinue,
}) => {
  const isCorrect = outcome === 'correct';
  const isTimeout = outcome === 'timeout';

  const borderStyle = isCorrect
    ? 'border-[#10B981]/75 bg-[#0A2624]/95'
    : 'border-[#F97360]/75 bg-[#2B1420]/95';

  const streakLabel =
    breakdown?.streakTier === 'unstoppable'
      ? STREAK_THRESHOLDS.unstoppable.label
      : breakdown?.streakTier === 'fire'
        ? STREAK_THRESHOLDS.fire.label
        : breakdown?.streakTier === 'hot'
          ? STREAK_THRESHOLDS.hot.label
          : null;

  return (
    <div
      data-testid="answer-reveal-panel"
      role="status"
      aria-live="polite"
      className={`trc-panel-enter rounded-2xl border p-4 sm:p-5 ${borderStyle}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          {isCorrect ? (
            <CheckCircle2
              className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
          ) : isTimeout ? (
            <Clock
              className="w-6 h-6 text-[#F97360] shrink-0 mt-0.5"
              aria-hidden="true"
            />
          ) : (
            <XCircle
              className="w-6 h-6 text-[#F97360] shrink-0 mt-0.5"
              aria-hidden="true"
            />
          )}

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="trc-display text-lg font-bold text-white">
                {isCorrect
                  ? 'Correct Answer!'
                  : isTimeout
                    ? 'Time’s Up — Timed Out'
                    : 'Not Quite Right'}
              </h3>
              {isCorrect && breakdown && (
                <span className="trc-mono text-base font-bold text-[#F5B731]">
                  +{breakdown.totalEarned} pts
                </span>
              )}
              {streakLabel && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#FDE68A]">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  {streakLabel} (+{breakdown?.streakBonus})
                </span>
              )}
            </div>

            {isCorrect && breakdown ? (
              <p className="trc-mono mt-0.5 text-xs text-emerald-200/90">
                Base +{breakdown.basePoints} · Speed Bonus +{breakdown.speedBonus}
                {breakdown.streakBonus > 0
                  ? ` · Streak Bonus +${breakdown.streakBonus}`
                  : ''}
              </p>
            ) : (
              <p className="mt-0.5 text-xs sm:text-sm text-slate-200">
                Correct answer:{' '}
                <strong className="text-emerald-300">{correctOptionText}</strong> ·
                0 points earned
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          data-testid="next-question-btn"
          onClick={(e) => {
            e.currentTarget.blur();
            onContinue();
          }}
          className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#F5B731] hover:bg-[#FCD34D] text-[#070B1E] font-bold text-sm whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          <span>{isLastQuestion ? 'See Final Results' : 'Next Question'}</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <p className="mt-3 pt-3 border-t border-white/10 text-sm leading-relaxed text-slate-200">
        {explanation}
      </p>
    </div>
  );
};
