'use client';

import type { StickerItem, StickerSender } from '../catalog/types';
import { StickerArtwork } from '../renderer/StickerArtwork';
import { formatEventTime } from '../../shared/utilities/sanitize';

export interface StickerMessageProps {
  sticker: StickerItem;
  sender: StickerSender | string;
  timestamp?: string;
  reducedMotion?: boolean;
  lowData?: boolean;
  align?: 'left' | 'right';
  className?: string;
}

/**
 * Reusable conversation sticker message component for DMs, group chats,
 * comments, and community threads. Strictly caps sticker display dimensions.
 */
export function StickerMessage({
  sticker,
  sender,
  timestamp,
  reducedMotion = false,
  lowData = false,
  align = 'left',
  className = '',
}: StickerMessageProps) {
  const senderName = typeof sender === 'string' ? sender : sender.name;
  const senderRole = typeof sender === 'string' ? undefined : sender.roleLabel;
  const timeLabel = formatEventTime(timestamp);
  const isRight = align === 'right';

  return (
    <div
      data-testid="trc-sticker-message"
      data-sticker-id={sticker.id}
      className={`flex flex-col ${isRight ? 'items-end' : 'items-start'} ${className}`}
    >
      <div className="mb-1 flex items-center gap-2 text-xs text-[#94A3B8]">
        <span className="font-semibold text-[#E2E8F0]">{senderName}</span>
        {senderRole && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-[#34D399]">{senderRole}</span>
          </>
        )}
        {timeLabel && (
          <>
            <span aria-hidden="true">·</span>
            <time className="font-mono text-[11px] tabular-nums text-[#64748B]">{timeLabel}</time>
          </>
        )}
      </div>

      <div className="max-w-[144px] rounded-2xl border border-white/10 bg-[#10141B]/70 p-1.5 shadow-lg">
        <StickerArtwork
          sticker={sticker}
          sizePx={128}
          reducedMotion={reducedMotion}
          lowData={lowData}
        />
      </div>

      <span className="mt-1 text-[11px] text-[#64748B]">
        {sticker.name}
        {sticker.animated ? ' · Animated' : ''}
      </span>
    </div>
  );
}

