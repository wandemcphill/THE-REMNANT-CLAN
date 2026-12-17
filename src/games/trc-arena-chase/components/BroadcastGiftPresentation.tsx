import React, { useEffect, useRef } from 'react';
import { Gift, X } from 'lucide-react';
import type { QueuedGiftDisplay } from '../game/types';
import {
  adaptGiftEventForDisplay,
  getExternalGiftRenderer,
} from '../game/giftAdapter';

export interface BroadcastGiftPresentationProps {
  activeGift: QueuedGiftDisplay | null;
  queuedCount: number;
  deferredForTension: boolean;
  lowData?: boolean;
  muted?: boolean;
  onDismiss?: () => void;
}

const TONE_CLASS = {
  gold: 'border-[#F5C542] bg-[#17130A]/95 text-[#F5C542]',
  coral: 'border-[#FF4D2E] bg-[#1D0B08]/95 text-[#FF4D2E]',
  emerald: 'border-[#2CEAA3] bg-[#091C15]/95 text-[#2CEAA3]',
};

/**
 * Non-obstructive broadcast gift rail rendered in the spectator view corner.
 * Never covers the seven-step chase board, player/chaser tokens, or active offers.
 */
export const BroadcastGiftPresentation: React.FC<BroadcastGiftPresentationProps> = ({
  activeGift,
  queuedCount,
  deferredForTension,
  lowData = false,
  muted = false,
  onDismiss,
}) => {
  const adapterSlotRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const renderer = getExternalGiftRenderer();
    if (!activeGift || !renderer || deferredForTension) return;
    renderer.playGiftEvent(activeGift.event, adapterSlotRef.current, {
      lowData,
      muted,
    });
    return () => {
      renderer.stop();
    };
  }, [activeGift, deferredForTension, lowData, muted]);

  if (!activeGift && queuedCount === 0) return null;

  if (deferredForTension || !activeGift) {
    return (
      <div
        data-testid="broadcast-gift-queue-notice"
        className="flex items-center justify-between gap-3 rounded-lg border border-[#2B3140] bg-[#0E1016]/95 px-3.5 py-2 font-mono text-[11px] text-[#9CA3B8]"
      >
        <span className="flex items-center gap-2">
          <Gift className="h-3.5 w-3.5 text-[#F5C542]" aria-hidden="true" />
          <span>
            {queuedCount} simulated gift{queuedCount === 1 ? '' : 's'} queued during lock / reveal phase
          </span>
        </span>
        <span className="text-[#F5C542] uppercase">Held</span>
      </div>
    );
  }

  const view = adaptGiftEventForDisplay(
    activeGift.event,
    activeGift.catalogueItem,
  );

  return (
    <div
      data-testid="broadcast-gift-presentation"
      className={`animate-gift-slide flex items-center justify-between gap-3 rounded-xl border px-4 py-3 shadow-[0_12px_36px_rgba(0,0,0,0.5)] ${TONE_CLASS[view.accent]}`}
    >
      <div className="flex items-center gap-3">
        <div
          ref={adapterSlotRef}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-current/40 bg-black/40"
        >
          <Gift className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-display text-base font-bold tracking-wide text-[#F7F7FA] uppercase">
              {view.giftName} ×{view.quantity}
            </span>
            {view.comboLabel && (
              <span className="font-mono text-[10px] font-semibold uppercase">
                {view.comboLabel}
              </span>
            )}
            <span className="font-mono text-[10px] text-[#9CA3B8]">
              {view.priceBadge}
            </span>
          </div>
          <div className="text-xs text-[#C7CCD9]">
            <span className="font-semibold text-[#F7F7FA]">{view.senderName}</span>
            {' '}to{' '}
            <span className="font-semibold text-[#F7F7FA]">{view.recipientName}</span>
            {' '}· Simulated · Does not affect game result
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {queuedCount > 0 && (
          <span className="font-mono text-[10px] text-[#9CA3B8] tabular-nums">
            +{queuedCount} queued
          </span>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Advance gift queue"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-black/30 text-[#F7F7FA]/80 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C542]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
};
