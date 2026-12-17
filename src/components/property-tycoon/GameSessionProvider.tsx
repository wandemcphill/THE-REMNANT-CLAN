"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { TycoonApi } from "@/lib/property-tycoon/client/api";
import { TycoonBridgeHost } from "@/lib/property-tycoon/client/bridge-host";
import { TycoonGameSession, type SessionStatus } from "@/lib/property-tycoon/client/game-session";
import { loadSettings, saveSettings, QUALITY_TIERS, type TycoonClientSettings } from "@/lib/property-tycoon/client/settings";
import { buildGodotGiftCue } from "@/lib/gift-engine/godot/gift-cue";
import type { RoomGiftPayload } from "@/lib/gift-engine/events/room-gift";

interface GameSessionContextValue {
  status: SessionStatus;
  /** True once the Godot iframe completed the HOST_INIT handshake. */
  gameReady: boolean;
  settings: TycoonClientSettings;
  updateSettings: (patch: Partial<TycoonClientSettings>) => void;
  /** Attach the iframe element. Must be called by the frame component. */
  setFrame: (el: HTMLIFrameElement | null) => void;
  /** Changes on reconnect so the iframe is remounted (a new bridge nonce needs a fresh game instance). */
  frameKey: number;
  reconnect: () => void;
  /** Cosmetic cue for a verified gift already accepted by the web stage. Never reaches the engine. */
  sendGiftCue: (payload: RoomGiftPayload) => void;
  /** True while the web gift picker (requested by the game or the shell) is open. */
  giftPickerOpen: boolean;
  openGiftPicker: () => void;
  closeGiftPicker: () => void;
}

const Ctx = createContext<GameSessionContextValue | null>(null);

export function useGameSession(): GameSessionContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useGameSession must be used inside <GameSessionProvider>");
  return v;
}

const INITIAL_STATUS: SessionStatus = { phase: "connecting", role: null, message: "Connecting to the match...", presence: null, completed: false };

/**
 * Owns the trusted half of the bridge: it creates the bridge host (origin/source/nonce checks), the
 * game session (polling + intent relay) and the realtime gift-cue subscription for one match.
 * The Godot iframe only ever talks to this provider through postMessage.
 */
export function GameSessionProvider({ matchId, realValueEnabled, children }: { matchId: string; realValueEnabled: boolean; children: ReactNode }) {
  const router = useRouter();
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const hostRef = useRef<TycoonBridgeHost | null>(null);
  const sessionRef = useRef<TycoonGameSession | null>(null);
  const [status, setStatus] = useState<SessionStatus>(INITIAL_STATUS);
  const [gameReady, setGameReady] = useState(false);
  const [settings, setSettings] = useState<TycoonClientSettings>(() => loadSettings());
  const settingsRef = useRef(settings);
  const [epoch, setEpoch] = useState(0);
  const [giftPickerOpen, setGiftPickerOpen] = useState(false);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const setFrame = useCallback((el: HTMLIFrameElement | null) => {
    frameRef.current = el;
  }, []);

  useEffect(() => {
    setStatus(INITIAL_STATUS);
    setGameReady(false);
    const origin = window.location.origin;
    const api = new TycoonApi();
    let hostSend: (type: Parameters<TycoonBridgeHost["send"]>[0], data: unknown) => boolean = () => false;

    const session = new TycoonGameSession({
      matchId,
      api,
      realValueEnabled,
      navigate: (href) => router.push(href),
      onStatus: setStatus,
      send: (type, data) => hostSend(type, data),
      lowData: () => settingsRef.current.lowData,
      isHidden: () => document.visibilityState === "hidden",
    });
    const host = new TycoonBridgeHost({
      frameWindow: () => frameRef.current?.contentWindow ?? null,
      hostOrigin: origin,
      initialSettings: { ...settingsRef.current },
      handlers: {
        onHandshake: () => {
          setGameReady(true);
          session.onGameReady();
        },
        onGameAction: (a) => void session.handleGameAction(a),
        onUiRequest: (kind, payload) => {
          if (kind === "SETTINGS_CHANGED") {
            const tier = payload.qualityTier;
            if (typeof tier === "string" && (QUALITY_TIERS as readonly string[]).includes(tier)) {
              setSettings((s) => {
                const next = { ...s, qualityTier: tier as TycoonClientSettings["qualityTier"] };
                saveSettings(next);
                return next;
              });
            }
            return;
          }
          if (kind === "OPEN_GIFT_PICKER") {
            setGiftPickerOpen(true);
            return;
          }
          void session.handleUiRequest(kind, payload);
        },
      },
    });
    hostSend = (type, data) => host.send(type, data);
    hostRef.current = host;
    sessionRef.current = session;

    const onMessage = (e: MessageEvent) => {
      host.handleMessage({ origin: e.origin, source: e.source, data: e.data });
    };
    window.addEventListener("message", onMessage);
    void session.start();

    return () => {
      window.removeEventListener("message", onMessage);
      session.stop();
      hostRef.current = null;
      sessionRef.current = null;
    };
  }, [matchId, realValueEnabled, router, epoch]);

  const updateSettings = useCallback((patch: Partial<TycoonClientSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      hostRef.current?.updateSettings({ ...next });
      hostRef.current?.send("SETTINGS_UPDATE", { ...next });
      return next;
    });
  }, []);

  const reconnect = useCallback(() => setEpoch((n) => n + 1), []);
  const openGiftPicker = useCallback(() => setGiftPickerOpen(true), []);
  const closeGiftPicker = useCallback(() => setGiftPickerOpen(false), []);
  const sendGiftCue = useCallback(
    (payload: RoomGiftPayload) => {
      hostRef.current?.send("GIFT_CUE", buildGodotGiftCue(payload, { contextType: "game", contextId: matchId }));
    },
    [matchId]
  );

  const value = useMemo<GameSessionContextValue>(
    () => ({
      status,
      gameReady,
      settings,
      updateSettings,
      setFrame,
      frameKey: epoch,
      reconnect,
      sendGiftCue,
      giftPickerOpen,
      openGiftPicker,
      closeGiftPicker,
    }),
    [status, gameReady, settings, updateSettings, setFrame, epoch, reconnect, sendGiftCue, giftPickerOpen, openGiftPicker, closeGiftPicker]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}


