import React from 'react';
import type { ParticipantIdentity } from '../game/types';
import { ParticipantPortrait } from './ParticipantPortrait';

export interface PlayerHotSeatTokenProps {
  player: ParticipantIdentity;
  stepNumber: number;
  isArriving?: boolean;
  isIlluminated?: boolean;
  isLocked?: boolean;
  reducedMotion?: boolean;
  compact?: boolean;
}

export const PlayerHotSeatToken: React.FC<PlayerHotSeatTokenProps> = ({
  player,
  stepNumber,
  isArriving = false,
  isIlluminated = false,
  isLocked = false,
  reducedMotion = false,
  compact = false,
}) => {
  return (
    <div
      data-testid="player-token"
      data-step={stepNumber}
      className={`relative flex items-center gap-2.5 rounded-lg border border-[#F5C542] bg-[#13100A]/95 px-2.5 py-1.5 shadow-[0_0_24px_rgba(245,197,66,0.28)] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        isArriving && !reducedMotion ? '-translate-y-1 scale-105' : 'translate-y-0 scale-100'
      } ${
        isIlluminated ? 'ring-2 ring-[#F5C542]/70 ring-offset-1 ring-offset-[#070709]' : ''
      } ${compact ? 'min-w-[116px]' : 'min-w-[144px]'}`}
    >
      {/* Arrival impact pulse */}
      {isArriving && !reducedMotion && (
        <span
          aria-hidden="true"
          className="animate-arrival-ring pointer-events-none absolute inset-0 rounded-lg border-2 border-[#F5C542]"
        />
      )}

      {/* Metallic corner crest */}
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="pointer-events-none absolute -top-1.5 -right-1.5 h-3.5 w-3.5 text-[#F5C542]"
      >
        <polygon points="8,0 16,8 8,16 0,8" fill="currentColor" />
        <polygon points="8,3.5 12.5,8 8,12.5 3.5,8" fill="#070709" />
      </svg>

      <ParticipantPortrait
        avatarUrl={player.avatarUrl}
        avatarKey={player.avatarKey}
        name={player.displayName}
        monogram={player.monogram}
        tone="gold"
        sizeClass={compact ? 'h-8 w-8' : 'h-10 w-10'}
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="font-display text-sm font-bold tracking-wide text-[#F5C542] uppercase">
            {player.shortName}
          </span>
          {isLocked && (
            <span className="font-mono text-[9px] font-semibold tracking-wider text-[#2CEAA3] uppercase">
              Lock
            </span>
          )}
        </div>
        <div className="font-mono text-[10px] tracking-wider text-[#F7F7FA]/80 tabular-nums">
          Step {stepNumber} · Player
        </div>
      </div>
    </div>
  );
};
