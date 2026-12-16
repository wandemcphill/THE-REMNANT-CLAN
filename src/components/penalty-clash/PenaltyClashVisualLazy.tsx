"use client";

import dynamic from "next/dynamic";

/** The 3D scene is browser-only; it is never part of the server render or the initial route bundle. */
export const PenaltyClashVisualLazy = dynamic(
  () => import("@/games/trc-penalty-clash").then((mod) => mod.PenaltyClashVisual),
  {
    ssr: false,
    loading: () => (
      <div className="grid h-full min-h-[460px] place-items-center bg-[#070709] text-sm text-zinc-300">
        Loading the stadium...
      </div>
    ),
  },
);
