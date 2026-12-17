import React, { useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  RotateCcw,
  Lock,
  Eye,
  Gift,
  Sparkles,
} from 'lucide-react';
import type {
  ChaseOutcomeType,
  ContestantStageData,
  DemoHarnessState,
  SpectatorReactionType,
  SpectatorSafeStageData,
} from '../game/types';
import {
  auditContestantPayloadIsolation,
  auditSpectatorPayloadSafety,
} from '../game/dataContracts';

export interface ChaseDemoHarnessProps {
  state: DemoHarnessState;
  contestantData: ContestantStageData;
  spectatorData: SpectatorSafeStageData;
  onLoadFixture: (presetKey: 'kemi' | 'tobi') => void;
  onSwitchIdentity: (presetKey: 'kemi' | 'tobi') => void;
  onSetPlayerStep: (step: number) => void;
  onSetChaserStep: (step: number) => void;
  onSelectOffer: (offerId: string) => void;
  onLockPlayer: (optionId: string) => void;
  onLockChaser: (optionId: string) => void;
  onStartCountdown: () => void;
  onAuthoriseReveal: () => void;
  onDisplayOutcome: (outcome: ChaseOutcomeType) => void;
  onTriggerReaction: (reaction: SpectatorReactionType) => void;
  onTriggerGift: () => void;
  onReset: () => void;
  onJumpToView: (view: 'contestant' | 'spectator') => void;
}

export const ChaseDemoHarness: React.FC<ChaseDemoHarnessProps> = ({
  state,
  contestantData,
  spectatorData,
  onLoadFixture,
  onSwitchIdentity,
  onSetPlayerStep,
  onSetChaserStep,
  onSelectOffer,
  onLockPlayer,
  onLockChaser,
  onStartCountdown,
  onAuthoriseReveal,
  onDisplayOutcome,
  onTriggerReaction,
  onTriggerGift,
  onReset,
  onJumpToView,
}) => {
  const [selectedPlayerOption, setSelectedPlayerOption] = useState('choice-a');
  const [selectedChaserOption, setSelectedChaserOption] = useState('choice-b');
  const [inspectPayload, setInspectPayload] = useState<'spectator' | 'contestant'>(
    'spectator',
  );

  const playerLocked = state.privatePlayerLockedAt !== null;
  const chaserLocked = state.privateChaserLockedAt !== null;
  const bothLocked = playerLocked && chaserLocked;

  const spectatorAudit = auditSpectatorPayloadSafety(
    spectatorData,
    state.revealAuthorised,
  );
  const contestantAudit = auditContestantPayloadIsolation(contestantData);

  return (
    <div
      data-testid="chase-demo-harness"
      className="flex flex-col gap-5 rounded-2xl border border-[#262B38] bg-[#0B0D12] p-4 sm:p-6"
    >
      {/* Harness header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#222733] pb-4">
        <div>
          <div className="font-mono text-[11px] tracking-widest text-[#F5C542] uppercase">
            Deterministic Demonstration Controller · Zero Math.random()
          </div>
          <h1 className="mt-0.5 font-display text-3xl font-bold tracking-wide text-[#F7F7FA] uppercase">
            Demonstration Controls & Contract Audit
          </h1>
          <p className="mt-1 text-xs text-[#9CA3B8]">
            Drives predetermined fixtures for the separate Contestant and Spectator stage contracts without modifying pure visual components.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onJumpToView('contestant')}
            className="rounded-lg border border-[#F5C542]/60 bg-[#1B1609] px-3 py-2 text-xs font-semibold text-[#F5C542] hover:bg-[#F5C542]/18"
          >
            Open Contestant View
          </button>
          <button
            type="button"
            onClick={() => onJumpToView('spectator')}
            className="rounded-lg border border-[#2CEAA3]/60 bg-[#091D16] px-3 py-2 text-xs font-semibold text-[#2CEAA3] hover:bg-[#2CEAA3]/18"
          >
            Open Spectator View
          </button>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#3A4154] bg-[#14171F] px-3 py-2 text-xs font-semibold text-[#F7F7FA] hover:border-[#F7F7FA]/50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset Demo
          </button>
        </div>
      </div>

      {/* Live summary strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-[#262B38] bg-[#11141C] p-3">
          <div className="font-mono text-[10px] text-[#9CA3B8] uppercase">Phase</div>
          <div className="mt-0.5 font-display text-xl font-bold text-[#F5C542] uppercase">
            {state.phase.replaceAll('_', ' ')}
          </div>
        </div>
        <div className="rounded-lg border border-[#262B38] bg-[#11141C] p-3">
          <div className="font-mono text-[10px] text-[#9CA3B8] uppercase">Positions</div>
          <div className="mt-0.5 font-mono text-sm font-semibold text-[#F7F7FA] tabular-nums">
            P:{state.playerStep} · C:{state.chaserStep}
          </div>
        </div>
        <div className="rounded-lg border border-[#262B38] bg-[#11141C] p-3">
          <div className="font-mono text-[10px] text-[#9CA3B8] uppercase">Lock State</div>
          <div className="mt-0.5 font-mono text-xs font-semibold text-[#F7F7FA]">
            {bothLocked
              ? 'BOTH LOCKED'
              : playerLocked
                ? 'Player Locked'
                : chaserLocked
                  ? 'Chaser Locked'
                  : 'Waiting'}
          </div>
        </div>
        <div className="rounded-lg border border-[#262B38] bg-[#11141C] p-3">
          <div className="font-mono text-[10px] text-[#9CA3B8] uppercase">Reveal Gate</div>
          <div
            className={`mt-0.5 font-mono text-xs font-semibold ${
              state.revealAuthorised ? 'text-[#2CEAA3]' : 'text-[#FF4D2E]'
            }`}
          >
            {state.revealAuthorised ? 'AUTHORISED' : 'CONCEALED'}
          </div>
        </div>
      </div>

      {/* Controls grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 1. Fixture & Identity */}
        <section className="rounded-xl border border-[#262B38] bg-[#11141C] p-4">
          <h2 className="font-display text-lg font-bold tracking-wide text-[#F7F7FA] uppercase">
            01. Fixture & Identities
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-[#9CA3B8]">
            Load preset chase fixtures or switch the hot-seat contestant identity.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onLoadFixture('kemi')}
              className="rounded-lg border border-[#F5C542]/60 bg-[#1B1609] px-3 py-2 text-xs font-semibold text-[#F5C542] hover:bg-[#F5C542]/18"
            >
              Load Demo Chase (Kemi)
            </button>
            <button
              type="button"
              onClick={() => onLoadFixture('tobi')}
              className="rounded-lg border border-[#2B3140] bg-[#171B24] px-3 py-2 text-xs font-semibold text-[#F7F7FA] hover:border-[#F5C542]/60"
            >
              Load Demo Chase (Tobi)
            </button>
            <button
              type="button"
              onClick={() =>
                onSwitchIdentity(
                  state.player.id === 'plr-kemi-01' ? 'tobi' : 'kemi',
                )
              }
              className="rounded-lg border border-[#2B3140] bg-[#171B24] px-3 py-2 text-xs font-semibold text-[#C7CCD9] hover:border-[#2CEAA3]/60"
            >
              Swap Player Identity
            </button>
          </div>

          {/* Offers */}
          <div className="mt-4 border-t border-[#222733] pt-3">
            <div className="mb-2 font-mono text-[10px] text-[#9CA3B8] uppercase">
              Select Demonstration Offer
            </div>
            <div className="flex flex-wrap gap-2">
              {state.offers
                .filter((o) => o.tier !== 'SAFETY')
                .map((offer) => (
                  <button
                    key={offer.id}
                    type="button"
                    onClick={() => onSelectOffer(offer.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      state.selectedOfferId === offer.id
                        ? 'border-[#F5C542] bg-[#F5C542]/18 text-[#F5C542]'
                        : 'border-[#2B3140] bg-[#171B24] text-[#C7CCD9] hover:border-[#F5C542]/50'
                    }`}
                  >
                    {offer.label} (Step {offer.boardStep})
                  </button>
                ))}
            </div>
          </div>
        </section>

        {/* 2. Deterministic Board Movement */}
        <section className="rounded-xl border border-[#262B38] bg-[#11141C] p-4">
          <h2 className="font-display text-lg font-bold tracking-wide text-[#F7F7FA] uppercase">
            02. Step-by-Step Board Movement
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-[#9CA3B8]">
            Set exact supplied player and chaser steps. Visual tower animates one step at a time.
          </p>

          <div className="mt-3 space-y-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between font-mono text-[11px]">
                <span className="text-[#F5C542]">Player Position</span>
                <span className="text-[#F7F7FA] tabular-nums">
                  Current: Step {state.playerStep}
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {[1, 2, 3, 4, 5, 6, 7].map((step) => (
                  <button
                    key={`p-${step}`}
                    type="button"
                    onClick={() => onSetPlayerStep(step)}
                    aria-label={`Set player to step ${step}`}
                    className={`rounded-md border py-2 font-mono text-xs font-semibold tabular-nums transition-colors ${
                      state.playerStep === step
                        ? 'border-[#F5C542] bg-[#F5C542] text-[#070709]'
                        : 'border-[#2B3140] bg-[#171B24] text-[#F7F7FA] hover:border-[#F5C542]/60'
                    }`}
                  >
                    {step}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between font-mono text-[11px]">
                <span className="text-[#FF4D2E]">Chaser Position</span>
                <span className="text-[#F7F7FA] tabular-nums">
                  Current: Step {state.chaserStep}
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {[1, 2, 3, 4, 5, 6, 7].map((step) => (
                  <button
                    key={`c-${step}`}
                    type="button"
                    onClick={() => onSetChaserStep(step)}
                    aria-label={`Set chaser to step ${step}`}
                    className={`rounded-md border py-2 font-mono text-xs font-semibold tabular-nums transition-colors ${
                      state.chaserStep === step
                        ? 'border-[#FF4D2E] bg-[#FF4D2E] text-[#070709]'
                        : 'border-[#2B3140] bg-[#171B24] text-[#F7F7FA] hover:border-[#FF4D2E]/60'
                    }`}
                  >
                    {step}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 3. Hidden Selection Locks & Reveal Authorisation */}
        <section className="rounded-xl border border-[#262B38] bg-[#11141C] p-4">
          <h2 className="font-display text-lg font-bold tracking-wide text-[#F7F7FA] uppercase">
            03. Private Locks & Simultaneous Reveal
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-[#9CA3B8]">
            Lock each side independently, confirm both are sealed, then authorise the public reveal.
          </p>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-[#262B38] bg-[#0B0D12] p-3">
              <label
                htmlFor="harness-player-choice"
                className="mb-1.5 block font-mono text-[10px] text-[#F5C542] uppercase"
              >
                Player Fixture Selection
              </label>
              <select
                id="harness-player-choice"
                value={selectedPlayerOption}
                disabled={playerLocked}
                onChange={(e) => setSelectedPlayerOption(e.target.value)}
                className="mb-2 w-full rounded-md border border-[#2B3140] bg-[#14171F] px-2 py-1.5 text-xs text-[#F7F7FA] disabled:opacity-50"
              >
                {state.selectionOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.code} · {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={playerLocked}
                onClick={() => onLockPlayer(selectedPlayerOption)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[#F5C542] bg-[#F5C542]/18 px-3 py-2 text-xs font-semibold text-[#F5C542] hover:bg-[#F5C542]/28 disabled:opacity-50"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                {playerLocked ? 'Player LOCKED IN' : 'Lock Player Selection'}
              </button>
            </div>

            <div className="rounded-lg border border-[#262B38] bg-[#0B0D12] p-3">
              <label
                htmlFor="harness-chaser-choice"
                className="mb-1.5 block font-mono text-[10px] text-[#FF4D2E] uppercase"
              >
                Chaser Fixture Selection
              </label>
              <select
                id="harness-chaser-choice"
                value={selectedChaserOption}
                disabled={chaserLocked}
                onChange={(e) => setSelectedChaserOption(e.target.value)}
                className="mb-2 w-full rounded-md border border-[#2B3140] bg-[#14171F] px-2 py-1.5 text-xs text-[#F7F7FA] disabled:opacity-50"
              >
                {state.selectionOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.code} · {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={chaserLocked}
                onClick={() => onLockChaser(selectedChaserOption)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[#FF4D2E] bg-[#FF4D2E]/18 px-3 py-2 text-xs font-semibold text-[#FF4D2E] hover:bg-[#FF4D2E]/28 disabled:opacity-50"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                {chaserLocked ? 'Chaser LOCKED IN' : 'Lock Chaser Selection'}
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!bothLocked || state.revealAuthorised}
              onClick={onStartCountdown}
              className="rounded-lg border border-[#F5C542]/60 bg-[#171B24] px-3 py-2 text-xs font-semibold text-[#F5C542] hover:bg-[#F5C542]/15 disabled:opacity-40"
            >
              Start 3s Countdown
            </button>
            <button
              type="button"
              disabled={!bothLocked}
              data-testid="harness-authorise-reveal"
              onClick={onAuthoriseReveal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2CEAA3] bg-[#2CEAA3] px-3.5 py-2 text-xs font-bold text-[#070709] hover:bg-[#49f0b2] disabled:opacity-40"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Authorise Simultaneous Reveal
            </button>
          </div>
        </section>

        {/* 4. Outcome Presets & Spectator Event Triggers */}
        <section className="rounded-xl border border-[#262B38] bg-[#11141C] p-4">
          <h2 className="font-display text-lg font-bold tracking-wide text-[#F7F7FA] uppercase">
            04. Outcome Fixtures & Community Triggers
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-[#9CA3B8]">
            Trigger predetermined official outcomes or simulated spectator events.
          </p>

          <div className="mt-3">
            <div className="mb-1.5 font-mono text-[10px] text-[#9CA3B8] uppercase">
              Display Official Outcome Fixture
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onDisplayOutcome('CAUGHT')}
                className="rounded-lg border border-[#FF4D2E]/70 bg-[#200C08] px-3 py-2 text-xs font-bold text-[#FF4D2E] hover:bg-[#FF4D2E]/20"
              >
                Display CAUGHT
              </button>
              <button
                type="button"
                onClick={() => onDisplayOutcome('MISDIRECTED')}
                className="rounded-lg border border-[#F5C542]/70 bg-[#1B1609] px-3 py-2 text-xs font-bold text-[#F5C542] hover:bg-[#F5C542]/20"
              >
                Display MISDIRECTED
              </button>
              <button
                type="button"
                onClick={() => onDisplayOutcome('SAFE_ESCAPED')}
                className="rounded-lg border border-[#2CEAA3]/70 bg-[#091D16] px-3 py-2 text-xs font-bold text-[#2CEAA3] hover:bg-[#2CEAA3]/20"
              >
                Display SAFE / ESCAPED
              </button>
              <button
                type="button"
                onClick={() => onDisplayOutcome('CONTINUES')}
                className="rounded-lg border border-[#3A4154] bg-[#171B24] px-3 py-2 text-xs font-bold text-[#F7F7FA] hover:border-[#F5C542]/60"
              >
                Display CONTINUES
              </button>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2 border-t border-[#222733] pt-3">
            <button
              type="button"
              onClick={() => onTriggerReaction('suspense')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2B3140] bg-[#171B24] px-3 py-2 text-xs font-semibold text-[#F7F7FA] hover:border-[#F5C542]/60"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#F5C542]" aria-hidden="true" />
              Trigger Spectator Reaction
            </button>
            <button
              type="button"
              onClick={onTriggerGift}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5C542]/50 bg-[#1B1609] px-3 py-2 text-xs font-semibold text-[#F5C542] hover:bg-[#F5C542]/20"
            >
              <Gift className="h-3.5 w-3.5" aria-hidden="true" />
              Trigger Simulated Gift
            </button>
          </div>
        </section>
      </div>

      {/* Live Contract Separation Inspector */}
      <section className="rounded-xl border border-[#262B38] bg-[#0E1016] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#222733] pb-3">
          <div>
            <h2 className="font-display text-lg font-bold tracking-wide text-[#F7F7FA] uppercase">
              05. Live Information-Separation Contract Audit
            </h2>
            <p className="font-mono text-[11px] text-[#9CA3B8]">
              Real-time inspection of the actual serialized objects passed to each stage component.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
            <span
              className={`inline-flex items-center gap-1.5 ${
                spectatorAudit.safe ? 'text-[#2CEAA3]' : 'text-[#FF4D2E]'
              }`}
            >
              {spectatorAudit.safe ? (
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              )}
              Spectator Safe: {spectatorAudit.safe ? 'PASS' : 'VIOLATION'}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 ${
                contestantAudit.safe ? 'text-[#2CEAA3]' : 'text-[#FF4D2E]'
              }`}
            >
              {contestantAudit.safe ? (
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              )}
              Contestant Isolated: {contestantAudit.safe ? 'PASS' : 'VIOLATION'}
            </span>
          </div>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setInspectPayload('spectator')}
            className={`rounded-md border px-3 py-1.5 font-mono text-[11px] font-semibold ${
              inspectPayload === 'spectator'
                ? 'border-[#2CEAA3] bg-[#091D16] text-[#2CEAA3]'
                : 'border-[#2B3140] bg-[#14171F] text-[#9CA3B8]'
            }`}
          >
            spectatorSafeData (JSON)
          </button>
          <button
            type="button"
            onClick={() => setInspectPayload('contestant')}
            className={`rounded-md border px-3 py-1.5 font-mono text-[11px] font-semibold ${
              inspectPayload === 'contestant'
                ? 'border-[#F5C542] bg-[#1B1609] text-[#F5C542]'
                : 'border-[#2B3140] bg-[#14171F] text-[#9CA3B8]'
            }`}
          >
            contestantData (JSON)
          </button>
        </div>

        <pre
          data-testid="contract-json-preview"
          className="mt-3 max-h-[260px] overflow-auto rounded-lg border border-[#222733] bg-[#070709] p-3 font-mono text-[11px] leading-relaxed text-[#C7CCD9]"
        >
          {JSON.stringify(
            inspectPayload === 'spectator' ? spectatorData : contestantData,
            null,
            2,
          )}
        </pre>
      </section>
    </div>
  );
};
