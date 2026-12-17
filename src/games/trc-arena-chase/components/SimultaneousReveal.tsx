import React from 'react';
import { Lock } from 'lucide-react';
import type {
  ChaseOutcomePayload,
  ChasePhase,
  LockStatus,
  ParticipantIdentity,
  RevealedChoiceSummary,
} from '../game/types';

export interface SimultaneousRevealProps {
  phase: ChasePhase;
  player: ParticipantIdentity;
  chaser: ParticipantIdentity;
  playerLockStatus: LockStatus;
  chaserLockStatus: LockStatus;
  countdownSeconds: number | null;
  playerSelection?: RevealedChoiceSummary;
  chaserSelection?: RevealedChoiceSummary;
  outcome?: ChaseOutcomePayload;
  isPublicSpectatorView: boolean;
}

export const SimultaneousReveal: React.FC<SimultaneousRevealProps> = ({
  phase,
  player,
  chaser,
  playerLockStatus,
  chaserLockStatus,
  countdownSeconds,
  playerSelection,
  chaserSelection,
  outcome,
  isPublicSpectatorView,
}) => {
  const isRevealed =
    (phase === 'REVEALED' || phase === 'OUTCOME') &&
    Boolean(playerSelection && chaserSelection);
  const isCountdown = phase === 'REVEAL_COUNTDOWN' && countdownSeconds !== null;

  return (
    <section
      aria-label="Simultaneous Reveal Ceremony"
      data-testid="simultaneous-reveal"
      data-revealed={isRevealed ? 'true' : 'false'}
      className={`overflow-hidden rounded-xl border p-4 transition-colors duration-300 ${
        isRevealed
          ? outcome?.type === 'CAUGHT'
            ? 'border-[#FF4D2E] bg-[#1C0B08]/95'
            : outcome?.type === 'SAFE_ESCAPED'
              ? 'border-[#2CEAA3] bg-[#091D16]/95'
              : 'border-[#F5C542] bg-[#16130B]/95'
          : 'border-[#2B3140] bg-[#0E1016]/95'
      }`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-bold tracking-wider text-[#F7F7FA] uppercase">
            Simultaneous Reveal
          </h3>
          <p className="font-mono text-[10px] tracking-wider text-[#9CA3B8]">
            {isRevealed
              ? 'Official disclosure authorised by controller'
              : isCountdown
                ? 'Holding both locked selections for reveal'
                : isPublicSpectatorView
                  ? 'Hidden selections remain omitted until authorised'
                  : 'Chaser selection withheld until reveal'}
          </p>
        </div>

        {isCountdown && (
          <div
            data-testid="reveal-countdown"
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#F5C542] bg-[#F5C542]/15 font-display text-3xl font-bold text-[#F5C542] tabular-nums"
          >
            {countdownSeconds}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {/* Player reveal slot */}
        <div
          className={`rounded-lg border p-3.5 ${
            isRevealed
              ? 'animate-reveal-sweep border-[#F5C542]/80 bg-[#1B1609]'
              : 'border-[#262B38] bg-[#14171F]'
          }`}
        >
          <div className="font-mono text-[10px] tracking-wider text-[#F5C542] uppercase">
            {player.shortName} · Player
          </div>
          {isRevealed && playerSelection ? (
            <div className="mt-1.5">
              <div className="font-display text-2xl font-bold text-[#F7F7FA]">
                {playerSelection.code} · {playerSelection.label}
              </div>
              <div className="font-mono text-[10px] text-[#9CA3B8] tabular-nums">
                Locked {playerSelection.lockedAtLabel}
              </div>
            </div>
          ) : !isPublicSpectatorView && playerSelection ? (
            <div className="mt-1.5">
              <div className="font-display text-xl font-bold text-[#F5C542]">
                {playerSelection.code} · {playerSelection.label}
              </div>
              <div className="font-mono text-[10px] text-[#9CA3B8]">
                Private to contestant
              </div>
            </div>
          ) : (
            <div className="mt-2 flex items-center gap-2 font-mono text-xs text-[#9CA3B8]">
              <Lock className="h-3.5 w-3.5 text-[#F5C542]" aria-hidden="true" />
              <span>
                {playerLockStatus === 'LOCKED_IN'
                  ? 'LOCKED IN · Sealed'
                  : 'Selection pending'}
              </span>
            </div>
          )}
        </div>

        {/* Chaser reveal slot */}
        <div
          className={`rounded-lg border p-3.5 ${
            isRevealed
              ? 'animate-reveal-sweep border-[#FF4D2E]/80 bg-[#200C08]'
              : 'border-[#262B38] bg-[#14171F]'
          }`}
        >
          <div className="font-mono text-[10px] tracking-wider text-[#FF4D2E] uppercase">
            {chaser.shortName} · Chaser
          </div>
          {isRevealed && chaserSelection ? (
            <div className="mt-1.5">
              <div className="font-display text-2xl font-bold text-[#F7F7FA]">
                {chaserSelection.code} · {chaserSelection.label}
              </div>
              <div className="font-mono text-[10px] text-[#9CA3B8] tabular-nums">
                Locked {chaserSelection.lockedAtLabel}
              </div>
            </div>
          ) : (
            <div className="mt-2 flex items-center gap-2 font-mono text-xs text-[#9CA3B8]">
              <Lock className="h-3.5 w-3.5 text-[#FF4D2E]" aria-hidden="true" />
              <span>
                {chaserLockStatus === 'LOCKED_IN'
                  ? 'LOCKED IN · Sealed'
                  : 'Selection pending'}
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
