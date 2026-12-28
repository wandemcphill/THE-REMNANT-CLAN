"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Box,
  Check,
  Clock,
  Crown,
  Download,
  Eye,
  Flag,
  Gift,
  Grid,
  Handshake,
  Maximize2,
  Minimize2,
  Move,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Share2,
  Shuffle,
  SkipForward,
  Smile,
} from "lucide-react";
import { GiftPickerModal } from "@/components/gifts/GiftPickerModal";
import { GiftStageOverlayHost } from "@/components/gifts/GiftStageOverlayHost";
import { ScrabbleBoard } from "./ScrabbleBoard";
import { CheckersBoard2D } from "./CheckersBoard2D";
import { BoardSkinSelector } from "./BoardSkinSelector";
import { useGameViewPreference } from "@/components/games/GameViewPreference";
import { AudioControlsPopover } from "./AudioControlsPopover";
import { FloatingReactionOverlay, QuickReactionBar } from "./FloatingReactionOverlay";
import { MatchReplayModal } from "./MatchReplayModal";
import { useBoardSkin } from "@/lib/board-games/use-board-skin";
import { useFloatingReactions } from "@/lib/board-games/use-floating-reactions";
import { soundEngine } from "@/lib/board-games/sound-engine";
import { QUICK_REACTION_EMOJIS, TABLE_STICKER_PRESETS } from "@/lib/board-games/reactions";
import { liveCheckersToReplayPayload, liveScrabbleToReplayPayload } from "@/lib/board-games/replay-engine";
import { createClient } from "@/lib/supabase/client";
import { applyCheckersMove, getLegalCheckersMoves } from "@/lib/games/checkers/engine";
import { getCheckersRuleset } from "@/lib/games/checkers/rulesets";
import { MIN_BAG_FOR_EXCHANGE } from "@/lib/games/scrabble/constants";
import { getScrabbleDictionary } from "@/lib/games/scrabble/dictionary";
import { validateAndScoreMove } from "@/lib/games/scrabble/engine";
import type { BoardCoord, CheckersGameState, CheckersMove } from "@/lib/games/checkers/types";
import type { PlacedTile, ScrabbleGameState, ScrabbleTile } from "@/lib/games/scrabble/types";
import type { PrizeFormula } from "@/lib/board-games/finance";
import type { GameId, SocialRow } from "@/lib/board-games/model";

const CheckersBoard3D = dynamic(() => import("./CheckersBoard3D").then((m) => m.CheckersBoard3D), {
  ssr: false,
  loading: () => (
    <div className="flex h-[380px] w-full items-center justify-center rounded-2xl border border-white/10 bg-[#0D1218] text-xs text-slate-400 sm:h-[480px]">
      Loading 3D Checkers Tabletop…
    </div>
  ),
});

interface MatchPlayerInfo {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  rating: number;
  connected: boolean;
  seat: number;
}

interface SnapshotPayload {
  version: number;
  state: ScrabbleGameState | CheckersGameState;
  role: "player" | "spectator";
  spectatorCount: number;
  viewerId: string;
  roomName: string;
  game: GameId;
  ruleset: string;
  stake: number;
  formula: PrizeFormula;
  commissionBps: number;
  payouts: Record<string, number> | null;
  commission: number;
  settlementStatus: string;
  status: string;
  spectatorDelaySeconds: number;
  allowSpectators: boolean;
  allowSpectatorChat: boolean;
  turnTimerSeconds: number;
  turnRemainingSeconds: number;
  matchRemainingSeconds: number;
  players: MatchPlayerInfo[];
  social: SocialRow[];
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

export function BoardMatchArena({
  game,
  matchId,
  spectate,
  initialCode = "",
  signedIn,
  onBalanceRefresh,
}: {
  game: GameId;
  matchId: string;
  spectate: boolean;
  initialCode?: string;
  signedIn: boolean;
  onBalanceRefresh?: () => void;
}) {
  const [payload, setPayload] = useState<SnapshotPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [connected, setConnected] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Checkers UI states
  const { mode: viewMode, choose: setViewMode } = useGameViewPreference(game === "checkers" ? "checkers" : "scrabble", "2d");
  const [selectedSq, setSelectedSq] = useState<BoardCoord | null>(null);
  const [boardFlipped, setBoardFlipped] = useState(false);
  const [boardOffset, setBoardOffset] = useState({ x: 0, y: 0 });
  const [boardDragActive, setBoardDragActive] = useState(false);
  const boardDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  // Scrabble UI states
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [draft, setDraft] = useState<PlacedTile[]>([]);
  const [rackOrder, setRackOrder] = useState<string[]>([]);
  const [exchangeMode, setExchangeMode] = useState(false);
  const [exchangeIds, setExchangeIds] = useState<string[]>([]);
  const [blankTarget, setBlankTarget] = useState<{ row: number; col: number; tile: ScrabbleTile } | null>(null);

  // Clocks & Social & Gifts & Replay
  const [turnSec, setTurnSec] = useState(0);
  const [matchSec, setMatchSec] = useState(0);
  const [chatText, setChatText] = useState("");
  const [showStickers, setShowStickers] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [giftModalOpen, setGiftModalOpen] = useState(false);
  const [giftRecipientId, setGiftRecipientId] = useState<string>("");
  const [giftFeedback, setGiftFeedback] = useState<string | null>(null);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeNote, setDisputeNote] = useState("");
  const [replayTab, setReplayTab] = useState<"timeline" | "analysis" | "export" | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const seenSocialRef = useRef<Set<string>>(new Set());
  const initializedSocialRef = useRef(false);
  const prevVersionRef = useRef<number>(0);
  const prevStatusRef = useRef<string>("active");
  const pendingMoveRef = useRef(false);
  const { skinId, skin, setSkinId } = useBoardSkin();
  const { reactions, cooldownActive, spawnReaction, tryTriggerCooldown } = useFloatingReactions();

  const pullSnapshot = useCallback(async () => {
    const q = new URLSearchParams();
    if (spectate) q.set("spectate", "1");
    if (initialCode) q.set("code", initialCode);
    const qs = q.toString() ? `?${q.toString()}` : "";
    try {
      const res = await fetch(`/api/board-games/matches/${encodeURIComponent(matchId)}${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error ?? "Unable to load match.");
        return;
      }
      setConnected(true);
      setError(null);
      const snap = json as SnapshotPayload;
      // A slow poll must never rewind a newer board, and an old response must
      // not replace the local optimistic move while its POST is still pending.
      if (snap.version < prevVersionRef.current) return;
      if (pendingMoveRef.current && snap.version <= prevVersionRef.current) return;
      let hasNewSocial = false;
      // Process incoming social reactions
      if (!initializedSocialRef.current) {
        initializedSocialRef.current = true;
        for (const s of snap.social ?? []) seenSocialRef.current.add(s.id);
      } else {
        for (const s of snap.social ?? []) {
          if (seenSocialRef.current.has(s.id)) continue;
          seenSocialRef.current.add(s.id);
          hasNewSocial = true;
          if (s.kind === "emoji") {
            spawnReaction({ id: s.id, emoji: s.body, senderName: s.senderName, senderRole: s.senderRole });
          } else if (s.kind === "sticker") {
            const preset = TABLE_STICKER_PRESETS.find((p) => p.id === s.body);
            spawnReaction({ id: s.id, emoji: preset?.emoji ?? "✨", senderName: s.senderName, senderRole: s.senderRole });
          }
        }
      }

      if (snap.version === prevVersionRef.current && !hasNewSocial) {
        setTurnSec(snap.turnRemainingSeconds ?? 0);
        setMatchSec(snap.matchRemainingSeconds ?? 0);
        return;
      }
      setPayload(snap);
      setTurnSec(snap.turnRemainingSeconds ?? 0);
      setMatchSec(snap.matchRemainingSeconds ?? 0);

      if (prevVersionRef.current > 0 && snap.version > prevVersionRef.current) {
        setDraft([]);
        setSelectedSq(null);
        if (snap.game === "checkers") {
          const chk = snap.state as CheckersGameState;
          if (chk.lastMove) {
            if (chk.lastMove.captured.length > 0 && chk.lastMove.promotes) {
              soundEngine.playCapture(chk.lastMove.captured.length);
              window.setTimeout(() => soundEngine.playKingCrown(), 180);
            } else if (chk.lastMove.promotes) {
              soundEngine.playKingCrown();
            } else if (chk.lastMove.captured.length > 0) {
              soundEngine.playCapture(chk.lastMove.captured.length);
            } else {
              soundEngine.playPieceSlide();
            }
          }
        } else {
          soundEngine.playWordConfirm(false);
        }
        onBalanceRefresh?.();
      }
      if (prevStatusRef.current === "active" && snap.status === "completed") {
        soundEngine.playVictory();
        onBalanceRefresh?.();
      }
      prevVersionRef.current = snap.version;
      prevStatusRef.current = snap.status;
    } catch {
      setConnected(false);
    }
  }, [matchId, spectate, initialCode, spawnReaction, onBalanceRefresh]);

  useEffect(() => {
    void pullSnapshot();
    // Realtime broadcasts are the primary path. Keep a quick Checkers polling
    // fallback so an opponent's move still appears promptly if a mobile browser
    // temporarily drops the Realtime subscription.
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void pullSnapshot();
    }, game === "checkers" ? 500 : 2200);

    let teardownRealtime = () => {};
    try {
      const supabase = createClient();
      const channel = supabase
        .channel(`board:${matchId}`)
        .on("broadcast", { event: "tick" }, () => {
          void pullSnapshot();
        })
        .subscribe();
      teardownRealtime = () => {
        void supabase.removeChannel(channel);
      };
    } catch {
      /* polling fallback active */
    }

    const tickSec = window.setInterval(() => {
      setTurnSec((s) => (s > 0 ? s - 1 : 0));
      setMatchSec((s) => (s > 0 ? s - 1 : 0));
    }, 1000);

    return () => {
      window.clearInterval(poll);
      window.clearInterval(tickSec);
      teardownRealtime();
    };
  }, [game, matchId, pullSnapshot]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === "m" || e.key === "M") soundEngine.toggleMute();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const scrabble = payload?.game === "scrabble" ? (payload.state as ScrabbleGameState) : null;
  const checkers = payload?.game === "checkers" ? (payload.state as CheckersGameState) : null;
  const watching = !payload || payload.role === "spectator" || spectate;
  const mine = payload?.viewerId ?? "";

  const myScrabblePlayer = useMemo(() => scrabble?.players.find((p) => p.id === mine), [scrabble, mine]);
  const myCheckersPlayer = useMemo(() => checkers?.players.find((p) => p.id === mine), [checkers, mine]);

  useEffect(() => {
    if (myCheckersPlayer) setBoardFlipped(myCheckersPlayer.color === "light");
  }, [myCheckersPlayer?.color]);

  useEffect(() => {
    setBoardOffset({ x: 0, y: 0 });
    boardDragRef.current = null;
    setBoardDragActive(false);
  }, [matchId, game]);

  useEffect(() => {
    if (!myScrabblePlayer) return;
    const ids = myScrabblePlayer.rack.map((t) => t.id);
    setRackOrder((prev) => {
      const kept = prev.filter((id) => ids.includes(id));
      const added = ids.filter((id) => !kept.includes(id));
      return [...kept, ...added];
    });
  }, [myScrabblePlayer?.rack]);

  const dictionary = useMemo(() => getScrabbleDictionary(payload?.ruleset ?? "standard_english"), [payload?.ruleset]);
  const checkersConfig = useMemo(() => getCheckersRuleset(payload?.ruleset ?? "english_american"), [payload?.ruleset]);

  const isMyTurn = Boolean(
    !watching &&
      payload?.status === "active" &&
      (checkers
        ? checkers.players.find((p) => p.color === checkers.currentTurn)?.id === mine
        : scrabble?.players[scrabble.currentTurnIndex]?.id === mine),
  );

  const checkersMoves = useMemo(
    () =>
      checkers && !watching && checkers.status === "active"
        ? getLegalCheckersMoves(checkers.board, checkers.currentTurn, checkers.rulesetId)
        : [],
    [checkers, watching],
  );
  const hasMandatoryCapture = checkersMoves.some((m) => m.captured.length > 0);
  const currentCheckersPlayer = checkers
    ? checkers.players.find((p) => p.color === checkers.currentTurn)
    : undefined;
  const checkersClockMax = Math.max(1, payload?.turnTimerSeconds ?? 45);
  const lastCheckersMove = checkers?.history[checkers.history.length - 1] ?? null;
  const checkersClockPercent = checkers
    ? Math.max(0, Math.min(100, (turnSec / checkersClockMax) * 100))
    : 0;
  const checkersClockUrgent = Boolean(checkers && turnSec <= 5);
  const checkersClockWarning = Boolean(checkers && turnSec > 5 && turnSec <= 10);

  const draftTileIds = useMemo(() => new Set(draft.map((p) => p.tile.id)), [draft]);
  const orderedRack = useMemo(() => {
    if (!myScrabblePlayer) return [];
    const byId = new Map(myScrabblePlayer.rack.map((t) => [t.id, t]));
    return rackOrder
      .map((id) => byId.get(id))
      .filter((t): t is ScrabbleTile => t !== undefined && !draftTileIds.has(t.id));
  }, [myScrabblePlayer, rackOrder, draftTileIds]);

  const draftPreview = useMemo(() => {
    if (!scrabble || draft.length === 0) return null;
    return validateAndScoreMove(scrabble.board, draft, dictionary, {
      skipDictionaryCheck: scrabble.validationMode === "challenge_enabled",
    });
  }, [scrabble, draft, dictionary]);

  async function sendMove(body: Record<string, unknown>, optimisticCheckersState?: CheckersGameState) {
    if (!payload) return false;
    setBusyAction(true);
    setNote(null);
    if (optimisticCheckersState) {
      pendingMoveRef.current = true;
      setPayload((current) =>
        current
          ? { ...current, state: optimisticCheckersState, status: optimisticCheckersState.status }
          : current,
      );
      setTurnSec(optimisticCheckersState.status === "completed" ? 0 : payload.turnTimerSeconds);
      setSelectedSq(null);
    }
    try {
      const res = await fetch(`/api/board-games/matches/${encodeURIComponent(matchId)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...body, expectedVersion: payload.version, clientActionId: crypto.randomUUID() }),
      });
      const json = await res.json();
      if (!json.ok) {
        pendingMoveRef.current = false;
        soundEngine.playError();
        setNote(json.error ?? "Action rejected.");
        if (optimisticCheckersState || res.status === 409) void pullSnapshot();
        return false;
      }
      setDraft([]);
      setSelectedTileId(null);
      setSelectedSq(null);
      setExchangeMode(false);
      setExchangeIds([]);

      // The Checkers move endpoint already returns the authoritative next state.
      // Apply it directly instead of paying for a second GET round trip.
      if (game === "checkers" && json.state) {
        pendingMoveRef.current = false;
        const nextState = json.state as CheckersGameState;
        const nextVersion = typeof json.version === "number" ? json.version : payload.version;
        if (nextVersion > prevVersionRef.current) {
          const moved = optimisticCheckersState?.lastMove;
          if (moved?.captured.length && moved.promotes) {
            soundEngine.playCapture(moved.captured.length);
            window.setTimeout(() => soundEngine.playKingCrown(), 180);
          } else if (moved?.promotes) {
            soundEngine.playKingCrown();
          } else if (moved?.captured.length) {
            soundEngine.playCapture(moved.captured.length);
          } else if (moved) {
            soundEngine.playPieceSlide();
          }
          prevVersionRef.current = nextVersion;
          if (prevStatusRef.current === "active" && nextState.status === "completed") {
            soundEngine.playVictory();
          }
        }
        prevStatusRef.current = nextState.status;
        setPayload((current) =>
          current
            ? {
                ...current,
                version: nextVersion,
                state: nextState,
                status: nextState.status,
                payouts: json.payouts ?? current.payouts,
                settlementStatus: json.settlementStatus ?? current.settlementStatus,
              }
            : current,
        );
        setTurnSec(nextState.status === "completed" ? 0 : optimisticCheckersState ? payload.turnTimerSeconds : turnSec);
        onBalanceRefresh?.();
      } else {
        await pullSnapshot();
      }
      return true;
    } finally {
      setBusyAction(false);
    }
  }

  function submitCheckersMove(move: CheckersMove) {
    if (!checkers || !isMyTurn || busyAction) return;
    const preview = applyCheckersMove(checkers, mine, move);
    if (!preview.ok) {
      soundEngine.playError();
      setNote(preview.error);
      return;
    }
    void sendMove({ kind: "move", from: move.from, to: move.to, path: move.path }, preview.state);
  }

  async function sendSocial(input: { kind: "chat" | "emoji" | "sticker"; body: string }) {
    if (!signedIn) {
      setNote("Sign in to chat or send table reactions.");
      return;
    }
    const res = await fetch(`/api/board-games/matches/${encodeURIComponent(matchId)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    const json = await res.json();
    if (!json.ok) {
      setNote(json.error ?? "Could not post social message.");
    } else {
      await pullSnapshot();
    }
  }

  async function submitDispute(e: React.FormEvent) {
    e.preventDefault();
    if (disputeNote.trim().length < 3) return;
    const res = await fetch(`/api/board-games/matches/${encodeURIComponent(matchId)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "dispute", note: disputeNote.trim() }),
    });
    const json = await res.json();
    if (!json.ok) {
      setNote(json.error ?? "Could not file dispute.");
    } else {
      setDisputeOpen(false);
      setDisputeNote("");
      setNote("Report logged for TRC staff review.");
    }
  }

  const placeScrabbleTile = (row: number, col: number, tile: ScrabbleTile) => {
    if (!scrabble || scrabble.board[row][col].tile !== null) return;
    if (draft.some((p) => p.row === row && p.col === col)) return;
    if (tile.isBlank) {
      setBlankTarget({ row, col, tile });
      return;
    }
    soundEngine.playTilePlace({ isPremium: scrabble.board[row][col].premium !== "NONE" });
    setDraft((prev) => [...prev, { row, col, tile }]);
    setSelectedTileId(null);
  };

  useEffect(() => {
    const syncFullscreenState = () => {
      setIsFullscreen(document.fullscreenElement === shellRef.current);
    };
    document.addEventListener("fullscreenchange", syncFullscreenState);
    return () => document.removeEventListener("fullscreenchange", syncFullscreenState);
  }, []);

  // Some mobile browsers do not expose element fullscreen. Use the same
  // immersive layout as a safe fallback rather than disabling the control.
  useEffect(() => {
    if (!isFullscreen || document.fullscreenElement === shellRef.current) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isFullscreen]);

  const boardPositionStyle = {
    transform: boardOffset.x === 0 && boardOffset.y === 0
      ? undefined
      : `translate3d(${boardOffset.x}px, ${boardOffset.y}px, 0)`,
    transition: boardDragActive ? "none" : "transform 160ms ease-out",
    willChange: boardDragActive || boardOffset.x !== 0 || boardOffset.y !== 0 ? "transform" : undefined,
  };

  const startBoardReposition = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    boardDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: boardOffset.x,
      offsetY: boardOffset.y,
    };
    setBoardDragActive(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const updateBoardReposition = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = boardDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    const limit = Math.min(isFullscreen ? 200 : 120, Math.max(48, window.innerWidth * 0.22));
    setBoardOffset({
      x: Math.max(-limit, Math.min(limit, drag.offsetX + event.clientX - drag.startX)),
      y: Math.max(-limit, Math.min(limit, drag.offsetY + event.clientY - drag.startY)),
    });
  };

  const finishBoardReposition = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = boardDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    boardDragRef.current = null;
    setBoardDragActive(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const toggleFullscreen = async () => {
    const arena = shellRef.current;
    if (!arena) return;
    try {
      if (document.fullscreenElement === arena) {
        await document.exitFullscreen();
        return;
      }
      if (isFullscreen && !document.fullscreenElement) {
        setIsFullscreen(false);
        return;
      }
      if (document.fullscreenElement) await document.exitFullscreen();
      if (typeof arena.requestFullscreen === "function") {
        try {
          await arena.requestFullscreen({ navigationUI: "hide" });
          return;
        } catch {
          // Continue with CSS fullscreen if the browser rejects the native API.
        }
      }
      setIsFullscreen(true);
    } catch {
      setIsFullscreen(true);
    }
  };

  if (!payload) {
    return (
      <div className="trc-card rounded-2xl p-6 text-sm text-slate-300">
        {error ?? "Connecting to the TRC arena table…"}
      </div>
    );
  }

  const giftOptions = payload.players
    .filter((p) => p.userId !== mine)
    .map((p) => ({ userId: p.userId, name: p.displayName }));
  const canSendGift = signedIn && giftOptions.length > 0 && payload.status !== "cancelled";

  const activeGiftRecipient =
    giftOptions.find((g) => g.userId === giftRecipientId) ?? giftOptions[0] ?? { userId: "", name: "Player" };

  return (
    <div
      ref={shellRef}
      data-testid="board-match-arena-root"
      data-fullscreen={isFullscreen ? "true" : "false"}
      aria-label={`${game === "checkers" ? "Checkers" : "Scrabble"} active match arena`}
      className={`relative min-w-0 bg-[#0C0F14] ${isFullscreen
        ? "fixed inset-0 z-[100] flex h-[100dvh] w-screen flex-col gap-2 overflow-y-auto overflow-x-hidden overscroll-contain rounded-none p-2 sm:gap-3 sm:p-3"
        : "space-y-4 rounded-2xl p-2 sm:p-4"}`}
    >
      <GiftStageOverlayHost matchId={matchId} giftContextType={game} />

      {/* Broadcast & Table Header */}
      <div className={`flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#131820] px-4 py-3 ${isFullscreen ? "sticky top-0 z-30 bg-[#131820]/95 shadow-xl backdrop-blur" : ""}`}>
        <div className="flex items-center gap-3">
          <Link
            href={`/games/${game}/rooms`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Rooms
          </Link>
          <div>
            <h2 className="font-display text-sm font-semibold text-white sm:text-base">{payload.roomName}</h2>
            <p className="text-xs text-slate-400">
              {payload.ruleset.replace(/_/g, " ")} ·{" "}
              {payload.stake > 0
                ? `${payload.stake.toLocaleString()} TRC Buy-in (${(payload.commissionBps / 100).toFixed(1).replace(/\.0$/, "")}% fee)`
                : "Free Ranked Table"}
              {scrabble ? ` · Dict ${scrabble.dictionaryVersion} · ${scrabble.tileBagCount} tiles left` : ""}
              {checkers ? ` · ${payload.turnTimerSeconds}s per move; timeout auto-plays a basic legal move` : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {watching ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-300">
              <Eye className="h-4 w-4" />
              TV Broadcast · {payload.spectatorCount} watching
              {payload.stake > 0 && payload.spectatorDelaySeconds > 0 ? ` · ${payload.spectatorDelaySeconds}s delay` : ""}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-slate-400">
              <Eye className="h-3.5 w-3.5" /> {payload.spectatorCount} spectators
            </span>
          )}
          {!connected ? <span className="font-medium text-amber-300">Reconnecting…</span> : null}

          <BoardSkinSelector skinId={skinId} onChange={setSkinId} />

          {checkers ? (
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
                <Box className="h-3.5 w-3.5" /> 3D
              </button>
            </div>
          ) : null}

          {checkers || scrabble ? (
            <>
              <button
                type="button"
                onPointerDown={startBoardReposition}
                onPointerMove={updateBoardReposition}
                onPointerUp={finishBoardReposition}
                onPointerCancel={finishBoardReposition}
                aria-label="Drag to reposition game board"
                title="Press and drag this handle to reposition the board"
                className={`inline-flex touch-none select-none items-center gap-1.5 rounded-lg border bg-[#0B0E14] px-2.5 py-1.5 text-xs font-medium ${boardDragActive ? "cursor-grabbing border-[#D4A359] text-[#F2D399]" : "cursor-grab border-white/10 text-slate-300 hover:border-[#D4A359]/50 hover:text-white"}`}
              >
                <Move className="h-3.5 w-3.5" /> Move board
              </button>
              {(boardOffset.x !== 0 || boardOffset.y !== 0) ? (
                <button
                  type="button"
                  onClick={() => setBoardOffset({ x: 0, y: 0 })}
                  aria-label="Recenter game board"
                  title="Return the board to the centre"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Recenter
                </button>
              ) : null}
            </>
          ) : null}

          {checkers ? (
            <button
              type="button"
              onClick={() => setBoardFlipped((flipped) => !flipped)}
              aria-label="Flip Checkers board orientation"
              title="Flip the board to the opposite player's side"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-[#D4A359]/50 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Flip board
            </button>
          ) : null}

          <AudioControlsPopover />

          {checkers ? (
            <span
              title="Match clock remaining"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-1.5 font-mono text-xs tabular-nums text-slate-300"
            >
              <Clock className="h-3.5 w-3.5" />
              MATCH {Math.floor(matchSec / 60)}:{String(matchSec % 60).padStart(2, "0")}
            </span>
          ) : (
            <span
              title="Turn clock / Match clock remaining"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-1.5 font-mono text-xs tabular-nums text-[#D4A359]"
            >
              <Clock className="h-3.5 w-3.5" />
              {Math.floor(turnSec / 60)}:{String(turnSec % 60).padStart(2, "0")}
              <span className="text-slate-600">/</span>
              <span className="text-slate-400">
                {Math.floor(matchSec / 60)}:{String(matchSec % 60).padStart(2, "0")}
              </span>
            </span>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-pressed={isFullscreen}
            aria-label={isFullscreen ? "Exit fullscreen match" : "Expand match to fullscreen"}
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen match"}
            data-testid="board-match-fullscreen-toggle"
            className="rounded-lg bg-white/5 p-2 text-slate-300 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D4A359]"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* 3-Column Arena */}
      <div className={`grid min-w-0 grid-cols-1 items-start gap-4 ${isFullscreen
        ? "flex-1 xl:grid-cols-[minmax(200px,240px)_minmax(0,1fr)_minmax(240px,280px)] xl:gap-3"
        : "xl:grid-cols-[270px_minmax(0,1fr)_300px]"}`}>
        {/* Left Column: Players & Move Log */}
        <div className="order-2 space-y-4 xl:order-1">
          <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#131820] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-300">{checkers ? "Players" : "Scoreboard"}</h3>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                Turn #{checkers?.turnNumber ?? scrabble?.turnNumber ?? 1}
              </span>
            </div>

            {payload.players.map((p) => {
              const chkPlayer = checkers?.players.find((c) => c.id === p.userId);
              const scrPlayer = scrabble?.players.find((s) => s.id === p.userId);
              const activeTurn =
                payload.status === "active" &&
                (checkers
                  ? chkPlayer?.color === checkers.currentTurn
                  : scrabble?.players[scrabble.currentTurnIndex]?.id === p.userId);

              return (
                <div
                  key={p.userId}
                  className={`rounded-lg border p-3 transition-colors ${
                    activeTurn ? "border-[#D4A359]/65 bg-[#D4A359]/12" : "border-white/10 bg-[#0B0E14]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {p.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.avatarUrl} alt={p.displayName} className="h-8 w-8 shrink-0 rounded-full object-cover" />
                      ) : (
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#D4A359] text-xs font-bold text-[#0C0F14]">
                          {p.displayName.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{p.username ? `@${p.username.replace(/^@/, "")}` : p.displayName}</p>
                        <p className="text-[11px] text-slate-400">
                          Rating {p.rating} · {p.connected ? "In seat" : "Away"}
                          {scrPlayer ? ` · ${scrPlayer.rackCount} tiles` : ""}
                        </p>
                        {chkPlayer ? (
                          <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-[#D4A359]">
                            {p.userId === mine
                              ? `YOU ARE ${chkPlayer.color.toUpperCase()}`
                              : `OPPONENT · ${chkPlayer.color.toUpperCase()}`}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    {scrPlayer ? (
                      <span className="font-mono text-xl font-bold tabular-nums text-[#D4A359]">{scrPlayer.score}</span>
                    ) : null}
                  </div>

                  {chkPlayer ? (
                    <div className="mt-2.5 grid grid-cols-3 gap-1 border-t border-white/10 pt-2 text-center font-mono text-[11px]">
                      <div>
                        <span className="block text-[10px] text-slate-500">
                          {chkPlayer.color === "dark" ? skin.checkers2d.darkPieceLabel : skin.checkers2d.lightPieceLabel}
                        </span>
                        <strong className="text-white">{chkPlayer.piecesRemaining}</strong>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-500">Kings</span>
                        <strong className="inline-flex items-center gap-0.5 text-[#D4A359]">
                          <Crown className="h-3 w-3" /> {chkPlayer.kingsCount}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-500">Captured</span>
                        <strong className="text-emerald-400">{chkPlayer.capturesMade}</strong>
                      </div>
                    </div>
                  ) : null}

                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    {activeTurn ? (
                      <span className="font-semibold text-[#D4A359]">
                        {checkers && p.userId === mine ? "YOUR TURN" : checkers ? "CURRENT TURN" : "ON TURN"}
                      </span>
                    ) : checkers && p.userId === mine && payload.status === "active" ? (
                      <span className="font-semibold text-slate-400">WAITING FOR OPPONENT</span>
                    ) : (
                      <span className="text-slate-500">Seat {p.seat + 1}</span>
                    )}
                    {canSendGift && p.userId !== mine ? (
                      <button
                        type="button"
                        onClick={() => {
                          setGiftRecipientId(p.userId);
                          setGiftModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-[#D4A359] hover:text-[#F2D399]"
                      >
                        <Gift className="h-3 w-3" /> Gift
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}

            {scrabble && watching ? (
              <p className="border-t border-white/10 pt-2 text-[11px] text-slate-400">
                Private letter racks are strictly concealed from spectators and opponents.
              </p>
            ) : null}
          </div>

          <div className="space-y-2 rounded-xl border border-white/10 bg-[#131820] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-300">Move History</h3>
              {(checkers?.history.length || scrabble?.history.length) ? (
                <button
                  type="button"
                  onClick={() => setReplayTab("export")}
                  className="inline-flex items-center gap-1 rounded-md bg-white/5 px-2 py-1 text-[11px] text-[#D4A359] hover:bg-white/10"
                >
                  <Download className="h-3 w-3" /> Export
                </button>
              ) : null}
            </div>
            <div className="max-h-60 space-y-1.5 overflow-y-auto text-xs">
              {(checkers?.history.length ?? 0) === 0 && (scrabble?.history.length ?? 0) === 0 ? (
                <p className="text-slate-500">
                  {checkers ? "Obsidian moves first." : "Opening word must cover center star ★ (H8)."}
                </p>
              ) : checkers ? (
                [...checkers.history].reverse().map((h) => (
                  <div key={`${h.turnNumber}-${h.notation}`} className="flex justify-between border-b border-white/5 py-1">
                    <span className="truncate text-slate-300">#{h.turnNumber} {h.playerName}</span>
                    <span className="font-mono text-[#D4A359]">
                      {h.notation}
                      {h.promoted ? " ★" : ""}
                    </span>
                  </div>
                ))
              ) : (
                [...(scrabble?.history ?? [])].reverse().map((h) => (
                  <div key={`${h.turnNumber}-${h.playerId}-${h.action}`} className="flex justify-between gap-2 border-b border-white/5 py-1">
                    <span className="truncate text-slate-300">
                      #{h.turnNumber} {h.playerName}:{" "}
                      {h.action === "play" ? h.words?.join(", ") : h.action.replace(/_/g, " ")}
                    </span>
                    {h.pointsAwarded > 0 ? <span className="shrink-0 font-mono text-emerald-400">+{h.pointsAwarded}</span> : null}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Center Board & Action Controls */}
        <div className="order-1 min-w-0 space-y-3 xl:order-2">
          <div className={`relative mx-auto w-full ${isFullscreen ? "max-w-none" : "max-w-[660px]"}`}>
            {checkers ? (
              <div className="mb-3 space-y-2">
                <div role="status" aria-live="polite" className="rounded-xl border border-[#D4A359]/35 bg-[#D4A359]/10 px-4 py-3 text-center">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#F2D399]">
                    {watching
                      ? "Live Checkers Match"
                      : payload.status !== "active"
                        ? "Match Finished"
                        : isMyTurn
                          ? "YOUR TURN"
                          : (currentCheckersPlayer?.displayName ?? "Opponent") + "’s turn"}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-300">
                    {!watching && myCheckersPlayer
                      ? "YOU ARE " + myCheckersPlayer.color.toUpperCase() + ". "
                      : ""}
                    {watching
                      ? "You are watching both sides play."
                      : isMyTurn
                        ? "Tap one of your highlighted pieces, then tap a highlighted destination."
                        : "Wait for the active player to complete their move."}
                  </p>
                </div>

                {lastCheckersMove?.captured.length ? (
                  <div
                    data-testid="checkers-capture-event"
                    role="status"
                    aria-live="polite"
                    className="rounded-xl border border-rose-400/45 bg-rose-950/25 px-4 py-3 shadow-lg"
                  >
                    <div className="flex flex-wrap items-center justify-center gap-2 text-center">
                      <span className="rounded-full bg-rose-400/15 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.16em] text-rose-200">
                        Capture
                      </span>
                      <p className="text-xs font-semibold text-white">
                        {lastCheckersMove.playerName} captured {lastCheckersMove.captured.length} {lastCheckersMove.captured.length === 1 ? "piece" : "pieces"}
                      </p>
                      <span className="font-mono text-xs font-bold text-rose-200">{lastCheckersMove.notation}</span>
                    </div>
                    <p className="mt-1 text-center text-[10px] text-slate-400">
                      This capture is visible to both players in the live match.
                    </p>
                  </div>
                ) : null}

                {payload.status === "active" ? (
                  <div
                    data-testid="checkers-turn-clock"
                    className={`rounded-xl border px-4 py-3 shadow-lg ${checkersClockUrgent ? "border-rose-400/70 bg-rose-950/35" : checkersClockWarning ? "border-amber-400/60 bg-amber-950/25" : "border-[#D4A359]/45 bg-[#171A20]"}`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className={`text-[11px] font-extrabold uppercase tracking-[0.18em] ${checkersClockUrgent ? "text-rose-200" : checkersClockWarning ? "text-amber-200" : "text-[#F2D399]"}`}>
                          {checkersClockMax}-second move clock
                        </p>
                        <p className="mt-1 text-[11px] text-slate-300">
                          {watching
                            ? "Time remaining for the current player"
                            : isMyTurn
                              ? "Make your move before the countdown reaches zero"
                              : "Opponent's move time"}
                        </p>
                      </div>
                      <div
                        role="timer"
                        aria-live="off"
                        aria-label={`${turnSec} seconds left in the current move`}
                        className={`shrink-0 font-mono text-4xl font-black leading-none tabular-nums tracking-tight ${checkersClockUrgent ? "text-rose-300 animate-pulse" : checkersClockWarning ? "text-amber-200" : "text-white"}`}
                      >
                        00:{String(Math.max(0, turnSec)).padStart(2, "0")}
                      </div>
                    </div>
                    <div
                      role="progressbar"
                      aria-label="Time remaining for this Checkers move"
                      aria-valuemin={0}
                      aria-valuemax={checkersClockMax}
                      aria-valuenow={Math.max(0, Math.min(checkersClockMax, turnSec))}
                      className="mt-3 h-3 overflow-hidden rounded-full bg-black/55"
                    >
                      <div
                        className={`h-full rounded-full transition-[width] duration-300 ease-out ${checkersClockUrgent ? "bg-rose-400" : checkersClockWarning ? "bg-amber-400" : "bg-[#D4A359]"}`}
                        style={{ width: `${checkersClockPercent}%` }}
                      />
                    </div>
                    <p className="mt-2 text-[10px] font-medium text-slate-400">
                      {checkersClockUrgent
                        ? "Hurry — TRC will play a legal move when time expires."
                        : `The clock resets to ${checkersClockMax} seconds when the turn changes. At zero, TRC plays a legal move.`}
                    </p>
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="w-full min-w-0" style={boardPositionStyle}>
            {checkers ? (
              viewMode === "2d" ? (
                <CheckersBoard2D
                  board={checkers.board}
                  boardSize={checkers.boardSize}
                  flipped={boardFlipped}
                  fullScreen={isFullscreen}
                  selectedCoord={selectedSq}
                  legalMoves={isMyTurn ? checkersMoves : []}
                  lastMove={checkers.lastMove}
                  skinId={skinId}
                  canInteract={!watching && isMyTurn && !busyAction}
                  onSquareClick={(r, c) => {
                    if (!isMyTurn || busyAction) return;
                    if (selectedSq) {
                      const mv = checkersMoves.find(
                        (m) => m.from.row === selectedSq.row && m.from.col === selectedSq.col && m.to.row === r && m.to.col === c,
                      );
                      if (mv) {
                        submitCheckersMove(mv);
                        return;
                      }
                    }
                    if (checkersMoves.some((m) => m.from.row === r && m.from.col === c)) {
                      setSelectedSq({ row: r, col: c });
                    } else if (checkers.board[r]?.[c]?.color === checkers.currentTurn && hasMandatoryCapture) {
                      soundEngine.playError();
                      setNote(
                        checkersConfig.mandatoryMaxCapture
                          ? "Mandatory maximum capture: select the jumping piece with the longest capture chain."
                          : "Mandatory capture active: choose a highlighted piece.",
                      );
                    } else {
                      setSelectedSq(null);
                    }
                  }}
                />
              ) : (
                <CheckersBoard3D
                  board={checkers.board}
                  boardSize={checkers.boardSize}
                  orientation={boardFlipped ? "light" : "dark"}
                  fullScreen={isFullscreen}
                  selectedCoord={selectedSq}
                  legalMoves={isMyTurn ? checkersMoves : []}
                  lastMove={checkers.lastMove}
                  skinId={skinId}
                  canInteract={!watching && isMyTurn && !busyAction}
                  onSquareClick={(r, c) => {
                    if (!isMyTurn || busyAction || !selectedSq) {
                      if (checkersMoves.some((m) => m.from.row === r && m.from.col === c)) setSelectedSq({ row: r, col: c });
                      return;
                    }
                    const mv = checkersMoves.find(
                      (m) => m.from.row === selectedSq.row && m.from.col === selectedSq.col && m.to.row === r && m.to.col === c,
                    );
                    if (mv) submitCheckersMove(mv);
                    else if (checkersMoves.some((m) => m.from.row === r && m.from.col === c)) setSelectedSq({ row: r, col: c });
                    else setSelectedSq(null);
                  }}
                />
              )
            ) : scrabble ? (
              <ScrabbleBoard
                board={scrabble.board}
                fullScreen={isFullscreen}
                draftPlacements={draft}
                lastTurnPlacements={scrabble.lastTurnPlacements}
                skinId={skinId}
                canInteract={!watching && isMyTurn && !busyAction}
                hasSelectedRackTile={Boolean(selectedTileId)}
                onCellClick={(r, c) => {
                  if (!isMyTurn || busyAction) return;
                  const idx = draft.findIndex((p) => p.row === r && p.col === c);
                  if (idx !== -1) {
                    soundEngine.playTileRecall();
                    setDraft((prev) => prev.filter((_, i) => i !== idx));
                    return;
                  }
                  if (!selectedTileId) return;
                  const tile = orderedRack.find((t) => t.id === selectedTileId);
                  if (tile) placeScrabbleTile(r, c, tile);
                }}
                onDropRackTile={(r, c, id) => {
                  if (!isMyTurn) return;
                  const tile = orderedRack.find((t) => t.id === id);
                  if (tile) placeScrabbleTile(r, c, tile);
                }}
                onMoveDraftTile={(fr, fc, tr, tc) => {
                  if (!isMyTurn || scrabble.board[tr][tc].tile || draft.some((p) => p.row === tr && p.col === tc)) return;
                  setDraft((prev) => prev.map((p) => (p.row === fr && p.col === fc ? { ...p, row: tr, col: tc } : p)));
                }}
              />
            ) : null}
            </div>

            <FloatingReactionOverlay reactions={reactions} />
          </div>

          <div className="mx-auto max-w-[620px] space-y-2.5">
            {payload.status === "active" && (!watching || payload.allowSpectatorChat) && signedIn ? (
              <QuickReactionBar
                cooldownActive={cooldownActive}
                onReact={(emoji) => {
                  if (!tryTriggerCooldown()) return;
                  void sendSocial({ kind: "emoji", body: emoji });
                }}
              />
            ) : null}

            {draftPreview || note || (checkers && !watching && isMyTurn && hasMandatoryCapture) ? (
              <div
                className={`flex items-center justify-between gap-2 rounded-lg border px-4 py-2 text-xs ${
                  draftPreview
                    ? draftPreview.valid
                      ? "border-emerald-500/40 bg-emerald-950/60 text-emerald-100"
                      : "border-rose-500/40 bg-rose-950/50 text-rose-200"
                    : "border-[#D4A359]/35 bg-[#131820] text-amber-100"
                }`}
              >
                <span>
                  {draftPreview
                    ? draftPreview.valid
                      ? `${draftPreview.formedWords.map((w) => `${w.word} (${w.score})`).join(" + ")}${draftPreview.isBingo ? " + 50 Bingo!" : ""}`
                      : draftPreview.error
                    : note ?? "Mandatory capture active — choose a highlighted jumping piece."}
                </span>
                {draftPreview && draftPreview.valid ? (
                  <span className="shrink-0 font-mono text-sm font-bold text-[#D4A359]">+{draftPreview.totalScore} pts</span>
                ) : null}
              </div>
            ) : null}

            {/* Incoming Draw Offer Banner (always visible to offeree, regardless of turn) */}
            {checkers &&
            !watching &&
            checkers.status === "active" &&
            checkers.drawOfferedBy &&
            myCheckersPlayer &&
            checkers.drawOfferedBy !== myCheckersPlayer.color ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/50 px-4 py-3 text-xs text-amber-100">
                <span>Your opponent has offered a draw.</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void sendMove({ kind: "draw", drawAction: "accept" })}
                    className="rounded-md bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                  >
                    Accept Draw
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void sendMove({ kind: "draw", drawAction: "decline" })}
                    className="rounded-md bg-white/10 px-3 py-1.5 text-slate-200"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ) : null}

            {/* Scrabble Tournament Challenge Banner */}
            {scrabble && !watching && isMyTurn && scrabble.pendingChallenge ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/50 px-4 py-3 text-xs text-amber-100">
                <span className="inline-flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                  Last word played: <strong>{scrabble.pendingChallenge.formedWords.join(", ")}</strong>
                </span>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void sendMove({ kind: "challenge" })}
                  className="shrink-0 rounded-md bg-amber-500 px-3 py-1.5 font-semibold text-[#0C0F14] hover:bg-amber-400"
                >
                  Challenge Move
                </button>
              </div>
            ) : null}

            {/* Private Scrabble Rack + Action Controls */}
            {scrabble && !watching && myScrabblePlayer && scrabble.status === "active" ? (
              <div className={`space-y-3 rounded-xl border p-4 ${skin.scrabble.rackContainerClass}`}>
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
                        <span className="font-display text-lg font-bold leading-none">{tile.isBlank ? "★" : tile.letter}</span>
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
                        disabled={busyAction || exchangeIds.length === 0}
                        onClick={() => void sendMove({ kind: "exchange", tileIds: exchangeIds })}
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
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-2 text-xs text-slate-200"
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
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-2 text-xs text-slate-200 disabled:opacity-40"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Recall
                      </button>
                      <button
                        type="button"
                        disabled={!isMyTurn || scrabble.tileBagCount < MIN_BAG_FOR_EXCHANGE}
                        onClick={() => {
                          setDraft([]);
                          setExchangeMode(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-2 text-xs text-slate-200 disabled:opacity-40"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Exchange
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={!isMyTurn || busyAction}
                        onClick={() => void sendMove({ kind: "pass" })}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-2 text-xs text-slate-200 disabled:opacity-40"
                      >
                        <SkipForward className="h-3.5 w-3.5" /> Pass
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void sendMove({ kind: "resign" })}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-950/60 px-3 py-2 text-xs text-rose-200"
                      >
                        <Flag className="h-3.5 w-3.5" /> Resign
                      </button>
                      <button
                        type="button"
                        disabled={!isMyTurn || busyAction || !draftPreview?.valid}
                        onClick={() =>
                          void sendMove({
                            kind: "play",
                            placements: draft.map((p) => ({
                              row: p.row,
                              col: p.col,
                              tileId: p.tile.id,
                              assignedLetter: p.tile.assignedLetter,
                            })),
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4A359] px-4 py-2 text-xs font-semibold text-[#0C0F14] disabled:opacity-40"
                      >
                        <Check className="h-4 w-4" /> Play Word
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            {/* Checkers Active Player Action Bar (Draw Offer + Resign always available when active) */}
            {checkers && !watching && checkers.status === "active" ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#131820] px-4 py-3">
                <span className="text-xs text-slate-400">
                  {isMyTurn ? "Your turn — move a piece" : "Waiting for opponent… (no undo in ranked play)"}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void sendMove({ kind: "draw", drawAction: "offer" })}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/15"
                  >
                    <Handshake className="h-3.5 w-3.5" /> Offer Draw
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void sendMove({ kind: "resign" })}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-950/60 px-3 py-1.5 text-xs text-rose-200 hover:bg-rose-900/60"
                  >
                    <Flag className="h-3.5 w-3.5" /> Resign
                  </button>
                </div>
              </div>
            ) : null}

            {/* Completed / Cancelled Settlement Summary */}
            {payload.status !== "active" ? (
              <div className="space-y-3 rounded-xl border border-[#D4A359]/45 bg-[#131820] p-6 text-center">
                <h3 className="font-display text-xl font-semibold text-white">
                  {payload.status === "cancelled"
                    ? "Match Cancelled — Stakes Refunded"
                    : checkers
                      ? checkers.isDraw
                        ? "Match Drawn"
                        : `${checkers.players.find((p) => p.id === checkers.winnerId)?.displayName ?? "Winner"} Wins!`
                      : scrabble?.isDraw
                        ? "Match Drawn"
                        : `${scrabble?.players.filter((p) => scrabble.winnerIds.includes(p.id)).map((p) => p.displayName).join(" & ")} Wins!`}
                </h3>
                <p className="text-xs text-slate-400">{checkers?.endReason ?? scrabble?.endReason ?? "Finished"}</p>

                {payload.stake > 0 ? (
                  <div className="mx-auto max-w-md rounded-lg border border-white/10 bg-[#0B0E14] p-3 text-xs">
                    <p className="font-semibold text-[#D4A359]">
                      Settlement: {payload.settlementStatus} · Fee {payload.commission.toLocaleString()} TRC
                    </p>
                    {payload.payouts ? (
                      <div className="mt-1 space-y-0.5 text-slate-300">
                        {Object.entries(payload.payouts).map(([uid, amt]) => {
                          const p = payload.players.find((pl) => pl.userId === uid);
                          return (
                            <p key={uid} className="font-mono">
                              {p?.displayName ?? uid.slice(0, 8)}: +{amt.toLocaleString()} TRC
                            </p>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                ) : null}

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
                    <Download className="h-3.5 w-3.5" /> Export Notation
                  </button>
                  <Link
                    href={`/games/${game}/rooms`}
                    className="rounded-lg bg-[#D4A359] px-5 py-2 text-xs font-semibold text-[#0C0F14]"
                  >
                    Return to Lobby
                  </Link>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* Right Column: Social, Stickers, TRC Gifting & Match Info */}
        <div className="order-3 space-y-4">
          <div className="flex h-full flex-col overflow-hidden rounded-xl border border-white/10 bg-[#131820]">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">Table Social &amp; Gifts</h3>
                <p className="text-xs text-slate-400">
                  {watching ? "Spectator & broadcast rail" : "Table chat · Never touches game state"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const url = `${window.location.origin}/games/${game}/spectate/${matchId}`;
                  navigator.clipboard?.writeText(url).catch(() => {});
                  setCopiedShare(true);
                  window.setTimeout(() => setCopiedShare(false), 1800);
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/10 hover:text-white"
              >
                {copiedShare ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
                <span>{copiedShare ? "Copied" : "Share"}</span>
              </button>
            </div>

            {giftFeedback ? (
              <div className="border-b border-emerald-500/30 bg-emerald-950/50 px-3 py-2 text-xs text-emerald-200">{giftFeedback}</div>
            ) : null}

            <div className="max-h-64 min-h-[160px] flex-1 space-y-2 overflow-y-auto px-4 py-3 text-xs">
              {payload.social.length === 0 ? (
                <p className="py-8 text-center text-slate-500">No table messages yet. Say hello or react cleanly.</p>
              ) : (
                payload.social.map((m) => (
                  <div key={m.id} className="leading-relaxed">
                    {m.kind === "emoji" || m.kind === "sticker" ? (
                      <p className="text-slate-300">
                        <strong className="text-slate-100">{m.senderName}</strong>{" "}
                        <span className="text-slate-400">({m.senderRole})</span>{" "}
                        <span>{m.kind === "sticker" ? TABLE_STICKER_PRESETS.find((s) => s.id === m.body)?.emoji ?? m.body : m.body}</span>
                      </p>
                    ) : (
                      <div>
                        <strong className="text-slate-200">{m.senderName}</strong>
                        <span className="mx-1 text-slate-500">·</span>
                        <span className="capitalize text-slate-500">{m.senderRole}</span>
                        <p className="break-words text-slate-300">{m.body}</p>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="space-y-1.5 border-t border-white/10 bg-[#0F131A] px-3 py-2">
              <div className="flex items-center justify-between gap-1">
                {QUICK_REACTION_EMOJIS.map((opt) => (
                  <button
                    key={opt.emoji}
                    type="button"
                    disabled={!signedIn || (watching && !payload.allowSpectatorChat)}
                    onClick={() => void sendSocial({ kind: "emoji", body: opt.emoji })}
                    title={opt.label}
                    className="flex h-8 w-8 items-center justify-center rounded-md text-sm hover:bg-white/10 disabled:opacity-40"
                  >
                    {opt.emoji}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!signedIn || (watching && !payload.allowSpectatorChat)}
                  onClick={() => setShowStickers((v) => !v)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 disabled:opacity-40"
                >
                  <Smile className="h-3.5 w-3.5" /> Stickers
                </button>
                <button
                  type="button"
                  disabled={!canSendGift}
                  onClick={() => {
                    if (!giftRecipientId && giftOptions[0]) setGiftRecipientId(giftOptions[0].userId);
                    setGiftModalOpen(true);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#D4A359]/15 px-2.5 py-1.5 text-xs font-medium text-[#D4A359] hover:bg-[#D4A359]/25 disabled:opacity-40"
                >
                  <Gift className="h-3.5 w-3.5" /> Send Gift
                </button>
              </div>
            </div>

            {showStickers ? (
              <div className="grid grid-cols-2 gap-1.5 border-t border-white/10 bg-[#0D1117] p-2.5">
                {TABLE_STICKER_PRESETS.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setShowStickers(false);
                      void sendSocial({ kind: "sticker", body: st.id });
                    }}
                    className="rounded-lg bg-white/5 px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-white/10"
                  >
                    <span className="mr-1.5">{st.emoji}</span>
                    {st.label}
                  </button>
                ))}
              </div>
            ) : null}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = chatText.trim();
                if (!clean) return;
                setChatText("");
                void sendSocial({ kind: "chat", body: clean });
              }}
              className="flex items-center gap-2 border-t border-white/10 bg-[#11161E] p-2.5"
            >
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                disabled={!signedIn || (watching && !payload.allowSpectatorChat)}
                placeholder={
                  !signedIn
                    ? "Sign in to chat"
                    : watching && !payload.allowSpectatorChat
                      ? "Spectator chat disabled"
                      : "Write a message…"
                }
                className="flex-1 rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!signedIn || !chatText.trim() || (watching && !payload.allowSpectatorChat)}
                aria-label="Send chat message"
                className="rounded-lg bg-[#D4A359] p-2 text-[#0C0F14] hover:bg-[#E2B56E] disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>

          {scrabble ? (
            <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#131820] p-4 text-xs text-slate-400">
              <div className="flex items-center gap-2 font-medium text-slate-200">
                <BookOpen className="h-3.5 w-3.5 text-[#D4A359]" />
                <span>{dictionary.name}</span>
              </div>
              <p>
                Version {dictionary.version} · {dictionary.getWordCount().toLocaleString()} words loaded
              </p>
            </div>
          ) : null}

          {!watching ? (
            <div className="rounded-xl border border-white/10 bg-[#131820] p-3 text-xs">
              <button
                type="button"
                onClick={() => setDisputeOpen((o) => !o)}
                className="font-semibold text-slate-300 hover:text-white"
              >
                {disputeOpen ? "Close match report" : "Report an issue / open dispute"}
              </button>
              {disputeOpen ? (
                <form onSubmit={submitDispute} className="mt-2 space-y-2">
                  <textarea
                    rows={2}
                    value={disputeNote}
                    onChange={(e) => setDisputeNote(e.target.value)}
                    placeholder="Describe what happened cleanly…"
                    className="w-full rounded-lg border border-white/10 bg-[#0B0E14] p-2 text-xs text-white"
                  />
                  <button type="submit" className="rounded-md bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15">
                    Submit to Staff
                  </button>
                </form>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* Blank Tile Picker Modal */}
      {blankTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-white/15 bg-[#131820] p-5">
            <div>
              <h3 className="font-display text-base font-semibold text-white">Assign Blank Tile Letter</h3>
              <p className="text-xs text-slate-400">Blank tiles represent any letter A–Z and score 0 points.</p>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {ALPHABET.map((letter) => (
                <button
                  key={letter}
                  type="button"
                  onClick={() => {
                    soundEngine.playTilePlace({
                      isPremium: Boolean(scrabble && scrabble.board[blankTarget.row][blankTarget.col].premium !== "NONE"),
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

      {giftModalOpen && activeGiftRecipient.userId ? (
        <GiftPickerModal
          open
          onClose={() => setGiftModalOpen(false)}
          recipientUserId={activeGiftRecipient.userId}
          recipientName={activeGiftRecipient.name}
          recipients={giftOptions}
          contextType={game}
          contextId={matchId}
          onSuccess={(msg) => {
            setGiftFeedback(msg);
            onBalanceRefresh?.();
            window.setTimeout(() => setGiftFeedback(null), 3500);
          }}
        />
      ) : null}

      {replayTab && (checkers || scrabble) ? (
        <MatchReplayModal
          payload={
            checkers
              ? liveCheckersToReplayPayload({
                  matchId,
                  ruleset: checkers.rulesetId,
                  eventTitle: payload.roomName,
                  darkName: checkers.players[0].displayName,
                  lightName: checkers.players[1].displayName,
                  winnerColor: checkers.players.find((p) => p.id === checkers.winnerId)?.color ?? null,
                  isDraw: checkers.isDraw,
                  status: checkers.status,
                  history: checkers.history,
                })
              : liveScrabbleToReplayPayload({
                  matchId,
                  ruleset: scrabble!.ruleset,
                  dictionaryVersion: scrabble!.dictionaryVersion,
                  eventTitle: payload.roomName,
                  players: scrabble!.players.map((p) => ({ id: p.id, displayName: p.displayName, score: p.score })),
                  winnerIds: scrabble!.winnerIds,
                  isDraw: scrabble!.isDraw,
                  status: scrabble!.status,
                  history: scrabble!.history,
                })
          }
          initialTab={replayTab}
          onClose={() => setReplayTab(null)}
        />
      ) : null}
    </div>
  );
}
