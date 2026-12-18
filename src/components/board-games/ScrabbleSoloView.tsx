"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  Download,
  Flag,
  Play,
  RefreshCw,
  RotateCcw,
  Shuffle,
  SkipForward,
  Sparkles,
} from "lucide-react";
import { ScrabbleBoard } from "./ScrabbleBoard";
import { BoardSkinSelector } from "./BoardSkinSelector";
import { AudioControlsPopover } from "./AudioControlsPopover";
import { SoloAIReasoningCard } from "./SoloAIReasoningCard";
import { MatchReplayModal } from "./MatchReplayModal";
import { useBoardSkin } from "@/lib/board-games/use-board-skin";
import { soundEngine } from "@/lib/board-games/sound-engine";
import { liveScrabbleToReplayPayload } from "@/lib/board-games/replay-engine";
import { MIN_BAG_FOR_EXCHANGE, SCRABBLE_RULESETS } from "@/lib/games/scrabble/constants";
import { getScrabbleDictionary } from "@/lib/games/scrabble/dictionary";
import { validateAndScoreMove } from "@/lib/games/scrabble/engine";
import { computeScrabbleAIMove } from "@/lib/games/scrabble/ai";
import type { AIReasoningReport } from "@/lib/games/checkers/ai-reasoning";
import type { PlacedTile, ScrabbleGameState, ScrabbleTile } from "@/lib/games/scrabble/types";
import type { GameSettings } from "@/lib/board-games/model";

type Difficulty = "beginner" | "intermediate" | "expert";
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

export function ScrabbleSoloView({
  settings,
  viewerName,
}: {
  settings: GameSettings;
  viewerName: string;
}) {
  const availableRulesets = useMemo(
    () =>
      SCRABBLE_RULESETS.filter(
        (r) =>
          settings.rulesets.includes(r.id) &&
          (r.id !== "nigerian_pack_scrabble" || settings.nigerianPackEnabled),
      ),
    [settings],
  );
  const [ruleset, setRuleset] = useState(availableRulesets[0]?.id ?? "standard_english");
  const [difficulty, setDifficulty] = useState<Difficulty>("beginner");
  const [state, setState] = useState<ScrabbleGameState | null>(null);
  const [draft, setDraft] = useState<PlacedTile[]>([]);
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [rackOrder, setRackOrder] = useState<string[]>([]);
  const [exchangeMode, setExchangeMode] = useState(false);
  const [exchangeIds, setExchangeIds] = useState<string[]>([]);
  const [blankTarget, setBlankTarget] = useState<{ row: number; col: number; tile: ScrabbleTile } | null>(null);
  const [hint, setHint] = useState<{ word: string; points: number; coords: Array<{ row: number; col: number; letter: string }> } | null>(null);
  const [reasoningLog, setReasoningLog] = useState<AIReasoningReport[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [replayTab, setReplayTab] = useState<"timeline" | "analysis" | "export" | null>(null);
  const { skinId, skin, setSkinId } = useBoardSkin();
  const recordedRef = useRef(false);

  const dictionary = useMemo(() => getScrabbleDictionary(ruleset), [ruleset]);

  const sessionId = useMemo(() => {
    if (typeof window === "undefined") return "server_solo";
    const key = "trc_scrabble_solo_sid";
    const existing = window.sessionStorage.getItem(key);
    if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) return existing;
    const next = `scr_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
    window.sessionStorage.setItem(key, next);
    return next;
  }, []);

  const me = useMemo(
    () => state?.players.find((p) => !p.isBot && p.id !== "ai") ?? state?.players[0],
    [state],
  );
  const isMyTurn = Boolean(state && state.status === "active" && state.players[state.currentTurnIndex]?.id === me?.id);

  useEffect(() => {
    if (!me) return;
    const ids = me.rack.map((t) => t.id);
    setRackOrder((prev) => {
      const kept = prev.filter((id) => ids.includes(id));
      const added = ids.filter((id) => !kept.includes(id));
      return [...kept, ...added];
    });
  }, [me?.rack]);

  useEffect(() => {
    if (!state || state.status !== "completed" || recordedRef.current) return;
    recordedRef.current = true;
    soundEngine.playVictory();
    const won = Boolean(me && state.winnerIds.includes(me.id));
    void fetch("/api/board-games/solo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "record", game: "scrabble", ruleset: state.ruleset, won }),
    }).catch(() => {});
  }, [state, me]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === "m" || e.key === "M") soundEngine.toggleMute();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const start = async () => {
    setBusy(true);
    setNote(null);
    setHint(null);
    setDraft([]);
    setExchangeMode(false);
    setExchangeIds([]);
    setReasoningLog([]);
    recordedRef.current = false;
    try {
      const res = await fetch("/api/board-games/solo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "start", game: "scrabble", sessionId, ruleset, difficulty }),
      });
      const json = await res.json();
      if (!json.ok) {
        setNote(json.error ?? "Solo Scrabble is currently unavailable.");
      } else {
        setState(json.state as ScrabbleGameState);
      }
    } finally {
      setBusy(false);
    }
  };

  const sendAction = async (body: Record<string, unknown>) => {
    setBusy(true);
    setHint(null);
    try {
      const res = await fetch("/api/board-games/solo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          game: "scrabble",
          sessionId,
          expectedVersion: 1,
          clientActionId: crypto.randomUUID(),
          ...body,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        soundEngine.playError();
        setNote(json.error ?? "That move was not accepted.");
        return false;
      }
      const next = json.state as ScrabbleGameState;
      setState(next);
      setDraft([]);
      setSelectedTileId(null);
      setExchangeMode(false);
      setExchangeIds([]);
      if (json.ai?.reasoning) {
        setReasoningLog((prev) => [...prev, json.ai.reasoning as AIReasoningReport]);
      }
      if (json.ai?.action) {
        setNote(
          json.ai.action === "play"
            ? `Computer played (+${json.ai.score ?? 0} pts).`
            : `Computer chose to ${json.ai.action}.`,
        );
      } else {
        setNote(null);
      }
      if (next.status === "active") soundEngine.playTurnNotify("normal");
      return true;
    } finally {
      setBusy(false);
    }
  };

  const draftTileIds = useMemo(() => new Set(draft.map((d) => d.tile.id)), [draft]);
  const orderedRack = useMemo(() => {
    if (!me) return [];
    const byId = new Map(me.rack.map((t) => [t.id, t]));
    return rackOrder
      .map((id) => byId.get(id))
      .filter((t): t is ScrabbleTile => t !== undefined && !draftTileIds.has(t.id));
  }, [me, rackOrder, draftTileIds]);

  const draftPreview = useMemo(() => {
    if (!state || draft.length === 0) return null;
    return validateAndScoreMove(state.board, draft, dictionary, {
      skipDictionaryCheck: state.validationMode === "challenge_enabled",
    });
  }, [state, draft, dictionary]);

  const placeTileAt = useCallback(
    (row: number, col: number, tile: ScrabbleTile) => {
      if (!state || state.board[row][col].tile !== null) return;
      if (draft.some((p) => p.row === row && p.col === col)) return;
      if (tile.isBlank) {
        setBlankTarget({ row, col, tile });
        return;
      }
      soundEngine.playTilePlace({ isPremium: state.board[row][col].premium !== "NONE" });
      setDraft((prev) => [...prev, { row, col, tile }]);
      setSelectedTileId(null);
      setNote(null);
    },
    [state, draft],
  );

  const handleCellClick = (row: number, col: number) => {
    if (!isMyTurn || busy) return;
    const idx = draft.findIndex((p) => p.row === row && p.col === col);
    if (idx !== -1) {
      soundEngine.playTileRecall();
      setDraft((prev) => prev.filter((_, i) => i !== idx));
      return;
    }
    if (!selectedTileId) return;
    const tile = orderedRack.find((t) => t.id === selectedTileId);
    if (tile) placeTileAt(row, col, tile);
  };

  const handleComputeHint = () => {
    if (!state || !me || !isMyTurn) return;
    const rec = computeScrabbleAIMove(state, "expert", dictionary);
    if (rec.action === "play" && rec.placements && rec.placements.length > 0) {
      const check = validateAndScoreMove(state.board, rec.placements, dictionary);
      const pts = check.valid ? check.totalScore : 0;
      const word = rec.words?.[0] ?? rec.placements.map((p) => p.tile.assignedLetter ?? p.tile.letter).join("");
      setHint({
        word,
        points: pts,
        coords: rec.placements.map((p) => ({
          row: p.row,
          col: p.col,
          letter: p.tile.assignedLetter ?? p.tile.letter,
        })),
      });
      setNote(`Coach Hint: Try "${word}" (+${pts} pts) highlighted on the board.`);
    } else {
      setHint(null);
      setNote("Coach Hint: Consider exchanging awkward letters for fresh draws.");
    }
  };

  return (
    <section className="space-y-4">
      <div className="trc-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Scrabble solo ruleset"
            className="rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface)] px-3 py-2 text-sm text-[var(--trc-ink)]"
            value={ruleset}
            onChange={(e) => setRuleset(e.target.value as typeof ruleset)}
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
            disabled={busy}
            onClick={() => void start()}
            className="rounded-full bg-[var(--trc-blue)] px-4 py-2 text-sm font-bold text-[var(--trc-blue-ink)] disabled:opacity-50"
          >
            {state ? "Restart Solo" : "New Solo Game"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <BoardSkinSelector skinId={skinId} onChange={setSkinId} />
          <AudioControlsPopover />
        </div>
      </div>

      {!state ? (
        <div className="trc-card space-y-2 rounded-3xl p-6">
          <h3 className="font-display text-xl font-bold text-[var(--trc-ink)]">Practice Against TRC AI</h3>
          <p className="max-w-2xl text-sm text-[var(--trc-ink-muted)]">
            Free unranked match against the Beginner, Intermediate, or Expert engine. Does not spend TRC Coins or alter your competitive Elo rating.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[260px_1fr_300px]">
          <div className="order-2 space-y-4 xl:order-1">
            <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#131820] p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-300">Scoreboard</h3>
                <span className="font-mono text-xs tabular-nums text-slate-400">
                  Turn #{state.turnNumber} · {state.tileBagCount} in bag
                </span>
              </div>
              {state.players.map((p, idx) => {
                const activeTurn = state.status === "active" && idx === state.currentTurnIndex;
                return (
                  <div
                    key={p.id}
                    className={`rounded-lg border p-3 ${
                      activeTurn ? "border-[#D4A359]/60 bg-[#D4A359]/12" : "border-white/10 bg-[#0B0E14]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-semibold text-white">{p.isBot ? p.displayName : viewerName}</p>
                        <p className="text-[11px] text-slate-400">{p.rackCount} tiles</p>
                      </div>
                      <span className="font-mono text-xl font-bold tabular-nums text-[#D4A359]">{p.score}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2 rounded-xl border border-white/10 bg-[#131820] p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-300">Move Log</h3>
                {state.history.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setReplayTab("export")}
                    className="inline-flex items-center gap-1 rounded-md bg-white/5 px-2 py-1 text-[11px] text-[#D4A359] hover:bg-white/10"
                  >
                    <Download className="h-3 w-3" /> PGN
                  </button>
                ) : null}
              </div>
              <div className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
                {state.history.length === 0 ? (
                  <p className="text-slate-500">Opening word must cover center star ★ (H8).</p>
                ) : (
                  [...state.history].reverse().map((h) => (
                    <div key={`${h.turnNumber}-${h.playerId}-${h.action}`} className="flex justify-between gap-2 border-b border-white/5 pb-1">
                      <span className="truncate text-slate-300">
                        #{h.turnNumber} {h.playerId === me?.id ? viewerName : h.playerName}:{" "}
                        {h.action === "play" ? h.words?.join(", ") : h.action.replace(/_/g, " ")}
                      </span>
                      {h.pointsAwarded > 0 ? (
                        <span className="shrink-0 font-mono text-emerald-400">+{h.pointsAwarded}</span>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="order-1 space-y-3 xl:order-2">
            <ScrabbleBoard
              board={state.board}
              draftPlacements={draft}
              lastTurnPlacements={state.lastTurnPlacements}
              hintPlacements={hint?.coords ?? []}
              skinId={skinId}
              canInteract={isMyTurn && !busy}
              hasSelectedRackTile={Boolean(selectedTileId)}
              onCellClick={handleCellClick}
              onDropRackTile={(r, c, id) => {
                const tile = orderedRack.find((t) => t.id === id);
                if (tile) placeTileAt(r, c, tile);
              }}
              onMoveDraftTile={(fr, fc, tr, tc) => {
                if (state.board[tr][tc].tile || draft.some((p) => p.row === tr && p.col === tc)) return;
                setDraft((prev) => prev.map((p) => (p.row === fr && p.col === fc ? { ...p, row: tr, col: tc } : p)));
              }}
            />

            {draftPreview || note ? (
              <div
                className={`mx-auto flex max-w-[600px] items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs ${
                  draftPreview
                    ? draftPreview.valid
                      ? "border-emerald-500/40 bg-emerald-950/60 text-emerald-100"
                      : "border-rose-500/40 bg-rose-950/50 text-rose-200"
                    : "border-white/10 bg-[#131820] text-slate-200"
                }`}
              >
                <span>
                  {draftPreview
                    ? draftPreview.valid
                      ? `${draftPreview.formedWords.map((w) => `${w.word} (${w.score})`).join(" + ")}${draftPreview.isBingo ? " + 50 Bingo!" : ""}`
                      : draftPreview.error
                    : note}
                </span>
                {draftPreview && draftPreview.valid ? (
                  <span className="shrink-0 font-mono text-sm font-bold text-[#D4A359]">+{draftPreview.totalScore} pts</span>
                ) : null}
              </div>
            ) : null}

            {isMyTurn && state.pendingChallenge ? (
              <div className="mx-auto flex max-w-[600px] items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-950/50 px-4 py-2.5 text-xs text-amber-100">
                <span className="inline-flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                  Last play: <strong>{state.pendingChallenge.formedWords.join(", ")}</strong>
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void sendAction({ kind: "challenge" })}
                  className="shrink-0 rounded-md bg-amber-500 px-3 py-1.5 font-semibold text-[#0C0F14] hover:bg-amber-400"
                >
                  Challenge Move
                </button>
              </div>
            ) : null}

            {me && state.status === "active" ? (
              <div className={`mx-auto max-w-[600px] space-y-3 rounded-xl border p-4 ${skin.scrabble.rackContainerClass}`}>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {orderedRack.map((tile) => {
                    const active = selectedTileId === tile.id || exchangeIds.includes(tile.id);
                    return (
                      <button
                        key={tile.id}
                        type="button"
                        draggable={isMyTurn && !exchangeMode}
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/plain", tile.id);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onClick={() => {
                          if (!isMyTurn) return;
                          if (exchangeMode) {
                            setExchangeIds((prev) =>
                              prev.includes(tile.id) ? prev.filter((id) => id !== tile.id) : [...prev, tile.id],
                            );
                          } else {
                            setSelectedTileId(selectedTileId === tile.id ? null : tile.id);
                          }
                        }}
                        className={`relative flex h-10 w-10 cursor-grab items-center justify-center rounded-lg shadow-md transition-all sm:h-11 sm:w-11 ${
                          skin.scrabble.rackTileClass
                        } ${active ? `-translate-y-1.5 ${skin.scrabble.rackTileSelectedClass}` : "hover:-translate-y-0.5"}`}
                      >
                        <span className="font-display text-lg font-bold leading-none">
                          {tile.isBlank ? "★" : tile.letter}
                        </span>
                        <span className={`absolute right-1 bottom-0.5 font-mono text-[9px] font-bold ${skin.scrabble.rackPointsClass}`}>
                          {tile.points}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {exchangeMode ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
                    <span className="text-xs text-amber-200">Select tiles to exchange ({exchangeIds.length} selected)</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setExchangeMode(false);
                          setExchangeIds([]);
                        }}
                        className="rounded-lg bg-white/10 px-3 py-1.5 text-xs text-slate-200"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy || exchangeIds.length === 0}
                        onClick={() => void sendAction({ kind: "exchange", tileIds: exchangeIds })}
                        className="rounded-lg bg-[#D4A359] px-4 py-1.5 text-xs font-semibold text-[#0C0F14] disabled:opacity-40"
                      >
                        Confirm Exchange
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playTileRecall();
                          setRackOrder((prev) => [...prev].sort(() => Math.random() - 0.5));
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-2 text-xs text-slate-200 hover:bg-white/15"
                      >
                        <Shuffle className="h-3.5 w-3.5" /> Shuffle
                      </button>
                      <button
                        type="button"
                        disabled={draft.length === 0}
                        onClick={() => {
                          soundEngine.playTileRecall();
                          setDraft([]);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-2 text-xs text-slate-200 hover:bg-white/15 disabled:opacity-40"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Recall
                      </button>
                      <button
                        type="button"
                        disabled={!isMyTurn || state.tileBagCount < MIN_BAG_FOR_EXCHANGE}
                        onClick={() => {
                          setDraft([]);
                          setExchangeMode(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-2 text-xs text-slate-200 hover:bg-white/15 disabled:opacity-40"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Exchange
                      </button>
                      <button
                        type="button"
                        disabled={!isMyTurn || busy}
                        onClick={handleComputeHint}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-950/60 px-2.5 py-2 text-xs text-sky-200 hover:bg-sky-900/60 disabled:opacity-40"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-sky-300" /> Hint
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={!isMyTurn || busy}
                        onClick={() => void sendAction({ kind: "pass" })}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-2 text-xs text-slate-200 hover:bg-white/15 disabled:opacity-40"
                      >
                        <SkipForward className="h-3.5 w-3.5" /> Pass
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void sendAction({ kind: "resign" })}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-950/60 px-3 py-2 text-xs text-rose-200 hover:bg-rose-900/60"
                      >
                        <Flag className="h-3.5 w-3.5" /> Resign
                      </button>
                      <button
                        type="button"
                        disabled={!isMyTurn || busy || !draftPreview?.valid}
                        onClick={() => {
                          soundEngine.playWordConfirm(Boolean(draftPreview?.isBingo));
                          void sendAction({
                            kind: "play",
                            placements: draft.map((p) => ({
                              row: p.row,
                              col: p.col,
                              tileId: p.tile.id,
                              assignedLetter: p.tile.assignedLetter,
                            })),
                          });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4A359] px-4 py-2 text-xs font-semibold text-[#0C0F14] hover:bg-[#E2B56E] disabled:opacity-40"
                      >
                        <Check className="h-4 w-4" /> Play Word
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            {state.status === "completed" ? (
              <div className="mx-auto max-w-[600px] space-y-3 rounded-xl border border-[#D4A359]/40 bg-[#131820] p-6 text-center">
                <h3 className="font-display text-xl font-semibold text-white">
                  {state.isDraw
                    ? "Match Drawn"
                    : `${state.players
                        .filter((p) => state.winnerIds.includes(p.id))
                        .map((p) => (p.id === me?.id ? viewerName : p.displayName))
                        .join(" & ")} Wins!`}
                </h3>
                <p className="text-xs text-slate-400">{state.endReason}</p>
                <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setReplayTab("timeline")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/15"
                  >
                    <Play className="h-3.5 w-3.5 text-[#D4A359]" /> Step-by-Step Replay
                  </button>
                  <button
                    type="button"
                    onClick={() => setReplayTab("export")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A359]/35 bg-[#D4A359]/15 px-4 py-2 text-xs font-semibold text-[#F2D399]"
                  >
                    <Download className="h-3.5 w-3.5" /> Export PGN / GCG
                  </button>
                  <button
                    type="button"
                    onClick={() => void start()}
                    className="rounded-lg bg-[#D4A359] px-5 py-2 text-xs font-semibold text-[#0C0F14]"
                  >
                    Play Again
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="order-3 space-y-4">
            <SoloAIReasoningCard reports={reasoningLog} difficulty={difficulty} aiThinking={busy} />
            <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#131820] p-4 text-xs text-slate-400">
              <div className="flex items-center gap-2 font-medium text-slate-200">
                <BookOpen className="h-3.5 w-3.5 text-[#D4A359]" />
                <span>{dictionary.name}</span>
              </div>
              <p>
                Version {dictionary.version} · {dictionary.getWordCount().toLocaleString()} words loaded
              </p>
              <p className="text-[11px] text-slate-500">Solo play is always free and never modifies your ranked Elo rating.</p>
            </div>
          </div>
        </div>
      )}

      {blankTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-white/15 bg-[#131820] p-5">
            <div>
              <h3 className="font-display text-base font-semibold text-white">Assign Blank Tile Letter</h3>
              <p className="text-xs text-slate-400">Choose any letter A–Z (0 base points).</p>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {ALPHABET.map((letter) => (
                <button
                  key={letter}
                  type="button"
                  onClick={() => {
                    soundEngine.playTilePlace({
                      isPremium: Boolean(state && state.board[blankTarget.row][blankTarget.col].premium !== "NONE"),
                    });
                    setDraft((prev) => [
                      ...prev,
                      {
                        row: blankTarget.row,
                        col: blankTarget.col,
                        tile: { ...blankTarget.tile, assignedLetter: letter },
                      },
                    ]);
                    setBlankTarget(null);
                    setSelectedTileId(null);
                  }}
                  className="h-9 rounded-md bg-[#F3E3C2] font-display text-sm font-bold text-[#1A140E] transition-colors hover:bg-[#D4A359]"
                >
                  {letter}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setBlankTarget(null)} className="w-full py-2 text-xs text-slate-400 hover:text-white">
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {replayTab && state ? (
        <MatchReplayModal
          payload={liveScrabbleToReplayPayload({
            matchId: state.matchId,
            ruleset: state.ruleset,
            dictionaryVersion: state.dictionaryVersion,
            eventTitle: `Solo Practice · Scrabble (${difficulty})`,
            players: state.players.map((p) => ({
              id: p.id,
              displayName: p.id === me?.id ? viewerName : p.displayName,
              score: p.score,
            })),
            winnerIds: state.winnerIds,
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
