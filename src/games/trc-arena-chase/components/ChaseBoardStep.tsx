import React from 'react';
import type { BoardStepConfig, ParticipantIdentity } from '../game/types';
import { PlayerHotSeatToken } from './PlayerHotSeatToken';
import { ChaserFlameToken } from './ChaserFlameToken';

export interface ChaseBoardStepProps {
  step: BoardStepConfig;
  player?: ParticipantIdentity;
  chaser?: ParticipantIdentity;
  isPlayerHere: boolean;
  isChaserHere: boolean;
  isSelectedOffer: boolean;
  playerArriving?: boolean;
  chaserArriving?: boolean;
  playerLocked?: boolean;
  chaserLocked?: boolean;
  illuminated?: boolean;
  reducedMotion?: boolean;
  compact?: boolean;
}

const ZONE_META: Record<
  BoardStepConfig['category'],
  { border: string; bg: string; labelColor: string; tag: string; bar: string }
> = {
  TOP_SAFETY: {
    border: 'border-[#2CEAA3]/70',
    bg: 'bg-[#091D16]/85',
    labelColor: 'text-[#2CEAA3]',
    tag: 'Safety Zone',
    bar: 'bg-[#2CEAA3]',
  },
  HIGH_OFFER: {
    border: 'border-[#F5C542]/55',
    bg: 'bg-[#19140A]/80',
    labelColor: 'text-[#F5C542]',
    tag: 'High Offer',
    bar: 'bg-[#F5C542]',
  },
  MIDDLE_OFFER: {
    border: 'border-[#2CEAA3]/40',
    bg: 'bg-[#0C1814]/80',
    labelColor: 'text-[#2CEAA3]',
    tag: 'Middle Offer',
    bar: 'bg-[#2CEAA3]/80',
  },
  LOW_OFFER: {
    border: 'border-[#FF4D2E]/45',
    bg: 'bg-[#1A0E0B]/80',
    labelColor: 'text-[#FF4D2E]',
    tag: 'Low Offer',
    bar: 'bg-[#FF4D2E]/85',
  },
  STANDARD: {
    border: 'border-[#262B38]',
    bg: 'bg-[#0E1015]/82',
    labelColor: 'text-[#9CA3B8]',
    tag: 'Chase Lane',
    bar: 'bg-[#363D4F]',
  },
};

export const ChaseBoardStep: React.FC<ChaseBoardStepProps> = ({
  step,
  player,
  chaser,
  isPlayerHere,
  isChaserHere,
  isSelectedOffer,
  playerArriving = false,
  chaserArriving = false,
  playerLocked = false,
  chaserLocked = false,
  illuminated = false,
  reducedMotion = false,
  compact = false,
}) => {
  const zone = ZONE_META[step.category];
  const collision = isPlayerHere && isChaserHere;
  const traversedTone =
    step.traversedBy === 'both'
      ? 'shadow-[inset_0_0_22px_rgba(255,77,46,0.22)]'
      : step.traversedBy === 'player'
        ? 'shadow-[inset_0_0_20px_rgba(245,197,66,0.18)]'
        : step.traversedBy === 'chaser'
          ? 'shadow-[inset_0_0_20px_rgba(255,77,46,0.18)]'
          : '';

  const occupiedBorder = collision
    ? 'border-[#FF4D2E] ring-1 ring-[#FF4D2E]/70'
    : isChaserHere
      ? 'border-[#FF4D2E]/80'
      : isPlayerHere
        ? 'border-[#F5C542]/85'
        : isSelectedOffer
          ? 'border-[#F5C542]/50'
          : zone.border;

  return (
    <div
      data-testid={`board-step-${step.stepNumber}`}
      data-player-here={isPlayerHere ? 'true' : 'false'}
      data-chaser-here={isChaserHere ? 'true' : 'false'}
      className={`relative flex items-center justify-between gap-3 rounded-lg border px-3 transition-colors duration-200 sm:px-4 ${
        compact ? 'min-h-[58px] py-2' : 'min-h-[70px] py-2.5'
      } ${zone.bg} ${occupiedBorder} ${traversedTone}`}
    >
      {/* Subtle architectural edge illumination */}
      <span
        aria-hidden="true"
        className={`h-full w-1 shrink-0 rounded-full opacity-90 ${
          collision ? 'bg-[#FF4D2E]' : zone.bar
        } absolute top-2 bottom-2 left-1.5 h-auto`}
        style={{ width: 3 }}
      />

      {/* Left: Step number & zone identity */}
      <div className="flex min-w-0 items-center gap-3 pl-2.5">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border font-mono text-base font-semibold tabular-nums ${
            step.isSafetyZone
              ? 'border-[#2CEAA3]/60 bg-[#2CEAA3]/12 text-[#2CEAA3]'
              : collision
                ? 'border-[#FF4D2E] bg-[#FF4D2E]/20 text-[#F7F7FA]'
                : isPlayerHere
                  ? 'border-[#F5C542]/70 bg-[#F5C542]/14 text-[#F5C542]'
                  : isChaserHere
                    ? 'border-[#FF4D2E]/70 bg-[#FF4D2E]/14 text-[#FF4D2E]'
                    : 'border-[#2B3140] bg-[#14171F] text-[#F7F7FA]/85'
          }`}
        >
          {step.stepNumber}
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className={`font-display text-base font-semibold tracking-wide uppercase ${zone.labelColor}`}>
              {step.label}
            </span>
            {isSelectedOffer && (
              <span className="font-mono text-[10px] font-semibold tracking-wider text-[#F5C542] uppercase">
                · Active Entry
              </span>
            )}
            {collision && (
              <span className="font-mono text-[10px] font-semibold tracking-wider text-[#FF4D2E] uppercase">
                · Contested
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px] text-[#9CA3B8]">
            <span>{zone.tag}</span>
            {step.offerDisplayValue && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#F7F7FA]/90 tabular-nums">{step.offerDisplayValue}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Right: Occupying token slots */}
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
        {isPlayerHere && player && (
          <PlayerHotSeatToken
            player={player}
            stepNumber={step.stepNumber}
            isArriving={playerArriving}
            isIlluminated={illuminated}
            isLocked={playerLocked}
            reducedMotion={reducedMotion}
            compact={compact}
          />
        )}
        {isChaserHere && chaser && (
          <ChaserFlameToken
            chaser={chaser}
            stepNumber={step.stepNumber}
            isArriving={chaserArriving}
            isIlluminated={illuminated}
            isLocked={chaserLocked}
            reducedMotion={reducedMotion}
            compact={compact}
          />
        )}
        {!isPlayerHere && !isChaserHere && (
          <span className="hidden font-mono text-[10px] tracking-widest text-[#6E758A] uppercase sm:inline">
            Open
          </span>
        )}
      </div>
    </div>
  );
};
