import React from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import type { LockStatus, RevealedChoiceSummary } from '../game/types';

export interface SelectionLockProps {
  participantLabel: string;
  roleTone: 'gold' | 'coral';
  lockStatus: LockStatus;
  statusMessage: string;
  /** Passed ONLY when authorised (contestant's own choice, or after official reveal) */
  revealedSelection?: RevealedChoiceSummary;
  concealValue?: boolean;
}

export const SelectionLock: React.FC<SelectionLockProps> = ({
  participantLabel,
  roleTone,
  lockStatus,
  statusMessage,
  revealedSelection,
  concealValue = true,
}) => {
  const isLocked = lockStatus === 'LOCKED_IN';
  const accentBorder =
    roleTone === 'gold'
      ? isLocked
        ? 'border-[#F5C542]/80 bg-[#1B1609]/90'
        : 'border-[#2B3140] bg-[#12151C]/90'
      : isLocked
        ? 'border-[#FF4D2E]/80 bg-[#200C08]/90'
        : 'border-[#2B3140] bg-[#12151C]/90';

  const accentText = roleTone === 'gold' ? 'text-[#F5C542]' : 'text-[#FF4D2E]';

  return (
    <div
      data-testid={`selection-lock-${roleTone}`}
      data-status={lockStatus}
      className={`flex flex-col justify-between gap-2 rounded-lg border p-3.5 transition-colors duration-200 ${accentBorder}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`font-display text-sm font-bold tracking-wider uppercase ${accentText}`}>
          {participantLabel}
        </span>
        <span
          className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-wider uppercase ${
            isLocked ? 'text-[#2CEAA3]' : 'text-[#9CA3B8]'
          }`}
        >
          {isLocked ? (
            <>
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              LOCKED IN
            </>
          ) : (
            <>
              <Lock className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
              Waiting
            </>
          )}
        </span>
      </div>

      {!concealValue && revealedSelection ? (
        <div className="flex items-baseline justify-between gap-2 border-t border-white/10 pt-2">
          <div className="flex items-baseline gap-2">
            <span className={`font-display text-2xl font-bold ${accentText}`}>
              {revealedSelection.code}
            </span>
            <span className="text-sm font-semibold text-[#F7F7FA]">
              {revealedSelection.label}
            </span>
          </div>
          <span className="font-mono text-[10px] text-[#9CA3B8] tabular-nums">
            {revealedSelection.lockedAtLabel}
          </span>
        </div>
      ) : (
        <div className="border-t border-white/10 pt-2 font-mono text-xs text-[#9CA3B8]">
          {statusMessage}
        </div>
      )}
    </div>
  );
};
