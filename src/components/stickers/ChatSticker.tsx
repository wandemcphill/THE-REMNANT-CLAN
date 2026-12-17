"use client";

import { useState } from "react";
import { Smile } from "lucide-react";
import { StickerArt } from "@/components/stickers/StickerArt";
import {
  TrcEmojiStickerPicker,
  type CatalogSticker,
} from "@/components/stickers/TrcEmojiStickerPicker";

/** Sticker joined onto a chat/comment row via `sticker:sticker_id(...)`. */
export interface JoinedSticker {
  id: string;
  phrase: string;
  asset_url: string;
  animated_asset_url?: string | null;
}

/**
 * Persistent sticker message body. Used by every non-DM surface (live chat, arena chat, recap
 * and post comments). Falls back to the phrase text when the asset is gone.
 */
export function ChatStickerBubble({ sticker }: { sticker: JoinedSticker }) {
  return (
    <div className="mt-1 inline-flex flex-col items-start gap-0.5" data-trc-sticker={sticker.id}>
      <StickerArt
        sticker={sticker}
        animate="auto"
        className="h-24 w-24 object-contain"
        loading="lazy"
      />
      <span className="sr-only">{sticker.phrase}</span>
    </div>
  );
}

/**
 * Compact sticker + emoji toggle for composers. Sending is the caller's job: `onPickSticker`
 * receives the catalogue row and must post `sticker_id` (the server/DB re-checks ownership).
 */
export function ChatStickerComposer({
  onPickSticker,
  onPickEmoji,
  disabled,
  label = "Open stickers",
}: {
  onPickSticker: (sticker: CatalogSticker) => void;
  onPickEmoji?: (emoji: string) => void;
  disabled?: boolean;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="cursor-pointer rounded-xl border border-white/15 bg-white/5 p-2.5 text-zinc-200 hover:bg-white/10 disabled:opacity-50"
      >
        <Smile className="h-4 w-4" />
      </button>
      {open ? (
        <div className="absolute bottom-full right-0 z-30 mb-2 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-white/10 bg-black/90 p-2 shadow-xl">
          <TrcEmojiStickerPicker
            compact
            onSelectEmoji={(em) => onPickEmoji?.(em)}
            onSelectSticker={(stk) => {
              setOpen(false);
              onPickSticker(stk);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}


