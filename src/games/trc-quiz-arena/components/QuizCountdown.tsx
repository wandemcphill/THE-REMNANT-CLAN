import React from 'react';
import type { GameConfig } from '../types';
import { CATEGORY_LABEL_MAP } from '../data/categories';
import { TRC_QUIZ_ARENA_SCORING } from '../config/scoringConfig';

interface QuizCountdownProps {
  step: 3 | 2 | 1 | 0;
  config: GameConfig;
}

export const QuizCountdown: React.FC<QuizCountdownProps> = ({
  step,
  config,
}) => {
  const isGo = step === 0;
  const catLabel = CATEGORY_LABEL_MAP[config.category]?.label ?? config.category;
  const isSpeedChallenge = config.competitiveMode === 'SPEED_CHALLENGE';

  return (
    <div
      data-testid="countdown-overlay"
      role="status"
      aria-live="assertive"
      className="mx-auto flex min-h-[60vh] w-full max-w-2xl flex-col items-center justify-center text-center px-4"
    >
      <div className="text-xs sm:text-sm font-semibold uppercase tracking-[0.22em] text-sky-300">
        {isSpeedChallenge
          ? 'SPEED CHALLENGE — SIMULTANEOUS RACE'
          : 'RISK & REWARD — ANSWER OR SKIP'}{' '}
        · {catLabel} · {config.roundLength} Questions
      </div>

      <div className="relative mt-6 flex items-center justify-center">
        <span
          key={`ring-${step}`}
          aria-hidden="true"
          className="trc-countdown-ring pointer-events-none absolute h-44 w-44 sm:h-52 sm:w-52 rounded-full border-2"
          style={{ borderColor: isGo ? '#10B981' : '#F5B731' }}
        />
        <div
          key={step}
          className="trc-countdown-pop relative flex h-44 w-44 sm:h-52 sm:w-52 items-center justify-center rounded-full border-4 bg-[#0B1436]/95 shadow-[0_0_54px_rgba(245,183,49,0.28)]"
          style={{
            borderColor: isGo ? '#10B981' : '#F5B731',
          }}
        >
          {isGo ? (
            <span className="trc-display text-3xl sm:text-4xl font-extrabold tracking-tight text-emerald-300 leading-tight px-4">
              LET’S PLAY!
            </span>
          ) : (
            <span className="trc-mono text-7xl sm:text-8xl font-extrabold text-[#F5B731]">
              {step}
            </span>
          )}
        </div>
      </div>

      <p className="mt-6 text-sm sm:text-base font-medium text-slate-200">
        {isGo
          ? isSpeedChallenge
            ? `Everyone gets the same question — answer in ${TRC_QUIZ_ARENA_SCORING.fullPointsWindowSeconds} seconds or less for the full +${TRC_QUIZ_ARENA_SCORING.correctAnswerBasePoints} points!`
            : 'Answer quickly for up to +200 speed points or press Skip for 0!'
          : isSpeedChallenge
            ? `Answer A–D as fast as you can · Wrong answer = −${TRC_QUIZ_ARENA_SCORING.wrongAnswerPenalty} pts · No Skip`
            : `Answer A–D quickly or press Skip for 0 to avoid −${TRC_QUIZ_ARENA_SCORING.wrongAnswerPenalty}`}
      </p>
    </div>
  );
};
