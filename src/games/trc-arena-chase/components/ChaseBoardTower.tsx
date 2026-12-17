import React, { useEffect, useRef, useState } from 'react';
import type {
  BoardStepConfig,
  ChaseOutcomeType,
  ParticipantIdentity,
} from '../game/types';
import { buildTraversalPath } from '../game/chaseController';
import { arenaSound } from '../game/sound';
import { ChaseBoardStep } from './ChaseBoardStep';

export interface ChaseBoardTowerProps {
  steps: BoardStepConfig[];
  player: ParticipantIdentity;
  chaser: ParticipantIdentity;
  playerStep: number;
  chaserStep: number;
  selectedOfferStep?: number | null;
  playerLocked?: boolean;
  chaserLocked?: boolean;
  illuminated?: boolean;
  outcomeType?: ChaseOutcomeType | null;
  muted?: boolean;
  reducedMotion?: boolean;
  compact?: boolean;
}

/**
 * Monumental seven-step vertical chase board tower.
 * Animates player and chaser positions one step at a time when supplied positions change.
 * Never computes official movement rules or capture decisions.
 */
export const ChaseBoardTower: React.FC<ChaseBoardTowerProps> = ({
  steps,
  player,
  chaser,
  playerStep,
  chaserStep,
  selectedOfferStep = null,
  playerLocked = false,
  chaserLocked = false,
  illuminated = false,
  outcomeType = null,
  muted = false,
  reducedMotion = false,
  compact = false,
}) => {
  const [renderedPlayerStep, setRenderedPlayerStep] = useState(playerStep);
  const [renderedChaserStep, setRenderedChaserStep] = useState(chaserStep);
  const [playerArriving, setPlayerArriving] = useState(false);
  const [chaserArriving, setChaserArriving] = useState(false);

  const playerTimersRef = useRef<number[]>([]);
  const chaserTimersRef = useRef<number[]>([]);

  useEffect(() => {
    playerTimersRef.current.forEach((id) => window.clearTimeout(id));
    playerTimersRef.current = [];

    if (reducedMotion || renderedPlayerStep === playerStep) {
      setRenderedPlayerStep(playerStep);
      return;
    }

    const path = buildTraversalPath(renderedPlayerStep, playerStep);
    if (path.length === 0) return;

    path.forEach((nextStep, idx) => {
      const tid = window.setTimeout(() => {
        setRenderedPlayerStep(nextStep);
        setPlayerArriving(true);
        if (!muted) arenaSound.playStepMove(false);
        const clearPulse = window.setTimeout(() => setPlayerArriving(false), 420);
        playerTimersRef.current.push(clearPulse);
      }, idx * 240);
      playerTimersRef.current.push(tid);
    });

    return () => {
      playerTimersRef.current.forEach((id) => window.clearTimeout(id));
      playerTimersRef.current = [];
    };
  }, [playerStep, reducedMotion, muted]);

  useEffect(() => {
    chaserTimersRef.current.forEach((id) => window.clearTimeout(id));
    chaserTimersRef.current = [];

    if (reducedMotion || renderedChaserStep === chaserStep) {
      setRenderedChaserStep(chaserStep);
      return;
    }

    const path = buildTraversalPath(renderedChaserStep, chaserStep);
    if (path.length === 0) return;

    path.forEach((nextStep, idx) => {
      const tid = window.setTimeout(() => {
        setRenderedChaserStep(nextStep);
        setChaserArriving(true);
        if (!muted) arenaSound.playStepMove(true);
        const clearPulse = window.setTimeout(() => setChaserArriving(false), 420);
        chaserTimersRef.current.push(clearPulse);
      }, idx * 260);
      chaserTimersRef.current.push(tid);
    });

    return () => {
      chaserTimersRef.current.forEach((id) => window.clearTimeout(id));
      chaserTimersRef.current = [];
    };
  }, [chaserStep, reducedMotion, muted]);

  const orderedSteps = [...steps].sort((a, b) => b.stepNumber - a.stepNumber);
  const gapSteps = Math.max(0, playerStep - chaserStep);

  const towerFrameTone =
    outcomeType === 'CAUGHT'
      ? 'border-[#FF4D2E]/80 shadow-[0_24px_80px_rgba(255,77,46,0.22)]'
      : outcomeType === 'SAFE_ESCAPED'
        ? 'border-[#2CEAA3]/80 shadow-[0_24px_80px_rgba(44,234,163,0.22)]'
        : 'border-[#2A303E] shadow-[0_24px_80px_rgba(0,0,0,0.68)]';

  return (
    <section
      aria-label="Seven-Step Chase Board Tower"
      data-testid="chase-board-tower"
      data-player-step={playerStep}
      data-chaser-step={chaserStep}
      className={`relative flex flex-col overflow-hidden rounded-xl border bg-[#0B0D12]/90 ${towerFrameTone}`}
    >
      {/* Monumental tower crown header */}
      <div className="flex items-center justify-between border-b border-[#222733] bg-gradient-to-r from-[#091D16] via-[#0F1218] to-[#1A0E0B] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-5 w-5 text-[#2CEAA3]"
          >
            <path
              d="M12 3L20 7.5V16.5L12 21L4 16.5V7.5L12 3Z"
              fill="rgba(44,234,163,0.16)"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <path d="M12 7L16 12L12 17L8 12L12 7Z" fill="currentColor" />
          </svg>
          <div>
            <h2 className="font-display text-lg font-bold tracking-wider text-[#F7F7FA] uppercase">
              Seven-Step Chase Tower
            </h2>
            <p className="font-mono text-[10px] tracking-wider text-[#9CA3B8]">
              Top Safety Summit at Step 7 · Pursuit Origin Step 1
            </p>
          </div>
        </div>

        <div className="text-right font-mono tabular-nums">
          <div className="text-[10px] tracking-wider text-[#9CA3B8] uppercase">
            Separation
          </div>
          <div
            className={`text-sm font-semibold ${
              gapSteps === 0
                ? 'text-[#FF4D2E]'
                : gapSteps <= 1
                  ? 'text-[#F5C542]'
                  : 'text-[#2CEAA3]'
            }`}
          >
            {gapSteps === 0 ? 'Contact' : `${gapSteps} step${gapSteps === 1 ? '' : 's'}`}
          </div>
        </div>
      </div>

      {/* Tower vertical step stack with central illuminated spine */}
      <div className={`relative flex flex-col gap-2 ${compact ? 'p-3' : 'p-4'}`}>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-6 bottom-6 left-10 w-px bg-gradient-to-b from-[#2CEAA3]/70 via-[#F5C542]/45 to-[#FF4D2E]/70"
        />
        {orderedSteps.map((step) => (
          <ChaseBoardStep
            key={step.stepNumber}
            step={step}
            player={player}
            chaser={chaser}
            isPlayerHere={renderedPlayerStep === step.stepNumber}
            isChaserHere={renderedChaserStep === step.stepNumber}
            isSelectedOffer={selectedOfferStep === step.stepNumber}
            playerArriving={playerArriving && renderedPlayerStep === step.stepNumber}
            chaserArriving={chaserArriving && renderedChaserStep === step.stepNumber}
            playerLocked={playerLocked}
            chaserLocked={chaserLocked}
            illuminated={illuminated}
            reducedMotion={reducedMotion}
            compact={compact}
          />
        ))}
      </div>

      {/* Pursuit base plinth */}
      <div className="flex items-center justify-between border-t border-[#222733] bg-[#08090D] px-4 py-2 font-mono text-[10px] text-[#9CA3B8] tabular-nums">
        <span>
          Player <strong className="text-[#F5C542]">Step {playerStep}</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Chaser <strong className="text-[#FF4D2E]">Step {chaserStep}</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>Supplied Fixture Positions</span>
      </div>
    </section>
  );
};
