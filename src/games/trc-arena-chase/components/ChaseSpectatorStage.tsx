import React from 'react';
import { Radio } from 'lucide-react';
import type {
  SimulatedGiftRequest,
  SpectatorReactionType,
  SpectatorSafeStageData,
} from '../game/types';
import { ARENA_BACKDROP_SRC } from './assetMap';
import { ParticipantPortrait } from './ParticipantPortrait';
import { ChaseBoardTower } from './ChaseBoardTower';
import { ChaseOfferPanel } from './ChaseOfferPanel';
import { SelectionLock } from './SelectionLock';
import { SimultaneousReveal } from './SimultaneousReveal';
import { ChaseOutcomePresentation } from './ChaseOutcomePresentation';
import { LiveSpectatorPanel } from './LiveSpectatorPanel';
import { SpectatorCommentFeed } from './SpectatorCommentFeed';
import { SpectatorReactionBar } from './SpectatorReactionBar';
import { SpectatorGiftPanel } from './SpectatorGiftPanel';
import { BroadcastGiftPresentation } from './BroadcastGiftPresentation';

export interface ChaseSpectatorStageProps {
  data: SpectatorSafeStageData;
  lowData?: boolean;
  muted?: boolean;
  reducedMotion?: boolean;
  onReaction?: (reaction: SpectatorReactionType) => void;
  onGiftRequest?: (request: SimulatedGiftRequest) => void;
  onPostComment?: (authorName: string, message: string) => void;
  onAdvanceGiftQueue?: () => void;
}

/**
 * Independent Public Broadcast Experience for the live audience.
 * Strictly receives SpectatorSafeStageData — before authorised reveal, private
 * player/chaser selection values do NOT exist in `data`.
 */
export const ChaseSpectatorStage: React.FC<ChaseSpectatorStageProps> = ({
  data,
  lowData = false,
  muted = false,
  reducedMotion = false,
  onReaction,
  onGiftRequest,
  onPostComment,
  onAdvanceGiftQueue,
}) => {
  const selectedOffer = data.publicOffers.find(
    (o) => o.id === data.publicSelectedOfferId,
  );
  const isRevealed = Boolean(data.officialReveal);

  return (
    <div
      data-testid="chase-spectator-stage"
      data-contract={data.contractType}
      className="relative min-h-[calc(100vh-110px)] overflow-hidden rounded-2xl border border-[#262B38] bg-[#070709]"
    >
      {/* Broadcast arena backdrop */}
      {!lowData && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <img
            src={ARENA_BACKDROP_SRC}
            alt=""
            className="h-full w-full object-cover opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#070709]/80 via-[#070709]/62 to-[#070709]/95" />
          <div
            className={`absolute -top-24 left-1/4 h-80 w-96 rounded-full bg-[#F5C542]/12 blur-3xl ${
              reducedMotion ? '' : 'animate-stage-beam'
            }`}
          />
          <div
            className={`absolute -top-24 right-1/4 h-80 w-96 rounded-full bg-[#FF4D2E]/14 blur-3xl ${
              reducedMotion ? '' : 'animate-stage-beam'
            }`}
          />
        </div>
      )}

      <div className="relative z-10 flex flex-col gap-5 p-4 sm:p-6">
        {/* Broadcast framing header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#222733] pb-4">
          <div className="flex items-center gap-3.5">
            <ParticipantPortrait
              avatarUrl={data.host.avatarUrl}
              avatarKey={data.host.avatarKey}
              name={data.host.displayName}
              monogram={data.host.monogram}
              tone="neutral"
              sizeClass="h-12 w-12"
            />
            <div>
              <div className="flex items-center gap-2 font-mono text-[11px] tracking-widest text-[#2CEAA3] uppercase">
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Public Broadcast Feed · Spectator-Safe Contract</span>
              </div>
              <h1 className="font-display text-3xl font-bold tracking-wide text-[#F7F7FA] uppercase sm:text-4xl">
                {data.roundTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-6 font-mono text-xs tabular-nums">
            <div className="text-right">
              <div className="text-[10px] text-[#9CA3B8] uppercase">
                Audience
              </div>
              <div className="text-base font-semibold text-[#F7F7FA]">
                {data.spectatorCount.toLocaleString()} live
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] text-[#9CA3B8] uppercase">
                Stage Status
              </div>
              <div className="font-display text-xl font-bold text-[#F5C542] uppercase">
                {data.roundStatusLabel}
              </div>
            </div>
          </div>
        </div>

        {/* Non-obstructive gift rail above/beside main board (never overlays board steps) */}
        <BroadcastGiftPresentation
          activeGift={data.activeGift}
          queuedCount={data.queuedGiftCount}
          deferredForTension={data.giftsDeferredForTension}
          lowData={lowData}
          muted={muted}
          onDismiss={onAdvanceGiftQueue}
        />

        {/* Official outcome banner (only after authorised reveal) */}
        {isRevealed && data.officialReveal?.outcome && (
          <ChaseOutcomePresentation outcome={data.officialReveal.outcome} />
        )}

        {/* Broadcast main grid */}
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
          {/* Left: Public Matchup, Locks, Offers & Reveal Ceremony */}
          <div className="flex flex-col gap-4 xl:col-span-3">
            {/* Public matchup strip */}
            <section
              aria-label="Public Matchup"
              className="rounded-xl border border-[#262B38] bg-[#0F1117]/92 p-4"
            >
              <div className="mb-3 font-mono text-[10px] tracking-wider text-[#9CA3B8] uppercase">
                Head-to-Head · Public View
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <ParticipantPortrait
                    avatarUrl={data.player.avatarUrl}
                    avatarKey={data.player.avatarKey}
                    name={data.player.displayName}
                    monogram={data.player.monogram}
                    tone="gold"
                    sizeClass="h-11 w-11"
                  />
                  <div className="min-w-0">
                    <div className="truncate font-display text-base font-bold text-[#F5C542] uppercase">
                      {data.player.shortName}
                    </div>
                    <div className="font-mono text-[10px] text-[#9CA3B8] tabular-nums">
                      Step {data.playerStep}
                    </div>
                  </div>
                </div>

                <span className="font-display text-sm font-bold text-[#6E758A] uppercase">
                  VS
                </span>

                <div className="flex flex-row-reverse items-center gap-2.5 min-w-0 text-right">
                  <ParticipantPortrait
                    avatarUrl={data.chaser.avatarUrl}
                    avatarKey={data.chaser.avatarKey}
                    name={data.chaser.displayName}
                    monogram={data.chaser.monogram}
                    tone="coral"
                    sizeClass="h-11 w-11"
                  />
                  <div className="min-w-0">
                    <div className="truncate font-display text-base font-bold text-[#FF4D2E] uppercase">
                      {data.chaser.shortName}
                    </div>
                    <div className="font-mono text-[10px] text-[#9CA3B8] tabular-nums">
                      Step {data.chaserStep}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Public locked-in indicators (NEVER display hidden values before reveal) */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-1">
              <SelectionLock
                participantLabel={`${data.player.shortName} · Player`}
                roleTone="gold"
                lockStatus={data.playerLockStatus}
                statusMessage={data.playerLockMessage}
                revealedSelection={data.officialReveal?.playerSelection}
                concealValue={!data.officialReveal}
              />
              <SelectionLock
                participantLabel={`${data.chaser.shortName} · Chaser`}
                roleTone="coral"
                lockStatus={data.chaserLockStatus}
                statusMessage={data.chaserLockMessage}
                revealedSelection={data.officialReveal?.chaserSelection}
                concealValue={!data.officialReveal}
              />
            </div>

            {/* Public offers — hidden when host supplies none (TRC Arena). */}
            {data.publicOffers.length > 0 ? (
              <ChaseOfferPanel
                offers={data.publicOffers}
                selectedOfferId={data.publicSelectedOfferId}
                interactive={false}
                title="Public Offers"
                columns={1}
              />
            ) : null}
          </div>

          {/* Center: Commanding Seven-Step Broadcast Tower + Simultaneous Reveal + Reactions */}
          <div className="flex flex-col gap-4 xl:col-span-5">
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
              outcomeType={data.officialReveal?.outcome?.type ?? null}
              muted={muted}
              reducedMotion={reducedMotion}
            />

            <SimultaneousReveal
              phase={data.phase}
              player={data.player}
              chaser={data.chaser}
              playerLockStatus={data.playerLockStatus}
              chaserLockStatus={data.chaserLockStatus}
              countdownSeconds={data.revealCountdownSeconds}
              playerSelection={data.officialReveal?.playerSelection}
              chaserSelection={data.officialReveal?.chaserSelection}
              outcome={data.officialReveal?.outcome}
              isPublicSpectatorView={true}
            />

            <SpectatorReactionBar
              reactionTotals={data.reactionTotals}
              onReaction={onReaction}
            />
          </div>

          {/* Right: Live Audience Community, Comment Feed & Gift Catalogue */}
          <div className="flex flex-col gap-4 xl:col-span-4">
            <LiveSpectatorPanel
              spectatorCount={data.spectatorCount}
              spectators={data.spectators}
              activityStream={data.activityStream}
            />

            <SpectatorCommentFeed
              comments={data.comments}
              onPostComment={onPostComment}
            />

            <SpectatorGiftPanel
              catalogue={data.giftCatalogue}
              eligibility={data.giftEligibility}
              spectators={data.spectators}
              giftsDeferred={data.giftsDeferredForTension}
              queuedGiftCount={data.queuedGiftCount}
              onGiftRequest={onGiftRequest}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
