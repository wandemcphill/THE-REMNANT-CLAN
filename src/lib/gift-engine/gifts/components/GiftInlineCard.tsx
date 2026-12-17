'use client';

import { defaultGiftCatalog, type GiftCatalogRegistry } from '../catalog/giftCatalog';
import type { GiftEvent } from '../events/types';
import { GiftArtworkRenderer } from '../renderers/GiftArtworkRenderer';
import { formatEventTime } from '../../shared/utilities/sanitize';

export interface GiftInlineCardProps {
  event: GiftEvent;
  catalog?: GiftCatalogRegistry;
  lowData?: boolean;
  reducedMotion?: boolean;
  className?: string;
}

/**
 * Inline gift presentation for conversations, direct messages, group chats,
 * comments, and social feeds.
 */
export function GiftInlineCard({
  event,
  catalog = defaultGiftCatalog,
  lowData = false,
  reducedMotion = false,
  className = '',
}: GiftInlineCardProps) {
  const gift = catalog.getById(event.giftId);
  if (!gift) return null;

  const formattedTime = formatEventTime(event.createdAt);
  const showCombo = Boolean(event.comboIndex && event.comboIndex > 1);

  return (
    <div
      data-testid="trc-gift-inline-card"
      className={`group relative flex items-center gap-3.5 rounded-xl border border-[#D4AF37]/25 bg-[#10141A]/90 px-3.5 py-2.5 backdrop-blur-sm ${className}`}
    >
      <div className="shrink-0">
        <GiftArtworkRenderer
          gift={gift}
          sizePx={56}
          animate={!reducedMotion}
          lowData={lowData}
          reducedMotion={reducedMotion}
        />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-sm">
          <span className="font-semibold text-[#F8FAFC] truncate max-w-[140px]">
            {event.senderName}
          </span>
          <span className="text-[#94A3B8]">sent</span>
          <span className="font-semibold text-[#F5D37B]">{gift.name}</span>
          {event.quantity > 1 && (
            <span className="font-mono text-xs font-semibold text-[#34D399] tabular-nums">
              ×{event.quantity}
            </span>
          )}
          <span className="text-[#94A3B8]">to</span>
          <span className="font-medium text-[#E2E8F0] truncate max-w-[140px]">
            {event.recipientName}
          </span>
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[#94A3B8]">
          <span>{gift.subtitle}</span>
          {event.priceDisplay && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono font-medium text-[#F5D37B] tabular-nums">
                {event.priceDisplay}
              </span>
            </>
          )}
          {formattedTime && (
            <>
              <span aria-hidden="true">·</span>
              <time className="font-mono tabular-nums text-[#64748B]">{formattedTime}</time>
            </>
          )}
        </div>
      </div>

      {showCombo && (
        <div
          className="shrink-0 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-2.5 py-1 font-display text-sm font-bold tracking-tight text-[#FDE68A] tabular-nums"
          style={{
            animation: reducedMotion ? undefined : 'trc-combo-pop 380ms cubic-bezier(0.16, 1, 0.3, 1) both',
          }}
        >
          x{event.comboIndex}
        </div>
      )}
    </div>
  );
}

