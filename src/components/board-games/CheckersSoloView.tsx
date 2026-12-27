"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bot, Box, Crown, Download, Flag, Grid, Handshake, Play, RotateCcw, Sparkles } from "lucide-react";
import { CheckersBoard2D } from "./CheckersBoard2D";
import { BoardSkinSelector } from "./BoardSkinSelector";
import { useGameViewPreference } from "@/components/games/GameViewPreference";
import { AudioControlsPopover } from "./AudioControlsPopover";
import { SoloAIReasoningCard } from "./SoloAIReasoningCard";
import { MatchReplayModal } from "./MatchReplayModal";
import { useBoardSkin } from "@/lib/board-games/use-board-skin";
import { soundEngine } from "@/lib/board-games/sound-engine";
import { liveCheckersToReplayPayload } from "@/lib/board-games/replay-engine";
import {
  applyCheckersDrawOffer,
  applyCheckersMove,
  getBasicAutomaticCheckersMove,
  applyCheckersResign,
  createCheckersGame,
  getLegalCheckersMoves,
} from "@/lib/games/checkers/engine";
import { listEnabledCheckersRulesets, getCheckersRuleset } from "@/lib/games/checkers/rulesets";
import { computeCheckersAIMove, computeCheckersAIMoveWithReasoning } from "@/lib/games/checkers/ai";
import type { AIReasoningReport } from "@/lib/games/checkers/ai-reasoning";
import type { BoardCoord, CheckersGameState, CheckersMove, CheckersRulesetId } from "@/lib/games/checkers/types";
import type { GameSettings } from "@/lib/board-games/model";

const CheckersBoard3D = dynamic(() => import("./CheckersBoard3D").then((m) => m.CheckersBoard3D), {
  ssr: false,
  loading: () => (
    <div className="flex h-[380px] w-full items-center justify-center rounded-2xl border border-white/10 bg-[#0D1218] text-xs text-slate-400 sm:h-[480px]">
      Loading 3D Checkers Tabletop…
    </div>
  ),
});

type Difficulty = "beginner" | "intermediate" | "expert";

export function CheckersSoloView({
  settings,
  viewerName,
  viewerUsername,
  viewerAvatarUrl,
}: {
  settings: GameSettings;
  viewerName: string;
  viewerUsername?: string | null;
  viewerAvatarUrl?: string | null;
}) {
  const availableRulesets = useMemo(
    () => listEnabledCheckersRulesets().filter((r) => settings.rulesets.includes(r.id)),
    [settings.rulesets],
  );
  const [ruleset, setRuleset] = useState<CheckersRulesetId>(
    (availableRulesets[0]?.id as CheckersRulesetId | undefined) ?? "english_american",
  );
  const [difficulty, setDifficulty] = useState<Difficulty>("beginner");
  const { mode: viewMode, choose: setViewMode } = useGameViewPreference("checkers", "2d");
  const [state, setState] = useState<CheckersGameState | null>(null);
  const [undoStack, setUndoStack] = useState<CheckersGameState[]>([]);
  const [selected, setSelected] = useState<BoardCoord | null>(null);
  const [hintMove, setHintMove] = useState<CheckersMove | null>(null);
  const [aiThinking, setAiThinking] = useState(false);
  const [turnRemainingSeconds, setTurnRemainingSeconds] = useState(15);
  const [reasoningLog, setReasoningLog] = useState<AIReasoningReport[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [replayTab, setReplayTab] = useState<"timeline" | "analysis" | "export" | null>(null);
  const { skinId, skin, setSkinId } = useBoardSkin();
  const recordedRef = useRef(false);

  const rulesetConfig = useMemo(() => getCheckersRuleset(ruleset), [ruleset]);

  const playMoveAudio = (mv?: { captured: unknown[]; promotes: boolean } | null) => {
    if (!mv) return;
    if (mv.captured.length > 0 && mv.promotes) {
      soundEngine.playCapture(mv.captured.length);
      window.setTimeout(() => soundEngine.playKingCrown(), 180);
    } else if (mv.promotes) {
      soundEngine.playKingCrown();
    } else if (mv.captured.length > 0) {
      soundEngine.playCapture(mv.captured.length);
    } else {
      soundEngine.playPieceSlide();
    }
  };

  const start = () => {
    recordedRef.current = false;
    setUndoStack([]);
    setSelected(null);
    setHintMove(null);
    setReasoningLog([]);
    setNote(null);
    setState(
      createCheckersGame({
        matchId: `solo_chk_${Date.now()}`,
        rulesetId: ruleset,
        turnTimerSeconds: 15,
        allowUndo: true,
        darkPlayer: { id: "you", displayName: viewerUsername ? `@${viewerUsername.replace(/^@/, "")}` : viewerName, avatarInitials: (viewerUsername ?? viewerName).slice(0, 2).toUpperCase(), avatarColor: "#D4A359", rating: 1500 },
        lightPlayer: {
          id: "ai",
          displayName: `TRC AI (${difficulty.charAt(0).toUpperCase() + difficulty.slice(1)})`,
          avatarInitials: "AI",
          avatarColor: "#3B6BFF",
          rating: difficulty === "beginner" ? 1200 : difficulty === "intermediate" ? 1580 : 1940,
          isBot: true,
          botDifficulty: difficulty,
        },
      }),
    );
  };

  useEffect(() => {
    if (!state || state.status !== "active") {
      setTurnRemainingSeconds(0);
      return;
    }

    const turnState = state;
    const deadline = Date.now() + 15_000;
    let autoPlayed = false;

    const tick = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setTurnRemainingSeconds(remaining);
      if (remaining > 0 || autoPlayed) return;
      autoPlayed = true;

      const move = getBasicAutomaticCheckersMove(turnState);
      if (!move) return;
      const playerId = turnState.currentTurn === "dark" ? "you" : "ai";
      const applied = applyCheckersMove(turnState, playerId, move);
      if (!applied.ok) return;

      playMoveAudio(move);
      setState(applied.state);
      setSelected(null);
      setHintMove(null);
      setNote(`15 seconds elapsed. TRC auto-played ${move.notation}; the match continues.`);
      if (applied.state.status === "active") soundEngine.playTurnNotify("normal");
    };

    tick();
    const interval = window.setInterval(tick, 100);
    return () => window.clearInterval(interval);
  }, [state]);

  useEffect(() => {
    if (!state) return;
    if (state.status === "completed") {
      if (!recordedRef.current) {
        recordedRef.current = true;
        soundEngine.playVictory();
        void fetch("/api/board-games/solo", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "record", game: "checkers", ruleset: state.rulesetId, won: state.winnerId === "you" }),
        }).catch(() => {});
      }
      return;
    }
    if (state.currentTurn !== "light") return;

    setAiThinking(true);
    const timer = window.setTimeout(() => {
      const { move, reasoning } = computeCheckersAIMoveWithReasoning(state, difficulty);
      if (move) {
        const res = applyCheckersMove(state, "ai", move);
        if (res.ok) {
          playMoveAudio(move);
          setState(res.state);
          if (reasoning) setReasoningLog((prev) => [...prev, reasoning]);
          setNote(`TRC AI played ${move.notation}`);
          if (res.state.status === "active") soundEngine.playTurnNotify("normal");
        }
      }
      setAiThinking(false);
    }, 520);
    return () => window.clearTimeout(timer);
  }, [state, difficulty]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === "m" || e.key === "M") soundEngine.toggleMute();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const legalMoves = useMemo(
    () => (state && state.status === "active" ? getLegalCheckersMoves(state.board, state.currentTurn, state.rulesetId) : []),
    [state],
  );
  const isMyTurn = Boolean(state && state.status === "active" && state.currentTurn === "dark" && !aiThinking);
  const hasMandatoryCapture = legalMoves.some((m) => m.captured.length > 0);

  const handleSquareClick = (row: number, col: number) => {
    if (!state || !isMyTurn) return;
    if (selected) {
      const targetMove = legalMoves.find(
        (m) => m.from.row === selected.row && m.from.col === selected.col && m.to.row === row && m.to.col === col,
      );
      if (targetMove) {
        const next = applyCheckersMove(state, "you", targetMove);
        if (!next.ok) {
          soundEngine.playError();
          setNote(next.error);
          return;
        }
        playMoveAudio(targetMove);
        setUndoStack((prev) => [...prev.slice(-15), state]);
        setState(next.state);
        setSelected(null);
        setHintMove(null);
        setNote(null);
        return;
      }
    }
    if (legalMoves.some((m) => m.from.row === row && m.from.col === col)) {
      setSelected({ row, col });
      setNote(null);
    } else if (state.board[row]?.[col]?.color === "dark" && hasMandatoryCapture) {
      soundEngine.playError();
      setNote(
        rulesetConfig.mandatoryMaxCapture
          ? "Mandatory maximum-capture law: move a highlighted piece making the longest jump."
          : "Mandatory capture rule: jump with a highlighted piece.",
      );
    } else {
      setSelected(null);
    }
  };

  return (
    <section className="space-y-4">
      <div className="trc-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Checkers solo ruleset"
            className="rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface)] px-3 py-2 text-sm text-[var(--trc-ink)]"
            value={ruleset}
            onChange={(e) => setRuleset(e.target.value as CheckersRulesetId)}
          >
            {availableRulesets.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Computer difficulty"
            className="rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface)] px-3 py-2 text-sm text-[var(--trc-ink)]"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as Difficulty)}
          >
            <option value="beginner">Beginner AI</option>
            <option value="intermediate">Intermediate AI</option>
            <option value="expert">Expert AI</option>
          </select>
          <button
            type="button"
            onClick={start}
            className="rounded-full bg-[var(--trc-blue)] px-4 py-2 text-sm font-bold text-[var(--trc-blue-ink)]"
          >
            {state ? "Restart Solo" : "New Solo Game"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("2d")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                viewMode === "2d" ? "bg-[#D4A359] text-[#0C0F14]" : "text-slate-300 hover:text-white"
              }`}
            >
              <Grid className="h-3.5 w-3.5" /> 2D
            </button>
            <button
              type="button"
              onClick={() => setViewMode("3d")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                viewMode === "3d" ? "bg-[#D4A359] text-[#0C0F14]" : "text-slate-300 hover:text-white"
              }`}
            >
              <Box className="h-3.5 w-3.5" /> 3D Tabletop
            </button>
          </div>
          <BoardSkinSelector skinId={skinId} onChange={setSkinId} />
          <AudioControlsPopover />
        </div>
      </div>

      {!state ? (
        <div className="trc-card space-y-2 rounded-3xl p-6">
          <h3 className="font-display text-xl font-bold text-[var(--trc-ink)]">Solo Checkers &amp; Draughts</h3>
          <p className="max-w-2xl text-sm text-[var(--trc-ink-muted)]">
            Choose 8×8 English Checkers or 10×10 International Draughts (flying kings &amp; backward captures). Undo and engine hints are enabled in solo practice without affecting competitive rankings.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[270px_1fr_300px]">
          <div className="order-2 space-y-4 xl:order-1">
            {state.players.map((p) => {
              const onTurn = state.status === "active" && state.currentTurn === p.color;
              return (
                <div
                  key={p.id}
                  className={`rounded-xl border p-4 ${
                    onTurn ? "border-[#D4A359]/70 bg-[#D4A359]/12" : "border-white/10 bg-[#131820]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-[#0B0E14] text-xs font-bold text-white">
                        {p.id === "you" && viewerAvatarUrl
                          ? <img src={viewerAvatarUrl} alt="" className="h-full w-full object-cover" />
                          : p.isBot ? <Bot className="h-4 w-4 text-slate-300" aria-label="Computer" /> : (viewerUsername ?? p.displayName).slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{p.id === "you" && viewerUsername ? `@${viewerUsername.replace(/^@/, "")}` : p.displayName}</p>
                        <p className="text-xs text-slate-400">
                          {p.color === "dark" ? skin.checkers2d.darkPieceLabel : skin.checkers2d.lightPieceLabel}
                        </p>
                      </div>
                    </div>
                    {onTurn ? (
                      <span className="text-xs font-semibold text-[#D4A359]">{p.isBot && aiThinking ? "Thinking…" : "On Turn"}</span>
                    ) : null}
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5 text-xs">
                    <span className="text-slate-400">Move clock · 15s</span>
                    <strong className={onTurn && turnRemainingSeconds <= 5 ? "font-mono text-red-400" : "font-mono text-[#D4A359]"}>
                      {onTurn ? `00:${String(turnRemainingSeconds).padStart(2, "0")}` : "—"}
                    </strong>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-2.5 text-center font-mono text-xs">
                    <div>
                      <span className="block text-[10px] text-slate-400">Pieces</span>
                      <strong className="text-base text-white">{p.piecesRemaining}</strong>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400">Kings</span>
                      <strong className="inline-flex items-center gap-1 text-base text-[#D4A359]">
                        <Crown className="h-3 w-3" /> {p.kingsCount}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400">Captures</span>
                      <strong className="text-base text-emerald-400">{p.capturesMade}</strong>
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="space-y-2 rounded-xl border border-white/10 bg-[#131820] p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-300">Move History</h3>
                {state.history.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setReplayTab("export")}
                    className="inline-flex items-center gap-1 rounded-md bg-white/5 px-2 py-1 text-[11px] text-[#D4A359] hover:bg-white/10"
                  >
                    <Download className="h-3 w-3" /> PDN
                  </button>
                ) : null}
              </div>
              <div className="max-h-52 space-y-1 overflow-y-auto text-xs">
                {state.history.length === 0 ? (
                  <p className="text-slate-500">Obsidian moves first.</p>
                ) : (
                  [...state.history].reverse().map((m) => (
                    <div key={`${m.turnNumber}-${m.notation}`} className="flex justify-between border-b border-white/5 py-1">
                      <span className="text-slate-300">#{m.turnNumber} {m.playerName}</span>
                      <span className="font-mono text-[#D4A359]">{m.notation}{m.promoted ? " ★" : ""}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="order-1 space-y-3 xl:order-2">
            {viewMode === "2d" ? (
              <CheckersBoard2D
                board={state.board}
                boardSize={state.boardSize}
                selectedCoord={selected}
                legalMoves={isMyTurn ? legalMoves : []}
                lastMove={state.lastMove}
                hintMove={hintMove}
                skinId={skinId}
                canInteract={isMyTurn}
                onSquareClick={handleSquareClick}
              />
            ) : (
              <CheckersBoard3D
                board={state.board}
                boardSize={state.boardSize}
                selectedCoord={selected}
                legalMoves={isMyTurn ? legalMoves : []}
                lastMove={state.lastMove}
                hintMove={hintMove}
                skinId={skinId}
                canInteract={isMyTurn}
                onSquareClick={handleSquareClick}
              />
            )}

            <div className="mx-auto flex max-w-[620px] flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D4A359]/25 bg-[#131820] px-4 py-2.5 text-xs">
              <span className="font-semibold text-[#D4A359]">
                {isMyTurn ? "YOUR TURN" : state.currentTurn === "light" ? "TRC COMPUTER TURN" : "GAME COMPLETE"}
              </span>
              <span className="font-mono text-white">00:{String(turnRemainingSeconds).padStart(2, "0")}</span>
              <span className="w-full text-slate-400">
                Each move has 15 seconds. On expiry, TRC makes a basic legal move; the game does not forfeit.
              </span>
            </div>

            {note || (isMyTurn && hasMandatoryCapture) ? (
              <div className="mx-auto max-w-[620px] rounded-lg border border-[#D4A359]/35 bg-[#131820] px-4 py-2 text-xs text-amber-100">
                {note ?? "Mandatory capture available — choose a highlighted jumping piece."}
              </div>
            ) : null}

            {state.status === "active" ? (
              <div className="mx-auto flex max-w-[620px] flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#131820] px-4 py-3">
                <span className="text-xs text-slate-400">
                  {isMyTurn ? "Your move" : "Computer thinking…"}
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!isMyTurn}
                    onClick={() => {
                      const best = computeCheckersAIMove(state, "expert");
                      if (best) {
                        setHintMove(best);
                        setSelected(best.from);
                        setNote(`Coach Hint: Try ${best.notation}`);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-950/60 px-3 py-1.5 text-xs text-sky-200 disabled:opacity-40"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Hint
                  </button>
                  <button
                    type="button"
                    disabled={undoStack.length === 0 || aiThinking}
                    onClick={() => {
                      const prev = undoStack[undoStack.length - 1];
                      setUndoStack((s) => s.slice(0, -1));
                      setReasoningLog((log) => log.filter((entry) => entry.turnNumber < prev.turnNumber));
                      setState(prev);
                      setSelected(null);
                      setHintMove(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs text-slate-200 disabled:opacity-40"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Undo
                  </button>
                  <button
                    type="button"
                    disabled={aiThinking}
                    onClick={() => {
                      const offered = applyCheckersDrawOffer(state, "you", "offer");
                      if (!offered.ok) return;
                      if (state.players[1].piecesRemaining <= state.players[0].piecesRemaining && state.turnNumber >= 16) {
                        const acc = applyCheckersDrawOffer(offered.state, "ai", "accept");
                        if (acc.ok) setState(acc.state);
                      } else {
                        setNote("TRC AI declined the draw offer.");
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs text-slate-200 disabled:opacity-40"
                  >
                    <Handshake className="h-3.5 w-3.5" /> Offer Draw
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const res = applyCheckersResign(state, "you");
                      if (res.ok) setState(res.state);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-950/60 px-3 py-1.5 text-xs text-rose-200"
                  >
                    <Flag className="h-3.5 w-3.5" /> Resign
                  </button>
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-[620px] space-y-3 rounded-xl border border-[#D4A359]/45 bg-[#131820] p-6 text-center">
                <h3 className="font-display text-xl font-semibold text-white">
                  {state.isDraw
                    ? "Match Drawn"
                    : `${state.players.find((p) => p.id === state.winnerId)?.displayName ?? "Winner"} Wins!`}
                </h3>
                <p className="text-xs text-slate-400">{state.endReason}</p>
                <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setReplayTab("timeline")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-4 py-2 text-xs font-semibold text-white"
                  >
                    <Play className="h-3.5 w-3.5 text-[#D4A359]" /> Step-by-Step Replay
                  </button>
                  <button
                    type="button"
                    onClick={() => setReplayTab("export")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A359]/35 bg-[#D4A359]/15 px-4 py-2 text-xs font-semibold text-[#F2D399]"
                  >
                    <Download className="h-3.5 w-3.5" /> Export PDN / PGN
                  </button>
                  <button type="button" onClick={start} className="rounded-lg bg-[#D4A359] px-5 py-2 text-xs font-semibold text-[#0C0F14]">
                    Play Again
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="order-3 space-y-4">
            <SoloAIReasoningCard reports={reasoningLog} difficulty={difficulty} aiThinking={aiThinking} />
          </div>
        </div>
      )}

      {replayTab && state ? (
        <MatchReplayModal
          payload={liveCheckersToReplayPayload({
            matchId: state.matchId,
            ruleset: state.rulesetId,
            eventTitle: `Solo Practice · ${rulesetConfig.name}`,
            darkName: state.players[0].displayName,
            lightName: state.players[1].displayName,
            winnerColor: state.players.find((p) => p.id === state.winnerId)?.color ?? null,
            isDraw: state.isDraw,
            status: state.status,
            history: state.history,
          })}
          initialTab={replayTab}
          onClose={() => setReplayTab(null)}
        />
      ) : null}
    </section>
  );
}
