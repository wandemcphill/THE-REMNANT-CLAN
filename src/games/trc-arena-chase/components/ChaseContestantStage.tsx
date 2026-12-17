import React from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import type {
  ChaseContestantAction,
  ContestantStageData,
} from '../game/types';
import { ARENA_BACKDROP_SRC } from './assetMap';
import { ParticipantPortrait } from './ParticipantPortrait';
import { ChaseBoardTower } from './ChaseBoardTower';
import { ChaseOfferPanel } from './ChaseOfferPanel';
import { SelectionLock } from './SelectionLock';
import { SimultaneousReveal } from './SimultaneousReveal';
import { ChaseOutcomePresentation } from './ChaseOutcomePresentation';

export interface ChaseContestantStageProps {
  data: ContestantStageData;
  lowData?: boolean;
  muted?: boolean;
  reducedMotion?: boolean;
  onChaseAction?: (action: ChaseContestantAction) => void;
}

/**
 * Independent Private Hot-Seat Interface for authorised game participants.
 * Strictly receives ContestantStageData — never receives spectator comments,
 * audience hints, reaction feeds, or decision-time gift notifications.
 */
export const ChaseContestantStage: React.FC<ChaseContestantStageProps> = ({
  data,
  lowData = false,
  muted = false,
  reducedMotion = false,
  onChaseAction,
}) => {
  const selectedOffer = data.offers.find((o) => o.id === data.selectedOfferId);
  const isLocked = data.playerLockStatus === 'LOCKED_IN';
  const hasDraftChoice = Boolean(data.playerPrivateSelection);
  const isRevealed =
    data.phase === 'REVEALED' || data.phase === 'OUTCOME';

  return (
    <div
      data-testid="chase-contestant-stage"
      data-contract={data.contractType}
      className="relative min-h-[calc(100vh-110px)] overflow-hidden rounded-2xl border border-[#262B38] bg-[#070709]"
    >
      {/* Dramatic studio backdrop (skipped in low-data mode) */}
      {!lowData && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <img
            src={ARENA_BACKDROP_SRC}
            alt=""
            className="h-full w-full object-cover opacity-32"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#070709]/85 via-[#070709]/68 to-[#070709]/95" />
          <div
            className={`absolute -top-24 left-0 h-80 w-96 rounded-full bg-[#F5C542]/12 blur-3xl ${
              reducedMotion ? '' : 'animate-stage-beam'
            }`}
          />
          <div
            className={`absolute -top-24 right-0 h-80 w-96 rounded-full bg-[#FF4D2E]/12 blur-3xl ${
              reducedMotion ? '' : 'animate-stage-beam'
            }`}
          />
        </div>
      )}

      <div className="relative z-10 flex flex-col gap-5 p-4 sm:p-6">
        {/* Stage Header: Private Hot-Seat Identification */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#222733] pb-4">
          <div>
            <div className="font-mono text-[11px] tracking-widest text-[#F5C542] uppercase">
              Private Hot-Seat Interface · Contestant Authorised
            </div>
            <h1 className="mt-0.5 font-display text-3xl font-bold tracking-wide text-[#F7F7FA] uppercase sm:text-4xl">
              {data.roundTitle}
            </h1>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="font-mono text-[10px] tracking-wider text-[#9CA3B8] uppercase">
                Round Status
              </div>
              <div className="font-display text-xl font-bold tracking-wide text-[#F5C542] uppercase">
                {data.roundStatusLabel}
              </div>
            </div>
          </div>
        </div>

        {/* Optional break-only gift acknowledgement (never rendered during decision/lock/reveal) */}
        {data.broadcastBreakGiftNotice && (
          <div
            data-testid="contestant-break-gift-notice"
            className="rounded-lg border border-[#2CEAA3]/40 bg-[#091D16]/90 px-4 py-2 font-mono text-xs text-[#2CEAA3]"
          >
            Broadcast Break Notice: {data.broadcastBreakGiftNotice.label} (latest from {data.broadcastBreakGiftNotice.latestSenderName}).
          </div>
        )}

        {/* Outcome banner when revealed/completed */}
        {isRevealed && data.officialOutcome && (
          <ChaseOutcomePresentation outcome={data.officialOutcome} />
        )}

        {/* Main 3-column architectural stage */}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          {/* Left column: Player Identity & Private Decision Controls */}
          <div className="flex flex-col gap-4 lg:col-span-4">
            {/* Player identity panel */}
            <section
              aria-label="Player Identity"
              className="rounded-xl border border-[#F5C542]/50 bg-[#120F08]/92 p-4"
            >
              <div className="flex items-center gap-3.5">
                <ParticipantPortrait
                  avatarUrl={data.player.avatarUrl}
                  avatarKey={data.player.avatarKey}
                  name={data.player.displayName}
                  monogram={data.player.monogram}
                  tone="gold"
                  sizeClass="h-16 w-16"
                />
                <div className="min-w-0">
                  <div className="font-mono text-[10px] tracking-wider text-[#F5C542] uppercase">
                    {data.player.title}
                  </div>
                  <h2 className="truncate font-display text-2xl font-bold tracking-wide text-[#F7F7FA] uppercase">
                    {data.player.displayName}
                  </h2>
                  <div className="font-mono text-xs text-[#9CA3B8] tabular-nums">
                    {data.player.cityOrDivision} · Step {data.playerStep}
                  </div>
                </div>
              </div>
            </section>

            {/* Authorised decision & lock-in controls */}
            <section
              aria-label="Authorised Selection Controls"
              className="rounded-xl border border-[#262B38] bg-[#0F1117]/94 p-4"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="font-display text-lg font-bold tracking-wider text-[#F7F7FA] uppercase">
                  Private Decision
                </h3>
                <span className="font-mono text-[10px] tracking-wider text-[#9CA3B8] uppercase">
                  {isLocked ? 'Locked' : 'Select & Lock'}
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {data.selectionOptions.map((option) => {
                  const isChosen =
                    data.playerPrivateSelection?.optionId === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      disabled={isLocked}
                      aria-pressed={isChosen}
                      onClick={() =>
                        onChaseAction?.({
                          type: 'SELECT_DECISION',
                          optionId: option.id,
                        })
                      }
                      className={`flex min-h-[54px] items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C542] disabled:cursor-not-allowed ${
                        isChosen
                          ? 'border-[#F5C542] bg-[#F5C542]/14 shadow-[0_0_20px_rgba(245,197,66,0.18)]'
                          : 'border-[#2B3140] bg-[#14171F] hover:border-[#F5C542]/60 disabled:opacity-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border font-display text-lg font-bold ${
                            isChosen
                              ? 'border-[#F5C542] bg-[#F5C542] text-[#070709]'
                              : 'border-[#3A4154] bg-[#0B0D12] text-[#F5C542]'
                          }`}
                        >
                          {option.code}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-sm text-[#F7F7FA]">
                            {option.label}
                          </div>
                          <div className="truncate text-[11px] text-[#9CA3B8]">
                            {option.description}
                          </div>
                        </div>
                      </div>
                      {isChosen && (
                        <span className="shrink-0 font-mono text-[10px] font-semibold text-[#F5C542] uppercase">
                          {isLocked ? 'Locked' : 'Ready'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={isLocked}
                data-testid="contestant-lock-button"
                onClick={() => onChaseAction?.({ type: 'LOCK_PLAYER_SELECTION' })}
                className={`mt-3.5 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg border px-4 py-2.5 font-display text-lg font-bold tracking-wider uppercase transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C542] ${
                  isLocked
                    ? 'cursor-default border-[#2CEAA3]/70 bg-[#091D16] text-[#2CEAA3]'
                    : hasDraftChoice
                      ? 'border-[#F5C542] bg-[#F5C542] text-[#070709] hover:bg-[#F7D063]'
                      : 'border-[#F5C542]/60 bg-[#F5C542]/18 text-[#F5C542] hover:bg-[#F5C542]/28'
                }`}
              >
                {isLocked ? (
                  <>
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    LOCKED IN
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    Lock In Selection
                  </>
                )}
              </button>
            </section>

            {/* Lock-in readouts */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
              <SelectionLock
                participantLabel={`${data.player.shortName} · Your Lock`}
                roleTone="gold"
                lockStatus={data.playerLockStatus}
                statusMessage="Choose an option and lock in"
                revealedSelection={data.playerPrivateSelection}
                concealValue={false}
              />
              <SelectionLock
                participantLabel={`${data.chaser.shortName} · Chaser`}
                roleTone="coral"
                lockStatus={data.chaserLockStatus}
                statusMessage={
                  data.chaserLockStatus === 'LOCKED_IN'
                    ? 'Chaser locked in · Sealed until reveal'
                    : 'Awaiting chaser lock'
                }
                revealedSelection={data.chaserAuthorisedSelection}
                concealValue={!data.chaserAuthorisedSelection}
              />
            </div>
          </div>

          {/* Center column: Commanding Seven-Step Chase Board Tower + Reveal */}
          <div className="flex flex-col gap-4 lg:col-span-5">
            <ChaseBoardTower
              steps={data.boardSteps}
              player={data.player}
              chaser={data.chaser}
              playerStep={data.playerStep}
              chaserStep={data.chaserStep}
              selectedOfferStep={selectedOffer?.boardStep ?? null}
              playerLocked={data.playerLockStatus === 'LOCKED_IN'}
              chaserLocked={data.chaserLockStatus === 'LOCKED_IN'}
              illuminated={
                data.phase === 'BOTH_LOCKED' ||
                data.phase === 'REVEAL_COUNTDOWN' ||
                isRevealed
              }
              outcomeType={data.officialOutcome?.type ?? null}
              muted={muted}
              reducedMotion={reducedMotion}
            />

            {/* Simultaneous reveal status */}
            <SimultaneousReveal
              phase={data.phase}
              player={data.player}
              chaser={data.chaser}
              playerLockStatus={data.playerLockStatus}
              chaserLockStatus={data.chaserLockStatus}
              countdownSeconds={data.revealCountdownSeconds}
              playerSelection={data.playerPrivateSelection}
              chaserSelection={data.chaserAuthorisedSelection}
              outcome={data.officialOutcome}
              isPublicSpectatorView={false}
            />
          </div>

          {/* Right column: Chaser Identity & Clean 1-Col Offers */}
          <div className="flex flex-col gap-4 lg:col-span-3">
            {/* Chaser identity panel */}
            <section
              aria-label="Chaser Identity"
              className="rounded-xl border border-[#FF4D2E]/50 bg-[#1B0A07]/92 p-4"
            >
              <div className="flex items-center gap-3.5">
                <ParticipantPortrait
                  avatarUrl={data.chaser.avatarUrl}
                  avatarKey={data.chaser.avatarKey}
                  name={data.chaser.displayName}
                  monogram={data.chaser.monogram}
                  tone="coral"
                  sizeClass="h-14 w-14"
                />
                <div className="min-w-0">
                  <div className="font-mono text-[10px] tracking-wider text-[#FF4D2E] uppercase">
                    {data.chaser.title}
                  </div>
                  <h2 className="truncate font-display text-xl font-bold tracking-wide text-[#F7F7FA] uppercase">
                    {data.chaser.displayName}
                  </h2>
                  <div className="font-mono text-xs text-[#9CA3B8] tabular-nums">
                    {data.chaser.cityOrDivision} · Step {data.chaserStep}
                  </div>
                </div>
              </div>
            </section>

            {/* Offers — hidden when host supplies none (TRC Arena has no offer economy). */}
            {data.offers.length > 0 ? (
              <ChaseOfferPanel
                offers={data.offers}
                selectedOfferId={data.selectedOfferId}
                interactive={!isLocked && !isRevealed}
                onSelectOffer={(offerId) =>
                  onChaseAction?.({ type: 'SELECT_OFFER', offerId })
                }
                title="Chase Offers"
                columns={1}
              />
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};
