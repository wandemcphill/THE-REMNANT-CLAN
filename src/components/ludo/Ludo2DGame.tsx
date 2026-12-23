"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Bot, Check, Clock3, Dice6, Flag, Loader2, RotateCcw, Wifi, WifiOff } from "lucide-react";
import { activeColor, applyAction, createMatch, legalMovesFor, runComputerTurns } from "@/lib/games/ludo/match";
import { chooseMove } from "@/lib/games/ludo/ai";
import { colorsForPlayerCount } from "@/lib/games/ludo/board";
import { hashStringToSeed, seededRandom } from "@/lib/games/ludo/rng";
import { currentPlayer, finishedCount } from "@/lib/games/ludo/core";
import type { Difficulty, LegalMove, LudoColor, LudoState, PlayerConfig, RulesetId } from "@/lib/games/ludo/types";
import { LudoApi } from "@/lib/ludo/client/api";
import type { MatchSnapshot } from "@/lib/ludo/match-service";
import { LudoMiniBoard } from "./LudoMiniBoard";

const COLOR: Record<number, { solid: string; soft: string; label: string }> = {
  0: { solid: "#dc4545", soft: "#fee2e2", label: "Red" },
  1: { solid: "#23965a", soft: "#dcfce7", label: "Green" },
  2: { solid: "#d49b1d", soft: "#fef3c7", label: "Yellow" },
  3: { solid: "#3679c9", soft: "#dbeafe", label: "Blue" },
};
const TURN_SECONDS = 30;

type Mode =
  | { kind: "online"; matchId: string }
  | { kind: "offline"; rulesetId: RulesetId; playerCount: 2 | 3 | 4; difficulty: Difficulty };

type PublicPlayer = MatchSnapshot["players"][number];

function makeActionId() {
  return `ludo2d_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function Portrait({ src, name, ai, color }: { src?: string | null; name: string; ai?: boolean; color: string }) {
  return (
    <span className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 bg-slate-900 text-sm font-bold text-white" style={{ borderColor: color }}>
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : ai ? <Bot className="h-5 w-5" aria-hidden /> : name.slice(0, 2).toUpperCase()}
    </span>
  );
}

function PlayerCard({
  name, photo, ai, color, active, connected, complete, subtitle,
}: {
  name: string; photo?: string | null; ai?: boolean; color: number; active: boolean; connected?: boolean; complete: number; subtitle?: string;
}) {
  const c = COLOR[color];
  return (
    <div className={`flex min-w-0 items-center gap-2.5 rounded-xl border p-2.5 transition-colors ${active ? "border-emerald-400/70 bg-emerald-500/10" : "border-white/10 bg-slate-950/40"}`}>
      <Portrait src={photo} name={name} ai={ai} color={c.solid} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-sm font-semibold text-white">{name}</span>
          {active ? <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-400" title="Playing now" /> : null}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
          <span className="font-semibold" style={{ color: c.solid }}>{c.label}</span>
          <span>·</span>
          <span>{complete}/4 home</span>
          {subtitle ? <><span>·</span><span>{subtitle}</span></> : null}
          {connected === false ? <><span>·</span><span className="text-amber-300">Reconnecting</span></> : null}
        </div>
      </div>
      {ai ? <Bot className="h-4 w-4 shrink-0 text-slate-500" aria-label="Computer" /> : null}
    </div>
  );
}

function buildOfflineMatch(mode: Extract<Mode, { kind: "offline" }>, viewerName: string, seed: string) {
  const colors = colorsForPlayerCount(mode.playerCount);
  const players: PlayerConfig[] = colors.map((color, index) => ({
    color,
    name: index === 0 ? viewerName : `Computer ${index}`,
    userId: null,
    isAi: index > 0,
    aiDifficulty: mode.difficulty,
  }));
  return createMatch({ matchId: `trc-ludo-2d-${seed.slice(0, 12)}`, rulesetId: mode.rulesetId, players });
}

function runBots(state: LudoState, seed: string, difficulty: Difficulty) {
  return runComputerTurns(state, seed, seededRandom(hashStringToSeed(`${seed}:${state.actionSeq}:${difficulty}`))).state;
}

function pickTimeoutMove(state: LudoState, seed: string): LudoState {
  const timedOutColor = activeColor(state);
  if (timedOutColor === null) return state;
  let next = state;
  const rng = seededRandom(hashStringToSeed(`${seed}:timeout:${state.actionSeq}`));

  // Finish the timed-out player's complete legal turn, including both Naija dice and bonus rolls.
  for (let step = 0; step < 24; step += 1) {
    if (next.phase === "game_over" || activeColor(next) !== timedOutColor) break;
    if (next.phase === "waiting_roll") {
      const rolled = applyAction(next, { type: "roll" }, seed);
      if (!rolled.ok) break;
      next = rolled.state;
      continue;
    }
    const move = chooseMove(next, "hard", rng);
    if (!move) break;
    const moved = applyAction(next, { type: "move", tokenIndex: move.tokenIndex, dieIndex: move.dieIndex }, seed);
    if (!moved.ok) break;
    next = moved.state;
  }
  return next;
}

export function Ludo2DGame({
  mode, viewerName, viewerPhotoUrl = "", backHref = "/ludo", backLabel = "Back to Ludo",
  initialPracticeState, onPracticeStateChange,
}: {
  mode: Mode;
  viewerName: string;
  viewerPhotoUrl?: string;
  backHref?: string;
  backLabel?: string;
  initialPracticeState?: LudoState;
  onPracticeStateChange?: (state: LudoState) => void;
}) {
  const api = useMemo(() => new LudoApi(), []);
  const seedRef = useRef("");
  const tokenRef = useRef<string | null>(null);
  const actionLock = useRef(false);
  const handledTimeoutRef = useRef("");
  const playerSeatRef = useRef<number | null>(null);
  const [offlineState, setOfflineState] = useState<LudoState | null>(null);
  const [onlineSnapshot, setOnlineSnapshot] = useState<MatchSnapshot | null>(null);
  const [onlineSnapshotReceivedAt, setOnlineSnapshotReceivedAt] = useState(0);
  const [message, setMessage] = useState("Preparing your Ludo table...");
  const [connection, setConnection] = useState<"live" | "reconnecting" | "offline">("live");
  const [error, setError] = useState<string | null>(null);
  const [selectedToken, setSelectedToken] = useState<number | null>(null);
  const [localDeadline, setLocalDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const online = mode.kind === "online";
  const gameState = online ? onlineSnapshot?.state ?? null : offlineState;
  const legalMoves = online ? onlineSnapshot?.legalMoves ?? [] : gameState ? legalMovesFor(gameState) : [];
  const active = gameState && gameState.phase !== "game_over" ? currentPlayer(gameState) : null;
  const humanTurn = online ? Boolean(onlineSnapshot?.yourTurn) : Boolean(active && !active.isAi);
  const activeColorValue = gameState ? activeColor(gameState) : null;
  const onlinePlayers = onlineSnapshot?.players ?? [];

  const refreshOnline = useCallback(async () => {
    if (mode.kind !== "online") return;
    const result = await api.match(mode.matchId, null);
    if (!result.ok) {
      setConnection(result.status === 0 ? "offline" : "reconnecting");
      setError(result.error);
      return;
    }
    setError(null);
    setConnection("live");
    setOnlineSnapshot(result.snapshot);
    setOnlineSnapshotReceivedAt(Date.now());
    playerSeatRef.current = result.snapshot.yourSeat;
    if (result.snapshot.yourSeat !== null && !tokenRef.current) {
      const session = await api.reconnect(mode.matchId);
      if (session.ok) tokenRef.current = session.token;
      else setMessage("Your seat is visible, but the player session needs reconnecting.");
    }
  }, [api, mode]);

  useEffect(() => {
    if (mode.kind !== "offline") return;
    const seed = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    seedRef.current = seed;
    const initial = initialPracticeState ?? buildOfflineMatch(mode, viewerName, seed);
    setOfflineState(runBots(initial, seed, mode.difficulty));
    setMessage("Playing a free practice game against the computer.");
    setLocalDeadline(Date.now() + TURN_SECONDS * 1000);
  }, [mode, viewerName]);

  useEffect(() => {
    if (mode.kind === "offline" && offlineState) onPracticeStateChange?.(offlineState);
  }, [mode.kind, offlineState, onPracticeStateChange]);

  useEffect(() => {
    if (mode.kind !== "online") return;
    let stopped = false;
    let busy = false;
    const poll = async () => {
      if (stopped || busy) return;
      busy = true;
      try { await refreshOnline(); } finally { busy = false; }
    };
    void poll();
    const pollId = window.setInterval(() => void poll(), 1500);
    const heartbeatId = window.setInterval(() => {
      if (!stopped && playerSeatRef.current !== null) void api.heartbeat(mode.matchId);
    }, 15000);
    return () => {
      stopped = true;
      window.clearInterval(pollId);
      window.clearInterval(heartbeatId);
      tokenRef.current = null;
      if (playerSeatRef.current !== null) void api.disconnect(mode.matchId);
      playerSeatRef.current = null;
    };
  }, [api, mode, refreshOnline]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (online || !gameState || gameState.phase === "game_over" || !humanTurn) return;
    const key = `${gameState.actionSeq}:${gameState.phase}:${gameState.currentPlayerIdx}`;
    if (key !== handledTimeoutRef.current) setLocalDeadline(Date.now() + TURN_SECONDS * 1000);
  }, [online, gameState?.actionSeq, gameState?.phase, gameState?.currentPlayerIdx, humanTurn]);

  const sendOnline = useCallback(async (action: { type: "roll" } | { type: "move"; tokenIndex: number; dieIndex: number } | { type: "resign" }) => {
    if (mode.kind !== "online" || actionLock.current) return;
    actionLock.current = true;
    try {
      if (!tokenRef.current) {
        const session = await api.reconnect(mode.matchId);
        if (!session.ok) throw new Error(session.error);
        tokenRef.current = session.token;
      }
      const expectedSeq = onlineSnapshot?.state.actionSeq;
      const result = await api.act(mode.matchId, { clientActionId: makeActionId(), action, expectedSeq }, tokenRef.current);
      if (!result.ok) throw new Error(result.error);
      setOnlineSnapshot(result.snapshot);
      setOnlineSnapshotReceivedAt(Date.now());
      setError(null);
      setConnection("live");
    } catch (err) {
      setError(err instanceof Error ? err.message : "That move could not be submitted.");
      await refreshOnline();
    } finally {
      actionLock.current = false;
    }
  }, [api, mode, onlineSnapshot?.state.actionSeq, refreshOnline]);

  const applyOfflineAction = useCallback((action: { type: "roll" } | { type: "move"; tokenIndex: number; dieIndex: number }) => {
    if (mode.kind !== "offline" || !offlineState || actionLock.current) return;
    actionLock.current = true;
    try {
      const result = applyAction(offlineState, action, seedRef.current);
      if (!result.ok) return;
      const progressed = runBots(result.state, seedRef.current, mode.difficulty);
      setOfflineState(progressed);
      setSelectedToken(null);
      setLocalDeadline(Date.now() + TURN_SECONDS * 1000);
    } finally {
      actionLock.current = false;
    }
  }, [mode, offlineState]);

  const roll = () => online ? void sendOnline({ type: "roll" }) : applyOfflineAction({ type: "roll" });
  const move = (candidate: LegalMove) => online
    ? void sendOnline({ type: "move", tokenIndex: candidate.tokenIndex, dieIndex: candidate.dieIndex })
    : applyOfflineAction({ type: "move", tokenIndex: candidate.tokenIndex, dieIndex: candidate.dieIndex });

  const timeoutKey = gameState ? `${gameState.actionSeq}:${gameState.phase}:${gameState.currentPlayerIdx}` : "";
  useEffect(() => {
    if (online || !gameState || !humanTurn || localDeadline === null || now < localDeadline || handledTimeoutRef.current === timeoutKey) return;
    handledTimeoutRef.current = timeoutKey;
    const next = pickTimeoutMove(gameState, seedRef.current);
    if (next !== gameState) {
      const advanced = runBots(next, seedRef.current, mode.kind === "offline" ? mode.difficulty : "normal");
      setOfflineState(advanced);
      setSelectedToken(null);
      setMessage("Time expired. The best available legal turn was played automatically.");
      setLocalDeadline(Date.now() + TURN_SECONDS * 1000);
    } else {
      setMessage("No legal move was available. Your turn has been passed.");
      setLocalDeadline(Date.now() + TURN_SECONDS * 1000);
    }
  }, [online, gameState, humanTurn, localDeadline, now, timeoutKey, mode]);

  const remaining = onlineSnapshot?.turnDeadlineAtMs
    ? Math.max(0, Math.ceil((onlineSnapshot.turnDeadlineAtMs - (onlineSnapshot.serverTimeMs + Math.max(0, now - onlineSnapshotReceivedAt))) / 1000))
    : localDeadline ? Math.max(0, Math.ceil((localDeadline - now) / 1000)) : TURN_SECONDS;

  const players = online ? onlinePlayers : (gameState?.players.map((p, seat) => ({
    seat, color: p.color, userId: null, displayName: p.name, profilePhotoUrl: seat === 0 ? viewerPhotoUrl : null,
    isAi: p.isAi, connected: true, forfeited: false,
  })) ?? []) as PublicPlayer[];

  const choices = selectedToken === null ? [] : legalMoves.filter((m) => m.tokenIndex === selectedToken);
  const canRoll = Boolean(gameState && humanTurn && gameState.phase === "waiting_roll");
  const isFinished = gameState?.phase === "game_over";
  const rollLabel = gameState?.ruleset.diceCount === 2 ? "Roll dice" : "Roll die";

  const chooseToken = (tokenIndex: number) => {
    if (!humanTurn || gameState?.phase !== "select_move") return;
    const matches = legalMoves.filter((m) => m.tokenIndex === tokenIndex);
    if (matches.length === 1) move(matches[0]);
    else if (matches.length > 1) setSelectedToken(tokenIndex);
  };

  if (!gameState) {
    return <div className="flex min-h-[420px] items-center justify-center rounded-2xl border border-white/10 bg-slate-950 text-sm text-slate-300"><Loader2 className="mr-2 h-4 w-4 animate-spin" />{message}</div>;
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          {connection === "live" ? <Wifi className="h-4 w-4 text-emerald-400" /> : <WifiOff className="h-4 w-4 text-amber-300" />}
          <span>{online ? (connection === "live" ? "Live match" : connection === "offline" ? "Offline — reconnecting" : "Reconnecting…") : "Free computer practice"}</span>
          {onlineSnapshot?.yourSeat === null && online ? <span className="rounded-full bg-sky-500/15 px-2 py-1 text-sky-300">Spectating</span> : null}
        </div>
        <Link href={backHref} className="trc-btn-quiet inline-flex min-h-9 items-center gap-1.5 px-3 text-xs"><RotateCcw className="h-3.5 w-3.5" />{backLabel}</Link>
      </div>

      {error ? <div role="status" className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">{error}</div> : null}
      {message ? <p className="text-xs text-slate-400" aria-live="polite">{message}</p> : null}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="rounded-2xl border border-white/10 bg-[#101a1d] p-2 sm:p-4">
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {players.map((p) => (
              <PlayerCard key={p.color} name={p.username ? `@${p.username}` : p.displayName} photo={p.profilePhotoUrl} ai={p.isAi} color={p.color} active={activeColorValue === p.color} connected={p.connected} complete={finishedCount(gameState, p.color as LudoColor)} />
            ))}
          </div>
          <LudoMiniBoard state={gameState} selectableMoves={humanTurn && gameState.phase === "select_move" ? legalMoves : []} onSelectToken={chooseToken} />
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {gameState.rolledDice.map((die, i) => <span key={i} className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white text-xl font-black text-slate-900 shadow">{die}</span>)}
            {gameState.remainingDice.length > 0 ? <span className="text-xs text-slate-400">Choose a token to move.</span> : null}
          </div>
        </div>

        <aside className="space-y-3 rounded-2xl border border-white/10 bg-slate-950/70 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">Current turn</span>
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-bold ${remaining <= 8 ? "bg-red-500/20 text-red-300" : "bg-emerald-500/15 text-emerald-300"}`}><Clock3 className="h-3.5 w-3.5" />{remaining}s</span>
          </div>
          <div className="rounded-xl bg-white/5 p-3">
            <p className="text-lg font-bold text-white">{active?.name ?? "Game complete"}</p>
            <p className="mt-1 text-xs text-slate-400">{active ? `${COLOR[active.color].label} player` : "All moves completed"}</p>
          </div>
          {canRoll ? <button type="button" onClick={roll} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-extrabold text-slate-950 hover:bg-emerald-400"><Dice6 className="h-5 w-5" />{rollLabel}</button> : null}
          {choices.length > 1 ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-300">Choose the die for token {selectedToken! + 1}</p>
              {choices.map((m) => <button key={`${m.tokenIndex}:${m.dieIndex}`} type="button" onClick={() => move(m)} className="w-full rounded-lg border border-emerald-400/30 px-3 py-2 text-left text-xs text-emerald-100 hover:bg-emerald-500/10">Move {m.dieValue} spaces{m.wouldCapture ? " · capture" : ""}{m.isFinish ? " · home" : ""}</button>)}
            </div>
          ) : null}
          {gameState.phase === "select_move" && humanTurn && choices.length === 0 ? <p className="text-xs text-slate-400">Tap one of the highlighted tokens on the board.</p> : null}
          {isFinished ? (
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3">
              <div className="flex items-center gap-2 font-bold text-emerald-200"><Check className="h-4 w-4" />{gameState.players.find((p) => p.color === gameState.winnerColor)?.name ?? "Winner"} wins!</div>
              <p className="mt-1 text-xs text-slate-300">This was a free practice match. No TRC Coin was used.</p>
            </div>
          ) : null}
          {online && onlineSnapshot?.yourSeat !== null && onlineSnapshot?.yourSeat !== undefined && !onlineSnapshot.yourTurn ? <p className="text-xs text-slate-400">Waiting for your turn. You can keep this 2D board open while the match continues.</p> : null}
          {online && onlineSnapshot?.yourSeat === null ? <p className="text-xs text-slate-400">You are watching this match. Player hands and private information are not shown.</p> : null}
          <div className="flex items-start gap-2 rounded-lg bg-white/5 p-2.5 text-[11px] leading-relaxed text-slate-400"><Flag className="mt-0.5 h-3.5 w-3.5 shrink-0" />The server remains authoritative for online dice and moves. The 2D board is only another way to view and play the same match.</div>
        </aside>
      </div>
    </section>
  );
}
