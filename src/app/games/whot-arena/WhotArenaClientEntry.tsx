"use client";

import dynamic from "next/dynamic";
import type { WhotArenaInitial } from "@/games/trc-whot-arena/WhotArenaApp";

/** three.js and the lounge only load in the browser, on this route, never in the shared bundle. */
const WhotArenaApp = dynamic(() => import("@/games/trc-whot-arena/WhotArenaApp"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center text-sm text-[#C8CDD8]" role="status">
      Opening the lounge…
    </div>
  ),
});

export function WhotArenaClientEntry({ initial }: { initial: WhotArenaInitial }) {
  // Own stacking context above the TRC chrome so the 3D lounge and HUD get the whole viewport.
  return (
    <div className="fixed inset-0 z-[60] bg-[#070709]" data-testid="whot-arena-root" data-surface="dark">
      <WhotArenaApp initial={initial} />
    </div>
  );
}
