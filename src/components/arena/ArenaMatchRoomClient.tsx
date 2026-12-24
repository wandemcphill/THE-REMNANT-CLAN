"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Clock, Copy, Film, Play, Radio, RefreshCw, Share2, Swords, Trophy } from "lucide-react";
import { LiveArenaSpectatorShell } from "@/components/arena/LiveArenaSpectatorShell";
import { useLiveGamePresence } from "@/components/games/LiveGamePresence";
import { canUseQuizStudio } from "@/lib/games/quiz-show-studio-adapter";
import { ShareAccomplishmentModal } from "@/components/accomplishments/ShareAccomplishmentModal";
import { CreateChallengeModal } from "@/components/challenges/CreateChallengeModal";
import { GiftPickerModal } from "@/components/gifts/GiftPickerModal";
import type { ChasePlayerIdentity } from "@/components/games/ChaseStage";
import { isCoinPusherMatchState } from "@/lib/games/coin-pusher/match";
import { isDropZoneComputer } from "@/lib/games/coin-pusher/rules";
import { dropZoneEventDetail } from "@/lib/games/coin-pusher/view";
import { PlayerProfileDrawer } from "@/components/profile/PlayerProfileDrawer";
import { ReactionBar } from "@/components/stickers/ReactionBar";
import {
  EmptyState,
  LoadingSkeleton,
  StatusBanner,
} from "@/components/ui/StatePrimitives";
import type { ArenaEventEnvelope } from "@/lib/arena/events";
import type { ProjectedMatchState, SpectatorViewMode, ViewerRole } from "@/lib/arena/projection";
import type { SpectatorStagePayload } from "@/lib/arena/spectator-shell-model";
import { useArenaPresence } from "@/lib/arena/use-arena-realtime";

interface ArenaMatchRoomClientProps {
  matchId: string;
  initialTab?: "live" | "replay";
  viewerUserId?: string;
  isStaff: boolean;
  initialReactionsMuted?: boolean;
}

interface SnapshotApiResponse {
  ok?: boolean;
  snapshot?: ProjectedMatchState;
  deltaEvents?: ArenaEventEnvelope[];
  highestSeq?: number;
  requiresFullSnapshot?: boolean;
  payloadBytes?: number;
  broadcastDelayMs?: number;
  resolvedViewerRole?: ViewerRole;
  isParticipant?: boolean;
  error?: string;
}

interface ReplayApiResponse {
  ok?: boolean;
  replayReady?: boolean;
  blockedReason?: string;
  events?: ArenaEventEnvelope[];
  error?: string;
}

function dropZoneInviteQuery(matchId: string): string {
  try {
    const code = sessionStorage.getItem(`trc-dz-invite:${matchId}`)?.trim();
    return code ? `&invite=${encodeURIComponent(code)}` : "";
  } catch {
    return "";
  }
}

function buildStageFromSnapshot(snapshot: ProjectedMatchState): SpectatorStagePayload {
  if (snapshot.gameType === "chase") {
    return { gameType: "chase", projection: snapshot };
  }
  if (snapshot.gameType === "penalty_clash") {
    return { gameType: "penalty_clash", projection: snapshot };
  }
  if (snapshot.gameType === "quiz_arena") {
    return { gameType: "quiz_arena", projection: snapshot };
  }
  if (snapshot.gameType === "quiz_game_show" && snapshot.gameShowView) {
    return {
      gameType: "quiz_game_show",
      projection: snapshot,
      view: snapshot.gameShowView,
    };
  }
  if (snapshot.gameType === "dice_race" && snapshot.diceRaceState) {
    return {
      gameType: "dice_race",
      projection: snapshot,
      state: snapshot.diceRaceState,
    };
  }
  if (snapshot.gameType === "drop_zone" && snapshot.dropZoneState) {
    return {
      gameType: "drop_zone",
      projection: snapshot,
      state: snapshot.dropZoneState,
    };
  }
  if (snapshot.gameType === "roll_and_drop" && snapshot.rollAndDropState) {
    return {
      gameType: "roll_and_drop",
      projection: snapshot,
      state: snapshot.rollAndDropState,
    };
  }
  return { gameType: snapshot.gameType, projection: snapshot, board: "projection_only" };
}

function liveActivityForArenaGame(gameType?: string | null): string | null {
  switch (gameType) {
    case "chase":
      return "chase";
    case "penalty_clash":
      return "penalty-clash";
    case "quiz_arena":
      return "quiz-arena";
    case "quiz_game_show":
      return "trc-quiz-arena";
    case "drop_zone":
    case "roll_and_drop":
      return "drop-zone";
    case "box_battle":
      return "boxing";
    case "property_tycoon":
      return "property-tycoon";
    default:
      return null;
  }
}

export function ArenaMatchRoomClient({
  matchId,
  initialTab = "live",
  viewerUserId,
  isStaff,
  initialReactionsMuted = false,
}: ArenaMatchRoomClientProps) {
  const [tab, setTab] = useState<"live" | "replay">(initialTab);
  const [mode, setMode] = useState<SpectatorViewMode>("full_broadcast");
  const [role, setRole] = useState<ViewerRole>(
    isStaff ? "host" : viewerUserId ? "contestant" : "spectator"
  );
  const [snapshot, setSnapshot] = useState<ProjectedMatchState | null>(null);
  const [broadcastDelayMs, setBroadcastDelayMs] = useState(0);
  const [serverIsParticipant, setServerIsParticipant] = useState<boolean | null>(null);
  const [events, setEvents] = useState<ArenaEventEnvelope[]>([]);
  const [lastAckSeq, setLastAckSeq] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [replayLoading, setReplayLoading] = useState(false);
  const [replayData, setReplayData] = useState<ReplayApiResponse | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [dropZoneInviteCode, setDropZoneInviteCode] = useState<string | null>(null);
  const [dropZoneInviteInput, setDropZoneInviteInput] = useState("");
  const [dropZoneJoinBusy, setDropZoneJoinBusy] = useState(false);
  const [dropZoneCopied, setDropZoneCopied] = useState<"link" | "code" | null>(null);
  const [snapshotHttpStatus, setSnapshotHttpStatus] = useState<number | null>(null);
  const [startBusy, setStartBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelFeedback, setCancelFeedback] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [hostTargetPlayerId, setHostTargetPlayerId] = useState("");
  const [profilesById, setProfilesById] = useState<Record<string, ChasePlayerIdentity>>({});
  const [drawerUserId, setDrawerUserId] = useState<string | null>(null);
  const [giftTarget, setGiftTarget] = useState<{ userId: string; name: string } | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [challengeModalOpen, setChallengeModalOpen] = useState(false);

  const lastAckRef = useRef(0);
  const hasSnapshotRef = useRef(false);
  const initial404RetriesRef = useRef(0);
  const expiredResyncKeyRef = useRef<string | null>(null);
  const audienceCount = useArenaPresence(matchId, viewerUserId);

  const fetchSnapshot = useCallback(
    async (opts?: { forceFull?: boolean }) => {
      try {
        const seqParam = opts?.forceFull ? 0 : lastAckRef.current;
        const url = `/api/arena/matches/${encodeURIComponent(matchId)}/snapshot?mode=${encodeURIComponent(mode)}&role=${encodeURIComponent(role)}&lastAckSeq=${seqParam}${dropZoneInviteQuery(matchId)}`;
        const res = await fetch(url, { cache: "no-store" });
        const data = (await res.json()) as SnapshotApiResponse;
        if (res.status === 404 && !hasSnapshotRef.current && initial404RetriesRef.current < 2) {
          initial404RetriesRef.current += 1;
          const delay = initial404RetriesRef.current * 350;
          window.setTimeout(() => {
            void fetchSnapshot({ forceFull: true });
          }, delay);
          return;
        }
        if (!res.ok || !data.snapshot) {
          setSnapshotHttpStatus(res.status);
          setError(data.error || "Unable to load Arena match snapshot.");
          return;
        }
        setSnapshotHttpStatus(res.status);
        initial404RetriesRef.current = 0;
        hasSnapshotRef.current = true;
        setError(null);
        setSnapshot(data.snapshot);
        if (typeof data.broadcastDelayMs === "number") {
          setBroadcastDelayMs(data.broadcastDelayMs);
        }
        if (typeof data.isParticipant === "boolean") {
          setServerIsParticipant(data.isParticipant);
        }
        // Keep client role aligned with server policy: staff participants cannot stay in host mode,
        // and non-participant members drop from contestant to spectator automatically.
        if (data.resolvedViewerRole && data.resolvedViewerRole !== role) {
          setRole(data.resolvedViewerRole);
        }
        const incoming = Array.isArray(data.deltaEvents) ? data.deltaEvents : [];
        setEvents((prev) => {
          if (data.requiresFullSnapshot || seqParam === 0) return incoming;
          const byId = new Map(prev.map((event) => [event.eventId, event]));
          for (const event of incoming) byId.set(event.eventId, event);
          return [...byId.values()].sort((a, b) => a.seq - b.seq);
        });
        const nextSeq = typeof data.highestSeq === "number" ? data.highestSeq : data.snapshot.seq;
        lastAckRef.current = nextSeq;
        setLastAckSeq(nextSeq);
      } catch {
        setError("Network error while syncing Arena match state.");
      } finally {
        setLoading(false);
      }
    },
    [matchId, mode, role]
  );

  const fetchReplay = useCallback(async () => {
    setReplayLoading(true);
    try {
      const url = `/api/arena/matches/${encodeURIComponent(matchId)}/replay?mode=${encodeURIComponent(mode)}${dropZoneInviteQuery(matchId)}`;
      const res = await fetch(url, { cache: "no-store" });
      const data = (await res.json()) as ReplayApiResponse;
      setReplayData(data);
    } catch {
      setReplayData({ ok: false, error: "Network error while loading fair replay." });
    } finally {
      setReplayLoading(false);
    }
  }, [matchId, mode]);

  useEffect(() => {
    try {
      const urlCode =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("invite")?.trim() || null
          : null;
      if (urlCode) {
        sessionStorage.setItem(`trc-dz-invite:${matchId}`, urlCode);
        setDropZoneInviteCode(urlCode);
        return;
      }
      const code = sessionStorage.getItem(`trc-dz-invite:${matchId}`);
      setDropZoneInviteCode(code);
    } catch {
      setDropZoneInviteCode(null);
    }
  }, [matchId]);

  useEffect(() => {
    setLoading(true);
    lastAckRef.current = 0;
    void fetchSnapshot({ forceFull: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, mode, role]);

  useEffect(() => {
    if (tab === "replay") {
      void fetchReplay();
    }
  }, [tab, fetchReplay]);

  // Live question countdown & automatic one-shot resync after the question deadline closes.
  const activeClosesAt = snapshot?.chaseView
    ? snapshot.chaseView.phase === "question_revealed"
      ? (snapshot.chaseView.activeTurn?.revealed?.revealAutoAdvanceAtMs ?? 0)
      : (snapshot.chaseView.activeTurn?.turnClosesAtMs ?? 0)
    : (snapshot?.activeQuestion?.closesAtMs ?? 0);
  const activeQuestionId = snapshot?.chaseView?.activeTurn
    ? `chase-t${snapshot.chaseView.activeTurn.turnNumber}-${snapshot.chaseView.phase}`
    : (snapshot?.activeQuestion?.questionId ?? null);
  const activeAnswerRevealed = snapshot?.chaseView
    ? snapshot.chaseView.phase === "completed"
    : Boolean(snapshot?.activeQuestion?.answerRevealed);
  const snapshotStatus = snapshot?.status;

  useEffect(() => {
    if (
      snapshotStatus !== "live" ||
      !activeQuestionId ||
      activeAnswerRevealed ||
      !(activeClosesAt > 0)
    ) {
      setSecondsLeft(null);
      return;
    }

    const resyncKey = `${activeQuestionId}:${activeClosesAt}`;
    const tick = () => {
      const remainingMs = activeClosesAt - Date.now();
      const nextSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
      setSecondsLeft(nextSeconds);
      if (remainingMs <= 0 && expiredResyncKeyRef.current !== resyncKey) {
        expiredResyncKeyRef.current = resyncKey;
        window.setTimeout(() => {
          void fetchSnapshot({ forceFull: true });
        }, 250);
      }
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [snapshotStatus, activeQuestionId, activeAnswerRevealed, activeClosesAt, fetchSnapshot]);

  const handleDispatchAction = useCallback(
    async (action: Record<string, unknown>) => {
      setActionBusy(true);
      setActionFeedback(null);
      try {
        const clientActionId = `act-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const res = await fetch(`/api/arena/matches/${encodeURIComponent(matchId)}/actions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientActionId,
            lowDataMode: mode === "low_data",
            action,
          }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string; highestSeq?: number };
        if (!res.ok) {
          setActionFeedback(data.error || "Action rejected by Arena server.");
          return;
        }
        setActionFeedback(`Action accepted (Seq #${data.highestSeq ?? "?"}).`);
        await fetchSnapshot({ forceFull: true });
      } catch {
        setActionFeedback("Network error while dispatching action.");
      } finally {
        setActionBusy(false);
      }
    },
    [matchId, mode, fetchSnapshot]
  );

  const handleStartMatch = useCallback(async () => {
    if (!isStaff || startBusy) return;
    setStartBusy(true);
    setActionFeedback(null);
    try {
      const res = await fetch(`/api/arena/matches/${encodeURIComponent(matchId)}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientActionId: `start-ui-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; highestSeq?: number };
      if (!res.ok) {
        setActionFeedback(data.error || "Could not start scheduled match.");
        return;
      }
      setActionFeedback(`Match is live (Seq #${data.highestSeq ?? "?"}).`);
      await fetchSnapshot({ forceFull: true });
    } catch {
      setActionFeedback("Network error while starting the match.");
    } finally {
      setStartBusy(false);
    }
  }, [isStaff, startBusy, matchId, fetchSnapshot]);

  const matchCompleted = snapshot?.status === "completed";
  const matchCancelled = snapshot?.status === "cancelled";
  const matchScheduled = snapshot?.status === "scheduled";
  const matchTerminal = matchCompleted || matchCancelled;
  const matchOpen = snapshot?.status === "live" || matchScheduled;

  const inferredParticipant = Boolean(
    viewerUserId &&
      snapshot &&
      (Object.prototype.hasOwnProperty.call(snapshot.scores, viewerUserId) ||
        snapshot.penaltyRound?.shooterId === viewerUserId ||
        snapshot.penaltyRound?.keeperId === viewerUserId)
  );
  const isParticipant = serverIsParticipant ?? inferredParticipant;
  const liveActivityId = liveActivityForArenaGame(snapshot?.gameType);
  useLiveGamePresence(
    liveActivityId,
    Boolean(liveActivityId && tab === "live" && snapshotStatus === "live" && isParticipant),
  );

  // Keep default host target player populated for staff unlock/award controls.
  const participantIds = useMemo(
    () =>
      snapshot
        ? Array.from(
            new Set([
              ...Object.keys(snapshot.scores),
              ...Object.keys(snapshot.chaseView?.cumulativeScores ?? {}),
              ...(snapshot.penaltyRound
                ? [snapshot.penaltyRound.shooterId, snapshot.penaltyRound.keeperId]
                : []),
            ]),
          )
        : [],
    [snapshot],
  );

  const playerNames = useMemo(() => {
    const out: Record<string, string> = {};
    if (snapshot?.gameType === "drop_zone" && isCoinPusherMatchState(snapshot.dropZoneState)) {
      for (const seat of snapshot.dropZoneState.seats) {
        out[seat.playerId] = seat.displayName;
      }
    }
    for (const [id, prof] of Object.entries(profilesById)) {
      const name = prof.display_name || prof.username;
      if (name) out[id] = name;
    }
    return out;
  }, [profilesById, snapshot]);

  const participantKey = useMemo(
    () => participantIds.filter((id) => !isDropZoneComputer(id)).join(","),
    [participantIds],
  );
  useEffect(() => {
    if (!participantKey) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/profiles/batch?ids=${encodeURIComponent(participantKey)}`,
          { cache: "no-store" },
        );
        const json = (await res.json()) as { profiles?: ChasePlayerIdentity[] };
        if (cancelled || !Array.isArray(json.profiles)) return;
        const map: Record<string, ChasePlayerIdentity> = {};
        for (const prof of json.profiles) {
          map[prof.id] = prof;
        }
        setProfilesById(map);
      } catch {
        // Keep fallback short IDs on transient fetch errors
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [participantKey]);

  const activeHostCandidates = useMemo(
    () =>
      participantIds.filter(
        (pid) => !isDropZoneComputer(pid) && !(snapshot?.eliminatedUserIds ?? []).includes(pid),
      ),
    [participantIds, snapshot?.eliminatedUserIds],
  );

  useEffect(() => {
    const pool = activeHostCandidates.length > 0 ? activeHostCandidates : participantIds;
    if (pool.length > 0 && (!hostTargetPlayerId || !pool.includes(hostTargetPlayerId))) {
      setHostTargetPlayerId(pool[0]);
    }
  }, [hostTargetPlayerId, activeHostCandidates, participantIds]);

  const giftRecipients = useMemo(
    () =>
      participantIds
        .filter((id) => id !== viewerUserId && !isDropZoneComputer(id))
        .map((id) => ({
          userId: id,
          name: playerNames[id] || id.slice(0, 8),
        })),
    [participantIds, viewerUserId, playerNames],
  );

  const handleDropZoneSitDown = useCallback(
    async (explicitCode?: string) => {
      const code = (explicitCode ?? dropZoneInviteCode ?? "").trim();
      setDropZoneJoinBusy(true);
      setActionFeedback(null);
      try {
        if (code) {
          try {
            sessionStorage.setItem(`trc-dz-invite:${matchId}`, code);
          } catch {
            // Private browsing can block storage.
          }
          setDropZoneInviteCode(code);
        }
        const res = await fetch("/api/arena/drop-zone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "join",
            matchId,
            ...(code ? { inviteCode: code } : {}),
          }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          setActionFeedback(data.error || "Could not sit down at this Drop Zone table.");
          return;
        }
        setRole("contestant");
        setError(null);
        await fetchSnapshot({ forceFull: true });
      } catch {
        setActionFeedback("Network error while joining Drop Zone table.");
      } finally {
        setDropZoneJoinBusy(false);
      }
    },
    [dropZoneInviteCode, fetchSnapshot, matchId],
  );

  const handleCopyDropZone = useCallback(
    async (kind: "link" | "code", value: string) => {
      try {
        await navigator.clipboard.writeText(value);
        setDropZoneCopied(kind);
        window.setTimeout(() => setDropZoneCopied((cur) => (cur === kind ? null : cur)), 2000);
      } catch {
        setActionFeedback(`${kind === "link" ? "Invite link" : "Invite code"}: ${value}`);
      }
    },
    [],
  );

  // Shootout players leave by forfeiting inside the match room; only staff may cancel them.
  const canCancelMatch = Boolean(
    viewerUserId && matchOpen && (isStaff || isParticipant) && !(snapshot?.penaltyShootout && !isStaff),
  );
  const canForfeitChase = Boolean(
    viewerUserId &&
      snapshot?.gameType === "chase" &&
      snapshot.status === "live" &&
      isParticipant &&
      !snapshot.eliminatedUserIds.includes(viewerUserId),
  );
  const winnerLabel = snapshot?.winnerId
    ? playerNames[snapshot.winnerId] || snapshot.winnerId.slice(0, 10)
    : null;
  const mySubmission = viewerUserId ? snapshot?.submissions?.[viewerUserId] : undefined;
  const hasSubmittedCurrentQuestion = Boolean(mySubmission?.hasSubmitted);
  const isTurnAnsweringMe = Boolean(
    viewerUserId &&
      snapshot?.gameType === "quiz_game_show" &&
      (snapshot.gameShowMeta?.phase === "turn_question" ||
        snapshot.gameShowMeta?.phase === "final_duel") &&
      snapshot.gameShowMeta.activeTurnUserId === viewerUserId,
  );
  const isBuzzWindowOpen = Boolean(
    viewerUserId &&
      snapshot?.gameType === "quiz_game_show" &&
      snapshot.gameShowMeta?.phase === "buzz_open" &&
      snapshot.gameShowMeta.activeTurnUserId !== viewerUserId &&
      !(snapshot.eliminatedUserIds ?? []).includes(viewerUserId),
  );
  // The Eko Prime Arena studio stage carries the contestant answer/buzz controls for live quiz shows.
  const quizStudioInteractive = Boolean(
    snapshot?.gameType === "quiz_game_show" &&
      snapshot.status === "live" &&
      role === "contestant" &&
      isParticipant &&
      snapshot.gameShowView &&
      canUseQuizStudio(snapshot.gameShowView),
  );
  const isBuzzAnsweringMe = Boolean(
    viewerUserId &&
      snapshot?.gameType === "quiz_game_show" &&
      snapshot.gameShowMeta?.phase === "buzz_answering" &&
      snapshot.gameShowMeta.activeBuzzerUserId === viewerUserId
  );

  const handleCancelMatch = useCallback(async () => {
    if (!canCancelMatch || cancelBusy) return;
    const dropZoneTable = snapshot?.gameType === "drop_zone";
    const confirmed = window.confirm(
      dropZoneTable
        ? "Leave this Drop Zone table? The match ends for the seats at it."
        : isStaff && !isParticipant
          ? "Cancel this Arena match for all players? Queue holds will release."
          : "Abandon this Arena match? You and opponents leave; queue holds release so you can requeue."
    );
    if (!confirmed) return;
    setCancelBusy(true);
    setCancelFeedback(null);
    try {
      const clientActionId = `cancel-ui-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await fetch(`/api/arena/matches/${encodeURIComponent(matchId)}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientActionId,
          reason: isStaff && !isParticipant ? "staff_cancelled" : "participant_abandoned",
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        status?: string;
        cancelledNow?: boolean;
      };
      if (!res.ok) {
        setCancelFeedback(data.error || "Could not cancel this match.");
        return;
      }
      setCancelFeedback(
        data.cancelledNow === false
          ? `Match already ${data.status ?? "terminal"}.`
          : snapshot?.gameType === "drop_zone"
            ? "The Drop Zone table is closed."
            : "Match cancelled. Queue holds released — you can requeue from the lobby."
      );
      await fetchSnapshot({ forceFull: true });
    } catch {
      setCancelFeedback("Network error while cancelling the match.");
    } finally {
      setCancelBusy(false);
    }
  }, [canCancelMatch, cancelBusy, fetchSnapshot, isParticipant, isStaff, matchId, snapshot?.gameType]);

  const canActAsHost = Boolean(viewerUserId && isStaff && !isParticipant);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/arena"
          className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-zinc-300 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Arena lobby
        </Link>

        <div className="flex max-w-full flex-wrap items-center gap-2">
          {isStaff ? (
            <Link
              href="/admin/arena-preview"
              className="trc-btn-quiet inline-flex min-h-11 items-center px-3 text-xs"
            >
              Rehearsal studio
            </Link>
          ) : null}
          <div
            role="group"
            aria-label="Match view"
            className="inline-flex rounded-xl border border-white/10 bg-white/5 p-0.5 text-xs"
          >
            <button
              type="button"
              onClick={() => setTab("live")}
              className={`inline-flex min-h-10 items-center gap-1 rounded-lg px-3 py-2 font-semibold transition ${
                tab === "live" ? "bg-[var(--trc-flame)] text-white" : "text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
              }`}
            >
              <Radio className="h-3.5 w-3.5" /> Live
            </button>
            <button
              type="button"
              onClick={() => setTab("replay")}
              className={`inline-flex min-h-10 items-center gap-1 rounded-lg px-3 py-2 font-semibold transition ${
                tab === "replay" ? "bg-[var(--trc-flame)] text-white" : "text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
              }`}
            >
              <Film className="h-3.5 w-3.5" /> Replay
            </button>
          </div>

          {viewerUserId ? (
            <div
              role="group"
              aria-label="Viewer role"
              className="inline-flex max-w-full overflow-x-auto rounded-xl border border-white/10 bg-white/5 p-0.5 text-xs"
            >
              <button
                type="button"
                onClick={() => setRole("spectator")}
                className={`min-h-10 rounded-lg px-2.5 py-2 font-semibold transition ${
                  role === "spectator" ? "bg-white/15 text-white" : "text-zinc-400 hover:text-white"
                }`}
              >
                Spectator
              </button>
              {isParticipant || snapshot === null ? (
                <button
                  type="button"
                  onClick={() => setRole("contestant")}
                  className={`min-h-10 rounded-lg px-2.5 py-2 font-semibold transition ${
                    role === "contestant"
                      ? "bg-white/15 text-white"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Contestant
                </button>
              ) : null}
              {canActAsHost ? (
                <button
                  type="button"
                  onClick={() => setRole("host")}
                  className={`min-h-10 rounded-lg px-2.5 py-2 font-semibold transition ${
                    role === "host"
                      ? "bg-[var(--trc-flame)]/20 text-[var(--trc-flame)]"
                      : "text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
                  }`}
                >
                  Host
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {tab === "live" ? (
        <>
          {loading && !snapshot ? (
            <LoadingSkeleton rows={5} className="rounded-2xl" />
          ) : error && !snapshot ? (
            <div className="space-y-3">
              <StatusBanner tone="error" title="Match sync failed" message={error} />
              {snapshotHttpStatus === 403 && /private/i.test(error) ? (
                <div className="trc-sheet space-y-3 rounded-2xl border border-[var(--trc-gold)]/40 p-4">
                  <p className="text-sm font-semibold text-white">Private Drop Zone room</p>
                  <p className="text-xs text-[var(--trc-ink-muted)]">
                    Enter the invite code from the room host to watch or take the open seat.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={dropZoneInviteInput}
                      onChange={(e) => setDropZoneInviteInput(e.target.value)}
                      placeholder="Invite code"
                      aria-label="Private Drop Zone invite code"
                      className="trc-field min-h-11 flex-1 font-mono tracking-wider"
                    />
                    <button
                      type="button"
                      disabled={!dropZoneInviteInput.trim()}
                      onClick={() => {
                        const code = dropZoneInviteInput.trim();
                        if (!code) return;
                        try {
                          sessionStorage.setItem(`trc-dz-invite:${matchId}`, code);
                        } catch {
                          // Ignore storage failures
                        }
                        setDropZoneInviteCode(code);
                        setError(null);
                        void fetchSnapshot({ forceFull: true });
                      }}
                      className="trc-btn-quiet min-h-11 px-4 text-xs disabled:opacity-50"
                    >
                      Unlock room
                    </button>
                    {viewerUserId ? (
                      <button
                        type="button"
                        disabled={!dropZoneInviteInput.trim() || dropZoneJoinBusy}
                        onClick={() => void handleDropZoneSitDown(dropZoneInviteInput.trim())}
                        className="trc-gold-btn min-h-11 rounded-xl px-4 text-xs disabled:opacity-50"
                      >
                        {dropZoneJoinBusy ? "Joining…" : "Sit down with code"}
                      </button>
                    ) : (
                      <Link
                        href={`/auth?mode=login&next=${encodeURIComponent(`/arena/${matchId}${dropZoneInviteInput.trim() ? `?invite=${dropZoneInviteInput.trim()}` : ""}`)}`}
                        className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-4 text-xs"
                      >
                        Sign in to join
                      </Link>
                    )}
                  </div>
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => void fetchSnapshot({ forceFull: true })}
                className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs"
              >
                Retry sync
              </button>
            </div>
          ) : snapshot ? (
            <div className="space-y-4">
              {matchScheduled ? (
                <section
                  className="trc-sheet flex flex-wrap items-center justify-between gap-3 rounded-2xl border-[var(--trc-flame)]/35 bg-[var(--trc-flame)]/8 p-4"
                  aria-label="Scheduled match status"
                >
                  <div className="space-y-1">
                    <p className="text-xs font-bold uppercase tracking-wider text-[var(--trc-flame)]">
                      Scheduled match
                    </p>
                    <p className="text-sm font-semibold text-[var(--trc-ink)]">
                      Waiting for a host to start this Arena room
                    </p>
                    <p className="text-xs text-[var(--trc-ink-muted)]">
                      Questions and competitive actions remain locked until the match transitions to live.
                    </p>
                  </div>
                  {isStaff ? (
                    <button
                      type="button"
                      disabled={startBusy}
                      onClick={() => void handleStartMatch()}
                      className="trc-btn-primary inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 text-xs disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {startBusy ? "Starting…" : "Start match"}
                    </button>
                  ) : null}
                </section>
              ) : null}

              {matchTerminal ? (
                <section
                  className={`trc-sheet rounded-2xl p-4 sm:p-5 ${
                    matchCancelled
                      ? "border-[var(--trc-border)] bg-[var(--trc-surface-elevated)]"
                      : "border-[var(--trc-mint)]/35 bg-emerald-500/10"
                  }`}
                  aria-label="Match result"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p
                        className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${
                          matchCancelled ? "text-zinc-300" : "text-emerald-200"
                        }`}
                      >
                        <Trophy className="h-3.5 w-3.5" />{" "}
                        {matchCancelled ? "Match cancelled" : "Match completed"}
                      </p>
                      <p className="font-display text-base font-bold text-white sm:text-lg">
                        {matchCancelled
                          ? "Queue holds released — requeue when ready"
                          : winnerLabel
                            ? `Winner recorded · ${winnerLabel}`
                            : "Final scoreboard locked"}
                      </p>
                      <p className="text-xs text-zinc-400">
                        {matchCancelled
                          ? "This match ended before completion. Any active queue holds have been cleared."
                          : "Open Fair Replay for the released timeline. Unreleased spoilers stay hidden until the server clears them."}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {!matchCancelled && isParticipant ? (
                        <button
                          type="button"
                          onClick={() => setShareModalOpen(true)}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                        >
                          <Share2 className="h-3.5 w-3.5" /> Share Accomplishment
                        </button>
                      ) : null}
                      {!matchCancelled && viewerUserId ? (
                        <button
                          type="button"
                          onClick={() => setChallengeModalOpen(true)}
                          className="trc-gold-btn inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 text-xs"
                        >
                          <Swords className="h-3.5 w-3.5" /> Challenge Rematch
                        </button>
                      ) : null}
                      <Link
                        href={
                          snapshot?.gameType === "chase"
                            ? "/chase"
                            : snapshot?.gameType === "drop_zone"
                              ? "/arena/drop-zone"
                              : "/arena"
                        }
                        className="trc-btn-quiet inline-flex min-h-11 items-center rounded-xl px-4 text-xs"
                      >
                        Queue again
                      </Link>
                      {!matchCancelled ? (
                        <button
                          type="button"
                          onClick={() => setTab("replay")}
                          className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs"
                        >
                          Open replay
                        </button>
                      ) : null}
                    </div>
                  </div>
                </section>
              ) : null}

              {cancelFeedback ? (
                <StatusBanner
                  tone={
                    cancelFeedback.startsWith("Match cancelled") || cancelFeedback.includes("already")
                      ? "success"
                      : "error"
                  }
                  title="Match cancel"
                  message={cancelFeedback}
                />
              ) : null}

              {actionFeedback &&
              !(
                snapshot?.gameType === "drop_zone" &&
                actionFeedback.startsWith("Action accepted")
              ) ? (
                <StatusBanner
                  tone={
                    actionFeedback.startsWith("Action accepted") ||
                    actionFeedback.startsWith("Match is live") ||
                    actionFeedback.startsWith("Sent ") ||
                    actionFeedback.startsWith("Gifted ")
                      ? "success"
                      : "error"
                  }
                  message={actionFeedback}
                />
              ) : null}

              {canCancelMatch && snapshot.gameType !== "drop_zone" ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-400/25 bg-rose-950/20 p-3 sm:p-4">
                  <p className="max-w-xl text-xs leading-relaxed text-zinc-300">
                    Stuck or leaving early?{" "}
                    {isStaff && !isParticipant
                      ? "Staff can cancel the match for everyone."
                      : canForfeitChase
                        ? "Forfeit concedes your seat cleanly without interrupting other CHASE players, or abandon cancels the room."
                        : "Abandon releases your queue hold so you can join a new Arena match."}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {canForfeitChase && viewerUserId ? (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => {
                          if (
                            !window.confirm(
                              "Forfeit your seat in this CHASE match? Remaining players continue and standings update.",
                            )
                          ) {
                            return;
                          }
                          void handleDispatchAction({
                            gameType: "chase",
                            type: "forfeit",
                            userId: viewerUserId,
                          });
                        }}
                        className="trc-btn-quiet inline-flex min-h-11 items-center border-amber-400/40 px-4 text-xs text-amber-100 disabled:opacity-50"
                      >
                        Forfeit CHASE seat
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={cancelBusy}
                      onClick={() => void handleCancelMatch()}
                      className="trc-btn-quiet inline-flex min-h-11 items-center border-rose-400/40 px-4 text-xs text-rose-100 disabled:opacity-50"
                    >
                      {cancelBusy
                        ? "Cancelling…"
                        : isStaff && !isParticipant
                          ? "Cancel match"
                          : "Abandon match"}
                    </button>
                  </div>
                </div>
              ) : null}

              {error ? (
                <StatusBanner tone="warning" title="Sync warning" message={error} />
              ) : null}

              {snapshot.gameType === "drop_zone" &&
              snapshot.dropZoneState?.quizEnabled &&
              snapshot.activeQuestion ? (
                <section
                  data-testid="drop-zone-question"
                  className="rounded-2xl border border-[#D4AF37]/45 bg-gradient-to-br from-[#17152B] via-[#0C1530] to-[#07101F] p-5 shadow-lg"
                  aria-labelledby="drop-zone-question-title"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-[#F5D77B]">
                      Drop Zone Quiz · Question {snapshot.dropZoneState?.quizQuestionIndex !== undefined
                        ? snapshot.dropZoneState.quizQuestionIndex + 1
                        : snapshot.round}
                    </span>
                    <span className="text-xs font-semibold text-slate-300">
                      {snapshot.activeQuestion.answerRevealed
                        ? "Question resolved"
                        : secondsLeft !== null
                          ? `${secondsLeft}s left`
                          : "Answer before the timer runs out"}
                    </span>
                  </div>
                  <h2 id="drop-zone-question-title" className="mt-3 text-lg font-black leading-snug text-white sm:text-xl">
                    {snapshot.activeQuestion.prompt}
                  </h2>
                  <p className="mt-1 text-xs text-slate-300">
                    Answer correctly to earn one coin push. A wrong answer passes this same question to your opponent.
                  </p>
                  {snapshot.activeQuestion.answerRevealed ? (
                    <div className="mt-4 rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3">
                      <p className="text-sm font-bold text-emerald-200">
                        Correct answer: {snapshot.activeQuestion.options[snapshot.activeQuestion.correctIndex ?? -1] ?? "Revealed"}
                      </p>
                      {snapshot.activeQuestion.explanation ? (
                        <p className="mt-1 text-xs leading-relaxed text-emerald-100/85">{snapshot.activeQuestion.explanation}</p>
                      ) : null}
                      <p className="mt-2 text-xs font-semibold text-white">
                        {snapshot.dropZoneState?.phase === "awaiting_drop"
                          ? (snapshot.dropZoneState?.activeQuizPlayerId === viewerUserId
                            ? "You earned the push. Release your coin on the pusher."
                            : "The answering player earned the coin push.")
                          : snapshot.dropZoneState?.phase === "computer_aiming"
                            ? "The computer answered correctly and is preparing its coin push."
                            : "The question has been resolved."}
                      </p>
                    </div>
                  ) : (
                    <>
                      {snapshot.dropZoneState?.lastIncorrectAnswererId === viewerUserId ? (
                        <p className="mt-3 rounded-lg bg-rose-400/10 px-3 py-2 text-xs font-bold text-rose-100">
                          Your answer was incorrect. The same question has passed to your opponent.
                        </p>
                      ) : snapshot.dropZoneState?.phase === "awaiting_opponent_answer" &&
                      snapshot.dropZoneState?.activeQuizPlayerId === viewerUserId ? (
                        <p className="mt-3 rounded-lg bg-amber-400/10 px-3 py-2 text-xs font-bold text-amber-100">
                          Your opponent missed it. The same question is now yours to answer.
                        </p>
                      ) : snapshot.dropZoneState?.phase === "computer_answering" ? (
                        <p className="mt-3 rounded-lg bg-sky-400/10 px-3 py-2 text-xs font-bold text-sky-100">
                          Your opponent is considering the question…
                        </p>
                      ) : null}
                      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {snapshot.activeQuestion.options.map((option, index) => {
                          const canAnswer =
                            Boolean(viewerUserId) &&
                            isParticipant &&
                            role === "contestant" &&
                            snapshot.dropZoneState?.activeQuizPlayerId === viewerUserId &&
                            (snapshot.dropZoneState?.phase === "awaiting_answer" ||
                              snapshot.dropZoneState?.phase === "awaiting_opponent_answer");
                          return (
                            <button
                              key={`${snapshot.activeQuestion?.questionId}-${index}`}
                              type="button"
                              disabled={!canAnswer || actionBusy}
                              onClick={() => {
                                if (!viewerUserId || !snapshot.activeQuestion) return;
                                void handleDispatchAction({
                                  gameType: "drop_zone",
                                  type: "submit_answer",
                                  playerId: viewerUserId,
                                  questionId: snapshot.activeQuestion.questionId,
                                  selectedIndex: index,
                                });
                              }}
                              className="min-h-12 rounded-xl border border-white/15 bg-[#101D3C] px-4 py-3 text-left text-sm font-semibold text-white transition hover:border-[#D4AF37] hover:bg-[#1B2B52] disabled:cursor-not-allowed disabled:opacity-55"
                            >
                              <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-md bg-white/10 text-[11px] font-black text-[#F5D77B]">
                                {String.fromCharCode(65 + index)}
                              </span>
                              {option}
                            </button>
                          );
                        })}
                      </div>
                      {!isParticipant || role !== "contestant" ? (
                        <p className="mt-3 text-[11px] text-slate-400">You are watching this question. Only the active player can submit an answer.</p>
                      ) : snapshot.dropZoneState?.activeQuizPlayerId !== viewerUserId ? (
                        <p className="mt-3 text-[11px] text-slate-400">Waiting for the active player to answer.</p>
                      ) : null}
                    </>
                  )}
                </section>
              ) : null}

              {snapshot.gameType === "drop_zone" &&
              dropZoneInviteCode &&
              snapshot.status !== "completed" &&
              snapshot.status !== "cancelled" ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--trc-gold)]/40 bg-black/30 px-4 py-3 text-sm text-white">
                  <p>
                    Private room code: <strong className="font-mono tracking-wider">{dropZoneInviteCode}</strong>
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyDropZone(
                          "code",
                          dropZoneInviteCode,
                        )
                      }
                      className="trc-btn-quiet inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs"
                    >
                      {dropZoneCopied === "code" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      {dropZoneCopied === "code" ? "Code copied" : "Copy code"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const origin = typeof window !== "undefined" ? window.location.origin : "";
                        void handleCopyDropZone(
                          "link",
                          `${origin}/arena/${encodeURIComponent(matchId)}?invite=${encodeURIComponent(dropZoneInviteCode)}`,
                        );
                      }}
                      className="trc-gold-btn inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs"
                    >
                      {dropZoneCopied === "link" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {dropZoneCopied === "link" ? "Invite link copied" : "Copy invite link"}
                    </button>
                  </div>
                </div>
              ) : null}

              {snapshot.gameType === "drop_zone" &&
              isCoinPusherMatchState(snapshot.dropZoneState) &&
              snapshot.dropZoneState.openSeat &&
              !isParticipant &&
              snapshot.status !== "completed" &&
              snapshot.status !== "cancelled" ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-50">
                  <div>
                    <p className="font-semibold">Open Drop Zone seat available</p>
                    <p className="text-xs text-emerald-100/80">
                      This table has a seat waiting. Take the second seat to play on the shared coin bed.
                    </p>
                  </div>
                  {viewerUserId ? (
                    <button
                      type="button"
                      disabled={dropZoneJoinBusy}
                      onClick={() => void handleDropZoneSitDown()}
                      className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-4 text-xs disabled:opacity-50"
                    >
                      {dropZoneJoinBusy ? "Sitting down…" : "Sit down & play"}
                    </button>
                  ) : (
                    <Link
                      href={`/auth?mode=login&next=${encodeURIComponent(`/arena/${matchId}${dropZoneInviteCode ? `?invite=${dropZoneInviteCode}` : ""}`)}`}
                      className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-4 text-xs"
                    >
                      Sign in to sit down
                    </Link>
                  )}
                </div>
              ) : null}

              <LiveArenaSpectatorShell
                title={`TRC Arena · ${snapshot.gameType.replace(/_/g, " ")}`}
                matchId={matchId}
                stage={buildStageFromSnapshot(snapshot)}
                events={events}
                lastAckSeq={lastAckSeq}
                initialMode={mode}
                viewerUserId={viewerUserId}
                playerNames={playerNames}
                profilesById={profilesById}
                audienceCount={audienceCount}
                broadcastDelayMs={broadcastDelayMs}
                secondsLeft={secondsLeft}
                actionBusy={actionBusy}
                dropZoneReadOnly={!isParticipant || role !== "contestant"}
                onDropZoneDrop={(dropPosition, slotIndex) => {
                  if (!viewerUserId) return;
                  return handleDispatchAction({
                    gameType: "drop_zone",
                    type: "drop",
                    playerId: viewerUserId,
                    dropPosition,
                    ...(slotIndex !== undefined ? { slotIndex } : {}),
                  });
                }}
                onDropZoneAck={(simulationId) => {
                  if (!viewerUserId) return;
                  void handleDispatchAction({
                    gameType: "drop_zone",
                    type: "ack_simulation",
                    playerId: viewerUserId,
                    simulationId,
                  });
                }}
                onDropZoneReleaseComputer={() => {
                  if (!viewerUserId) return;
                  void handleDispatchAction({
                    gameType: "drop_zone",
                    type: "release_computer",
                    playerId: viewerUserId,
                  });
                }}
                onModeChange={setMode}
                onRequestResync={() => void fetchSnapshot()}
                onOpenProfile={(uid) => setDrawerUserId(uid)}
                onQuizBuzz={
                  quizStudioInteractive && viewerUserId
                    ? () =>
                        void handleDispatchAction({
                          gameType: "quiz_game_show",
                          type: "press_buzzer",
                          userId: viewerUserId,
                        })
                    : undefined
                }
                onQuizAnswer={
                  quizStudioInteractive && viewerUserId
                    ? (selectedIndex, kind) =>
                        void handleDispatchAction({
                          gameType: "quiz_game_show",
                          type: kind === "buzz" ? "submit_buzz_answer" : "submit_turn_answer",
                          userId: viewerUserId,
                          selectedIndex,
                        })
                    : undefined
                }
                onPenaltySelectZone={
                  viewerUserId &&
                  role === "contestant" &&
                  isParticipant &&
                  snapshot.gameType === "penalty_clash" &&
                  snapshot.status === "live"
                    ? (zone) =>
                        void handleDispatchAction({
                          gameType: "penalty_clash",
                          type: "lock_choice",
                          userId: viewerUserId,
                          zone,
                        })
                    : undefined
                }
                onChaseHotSeat={
                  viewerUserId && role === "contestant" && isParticipant
                    ? (optionId) =>
                        void handleDispatchAction({
                          gameType: "chase",
                          type: "submit_hot_seat",
                          userId: viewerUserId,
                          optionId,
                        })
                    : undefined
                }
                onChaseChaser={
                  viewerUserId && role === "contestant" && isParticipant
                    ? (optionId) =>
                        void handleDispatchAction({
                          gameType: "chase",
                          type: "submit_chaser",
                          userId: viewerUserId,
                          optionId,
                        })
                    : undefined
                }
                onChaseAdvance={
                  viewerUserId && role === "contestant" && isParticipant
                    ? () =>
                        void handleDispatchAction({
                          gameType: "chase",
                          type: "advance_turn",
                          userId: viewerUserId,
                        })
                    : undefined
                }
                chaseReactionSlot={
                  <ReactionBar
                    matchId={matchId}
                    viewerUserId={viewerUserId}
                    initialMuted={initialReactionsMuted}
                    onOpenGiftModal={
                      giftRecipients.length > 0
                        ? () => setGiftTarget(giftRecipients[0])
                        : undefined
                    }
                  />
                }
              />

              {snapshot.gameType !== "chase" ? (
                <ReactionBar
                  matchId={matchId}
                  viewerUserId={viewerUserId}
                  initialMuted={initialReactionsMuted}
                  onOpenGiftModal={
                    giftRecipients.length > 0
                      ? () => setGiftTarget(giftRecipients[0])
                      : undefined
                  }
                />
              ) : null}

              {snapshot.gameType === "drop_zone" && canCancelMatch ? (
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={cancelBusy}
                    onClick={() => void handleCancelMatch()}
                    className="trc-btn-quiet inline-flex min-h-11 items-center border-rose-400/40 px-4 text-xs text-rose-100 disabled:opacity-50"
                  >
                    {cancelBusy ? "Leaving…" : isStaff && !isParticipant ? "Close table" : "Leave table"}
                  </button>
                </div>
              ) : null}

              {viewerUserId &&
              role === "contestant" &&
              isParticipant &&
              snapshot.status === "live" &&
              snapshot.gameType !== "chase" &&
              snapshot.gameType !== "drop_zone" &&
              !snapshot.penaltyShootout ? (
                <section className="trc-sheet trc-texture-studio space-y-3 rounded-2xl border-[var(--trc-flame)]/30 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--trc-flame)]">
                      Contestant actions
                    </h3>
                    {secondsLeft !== null ? (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] tabular-nums ${
                          secondsLeft <= 5
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-[var(--trc-surface-elevated)] text-[var(--trc-ink-muted)]"
                        }`}
                      >
                        <Clock className="h-3 w-3" /> {secondsLeft}s left
                      </span>
                    ) : null}
                  </div>
                  {(snapshot.gameType === "quiz_arena" ||
                    (snapshot.gameType === "quiz_game_show" && !quizStudioInteractive)) &&
                  snapshot.activeQuestion &&
                  !snapshot.activeQuestion.answerRevealed ? (
                    <div className="space-y-2">
                      {snapshot.gameType === "quiz_arena" && hasSubmittedCurrentQuestion ? (
                        <p className="rounded-xl border border-[var(--trc-mint)]/35 bg-emerald-500/10 px-3 py-2 text-xs text-[var(--trc-mint)]">
                          Answer locked in — waiting for opponents or timer reveal.
                        </p>
                      ) : null}
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {snapshot.gameType === "quiz_game_show" ? (
                          <button
                            type="button"
                            disabled={actionBusy || !isBuzzWindowOpen}
                            onClick={() =>
                              void handleDispatchAction({
                                gameType: "quiz_game_show",
                                type: "press_buzzer",
                                userId: viewerUserId,
                              })
                            }
                            className="trc-btn-quiet col-span-full inline-flex min-h-11 items-center justify-center px-3 text-xs font-bold disabled:opacity-50"
                          >
                            {isBuzzWindowOpen ? "Press steal buzzer!" : "Buzzer locked"}
                          </button>
                        ) : null}
                        {snapshot.activeQuestion.options.map((option, index) => (
                          <button
                            key={`${index}-${option}`}
                            type="button"
                            disabled={
                              actionBusy ||
                              (snapshot.gameType === "quiz_arena" && hasSubmittedCurrentQuestion) ||
                              (snapshot.gameType === "quiz_game_show" &&
                                !isTurnAnsweringMe &&
                                !isBuzzAnsweringMe)
                            }
                            onClick={() =>
                              void handleDispatchAction(
                                snapshot.gameType === "quiz_game_show"
                                  ? {
                                      gameType: "quiz_game_show",
                                      type: isBuzzAnsweringMe
                                        ? "submit_buzz_answer"
                                        : "submit_turn_answer",
                                      userId: viewerUserId,
                                      selectedIndex: index,
                                    }
                                  : {
                                      gameType: "quiz_arena",
                                      type: "submit_answer",
                                      userId: viewerUserId,
                                      selectedIndex: index,
                                      questionId: snapshot.activeQuestion?.questionId,
                                    }
                              )
                            }
                            className={`inline-flex min-h-11 items-center justify-center rounded-xl px-3 text-xs font-semibold transition disabled:opacity-50 ${
                              mySubmission?.selectedIndex === index
                                ? "border border-[var(--trc-flame)] bg-[var(--trc-flame)]/20 text-[var(--trc-ink)]"
                                : "border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] text-[var(--trc-ink)] hover:border-[var(--trc-flame)]/50"
                            }`}
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {snapshot.gameType === "penalty_clash" ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-3 gap-2">
                        {([0, 1, 2, 3, 4, 5, 6, 7, 8] as const).map((zone) => (
                          <button
                            key={zone}
                            type="button"
                            disabled={actionBusy || Boolean(snapshot.penaltyRound?.revealed)}
                            onClick={() =>
                              void handleDispatchAction({
                                gameType: "penalty_clash",
                                type: "lock_choice",
                                userId: viewerUserId,
                                zone,
                              })
                            }
                            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-white/10 px-3 text-xs font-semibold text-white disabled:opacity-50"
                          >
                            Zone {zone + 1}
                          </button>
                        ))}
                      </div>
                      {snapshot.penaltyRound?.revealed && snapshot.status === "live" ? (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            void handleDispatchAction({
                              gameType: "penalty_clash",
                              type: "next_round",
                            })
                          }
                          className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-4 text-xs disabled:opacity-50"
                        >
                          {actionBusy ? "Advancing…" : "Next kick (swap roles)"}
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  {snapshot.gameType === "dice_race" || snapshot.gameType === "roll_and_drop" ? (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() =>
                        void handleDispatchAction({
                          gameType:
                            snapshot.gameType === "dice_race" ? "dice_race" : "roll_and_drop",
                          type: "roll",
                          playerId: viewerUserId,
                          seed: "server-assigned",
                        })
                      }
                      className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-4 text-xs disabled:opacity-50"
                    >
                      {actionBusy ? "Rolling…" : "Roll (server RNG)"}
                    </button>
                  ) : null}
                  {snapshot.gameType === "roll_and_drop" ? (
                    <div className="flex flex-wrap gap-2">
                      {[0, 1, 2, 3, 4].map((lane) => (
                        <button
                          key={lane}
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            void handleDispatchAction({
                              gameType: "roll_and_drop",
                              type: "drop",
                              playerId: viewerUserId,
                              laneIndex: lane,
                            })
                          }
                          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-white/10 px-3 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          Lane {lane + 1}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </section>
              ) : null}

              {canActAsHost && role === "host" && !matchTerminal ? (
                <section className="trc-sheet space-y-3 rounded-2xl border-[var(--trc-flame)]/30 p-4 sm:p-5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--trc-flame)]">
                    Host / referee controls
                  </h3>
                  {actionFeedback ? (
                    <StatusBanner
                      tone={
                        actionFeedback.startsWith("Action accepted") ||
                        actionFeedback.startsWith("Match is live")
                          ? "success"
                          : "error"
                      }
                      message={actionFeedback}
                    />
                  ) : null}

                  {matchScheduled ? (
                    <button
                      type="button"
                      disabled={startBusy}
                      onClick={() => void handleStartMatch()}
                      className="trc-btn-primary inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 text-xs disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {startBusy ? "Starting…" : "Start scheduled match"}
                    </button>
                  ) : null}

                  {snapshot.status === "live" && snapshot.gameType === "penalty_clash" && !snapshot.penaltyShootout ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={actionBusy || Boolean(snapshot.penaltyRound?.revealed)}
                        onClick={() =>
                          void handleDispatchAction({
                            gameType: "penalty_clash",
                            type: "resolve_round",
                          })
                        }
                        className="trc-btn-primary inline-flex min-h-11 items-center rounded-xl px-4 text-xs disabled:opacity-50"
                      >
                        {actionBusy ? "Resolving…" : "Resolve penalty round"}
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy || !snapshot.penaltyRound?.revealed}
                        onClick={() =>
                          void handleDispatchAction({
                            gameType: "penalty_clash",
                            type: "next_round",
                          })
                        }
                        className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs disabled:opacity-50"
                      >
                        Start next round (swap roles)
                      </button>
                    </div>
                  ) : null}

                  {snapshot.status === "live" && snapshot.gameType === "quiz_game_show" ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {activeHostCandidates.length > 0 ? (
                        <select
                          aria-label="Active turn contestant"
                          value={hostTargetPlayerId}
                          onChange={(e) => setHostTargetPlayerId(e.target.value)}
                          className="trc-field !w-auto min-h-11 px-3 text-xs"
                        >
                          {activeHostCandidates.map((pid) => (
                            <option key={pid} value={pid}>
                              {playerNames[pid] || pid.slice(0, 12)}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      <button
                        type="button"
                        disabled={actionBusy || !hostTargetPlayerId}
                        onClick={() =>
                          void handleDispatchAction({
                            gameType: "quiz_game_show",
                            type: "start_turn_question",
                            ...(hostTargetPlayerId ? { turnUserId: hostTargetPlayerId } : {}),
                          })
                        }
                        className="trc-btn-primary inline-flex min-h-11 items-center rounded-xl px-4 text-xs disabled:opacity-50"
                      >
                        Start turn question
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() =>
                          void handleDispatchAction({
                            gameType: "quiz_game_show",
                            type: "eliminate_lowest",
                          })
                        }
                        className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs disabled:opacity-50"
                      >
                        Eliminate lowest &amp; advance
                      </button>
                    </div>
                  ) : null}

                  {snapshot.status === "live" &&
                  (snapshot.gameType === "dice_race" ||
                    snapshot.gameType === "drop_zone" ||
                    snapshot.gameType === "roll_and_drop") ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {participantIds.length > 0 ? (
                        <select
                          aria-label="Target participant"
                          value={hostTargetPlayerId}
                          onChange={(e) => setHostTargetPlayerId(e.target.value)}
                          className="trc-field !w-auto min-h-11 px-3 text-xs"
                        >
                          {participantIds.map((pid) => (
                            <option key={pid} value={pid}>
                              {playerNames[pid] || pid.slice(0, 12)}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      {snapshot.gameType === "dice_race" ||
                      snapshot.gameType === "roll_and_drop" ? (
                        <button
                          type="button"
                          disabled={actionBusy || !hostTargetPlayerId}
                          onClick={() =>
                            void handleDispatchAction({
                              gameType: snapshot.gameType,
                              type: "unlock_roll",
                              targetPlayerId: hostTargetPlayerId,
                              questionId: `host-unlock-${Date.now()}`,
                            })
                          }
                          className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-4 text-xs disabled:opacity-50"
                        >
                          Unlock 1 roll
                        </button>
                      ) : null}
                      {snapshot.gameType === "drop_zone" ||
                      snapshot.gameType === "roll_and_drop" ? (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            void handleDispatchAction({
                              gameType: snapshot.gameType,
                              type: "complete_match",
                            })
                          }
                          className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs disabled:opacity-50"
                        >
                          Complete match &amp; lock winner
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </section>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}

      {tab === "replay" ? (
        <section className="trc-sheet space-y-4 rounded-2xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-[var(--trc-ink)]">Fair match replay</h2>
            <button
              type="button"
              onClick={() => void fetchReplay()}
              disabled={replayLoading}
              className="trc-btn-quiet inline-flex min-h-11 items-center gap-1.5 px-3 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${replayLoading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {replayLoading ? (
            <LoadingSkeleton rows={4} />
          ) : replayData?.error ? (
            <StatusBanner tone="error" title="Replay unavailable" message={replayData.error} />
          ) : replayData?.replayReady === false ? (
            <StatusBanner
              tone="warning"
              title="Replay not released"
              message={
                replayData.blockedReason === "broadcast_delay_active"
                  ? "Fair broadcast delay is still active. Replay unlocks once the delay window closes."
                  : replayData.blockedReason === "match_not_completed"
                    ? "Replay opens after the match is completed. Unfinished results stay hidden."
                    : "Replay spoilers stay hidden until the server releases them."
              }
            />
          ) : (replayData?.events ?? []).length === 0 ? (
            <EmptyState
              variant="inline"
              eyebrow="Replay"
              title="No released replay events yet"
              description="When the server releases the fair timeline, events appear here in sequence order."
            />
          ) : (
            <ol className="trc-hairline-list text-xs">
              {(replayData?.events ?? []).map((evt) => {
                const detail = dropZoneEventDetail(evt);
                return (
                <li
                  key={evt.eventId}
                  className="trc-hairline-item flex items-center justify-between gap-3 px-2 py-2.5"
                >
                  <span className="font-mono text-[var(--trc-flame)] tabular-nums">#{evt.seq}</span>
                  <span className="flex-1 text-[var(--trc-ink)]">
                    <span className="block">{evt.type.replace(/_/g, " ")}</span>
                    {detail ? <span className="block text-[var(--trc-ink-muted)]">{detail}</span> : null}
                  </span>
                  <span className="text-[var(--trc-ink-muted)]">{evt.visibility}</span>
                </li>
                );
              })}
            </ol>
          )}
        </section>
      ) : null}

      <PlayerProfileDrawer
        userId={drawerUserId}
        onClose={() => setDrawerUserId(null)}
        onOpenGift={(target) => {
          setDrawerUserId(null);
          setGiftTarget({
            userId: target.id,
            name: target.display_name || target.username,
          });
        }}
      />

      {giftTarget ? (
        <GiftPickerModal
          open={Boolean(giftTarget)}
          onClose={() => setGiftTarget(null)}
          recipientUserId={giftTarget.userId}
          recipientName={giftTarget.name}
          recipients={giftRecipients}
          contextType={snapshot?.gameType ?? "arena"}
          contextId={matchId}
          onSuccess={(msg) => setActionFeedback(msg)}
        />
      ) : null}

      <ShareAccomplishmentModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        matchId={matchId}
      />

      <CreateChallengeModal
        isOpen={challengeModalOpen}
        onClose={() => setChallengeModalOpen(false)}
        defaultGameType={
          snapshot?.gameType === "chase"
            ? "chase"
            : snapshot?.gameType === "drop_zone"
              ? "drop_zone"
              : snapshot?.gameType === "penalty_clash"
                ? "penalty_clash"
                : "quiz_arena"
        }
      />
    </div>
  );
}
