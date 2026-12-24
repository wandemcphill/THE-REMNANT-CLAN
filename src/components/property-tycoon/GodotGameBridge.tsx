"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Expand, Loader2, RefreshCw, Volume2, VolumeX, Wifi, WifiOff, Zap } from "lucide-react";
import { GiftPickerModal } from "@/components/gifts/GiftPickerModal";
import { GiftStageOverlayHost } from "@/components/gifts/GiftStageOverlayHost";
import { ReactionBar } from "@/components/stickers/ReactionBar";
import { GameSessionProvider, useGameSession } from "./GameSessionProvider";
import { GodotGameFrame } from "./GodotGameFrame";
import { useLiveGamePresence } from "@/components/games/LiveGamePresence";

const READY_TIMEOUT_MS = 45_000;

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2"));
  } catch {
    return false;
  }
}

function Overlay({ children }: { children: React.ReactNode }) {
  return <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/85 p-6 text-center text-sm text-white">{children}</div>;
}

type GiftRecipient = { userId: string; name: string };

function Stage({ matchId, viewerUserId, giftRecipients }: { matchId: string; viewerUserId?: string; giftRecipients: GiftRecipient[] }) {
  const { status, gameReady, settings, updateSettings, reconnect, frameKey, sendGiftCue, giftPickerOpen, openGiftPicker, closeGiftPicker } = useGameSession();
  useLiveGamePresence(
    "property-tycoon",
    Boolean(viewerUserId) && gameReady && status.phase !== "error" && status.phase !== "ended",
  );
  const shell = useRef<HTMLDivElement | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [supported] = useState(() => webglAvailable());

  useEffect(() => {
    if (gameReady) return;
    const t = window.setTimeout(() => setTimedOut(true), READY_TIMEOUT_MS);
    return () => {
      window.clearTimeout(t);
      setTimedOut(false);
    };
  }, [gameReady, frameKey]);

  const fullscreen = () => {
    const el = shell.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  };

  const showError = status.phase === "error";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-[var(--trc-ink-muted)]" aria-live="polite">
          {status.phase === "reconnecting" ? <WifiOff className="h-4 w-4 text-amber-400" aria-hidden /> : <Wifi className="h-4 w-4 text-emerald-400" aria-hidden />}
          <span>{status.message}</span>
          {status.presence ? (
            <span className="rounded-full bg-black/30 px-2 py-0.5">
              {status.presence.players} playing · {status.presence.spectators} watching
            </span>
          ) : null}
          {status.role ? <span className="rounded-full bg-black/30 px-2 py-0.5 font-semibold uppercase tracking-wide">{status.role}</span> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="trc-btn-quiet inline-flex min-h-9 items-center gap-1.5 px-3" onClick={() => updateSettings({ muted: !settings.muted })} aria-pressed={settings.muted}>
            {settings.muted ? <VolumeX className="h-4 w-4" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
            {settings.muted ? "Unmute" : "Mute"}
          </button>
          <button
            type="button"
            className="trc-btn-quiet inline-flex min-h-9 items-center gap-1.5 px-3"
            onClick={() => updateSettings({ lowData: !settings.lowData, qualityTier: !settings.lowData ? "LOW_MOBILE" : "MEDIUM" })}
            aria-pressed={settings.lowData}
            title="Lowers graphics quality and polls less often"
          >
            <Zap className="h-4 w-4" aria-hidden />
            {settings.lowData ? "Low data: on" : "Low data"}
          </button>
          <button type="button" className="trc-btn-quiet inline-flex min-h-9 items-center gap-1.5 px-3" onClick={fullscreen}>
            <Expand className="h-4 w-4" aria-hidden /> Fullscreen
          </button>
          <button type="button" className="trc-btn-quiet inline-flex min-h-9 items-center gap-1.5 px-3" onClick={reconnect}>
            <RefreshCw className="h-4 w-4" aria-hidden /> Reconnect
          </button>
        </div>
      </div>

      <div ref={shell} className="relative h-[calc(100dvh-15rem)] min-h-[420px] w-full overflow-hidden rounded-2xl border border-white/10 bg-black">
        {supported ? <GodotGameFrame /> : null}
        {/* Presentation-only gift layer. The same verified gift also cues the game through the bridge. */}
        <GiftStageOverlayHost
          matchId={matchId}
          giftContextType="property_tycoon"
          contextType="game"
          mode="compact"
          lowData={settings.lowData}
          muted={settings.muted}
          onGift={sendGiftCue}
        />
        {!supported ? (
          <Overlay>
            <p className="text-base font-bold">This browser cannot run the 3D game.</p>
            <p className="max-w-md text-[var(--trc-ink-muted)]">Property Tycoon needs WebGL 2. Try an up-to-date Chrome, Edge, Firefox or Safari, and make sure hardware acceleration is on.</p>
          </Overlay>
        ) : null}
        {supported && !gameReady && !showError ? (
          <Overlay>
            {timedOut ? (
              <>
                <p className="text-base font-bold">The game is taking too long to start.</p>
                <p className="max-w-md text-[var(--trc-ink-muted)]">The first load downloads about 35 MB. On a slow connection, turn on Low data and try again.</p>
                <button type="button" className="trc-gold-btn inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-bold" onClick={reconnect}>
                  <RefreshCw className="h-4 w-4" aria-hidden /> Try again
                </button>
              </>
            ) : (
              <>
                <Loader2 className="h-6 w-6 animate-spin text-amber-300" aria-hidden />
                <p>Loading Lagos Property Tycoon...</p>
              </>
            )}
          </Overlay>
        ) : null}
        {showError ? (
          <Overlay>
            <p className="text-base font-bold">We could not open this match.</p>
            <p className="max-w-md text-[var(--trc-ink-muted)]">{status.message}</p>
            <div className="flex gap-2">
              <button type="button" className="trc-gold-btn inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-bold" onClick={reconnect}>
                Retry
              </button>
              <Link href="/property-tycoon" className="trc-btn-quiet inline-flex min-h-10 items-center px-4 text-xs">
                Back to lobby
              </Link>
            </div>
          </Overlay>
        ) : null}
        {status.phase === "reconnecting" ? (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 bg-amber-500/90 px-3 py-1.5 text-center text-xs font-bold text-black" role="status">
            Connection lost. Reconnecting... your seat is held.
          </div>
        ) : null}
        {status.phase === "ended" ? (
          <div className="absolute inset-x-0 bottom-0 z-10 flex items-center justify-center gap-3 bg-black/80 px-3 py-2 text-xs text-white">
            <span>The match is over.</span>
            <Link href="/property-tycoon" className="trc-gold-btn inline-flex min-h-9 items-center rounded-xl px-3 font-bold">
              Back to lobby
            </Link>
          </div>
        ) : null}
      </div>

      {/* Cosmetic reactions/gifts use the existing arena reaction + gift flow; they never reach the engine. */}
      <ReactionBar matchId={matchId} viewerUserId={viewerUserId} onOpenGiftModal={giftRecipients.length > 0 ? openGiftPicker : undefined} />
      {giftPickerOpen && giftRecipients.length > 0 ? (
        <GiftPickerModal
          open
          onClose={closeGiftPicker}
          recipientUserId={giftRecipients[0].userId}
          recipientName={giftRecipients[0].name}
          recipients={giftRecipients}
          contextType="property_tycoon"
          contextId={matchId}
        />
      ) : null}
    </div>
  );
}

/** Wires the trusted bridge host + polling session to the Godot iframe for one match. */
export default function GodotGameBridge({ matchId, realValueEnabled, viewerUserId, giftRecipients = [] }: { matchId: string; realValueEnabled: boolean; viewerUserId?: string; giftRecipients?: GiftRecipient[] }) {
  return (
    <GameSessionProvider matchId={matchId} realValueEnabled={realValueEnabled}>
      <Stage matchId={matchId} viewerUserId={viewerUserId} giftRecipients={giftRecipients} />
    </GameSessionProvider>
  );
}
