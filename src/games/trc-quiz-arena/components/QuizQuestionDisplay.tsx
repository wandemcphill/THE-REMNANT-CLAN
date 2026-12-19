import React from 'react';
import { Clock } from 'lucide-react';
import type { QuizQuestion } from '../types';
import { CATEGORY_LABEL_MAP, DIFFICULTY_META } from '../data/categories';

interface QuizQuestionDisplayProps {
  question: QuizQuestion;
  questionNumber: number;
  totalQuestions: number;
  timeRemainingMs: number;
  totalTimeMs: number;
  isLocked: boolean;
}

export const QuizQuestionDisplay: React.FC<QuizQuestionDisplayProps> = ({
  question,
  questionNumber,
  totalQuestions,
  timeRemainingMs,
  totalTimeMs,
  isLocked,
}) => {
  const secondsLeft = Math.ceil(timeRemainingMs / 1000);
  const ratio = Math.max(0, Math.min(1, timeRemainingMs / Math.max(1, totalTimeMs)));
  const isUrgent = !isLocked && secondsLeft <= 5 && secondsLeft > 0;
  const catMeta = CATEGORY_LABEL_MAP[question.category];
  const diffMeta = DIFFICULTY_META[question.difficulty];

  const barColor =
    secondsLeft <= 5
      ? '#F97360'
      : secondsLeft <= Math.ceil(totalTimeMs / 2000)
        ? '#F5B731'
        : '#38BDF8';

  return (
    <section
      aria-label={`Question ${questionNumber} of ${totalQuestions}`}
      className="trc-panel-strong trc-panel-enter rounded-2xl p-4 sm:p-6"
    >
      {/* Top Broadcast Metadata Strip (Zero-pill clean typography) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-medium text-slate-300">
          <span style={{ color: catMeta?.accentHex ?? '#38BDF8' }} className="font-semibold">
            {catMeta?.label ?? question.category}
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span
            className={`font-semibold ${
              question.difficulty === 'challenge'
                ? 'text-[#FCA5A5]'
                : question.difficulty === 'standard'
                  ? 'text-[#FDE68A]'
                  : 'text-emerald-300'
            }`}
          >
            {diffMeta.label}
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="trc-mono text-slate-400">
            Q{questionNumber}/{totalQuestions}
          </span>
        </div>

        {/* High-Visibility Countdown Clock */}
        <div
          data-testid="question-timer"
          role="timer"
          aria-live="off"
          aria-label={`${secondsLeft} seconds remaining`}
          className={`flex items-center gap-2 rounded-xl px-3 py-1.5 border ${
            isUrgent
              ? 'trc-urgent-pulse bg-[#3B1219] border-[#F97360] text-[#FCA5A5]'
              : 'bg-[#0C173C] border-slate-700/80 text-white'
          }`}
        >
          <Clock
            className={`w-4 h-4 ${isUrgent ? 'text-[#F97360]' : 'text-[#38BDF8]'}`}
            aria-hidden="true"
          />
          <span className="trc-mono text-lg sm:text-xl font-bold leading-none">
            {secondsLeft}s
          </span>
        </div>
      </div>

      {/* Animated Countdown Bar (GPU transform scaleX) */}
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
        <div
          className="h-full origin-left rounded-full transition-colors duration-200"
          style={{
            transform: `scaleX(${ratio})`,
            backgroundColor: barColor,
          }}
        />
      </div>

      {/* Dominant Question Headline */}
      <h2
        data-testid="question-prompt"
        className="trc-display mt-4 sm:mt-5 text-xl sm:text-2xl lg:text-[26px] font-bold leading-snug text-white"
      >
        {question.prompt}
      </h2>

      {question.flagAssetPath && (
        <div data-testid="question-flag-card" className="mt-4 flex justify-center">
          <div className="rounded-xl border-2 border-white/20 bg-[#060B20] p-2 shadow-lg">
            <img
              src={question.flagAssetPath}
              alt="National flag visual clue"
              className="h-24 w-36 sm:h-28 sm:w-44 rounded-lg object-cover"
            />
          </div>
        </div>
      )}
    </section>
  );
};
