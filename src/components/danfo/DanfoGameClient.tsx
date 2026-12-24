"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { TRCPlayerIdentity } from "@/games/trc-danfo";
import { createTrcProductionBridge } from "@/lib/danfo/productionBridge";
import { useLiveGamePresence } from "@/components/games/LiveGamePresence";

const TRCDanfoGame = dynamic(
  () => import("@/games/trc-danfo").then((mod) => mod.TRCDanfoGame),
  {
    ssr: false,
    loading: () => (
      <div className="grid h-full place-items-center bg-neutral-950 text-sm text-neutral-200">
        Opening Lagos...
      </div>
    ),
  },
);

export function DanfoGameClient({
  playerId,
  username,
  displayName,
  cloudCareerReady = true,
}: {
  playerId: string;
  username: string;
  displayName: string;
  cloudCareerReady?: boolean;
}) {
  useLiveGamePresence("danfo", true);
  const player = useMemo<TRCPlayerIdentity>(
    () => ({
      playerId,
      username,
      displayName,
      avatarInitials: displayName.slice(0, 2).toUpperCase(),
      clanRole: "member",
      isAuthenticatedByTRC: true,
      isDevelopmentIdentity: false,
      permissions: {
        canPlayCareer: true,
        canEnterDanfoDuel: true,
        canSpectate: true,
        canSendGifts: true,
        canManageAds: false,
        canAccessPlatformWallet: true,
      },
    }),
    [playerId, username, displayName],
  );
  const platformBridge = useMemo(() => createTrcProductionBridge(player), [player]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-neutral-950">
      {!cloudCareerReady ? (
        <div
          role="status"
          className="absolute inset-x-0 top-0 z-50 border-b border-amber-500/40 bg-amber-950/95 px-3 py-2 text-center text-xs font-semibold text-amber-100"
        >
          Signed in as {displayName}. Cloud career/rankings need migration{" "}
          <code className="font-mono">20261307_trc_danfo_career.sql</code> — progress still saves on this
          device. Probe: <code className="font-mono">/api/danfo/health</code>
        </div>
      ) : null}
      <TRCDanfoGame platformBridge={platformBridge} player={player} />
    </div>
  );
}
