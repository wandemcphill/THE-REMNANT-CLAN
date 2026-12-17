'use client';

import { defaultGiftCatalog, type GiftCatalogRegistry } from '../catalog/giftCatalog';
import type { GiftEvent } from '../events/types';
import { GiftArtworkRenderer } from '../renderers/GiftArtworkRenderer';

export interface GiftToastProps {
  event: GiftEvent;
  catalog?: GiftCatalogRegistry;
  lowData?: boolean;
  reducedMotion?: boolean;
  className?: string;
}

/**
 * Compact auto-dismissing toast notification presentation for lightweight gift alerts.
 */
export function GiftToast({
  event,
  catalog = defaultGiftCatalog,
  lowData = false,
  reducedMotion = false,
  className = '',
}: GiftToastProps) {
  const gift = catalog.getById(event.giftId);
  if (!gift) return null;

  const showCombo = Boolean(event.comboIndex && event.comboIndex > 1);

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="trc-gift-toast"
      className={`pointer-events-none flex items-center gap-3 rounded-xl border border-[#D4AF37]/35 bg-[#0A0E14]/92 px-3.5 py-2.5 shadow-2xl ${
        lowData ? '' : 'backdrop-blur-md'
      } ${className}`}
      style={{
        animation: reducedMotion
          ? 'trc-reduced-fade 1800ms ease-out both'
          : `trc-banner-in 260ms cubic-bezier(0.16, 1, 0.3, 1) both`,
      }}
    >
      <GiftArtworkRenderer
        gift={gift}
        sizePx={44}
        animate={!reducedMotion}
        lowData={lowData}
        reducedMotion={reducedMotion}
      />

      <div className="min-w-0">
        <p className="truncate text-xs font-semibold text-[#F8FAFC]">
          {event.senderName}{' '}
          <span className="font-normal text-[#94A3B8]">gifted</span>{' '}
          <span className="text-[#F5D37B]">{gift.name}</span>
          {event.quantity > 1 ? ` ×${event.quantity}` : ''}
        </p>
        <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
          <span className="truncate">For {event.recipientName}</span>
          {event.priceDisplay && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#F5D37B] tabular-nums">{event.priceDisplay}</span>
            </>
          )}
        </p>
      </div>

      {showCombo && (
        <span
          className="ml-1 shrink-0 rounded-md bg-[#D4AF37]/20 px-2 py-0.5 font-display text-xs font-bold text-[#FDE68A] tabular-nums"
          style={{
            animation: reducedMotion ? undefined : 'trc-combo-pop 340ms ease-out both',
          }}
        >
          x{event.comboIndex}
        </span>
      )}
    </div>
  );
}

