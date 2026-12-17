import React, { useState } from 'react';
import { Gift } from 'lucide-react';
import type {
  GiftRecipientEligibility,
  SimulatedGiftRequest,
  SpectatorMember,
  TrcGiftCatalogueItem,
} from '../game/types';

export interface SpectatorGiftPanelProps {
  catalogue: TrcGiftCatalogueItem[];
  eligibility: GiftRecipientEligibility[];
  spectators: SpectatorMember[];
  giftsDeferred: boolean;
  queuedGiftCount: number;
  onGiftRequest?: (request: SimulatedGiftRequest) => void;
}

const ACCENT_RING: Record<TrcGiftCatalogueItem['accent'], string> = {
  gold: 'border-[#F5C542] bg-[#F5C542]/12 text-[#F5C542]',
  coral: 'border-[#FF4D2E] bg-[#FF4D2E]/12 text-[#FF4D2E]',
  emerald: 'border-[#2CEAA3] bg-[#2CEAA3]/12 text-[#2CEAA3]',
};

export const SpectatorGiftPanel: React.FC<SpectatorGiftPanelProps> = ({
  catalogue,
  eligibility,
  spectators,
  giftsDeferred,
  queuedGiftCount,
  onGiftRequest,
}) => {
  const [selectedGiftId, setSelectedGiftId] = useState(
    catalogue[0]?.giftId ?? '',
  );
  const firstEligible =
    eligibility.find((e) => e.eligible)?.participant.id ?? '';
  const [selectedRecipientId, setSelectedRecipientId] = useState(firstEligible);
  const [quantity, setQuantity] = useState(1);

  const selectedGift = catalogue.find((g) => g.giftId === selectedGiftId);
  const selectedEligibility = eligibility.find(
    (e) => e.participant.id === selectedRecipientId,
  );

  const handleSend = () => {
    if (
      !onGiftRequest ||
      !selectedGift ||
      !selectedEligibility ||
      !selectedEligibility.eligible
    ) {
      return;
    }
    onGiftRequest({
      giftId: selectedGift.giftId,
      recipientId: selectedEligibility.participant.id,
      quantity,
      senderId: spectators[0]?.id ?? 'spec-amara',
    });
  };

  return (
    <section
      aria-label="Simulated Spectator Gifting"
      data-testid="spectator-gift-panel"
      className="flex flex-col gap-3 rounded-xl border border-[#262B38] bg-[#0F1117]/92 p-3.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Gift className="h-4 w-4 text-[#F5C542]" aria-hidden="true" />
          <div>
            <h3 className="font-display text-sm font-bold tracking-wider text-[#F7F7FA] uppercase">
              Gift Catalogue · Engine Adapter
            </h3>
            <p className="font-mono text-[10px] text-[#9CA3B8]">
              Simulated events only · No purchases or wallet charges
            </p>
          </div>
        </div>
        {queuedGiftCount > 0 && (
          <span className="font-mono text-[10px] text-[#F5C542] tabular-nums">
            {queuedGiftCount} queued
          </span>
        )}
      </div>

      {giftsDeferred && (
        <div className="rounded-lg border border-[#F5C542]/40 bg-[#1B1609]/80 px-3 py-2 font-mono text-[11px] text-[#F5C542]">
          Lock / reveal phase active: large gift animations queue automatically so the board stays unobstructed.
        </div>
      )}

      {/* Catalogue */}
      <div className="grid grid-cols-2 gap-2">
        {catalogue.map((gift) => {
          const isSelected = gift.giftId === selectedGiftId;
          return (
            <button
              key={gift.giftId}
              type="button"
              onClick={() => setSelectedGiftId(gift.giftId)}
              aria-pressed={isSelected}
              className={`rounded-lg border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C542] ${
                isSelected
                  ? ACCENT_RING[gift.accent]
                  : 'border-[#2B3140] bg-[#14171F] text-[#F7F7FA] hover:border-[#414A61]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-display text-sm font-bold tracking-wide uppercase">
                  {gift.name}
                </span>
                <span className="font-mono text-[9px] text-[#9CA3B8]">
                  {gift.displayBadge}
                </span>
              </div>
              <div className="mt-0.5 truncate font-mono text-[10px] text-[#9CA3B8]">
                {gift.tierLabel}
              </div>
            </button>
          );
        })}
      </div>

      {/* Recipient eligibility selector */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label
            htmlFor="gift-recipient-select"
            className="mb-1 block font-mono text-[10px] text-[#9CA3B8] uppercase"
          >
            Eligible Recipient (Supplied Data)
          </label>
          <select
            id="gift-recipient-select"
            value={selectedRecipientId}
            onChange={(e) => setSelectedRecipientId(e.target.value)}
            className="w-full rounded-lg border border-[#2B3140] bg-[#0B0D12] px-2.5 py-2 text-xs text-[#F7F7FA] focus:border-[#F5C542] focus:outline-none"
          >
            {eligibility.map((entry) => (
              <option
                key={entry.participant.id}
                value={entry.participant.id}
                disabled={!entry.eligible}
              >
                {entry.participant.displayName} ({entry.participant.role})
                {entry.eligible ? '' : ` — ${entry.reason ?? 'Ineligible'}`}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="gift-quantity-select"
            className="mb-1 block font-mono text-[10px] text-[#9CA3B8] uppercase"
          >
            Quantity
          </label>
          <select
            id="gift-quantity-select"
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
            className="w-full rounded-lg border border-[#2B3140] bg-[#0B0D12] px-2.5 py-2 font-mono text-xs text-[#F7F7FA] tabular-nums focus:border-[#F5C542] focus:outline-none"
          >
            {[1, 2, 3, 5].map((n) => (
              <option key={n} value={n}>
                ×{n}
              </option>
            ))}
          </select>
        </div>
      </div>

      <button
        type="button"
        onClick={handleSend}
        disabled={!selectedEligibility?.eligible || !selectedGift}
        className="w-full rounded-lg border border-[#F5C542] bg-[#F5C542] px-4 py-2.5 text-xs font-bold tracking-wider text-[#070709] uppercase transition-colors hover:bg-[#F7D063] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C542]"
      >
        Trigger Simulated Gift Event
      </button>
    </section>
  );
};
