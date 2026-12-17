import React from 'react';
import type { ParticipantIdentity } from '../game/types';
import { ParticipantPortrait } from './ParticipantPortrait';

export interface ChaserFlameTokenProps {
  chaser: ParticipantIdentity;
  stepNumber: number;
  isArriving?: boolean;
  isIlluminated?: boolean;
  isLocked?: boolean;
  reducedMotion?: boolean;
  compact?: boolean;
}

export const ChaserFlameToken: React.FC<ChaserFlameTokenProps> = ({
  chaser,
  stepNumber,
  isArriving = false,
  isIlluminated = false,
  isLocked = false,
  reducedMotion = false,
  compact = false,
}) => {
  return (
    <div
      data-testid="chaser-token"
      data-step={stepNumber}
      className={`relative flex items-center gap-2.5 rounded-lg border border-[#FF4D2E] bg-[#1C0A07]/95 px-2.5 py-1.5 shadow-[0_0_26px_rgba(255,77,46,0.34)] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        isArriving && !reducedMotion ? '-translate-y-1 scale-105' : 'translate-y-0 scale-100'
      } ${
        isIlluminated ? 'ring-2 ring-[#FF4D2E]/80 ring-offset-1 ring-offset-[#070709]' : ''
      } ${compact ? 'min-w-[116px]' : 'min-w-[144px]'}`}
    >
      {/* Arrival impact ring */}
      {isArriving && !reducedMotion && (
        <span
          aria-hidden="true"
          className="animate-arrival-ring pointer-events-none absolute inset-0 rounded-lg border-2 border-[#FF4D2E]"
        />
      )}

      {/* Angular flame SVG crest */}
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className={`pointer-events-none absolute -top-2.5 -right-2 h-5 w-5 text-[#FF4D2E] ${
          reducedMotion ? '' : 'animate-flame-pulse'
        }`}
      >
        <path
          d="M12 2L15.5 9.2L20 7.5L17.6 15.2C16.8 18.2 14.6 20 12 20C9.4 20 7.2 18.2 6.4 15.2L4 7.5L8.5 9.2L12 2Z"
          fill="currentColor"
          stroke="#070709"
          strokeWidth="1.2"
        />
        <path
          d="M12 8.5L13.8 13C14.3 14.4 13.4 16.5 12 16.5C10.6 16.5 9.7 14.4 10.2 13L12 8.5Z"
          fill="#F5C542"
        />
      </svg>

      <ParticipantPortrait
        avatarUrl={chaser.avatarUrl}
        avatarKey={chaser.avatarKey}
        name={chaser.displayName}
        monogram={chaser.monogram}
        tone="coral"
        sizeClass={compact ? 'h-8 w-8' : 'h-10 w-10'}
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="font-display text-sm font-bold tracking-wide text-[#FF4D2E] uppercase">
            {chaser.shortName}
          </span>
          {isLocked && (
            <span className="font-mono text-[9px] font-semibold tracking-wider text-[#F5C542] uppercase">
              Lock
            </span>
          )}
        </div>
        <div className="font-mono text-[10px] tracking-wider text-[#F7F7FA]/80 tabular-nums">
          Step {stepNumber} · Chaser
        </div>
      </div>
    </div>
  );
};
