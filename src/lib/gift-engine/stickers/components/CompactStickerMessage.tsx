'use client';

import type { StickerItem, StickerSender } from '../catalog/types';
import { StickerArtwork } from '../renderer/StickerArtwork';
import { formatEventTime } from '../../shared/utilities/sanitize';

export interface CompactStickerMessageProps {
  sticker: StickerItem;
  sender: StickerSender | string;
  timestamp?: string;
  reducedMotion?: boolean;
  lowData?: boolean;
  className?: string;
}

/**
 * Compact sticker renderer tailored for high-velocity live broadcast chat
 * and multiplayer game-room feeds without obstructing gameplay or video.
 */
export function CompactStickerMessage({
  sticker,
  sender,
  timestamp,
  reducedMotion = false,
  lowData = false,
  className = '',
}: CompactStickerMessageProps) {
  const senderName = typeof sender === 'string' ? sender : sender.name;
  const timeLabel = formatEventTime(timestamp);

  return (
    <div
      data-testid="trc-compact-sticker-message"
      data-sticker-id={sticker.id}
      className={`flex items-center gap-2.5 rounded-xl bg-white/[0.04] px-2.5 py-1.5 ${className}`}
    >
      <div className="shrink-0">
        <StickerArtwork
          sticker={sticker}
          sizePx={46}
          reducedMotion={reducedMotion}
          lowData={lowData}
        />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-1.5 text-xs">
          <span className="truncate font-semibold text-[#F8FAFC]">{senderName}</span>
          {timeLabel && (
            <time className="shrink-0 font-mono text-[10px] tabular-nums text-[#64748B]">
              {timeLabel}
            </time>
          )}
        </div>
        <p className="truncate text-[11px] text-[#CBD5E1]">{sticker.name}</p>
      </div>
    </div>
  );
}

