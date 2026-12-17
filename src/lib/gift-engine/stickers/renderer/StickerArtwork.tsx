'use client';

import { useEffect, useState } from 'react';
import type { StickerItem } from '../catalog/types';

export interface StickerArtworkProps {
  sticker: StickerItem;
  sizePx?: number;
  reducedMotion?: boolean;
  lowData?: boolean;
  className?: string;
}

const ANIM_CLASS_MAP: Record<string, string> = {
  pulse: 'trc-stk-anim-pulse',
  bounce: 'trc-stk-anim-bounce',
  float: 'trc-stk-anim-float',
  vibe: 'trc-stk-anim-vibe',
  shimmer: 'trc-stk-anim-shimmer',
  tilt: 'trc-stk-anim-tilt',
};

/**
 * Reusable sticker & multilingual meme artwork renderer.
 * Supports transparent PNGs, WebP memes, and native animated GIFs plus restrained CSS loops.
 */
export function StickerArtwork({
  sticker,
  sizePx = 112,
  reducedMotion = false,
  lowData = false,
  className = '',
}: StickerArtworkProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [sticker.assetPath]);

  const cssAnimClass =
    sticker.animated && !reducedMotion && !lowData && sticker.animationPreset !== 'gif'
      ? ANIM_CLASS_MAP[sticker.animationPreset] ?? ''
      : '';

  const isMemeCard = sticker.assetPath.endsWith('.webp') || sticker.assetPath.endsWith('.gif');

  if (failed) {
    return (
      <div
        className={`inline-flex flex-col items-center justify-center rounded-xl border border-white/10 bg-[#12161E] px-2 text-center ${className}`}
        style={{ width: sizePx, height: sizePx }}
      >
        <span className="font-display text-xs font-bold text-[#F5D37B]">{sticker.name}</span>
      </div>
    );
  }

  return (
    <div
      className={`relative inline-flex items-center justify-center overflow-hidden select-none ${
        isMemeCard ? 'rounded-xl bg-[#0A0E14]' : 'bg-transparent'
      } ${className}`}
      style={{ width: sizePx, height: sizePx }}
    >
      <img
        src={sticker.assetPath}
        alt={sticker.name}
        width={sizePx}
        height={sizePx}
        loading="eager"
        decoding="async"
        draggable={false}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`h-full w-full object-contain ${
          isMemeCard ? 'rounded-xl' : 'bg-transparent'
        } ${cssAnimClass}`}
      />
    </div>
  );
}

