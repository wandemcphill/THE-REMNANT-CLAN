import React from 'react';
import { ArrowRight, Flame, Trophy } from 'lucide-react';
import { formatSignedPoints } from '../engine/scoring';
import type { Contestant, ScoreBreakdown } from '../types';
import { ContestantPodiums } from './ContestantPodiums';

interface QuizInterstitialProps {
  completedQuestionNumber: number;
  totalQuestions: number;
  player: Contestant;
  contestants: Contestant[];
  lastBreakdown: ScoreBreakdown | null;
  onContinue: () => void;
}

export const QuizInterstitial: React.FC<QuizInterstitialProps> = ({
  completedQuestionNumber,
  totalQuestions,
  player,
  contestants,
  lastBreakdown,
  onContinue,
}) => {
  const nextNumber = completedQuestionNumber + 1;
  const earned = lastBreakdown?.totalEarned ?? 0;

  return (
    <div
      data-testid="question-interstitial"
      className="mx-auto flex w-full max-w-4xl flex-col gap-5 trc-panel-enter"
    >
      <div className="trc-panel-strong rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-widest text-sky-300">
              After Question {completedQuestionNumber} of {totalQuestions}
            </div>
            <h2 className="trc-display mt-1 text-2xl font-extrabold text-white">
              Up Next: Question {nextNumber} of {totalQuestions}
            </h2>
          </div>

          <button
            type="button"
            data-testid="interstitial-next-btn"
            onClick={onContinue}
            className="trc-btn-gold inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl px-6 py-2.5 text-sm font-extrabold cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Continue to Question {nextNumber}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Interstitial Player Metrics */}
        <div className="mt-5 grid grid-cols-3 gap-3 border-t border-slate-700/50 pt-4">
          <div className="rounded-xl bg-[#0A112A]/90 border border-slate-800 p-3 text-center">
            <div className="text-xs text-slate-400">Question Delta</div>
            <div
              className={`trc-mono mt-1 text-xl font-bold ${
                earned > 0
                  ? 'text-emerald-300'
                  : earned < 0
                    ? 'text-[#F97360]'
                    : 'text-slate-300'
              }`}
            >
              {formatSignedPoints(earned)}
            </div>
          </div>
          <div className="rounded-xl bg-[#0A112A]/90 border border-slate-800 p-3 text-center">
            <div className="flex items-center justify-center gap-1 text-xs text-slate-400">
              <Trophy className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
              <span>Current Rank</span>
            </div>
            <div className="trc-mono mt-1 text-xl font-bold text-[#F5B731]">
              #{player.rank} of {contestants.length}
            </div>
          </div>
          <div className="rounded-xl bg-[#0A112A]/90 border border-slate-800 p-3 text-center">
            <div className="flex items-center justify-center gap-1 text-xs text-slate-400">
              <Flame className="w-3.5 h-3.5 text-[#F97360]" aria-hidden="true" />
              <span>Streak</span>
            </div>
            <div className="trc-mono mt-1 text-xl font-bold text-sky-300">
              {player.streak}x
            </div>
          </div>
        </div>
      </div>

      <ContestantPodiums contestants={contestants} mode="stage" />
    </div>
  );
};
