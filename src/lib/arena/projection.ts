import type { ArenaEventEnvelope, CompetitionGameType } from "./events";
import type { ProjectedChaseView } from "@/lib/games/chase";
import type { DiceRaceState } from "@/lib/games/dice-race";
import type { DropZoneState } from "@/lib/games/drop-zone";
import type { ProjectedGameShowView } from "@/lib/games/game-show";
import type { RollAndDropState } from "@/lib/games/roll-and-drop";
import type { ProjectedShootoutView } from "@/lib/penalty-clash/projection";

export interface LastRoundRevealSummary {
  round: number;
  prompt: string;
  correctOption: string;
  explanation?: string;
}

export type SpectatorViewMode = "full_broadcast" | "low_data";
export type ViewerRole = "spectator" | "contestant" | "host" | "commentator";

export interface AuthoritativeQuestionState {
  questionId: string;
  prompt: string;
  options: string[];
  /** Hidden until `answerRevealed === true`. */
  correctIndex: number;
  /** Hidden until `answerRevealed === true`. */
  explanation?: string;
  openedAtMs: number;
  closesAtMs: number;
  answerRevealed: boolean;
}

export interface AuthoritativeSubmission {
  userId: string;
  selectedIndex: number;
  submittedAtMs: number;
  isCorrect: boolean;
  pointsAwarded: number;
}

export interface AuthoritativePenaltyRoundState {
  round: number;
  shooterId: string;
  keeperId: string;
  shooterLocked: boolean;
  keeperLocked: boolean;
  /** Hidden from keeper and spectators until `revealed === true`. */
  shooterZone: number | null;
  /** Hidden from shooter and spectators until `revealed === true`. */
  keeperZone: number | null;
  revealed: boolean;
  outcome: "goal" | "save" | null;
}

export interface AuthoritativeMatchState {
  matchId: string;
  tournamentId?: string;
  gameType: CompetitionGameType;
  status: "scheduled" | "live" | "completed" | "cancelled";
  seq: number;
  round: number;
  scores: Record<string, number>;
  eliminatedUserIds: string[];
  activeQuestion: AuthoritativeQuestionState | null;
  /** Must NEVER be sent to non-host viewers. */
  upcomingQuestions: AuthoritativeQuestionState[];
  submissionsByUser: Record<string, AuthoritativeSubmission>;
  penaltyRound: AuthoritativePenaltyRoundState | null;
  winnerId: string | null;
  gameShowMeta?: {
    phase: string;
    activeTurnUserId: string | null;
    activeBuzzerUserId: string | null;
  };
  /** Full animation history; stripped in low-data mode. */
  recentAnimationHistory?: Array<Record<string, unknown>>;
  /** Optional tournament advancement hints suppressed during replays of active tournaments. */
  tournamentBracketSpoiler?: {
    nextOpponentId?: string;
    finalBracketResults?: Record<string, string>;
  };
  chaseView?: ProjectedChaseView;
  lastRoundReveal?: LastRoundRevealSummary | null;
  gameShowView?: ProjectedGameShowView;
  diceRaceState?: DiceRaceState;
  dropZoneState?: DropZoneState;
  rollAndDropState?: RollAndDropState;
  /** Penalty Clash shootout: ALREADY viewer-projected by the orchestrator (hidden picks stripped). */
  penaltyShootoutView?: ProjectedShootoutView;
}

export interface ProjectMatchViewOptions {
  viewerRole: ViewerRole;
  viewerUserId?: string;
  mode: SpectatorViewMode;
  isReplay?: boolean;
  tournamentStillActive?: boolean;
}

export interface ProjectedQuestionView {
  questionId: string;
  prompt: string;
  options: string[];
  openedAtMs: number;
  closesAtMs: number;
  answerRevealed: boolean;
  correctIndex?: number;
  explanation?: string;
}

export interface ProjectedSubmissionView {
  userId: string;
  hasSubmitted: boolean;
  selectedIndex?: number;
  isCorrect?: boolean;
  pointsAwarded?: number;
}

export interface ProjectedPenaltyRoundView {
  round: number;
  shooterId: string;
  keeperId: string;
  shooterLocked: boolean;
  keeperLocked: boolean;
  shooterZone?: number | null;
  keeperZone?: number | null;
  revealed: boolean;
  outcome: "goal" | "save" | null;
}

export interface ProjectedMatchState {
  matchId: string;
  tournamentId?: string;
  gameType: CompetitionGameType;
  status: "scheduled" | "live" | "completed" | "cancelled";
  seq: number;
  round: number;
  mode: SpectatorViewMode;
  scores: Record<string, number>;
  eliminatedUserIds: string[];
  activeQuestion: ProjectedQuestionView | null;
  submissions: Record<string, ProjectedSubmissionView>;
  penaltyRound: ProjectedPenaltyRoundView | null;
  winnerId: string | null;
  upcomingQuestionCount: number;
  gameShowMeta?: {
    phase: string;
    activeTurnUserId: string | null;
    activeBuzzerUserId: string | null;
  };
  /** True when current authoritative state is newer than the public broadcast release window. */
  broadcastPending?: boolean;
  recentAnimationHistory?: Array<Record<string, unknown>>;
  tournamentBracketSpoiler?: {
    nextOpponentId?: string;
    finalBracketResults?: Record<string, string>;
  };
  chaseView?: ProjectedChaseView;
  lastRoundReveal?: LastRoundRevealSummary | null;
  gameShowView?: ProjectedGameShowView;
  diceRaceState?: DiceRaceState;
  dropZoneState?: DropZoneState;
  rollAndDropState?: RollAndDropState;
  penaltyShootout?: ProjectedShootoutView;
}

/**
 * Project authoritative server match state into a viewer-safe payload.
 * Enforces strict fairness guarantees:
 * - Never reveals `correctIndex`, `explanation`, or opponent choices before reveal.
 * - Never leaks `upcomingQuestions` to contestants, spectators, or commentators.
 * - Conceals `shooterZone` / `keeperZone` from the opponent and spectators until revealed.
 * - Strips heavy animation arrays in `low_data` mode and tournament spoilers in active replays.
 */
export function projectMatchStateForViewer(
  state: AuthoritativeMatchState,
  opts: ProjectMatchViewOptions
): ProjectedMatchState {
  const isHost = opts.viewerRole === "host";
  const isLowData = opts.mode === "low_data";
  const hideReplaySpoilers = Boolean(opts.isReplay && opts.tournamentStillActive);

  let activeQuestion: ProjectedQuestionView | null = null;
  if (state.activeQuestion) {
    const canSeeAnswer = isHost || state.activeQuestion.answerRevealed;
    activeQuestion = {
      questionId: state.activeQuestion.questionId,
      prompt: state.activeQuestion.prompt,
      options: [...state.activeQuestion.options],
      openedAtMs: state.activeQuestion.openedAtMs,
      closesAtMs: state.activeQuestion.closesAtMs,
      answerRevealed: state.activeQuestion.answerRevealed,
      ...(canSeeAnswer
        ? {
            correctIndex: state.activeQuestion.correctIndex,
            ...(state.activeQuestion.explanation !== undefined
              ? { explanation: state.activeQuestion.explanation }
              : {}),
          }
        : {}),
    };
  }

  const answerRevealed = Boolean(state.activeQuestion?.answerRevealed);
  const submissions: Record<string, ProjectedSubmissionView> = {};
  for (const [userId, sub] of Object.entries(state.submissionsByUser)) {
    const isSelf = Boolean(opts.viewerUserId && opts.viewerUserId === userId);
    const canSeeChoice = isHost || answerRevealed || isSelf;
    submissions[userId] = {
      userId,
      hasSubmitted: true,
      ...(canSeeChoice
        ? {
            selectedIndex: sub.selectedIndex,
            ...(isHost || answerRevealed
              ? { isCorrect: sub.isCorrect, pointsAwarded: sub.pointsAwarded }
              : {}),
          }
        : {}),
    };
  }

  let penaltyRound: ProjectedPenaltyRoundView | null = null;
  if (state.penaltyRound) {
    const pr = state.penaltyRound;
    const isShooter = Boolean(opts.viewerUserId && opts.viewerUserId === pr.shooterId);
    const isKeeper = Boolean(opts.viewerUserId && opts.viewerUserId === pr.keeperId);
    const canSeeShooter = isHost || pr.revealed || isShooter;
    const canSeeKeeper = isHost || pr.revealed || isKeeper;

    penaltyRound = {
      round: pr.round,
      shooterId: pr.shooterId,
      keeperId: pr.keeperId,
      shooterLocked: pr.shooterLocked,
      keeperLocked: pr.keeperLocked,
      ...(canSeeShooter ? { shooterZone: pr.shooterZone } : {}),
      ...(canSeeKeeper ? { keeperZone: pr.keeperZone } : {}),
      revealed: pr.revealed,
      outcome: pr.revealed ? pr.outcome : null,
    };
  }

  const projected: ProjectedMatchState = {
    matchId: state.matchId,
    ...(state.tournamentId ? { tournamentId: state.tournamentId } : {}),
    gameType: state.gameType,
    status: state.status,
    seq: state.seq,
    round: state.round,
    mode: opts.mode,
    scores: { ...state.scores },
    eliminatedUserIds: [...state.eliminatedUserIds],
    activeQuestion,
    submissions,
    penaltyRound,
    winnerId: state.winnerId,
    upcomingQuestionCount: state.upcomingQuestions.length,
    ...(state.gameShowMeta ? { gameShowMeta: state.gameShowMeta } : {}),
    ...(state.chaseView ? { chaseView: state.chaseView } : {}),
    ...(state.lastRoundReveal ? { lastRoundReveal: state.lastRoundReveal } : {}),
    ...(state.gameShowView ? { gameShowView: state.gameShowView } : {}),
    ...(state.diceRaceState ? { diceRaceState: state.diceRaceState } : {}),
    ...(state.dropZoneState ? { dropZoneState: state.dropZoneState } : {}),
    ...(state.rollAndDropState ? { rollAndDropState: state.rollAndDropState } : {}),
    ...(state.penaltyShootoutView ? { penaltyShootout: state.penaltyShootoutView } : {}),diff --git a/src/lib/arena/server-service.test.ts b/src/lib/arena/server-service.test.ts
  };

  if (!isLowData && state.recentAnimationHistory) {
    projected.recentAnimationHistory = state.recentAnimationHistory;
  }

  if (!hideReplaySpoilers && state.tournamentBracketSpoiler) {
    projected.tournamentBracketSpoiler = state.tournamentBracketSpoiler;
  }

  return projected;
}

export interface FilterSpectatorEventsOptions {
  nowMs: number;
  delayMs: number;
  mode: SpectatorViewMode;
  isReplay?: boolean;
  tournamentStillActive?: boolean;
  viewerRole?: ViewerRole;
}

const SECRET_PAYLOAD_KEYS = new Set([
  "correctIndex",
  "explanation",
  "upcomingQuestions",
  "futureBrackets",
  "spoiler",
]);

/**
 * Filter and sanitize an event stream for spectators or replay viewers:
 * - Enforces configurable broadcast delay (`occurredAtMs + delayMs <= nowMs` and `visibleAtMs <= nowMs`).
 * - Blocks `host_only` and `player_only` events from public spectators.
 * - Scrubs `visualHints` in `low_data` mode and strips unrevealed/spoiler fields.
 */
export function filterEventsForSpectator<T extends ArenaEventEnvelope>(
  events: readonly T[],
  opts: FilterSpectatorEventsOptions
): ArenaEventEnvelope[] {
  const role = opts.viewerRole ?? "spectator";
  const delayMs = Math.max(0, opts.delayMs);
  const hideReplaySpoilers = Boolean(opts.isReplay && opts.tournamentStillActive);
  const out: ArenaEventEnvelope[] = [];

  for (const evt of events) {
    if (role === "spectator" || role === "commentator") {
      if (evt.visibility !== "public") continue;
    } else if (role === "contestant") {
      if (evt.visibility === "host_only") continue;
    }

    if (!opts.isReplay) {
      const effectiveVisibleAt = Math.max(evt.visibleAtMs, evt.occurredAtMs + delayMs);
      if (effectiveVisibleAt > opts.nowMs) continue;
    }

    const sanitizedPayload = sanitizeEventPayload(evt, {
      role,
      hideReplaySpoilers,
    });

    const sanitized: ArenaEventEnvelope = {
      eventId: evt.eventId,
      matchId: evt.matchId,
      ...(evt.tournamentId ? { tournamentId: evt.tournamentId } : {}),
      gameType: evt.gameType,
      type: evt.type,
      seq: evt.seq,
      occurredAtMs: evt.occurredAtMs,
      visibleAtMs: evt.visibleAtMs,
      visibility: evt.visibility,
      idempotencyKey: evt.idempotencyKey,
      payload: sanitizedPayload,
      ...(opts.mode === "full_broadcast" && evt.visualHints
        ? { visualHints: evt.visualHints }
        : {}),
    };

    out.push(sanitized);
  }

  return out;
}

function sanitizeEventPayload(
  evt: ArenaEventEnvelope,
  opts: { role: ViewerRole; hideReplaySpoilers: boolean }
): Record<string, unknown> {
  const raw =
    evt.payload && typeof evt.payload === "object"
      ? (evt.payload as Record<string, unknown>)
      : {};
  const clean: Record<string, unknown> = {};
  const isHost = opts.role === "host";
  const isRevealedFlag = raw.revealed === true;

  for (const [k, v] of Object.entries(raw)) {
    if (!isHost && !isRevealedFlag && SECRET_PAYLOAD_KEYS.has(k)) {
      continue;
    }
    if (opts.hideReplaySpoilers && (k === "nextRoundBracket" || k === "futureMatchups")) {
      continue;
    }
    if (
      !isHost &&
      !isRevealedFlag &&
      evt.type === "penalty.choices_locked" &&
      (k === "shooterZone" || k === "keeperZone")
    ) {
      continue;
    }
    if (!isHost && evt.type === "answer.submitted" && k === "selectedIndex" && !isRevealedFlag) {
      continue;
    }
    clean[k] = v;
  }

  return clean;
}

/**
 * Bounded idempotent client-action guard preventing duplicate submissions across
 * mobile network drops, double-taps, and reconnection replays.
 */
export class ActionDeduplicator<TResult = unknown> {
  private readonly cache = new Map<string, { result: TResult; recordedAtMs: number }>();

  constructor(private readonly maxEntries = 2000) {}

  run(
    clientActionId: string,
    nowMs: number,
    handler: () => TResult
  ): { deduplicated: boolean; result: TResult } {
    const key = clientActionId.trim();
    if (!key) {
      throw new Error("clientActionId is required");
    }
    const existing = this.cache.get(key);
    if (existing) {
      return { deduplicated: true, result: existing.result };
    }
    const result = handler();
    if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, { result, recordedAtMs: nowMs });
    return { deduplicated: false, result };
  }

  has(clientActionId: string): boolean {
    return this.cache.has(clientActionId.trim());
  }
}
