import React from 'react';
import { Check, Lock, X } from 'lucide-react';
import type { GamePhase } from '../types';

interface QuizAnswerGridProps {
  options: [string, string, string, string];
  correctIndex: number;
  selectedOptionIndex: number | null;
  eliminatedIndices?: number[];
  phase: GamePhase;
  isPaused: boolean;
  onSelect: (index: number) => void;
}

const OPTION_STYLES = [
  { letter: 'A', keyNum: '1', accent: '#38BDF8', shape: 'diamond' },
  { letter: 'B', keyNum: '2', accent: '#F5B731', shape: 'triangle' },
  { letter: 'C', keyNum: '3', accent: '#A855F7', shape: 'circle' },
  { letter: 'D', keyNum: '4', accent: '#F97360', shape: 'square' },
] as const;

const OptionShapeIcon: React.FC<{
  shape: (typeof OPTION_STYLES)[number]['shape'];
  color: string;
}> = ({ shape, color }) => (
  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className="shrink-0">
    {shape === 'diamond' && <polygon points="5,0.5 9.5,5 5,9.5 0.5,5" fill={color} />}
    {shape === 'triangle' && <polygon points="5,1 9.5,9 0.5,9" fill={color} />}
    {shape === 'circle' && <circle cx="5" cy="5" r="4" fill={color} />}
    {shape === 'square' && <rect x="1.2" y="1.2" width="7.6" height="7.6" rx="1.2" fill={color} />}
  </svg>
);

export const QuizAnswerGrid: React.FC<QuizAnswerGridProps> = ({
  options,
  correctIndex,
  selectedOptionIndex,
  eliminatedIndices = [],
  phase,
  isPaused,
  onSelect,
}) => {
  const isInteractive = phase === 'QUESTION_ACTIVE' && !isPaused;
  const isReveal = phase === 'ANSWER_REVEAL' || phase === 'NEXT_QUESTION';
  const isLocked = phase === 'ANSWER_LOCKED';

  return (
    <div
      role="group"
      aria-label="Answer choices"
      className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3"
    >
      {options.map((text, index) => {
        const meta = OPTION_STYLES[index];
        const isSelected = selectedOptionIndex === index;
        const isCorrectOption = index === correctIndex;
        const isEliminated = eliminatedIndices.includes(index);
        const buttonDisabled = !isInteractive || isEliminated;

        let containerClasses =
          'bg-[#0E183C]/95 border-slate-600/60 hover:border-[#38BDF8] hover:bg-[#142354] text-white';
        let statusTag: React.ReactNode = null;

        if (isEliminated && !isReveal) {
          containerClasses =
            'bg-[#080E22]/96 border-slate-700/60 text-slate-400/75 opacity-80';
          statusTag = (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 shrink-0 uppercase tracking-wide">
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              Eliminated
            </span>
          );
        } else if (isLocked && isSelected) {
          containerClasses =
            'bg-[#1B2B63] border-[#F5B731] text-white ring-2 ring-[#F5B731]/50';
          statusTag = (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#FDE68A] shrink-0">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              Locked
            </span>
          );
        } else if (isLocked) {
          containerClasses =
            'bg-[#0A112A]/80 border-slate-800/70 text-slate-400 opacity-65';
        } else if (isReveal) {
          if (isCorrectOption) {
            containerClasses =
              'bg-[#0B352D] border-[#10B981] text-white ring-2 ring-[#10B981]/50';
            statusTag = (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300 shrink-0">
                <Check className="w-4 h-4" aria-hidden="true" />
                Correct
              </span>
            );
          } else if (isSelected && !isCorrectOption) {
            containerClasses =
              'bg-[#3D161E] border-[#F97360] text-white ring-2 ring-[#F97360]/40';
            statusTag = (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#FCA5A5] shrink-0">
                <X className="w-4 h-4" aria-hidden="true" />
                Your Pick
              </span>
            );
          } else if (isEliminated) {
            containerClasses =
              'bg-[#080D20]/60 border-slate-800/60 text-slate-500 opacity-45';
            statusTag = (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 shrink-0">
                50/50
              </span>
            );
          } else {
            containerClasses =
              'bg-[#0A112A]/75 border-slate-800/60 text-slate-400 opacity-60';
          }
        }

        return (
          <button
            key={meta.letter}
            type="button"
            disabled={buttonDisabled}
            data-testid={`answer-option-${meta.letter}`}
            data-eliminated={isEliminated ? 'true' : 'false'}
            aria-label={`Option ${meta.letter}: ${text}${isEliminated ? ' (eliminated)' : ''}`}
            onClick={(e) => {
              e.currentTarget.blur();
              onSelect(index);
            }}
            className={`trc-answer-btn group flex items-center gap-3 min-h-[54px] sm:min-h-[66px] w-full rounded-2xl border-2 px-3.5 py-2.5 sm:px-4 sm:py-3 text-left ${containerClasses} ${
              !buttonDisabled ? 'cursor-pointer' : 'cursor-default'
            }`}
          >
            {/* Distinct Letter & Shape Marker */}
            <div
              className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl border bg-[#080E26]"
              style={{ borderColor: isEliminated ? 'rgba(100,116,139,0.4)' : meta.accent }}
            >
              <span className="trc-display text-sm font-extrabold leading-none text-white">
                {meta.letter}
              </span>
              <div className="mt-1">
                <OptionShapeIcon
                  shape={meta.shape}
                  color={isEliminated ? '#64748B' : meta.accent}
                />
              </div>
            </div>

            {/* Answer Copy */}
            <span
              className={`flex-1 text-[15px] sm:text-base font-semibold leading-snug ${
                isEliminated ? 'line-through decoration-slate-500/80' : ''
              }`}
            >
              {text}
            </span>

            {/* Non-colour-only State Label */}
            {statusTag}
          </button>
        );
      })}
    </div>
  );
};
