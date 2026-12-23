"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Difficulty, LudoState, RulesetId } from "@/lib/games/ludo/types";
import { LudoApi } from "@/lib/ludo/client/api";
import { LudoBridgeHost } from "@/lib/ludo/client/bridge-host";
import { LudoGameSession, type SessionStatus } from "@/lib/ludo/client/game-session";
import { loadSettings, saveSettings, QUALITY_TIERS, type LudoClientSettings } from "@/lib/ludo/client/settings";

export type LudoPlayMode =
  | { kind: "online"; matchId: string }
  | { kind: "offline"; rulesetId: RulesetId; playerCount: 2 | 3 | 4; difficulty: Difficulty };

interface LudoSessionContextValue {
  status: SessionStatus;
  /** True once the Godot iframe completed the HOST_INIT handshake. */
  gameReady: boolean;
  /** False until the optional theme lookup has settled or reached its boot timeout. */
  bootReady: boolean;
  settings: LudoClientSettings;
  updateSettings: (patch: Partial<LudoClientSettings>) => void;
  /** Attach the iframe element. Must be called by the frame component. */
  setFrame: (el: HTMLIFrameElement | null) => void;
  /** Changes on reconnect so the iframe is remounted (a new bridge nonce needs a fresh game instance). */
  frameKey: number;
  reconnect: () => void;
}

const Ctx = createContext<LudoSessionContextValue | null>(null);

export function useLudoSession(): LudoSessionContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useLudoSession must be used inside <LudoGameProvider>");
  return v;
}

const INITIAL_STATUS: SessionStatus = { phase: "connecting", role: null, message: "Connecting...", completed: false };

function camelKey(key: string): string {
  return key.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
}

function camelRecord(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(camelRecord);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [camelKey(key), camelRecord(item)]));
}

function practiceStateFromGodot(payload: Record<string, unknown>): LudoState | null {
  const candidate = payload.state && typeof payload.state === "object" ? payload.state : payload;
  const raw = camelRecord(candidate) as Record<string, unknown>;
  if (!Array.isArray(raw.players) || !raw.tokens || typeof raw.tokens !== "object" || !raw.ruleset || typeof raw.ruleset !== "object") return null;
  const phaseByNumber = ["waiting_roll", "select_move", "game_over"] as const;
  const rawPhase = raw.phase;
  const phase = typeof rawPhase === "number" ? phaseByNumber[Math.max(0, Math.min(2, rawPhase))] : rawPhase;
  if (phase !== "waiting_roll" && phase !== "select_move" && phase !== "game_over") return null;
  const players = (raw.players as Array<Record<string, unknown>>).map((player) => {
    const difficulty = player.aiDifficulty;
    const aiDifficulty = typeof difficulty === "number"
      ? (["easy", "normal", "hard"][Math.max(0, Math.min(2, difficulty))] as Difficulty)
      : (difficulty === "easy" || difficulty === "hard" ? difficulty : "normal");
    return {
      color: Number(player.color),
      name: typeof player.name === "string" ? player.name : "Player",
      userId: null,
      isAi: player.isAi === true,
      aiDifficulty,
    };
  });
  const tokens: Record<number, number[]> = {};
  for (const [color, rawTokens] of Object.entries(raw.tokens as Record<string, unknown>)) {
    if (!Array.isArray(rawTokens) || !/^[0-3]$/.test(color)) return null;
    tokens[Number(color)] = rawTokens.map((token) => {
      if (typeof token === "number") return token;
      if (token && typeof token === "object" && typeof (token as Record<string, unknown>).progress === "number") return Number((token as Record<string, unknown>).progress);
      return -1;
    });
    if (tokens[Number(color)].length !== 4) return null;
  }
  const ruleset = raw.ruleset as Record<string, unknown>;
  const rulesetId = ruleset.rulesetId === "classic" ? "classic" : "naija";
  return {
    matchId: typeof raw.matchId === "string" ? raw.matchId : "trc-ludo-practice",
    ruleset: { ...ruleset, rulesetId } as LudoState["ruleset"],
    players: players as LudoState["players"],
    tokens,
    currentPlayerIdx: Math.max(0, Math.min(players.length - 1, Number(raw.currentPlayerIdx ?? 0))),
    phase,
    rolledDice: Array.isArray(raw.rolledDice) ? raw.rolledDice.map(Number) : [],
    remainingDice: Array.isArray(raw.remainingDice) ? raw.remainingDice.map(Number) : [],
    consecutiveSixes: Number(raw.consecutiveSixes ?? 0),
    pendingExtraRoll: raw.pendingExtraRoll === true,
    winnerColor: raw.winnerColor == null || Number(raw.winnerColor) < 0 ? null : Number(raw.winnerColor) as LudoState["winnerColor"],
    finishOrder: Array.isArray(raw.finishOrder) ? raw.finishOrder.map(Number) as LudoState["finishOrder"] : [],
    forfeited: Array.isArray(raw.forfeited) ? raw.forfeited.map(Number) as LudoState["forfeited"] : [],
    turnNumber: Math.max(1, Number(raw.turnNumber ?? 1)),
    actionSeq: Math.max(0, Number(raw.actionSeq ?? 0)),
  };
}


/**
 * Owns the trusted half of the bridge: it creates the bridge host (origin/source/nonce checks) and, for online
 * matches, the game session (polling + intent relay). The Godot iframe only ever talks to this provider through
 * postMessage. Offline (vs Computer) play needs no session: the game runs its own local engine and nothing it
 * does can touch a wallet, a ranking or a statistic.
 */
export function LudoGameProvider({ mode, viewerName, viewerPhotoUrl = "", initialPracticeState, onPracticeStateChange, children }: { mode: LudoPlayMode; viewerName: string; viewerPhotoUrl?: string; initialPracticeState?: LudoState; onPracticeStateChange?: (state: LudoState) => void; children: ReactNode }) {
  const router = useRouter();
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const hostRef = useRef<LudoBridgeHost | null>(null);
  const [status, setStatus] = useState<SessionStatus>(INITIAL_STATUS);
  const [gameReady, setGameReady] = useState(false);
  const [bootReady, setBootReady] = useState(false);
  const [settings, setSettings] = useState<LudoClientSettings>(() => loadSettings());
  const settingsRef = useRef(settings);
  const [epoch, setEpoch] = useState(0);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const setFrame = useCallback((el: HTMLIFrameElement | null) => {
    frameRef.current = el;
  }, []);

  const modeKey = mode.kind === "online" ? `online:${mode.matchId}` : `offline:${mode.rulesetId}:${mode.playerCount}:${mode.difficulty}`;

  useEffect(() => {
    let cancelled = false;
    setStatus(mode.kind === "online" ? INITIAL_STATUS : { phase: "live", role: null, message: "Playing against the computer.", completed: false });
    setGameReady(false);
    setBootReady(false);
    const origin = window.location.origin;
    const api = new LudoApi();
    let session: LudoGameSession | null = null;
    let host: LudoBridgeHost | null = null;
    let onMessage: ((e: MessageEvent) => void) | null = null;

    void (async () => {
      // Theme catalogue is optional for boot: never let an unavailable API keep the Godot iframe
      // from mounting. The game can start immediately with its bundled starter themes.
      let themeTimeout: number | undefined;
      const themeFallback: Awaited<ReturnType<LudoApi["themes"]>> = {
        ok: false,
        status: 0,
        code: "THEME_CATALOGUE_UNAVAILABLE",
        error: "Theme catalogue unavailable; starting with bundled themes.",
      };
      const themeLookup = api.themes().catch(() => themeFallback);
      const themeTimeoutResult: Awaited<ReturnType<LudoApi["themes"]>> = await Promise.race([
        themeLookup,
        new Promise<Awaited<ReturnType<LudoApi["themes"]>>>((resolve) => {
          themeTimeout = window.setTimeout(
            () =>
              resolve({
                ok: false,
                status: 0,
                code: "THEME_CATALOGUE_TIMEOUT",
                error: "Theme catalogue timed out; starting with bundled themes.",
              }),
            7_000,
          );
        }),
      ]).finally(() => {
        if (themeTimeout !== undefined) window.clearTimeout(themeTimeout);
      });
      const themes = themeTimeoutResult;
      if (cancelled) return;
      const catalogue = themes.ok ? themes.items : [];
      const initData = () => ({
        profile: { displayName: viewerName.slice(0, 24), avatarUrl: viewerPhotoUrl },
        ownedThemeIds: catalogue.filter((t) => t.owned).map((t) => t.id),
        equipped: themes.ok ? themes.equipped : {},
        themes: catalogue.map((t) => ({ id: t.id, name: t.name, kind: t.kind, palette: t.palette })),
        ...(mode.kind === "online"
          ? { mode: "online" }
          : { mode: "offline", offline: { rulesetId: mode.rulesetId, playerCount: mode.playerCount, difficulty: mode.difficulty, initialState: initialPracticeState ?? null } }),
      });

      let hostSend: (type: Parameters<LudoBridgeHost["send"]>[0], data: unknown) => boolean = () => false;
      if (mode.kind === "online") {
        session = new LudoGameSession({
          matchId: mode.matchId,
          api,
          navigate: (href) => router.push(href),
          onStatus: setStatus,
          send: (type, data) => hostSend(type, data),
          lowData: () => settingsRef.current.lowData,
          isHidden: () => document.visibilityState === "hidden",
        });
      }
      const s = session;
      host = new LudoBridgeHost({
        frameWindow: () => frameRef.current?.contentWindow ?? null,
        hostOrigin: origin,
        initialSettings: { ...settingsRef.current },
        initData,
        handlers: {
          onHandshake: () => {
            setGameReady(true);
            s?.onGameReady();
          },
          onGameAction: (a) => void s?.handleGameAction(a),
          onUiRequest: (kind, payload) => {
            if (kind === "PRACTICE_STATE") {\n              if (mode.kind === "offline") {\n                const snapshot = practiceStateFromGodot(payload);\n                if (snapshot) onPracticeStateChange?.(snapshot);\n              }\n              return;\n            }\n            if (kind === "SETTINGS_CHANGED") {
              const tier = payload.qualityTier;
              if (typeof tier === "string" && (QUALITY_TIERS as readonly string[]).includes(tier)) {
                setSettings((prev) => {
                  const next = { ...prev, qualityTier: tier as LudoClientSettings["qualityTier"] };
                  saveSettings(next);
                  return next;
                });
              }
              return;
            }
            if (s) return void s.handleUiRequest(kind, payload);
            if (kind === "LEAVE_MATCH") router.push(payload.destination === "themes" ? "/ludo?tab=themes" : "/ludo");
          },
        },
      });
      const h = host;
      hostSend = (type, data) => h.send(type, data);
      hostRef.current = h;
      onMessage = (e: MessageEvent) => {
        h.handleMessage({ origin: e.origin, source: e.source, data: e.data });
      };
      window.addEventListener("message", onMessage);
      setBootReady(true);
      void s?.start();
    })();

    return () => {
      cancelled = true;
      if (onMessage) window.removeEventListener("message", onMessage);
      session?.stop();
      hostRef.current = null;
    };
    // `mode` is captured through modeKey so a fresh object with the same values does not restart the game.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modeKey, viewerName, viewerPhotoUrl, router, epoch, onPracticeStateChange]);

  const updateSettings = useCallback((patch: Partial<LudoClientSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      hostRef.current?.updateSettings({ ...next });
      hostRef.current?.send("SETTINGS_UPDATE", { ...next });
      return next;
    });
  }, []);

  const reconnect = useCallback(() => setEpoch((n) => n + 1), []);

  const value = useMemo<LudoSessionContextValue>(
    () => ({ status, gameReady, bootReady, settings, updateSettings, setFrame, frameKey: epoch, reconnect }),
    [status, gameReady, bootReady, settings, updateSettings, setFrame, epoch, reconnect]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
