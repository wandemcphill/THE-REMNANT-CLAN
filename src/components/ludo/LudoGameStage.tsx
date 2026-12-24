"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Expand, Loader2, RefreshCw, Volume2, VolumeX, Wifi, WifiOff, Zap } from "lucide-react";
import { LudoGameProvider, useLudoSession, type LudoPlayMode } from "./LudoGameProvider";
import type { LudoState } from "@/lib/games/ludo/types";
import { GameViewSwitch, useGameViewPreference } from "@/components/games/GameViewPreference";
import { Ludo2DGame } from "./Ludo2DGame";
import { useLiveGamePresence } from "@/components/games/LiveGamePresence";

export const LUDO_BUILD_PATH = "/games/trc-ludo-3d/index.html";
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

/**
 * The Godot Web export in a same-origin iframe. `po` tells the game exactly which origin to talk to; the game
 * cross-checks it against the browser-reported embedder and refuses to run if they disagree.
 * No identity, token or role is placed in the URL.
 */
function LudoGameFrame() {
  const { setFrame, frameKey } = useLudoSession();
  const src = useMemo(() => `${LUDO_BUILD_PATH}?po=${encodeURIComponent(window.location.origin)}`, []);
  useEffect(() => () => setFrame(null), [setFrame]);
  return (
    <iframe
      key={frameKey}
      ref={setFrame}
      src={src}
      title="TRC Ludo 3D"
      className="block h-full w-full border-0 bg-black"
      allow="autoplay; fullscreen"
      allowFullScreen
      referrerPolicy="same-origin"
    />
  );
}

function Stage({ backHref, backLabel }: { backHref: string; backLabel: string }) {
  const { status, gameReady, bootReady, settings, updateSettings, reconnect, frameKey } = useLudoSession();
  const shell = useRef<HTMLDivElement | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [supported, setSupported] = useState<boolean | null>(null);

  useEffect(() => {
    setSupported(webglAvailable());
  }, []);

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
          {status.role ? <span className="rounded-full bg-black/30 px-2 py-0.5 font-semibold uppercase tracking-wide">{status.role}</span> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="trc-btn-quiet inline-flex min-h-9 items-center gap-1.5 px-3" onClick={() => updateSettings({ muted: !settings.muted })} aria-pressed={settings.muted} aria-label={settings.muted ? "Unmute" : "Mute"}>
            {settings.muted ? <VolumeX className="h-4 w-4" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
            <span className="hidden sm:inline">{settings.muted ? "Unmute" : "Mute"}</span>
          </button>
          <button
            type="button"
            className="trc-btn-quiet inline-flex min-h-9 items-center gap-1.5 px-3"
            onClick={() => updateSettings({ lowData: !settings.lowData, qualityTier: !settings.lowData ? "LOW_MOBILE" : "MEDIUM" })}
            aria-pressed={settings.lowData}
            aria-label={settings.lowData ? "Low data: on" : "Low data"}
            title="Lowers graphics quality and polls less often"
          >
            <Zap className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">{settings.lowData ? "Low data: on" : "Low data"}</span>
          </button>
          <button type="button" className="trc-btn-quiet inline-flex min-h-9 items-center gap-1.5 px-3" onClick={fullscreen} aria-label="Fullscreen">
            <Expand className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Fullscreen</span>
          </button>
          <button type="button" className="trc-btn-quiet inline-flex min-h-9 items-center gap-1.5 px-3" onClick={reconnect} aria-label="Reconnect">
            <RefreshCw className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Reconnect</span>
          </button>
        </div>
      </div>

      <div ref={shell} className="relative h-[calc(100dvh-21rem)] min-h-[360px] sm:h-[calc(100dvh-14rem)] sm:min-h-[420px] w-full overflow-hidden rounded-2xl border border-white/10 bg-black">
        {supported === true && bootReady ? <LudoGameFrame /> : null}
        {supported === false ? (
          <Overlay>
            <p className="text-base font-bold">This browser cannot run the 3D game.</p>
            <p className="max-w-md text-[var(--trc-ink-muted)]">Ludo 3D needs WebGL 2. Try an up-to-date Chrome, Edge, Firefox or Safari, and make sure hardware acceleration is on.</p>
          </Overlay>
        ) : null}
        {supported === true && !gameReady && !showError ? (
          <Overlay>
            {timedOut ? (
              <>
                <p className="text-base font-bold">The game is taking too long to start.</p>
                <p className="max-w-md text-[var(--trc-ink-muted)]">The first load downloads about 36 MB. On a slow connection, turn on Low data and try again.</p>
                <button type="button" className="trc-gold-btn inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-bold" onClick={reconnect}>
                  <RefreshCw className="h-4 w-4" aria-hidden /> Try again
                </button>
              </>
            ) : (
              <>
                <Loader2 className="h-6 w-6 animate-spin text-amber-300" aria-hidden />
                <p>Loading TRC Ludo 3D...</p>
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
              <Link href={backHref} className="trc-btn-quiet inline-flex min-h-10 items-center px-4 text-xs">
                {backLabel}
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
            <span>{status.message}</span>
            <Link href={backHref} className="trc-gold-btn inline-flex min-h-9 items-center rounded-xl px-3 font-bold">
              {backLabel}
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function PresentationStage(props: { mode: LudoPlayMode; viewerName: string; viewerPhotoUrl: string; backHref: string; backLabel: string }) {
  useLiveGamePresence("ludo", true);
  const { mode: viewMode, choose, ready } = useGameViewPreference("ludo", "3d");
  const [practiceState, setPracticeState] = useState<LudoState | undefined>(undefined);
  const activeMode = props.mode;
  if (!ready) {
    return <div className="flex min-h-[420px] items-center justify-center rounded-2xl border border-white/10 bg-slate-950 text-sm text-slate-300"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Preparing your preferred Ludo display...</div>;
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[var(--trc-ink-muted)]">
          {props.mode.kind === "online"
            ? "Switching views keeps the same server-authoritative match."
            : "Switch 2D or 3D at any point. Your local practice position and turn are carried across."}
        </p>
        <GameViewSwitch value={viewMode} onChange={choose} />
      </div>
      {viewMode === "2d"
        ? <Ludo2DGame mode={props.mode} viewerName={props.viewerName} viewerPhotoUrl={props.viewerPhotoUrl} backHref={props.backHref} backLabel={props.backLabel} initialPracticeState={practiceState} onPracticeStateChange={setPracticeState} />
        : <LudoGameProvider mode={activeMode} viewerName={props.viewerName} viewerPhotoUrl={props.viewerPhotoUrl} initialPracticeState={practiceState} onPracticeStateChange={props.mode.kind === "offline" ? setPracticeState : undefined}><Stage backHref={props.backHref} backLabel={props.backLabel} /></LudoGameProvider>}
    </div>
  );
}

/** The same match can be rendered by the existing Godot 3D client or the new React 2D client. */
export default function LudoGameStage({ mode, viewerName, viewerPhotoUrl = "", backHref = "/ludo", backLabel = "Back to Ludo" }: { mode: LudoPlayMode; viewerName: string; viewerPhotoUrl?: string; backHref?: string; backLabel?: string }) {
  return <PresentationStage mode={mode} viewerName={viewerName} viewerPhotoUrl={viewerPhotoUrl} backHref={backHref} backLabel={backLabel} />;
}
