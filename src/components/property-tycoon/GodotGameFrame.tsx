"use client";

import { useEffect, useMemo } from "react";
import { useGameSession } from "./GameSessionProvider";

export const GODOT_BUILD_PATH = "/games/lagos-property-tycoon/index.html";

/**
 * The Godot Web export in a same-origin iframe. `po` tells the game exactly which origin to talk to; the
 * game cross-checks it against the browser-reported embedder and refuses to run if they disagree.
 * No identity, token or role is placed in the URL.
 */
export function GodotGameFrame({ className = "" }: { className?: string }) {
  const { setFrame, frameKey } = useGameSession();
  const src = useMemo(() => `${GODOT_BUILD_PATH}?po=${encodeURIComponent(window.location.origin)}`, []);

  useEffect(() => () => setFrame(null), [setFrame]);

  return (
    <iframe
      key={frameKey}
      ref={setFrame}
      src={src}
      title="TRC Lagos Property Tycoon"
      className={`block h-full w-full border-0 bg-black ${className}`}
      allow="autoplay; fullscreen; gamepad"
      allowFullScreen
      referrerPolicy="same-origin"
    />
  );
}
