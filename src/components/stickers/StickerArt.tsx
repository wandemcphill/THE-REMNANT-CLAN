"use client";

import { useEffect, useState } from "react";

export interface StickerArtSource {
  phrase: string;
  asset_url: string;
  animated_asset_url?: string | null;
}

export interface StickerArtProps {
  sticker: StickerArtSource;
  className?: string;
  /**
   * `auto`  - play the animated WebP immediately (single stickers: reaction feed, previews).
   * `hover` - static until hovered/focused (grids with many stickers).
   * `never` - always static.
   * Low-data / reduced-motion / Save-Data always resolve to static art.
   */
  animate?: "auto" | "hover" | "never";
  loading?: "lazy" | "eager";
}

function shouldReduceMotionOrData(): boolean {
  try {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return true;
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    return Boolean(nav.connection?.saveData);
  } catch {
    return false;
  }
}

/** Renders a sticker, upgrading to its 3D animated WebP only when it is safe and cheap to do so. */
export function StickerArt({
  sticker,
  className = "",
  animate = "hover",
  loading = "lazy",
}: StickerArtProps) {
  const animated = sticker.animated_asset_url || null;
  const [allowed, setAllowed] = useState(false);
  const [hovering, setHovering] = useState(false);

  useEffect(() => {
    setAllowed(!shouldReduceMotionOrData());
  }, []);

  const useAnimated =
    Boolean(animated) &&
    allowed &&
    (animate === "auto" || (animate === "hover" && hovering));
  const src = useAnimated && animated ? animated : sticker.asset_url;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={sticker.phrase}
      className={className}
      loading={loading}
      decoding="async"
      onMouseEnter={animate === "hover" && animated ? () => setHovering(true) : undefined}
      onMouseLeave={animate === "hover" && animated ? () => setHovering(false) : undefined}
      onFocus={animate === "hover" && animated ? () => setHovering(true) : undefined}
      onBlur={animate === "hover" && animated ? () => setHovering(false) : undefined}
    />
  );
}
