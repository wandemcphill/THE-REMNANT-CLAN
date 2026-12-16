/**
 * TRC Unified Live Arena Match Orchestrator (Section 6.E, 6.F & Section 7).
 *
 * Connects every game engine (`quiz_arena`, `quiz_game_show`, `penalty_clash`,
 * `dice_race`, `drop_zone`, `roll_and_drop`) to ONE shared:
 * - Idempotent client-action deduplicator (`ActionDeduplicator`)
 * - Reconnect-safe ordered event log (`dedupeAndOrderEvents`)
 * - Anti-spoiler viewer projection (`projectMatchStateForViewer`)
 * - Broadcast-delayed spectator filter (`filterEventsForSpectator`)
 * - Fair tournament replay slicer (`buildFairReplayBundle`)
 */

import {
  createArenaEvent,
  dedupeAndOrderEvents,
  type ArenaEventEnvelope,
  type CompetitionGameType,
  type SeqGapRange,
} from "./events";
import {
  ActionDeduplicator,
  filterEventsForSpectator,
  projectMatchStateForViewer,
  type AuthoritativeMatchState,
  type ProjectedMatchState,
  type ProjectMatchViewOptions,
  type SpectatorViewMode,
  type ViewerRole,
} from "./projection";
import {
  advanceQuizArenaQuestion,
  projectQuizArenaForViewer,
  revealQuizArenaRound,
  submitQuizArenaAnswer,
  type QuizArenaState,
} from "@/lib/games/quiz-arena";
import {
  eliminateLowestContestants,
  projectGameShowForViewer,
  pressShowBuzzer,
  startTurnQuestion,
  submitBuzzAnswer,
  submitTurnAnswer,
  type GameShowState,
  type ProjectedGameShowView,
} from "@/lib/games/game-show";
import {
  createPenaltyRound,
  lockPenaltyChoice,
  resolvePenaltyRound,
  type PenaltyRoundState,
  type PenaltyZone,
} from "@/lib/games/penalty-clash";
import {
  executeDiceRoll,
  unlockDiceRollFromQuiz,
  type DiceRaceState,
} from "@/lib/games/dice-race";
import {
  awardDropZoneTokens,
  completeDropZoneMatch,
  executeTokenDrop,
  type DropZoneState,
} from "@/lib/games/drop-zone";
import {
  completeRollAndDropMatch,
  executeHybridDrop,
  executeHybridRoll,
  unlockHybridRollFromQuiz,
  type RollAndDropState,
} from "@/lib/games/roll-and-drop";
import {
  advanceChaseTurn,
  forfeitChasePlayer,
  forceChaseTimeout,
  projectChaseForViewer,
  submitChaserPrediction,
  submitHotSeatAnswer,
  type ChaseMatchState,
} from "@/lib/games/chase";
import {
  abandonTycoonMatch,
  applyAuthorisedTopUp,
  applyTycoonIntent,
  tickTycoon,
} from "@/lib/games/property-tycoon/engine";
import { computeStandings } from "@/lib/games/property-tycoon/economy";
import {
  dispatchShootoutAction,
  type ShootoutEngineState,
} from "@/lib/penalty-clash/arena-engine";
import { projectShootoutForViewer } from "@/lib/penalty-clash/projection";
import type {
  TycoonEventOut,
  TycoonIntentType,
  TycoonState,
} from "@/lib/games/property-tycoon/types";

export interface ReconnectSyncResponse {
  snapshot: ProjectedMatchState;
  deltaEvents: ArenaEventEnvelope[];
  highestSeq: number;
  missingSeqRanges: SeqGapRange[];
  requiresFullSnapshot: boolean;
}

export interface FairReplayBundle {
  matchId: string;
  replayReady: boolean;
  blockedReason?: "match_not_completed" | "broadcast_delay_active";
  isReplayFair: boolean;
  events: ArenaEventEnvelope[];
}

/**
 * Produce an archived replay event stream that preserves match chronology while
 * stripping spoilers if the overarching tournament is still in progress or the
 * match's fair broadcast delay window has not elapsed yet.
 */
export function buildFairReplayBundle(input: {
  matchId: string;
  matchStatus: "scheduled" | "live" | "completed" | "cancelled";
  events: readonly ArenaEventEnvelope[];
  mode: SpectatorViewMode;
  tournamentStillActive: boolean;
  broadcastDelayMs?: number;
  nowMs: number;
}): FairReplayBundle {
  if (input.matchStatus !== "completed") {
    return {
      matchId: input.matchId,
      replayReady: false,
      blockedReason: "match_not_completed",
      isReplayFair: false,
      events: [],
    };
  }

  const delayMs = Math.max(0, input.broadcastDelayMs ?? 0);
  const ordered = dedupeAndOrderEvents(input.events, 0);

  if (delayMs > 0) {
    const stillDelayed = ordered.events.some(
      (evt) =>
        evt.visibility === "public" &&
        Math.max(evt.visibleAtMs, evt.occurredAtMs + delayMs) > input.nowMs
    );
    if (stillDelayed) {
      return {
        matchId: input.matchId,
        replayReady: false,
        blockedReason: "broadcast_delay_active",
        isReplayFair: false,
        events: [],
      };
    }
  }

  const filtered = filterEventsForSpectator(ordered.events, {
    nowMs: input.nowMs,
    delayMs,
    mode: input.mode,
    isReplay: true,
    tournamentStillActive: input.tournamentStillActive,
    viewerRole: "spectator",
  });

  return {
    matchId: input.matchId,
    replayReady: true,
    isReplayFair: true,
    events: filtered,
  };
}

export type ArenaCommandAction =
  | {
      gameType: "quiz_arena";
      type: "submit_answer";
      userId: string;
      selectedIndex: number;
      /** Optional round guard preventing a late click from applying to the next question. */
      questionId?: string;
    }
  | {
      /** Close an open round after `roundClosesAtMs` when someone never answered. */
      gameType: "quiz_arena";
      type: "force_timeout";
      userId: string;
    }
  | {
      gameType: "quiz_game_show";
      type: "start_turn_question";
      turnUserId?: string;
    }
  | {
      gameType: "quiz_game_show";
      type: "eliminate_lowest";
    }
  | {
      gameType: "quiz_game_show";
      type: "submit_turn_answer";
      userId: string;
      selectedIndex: number | null;
    }
  | {
      gameType: "quiz_game_show";
      type: "press_buzzer";
      userId: string;
    }
  | {
      gameType: "quiz_game_show";
      type: "submit_buzz_answer";
      userId: string;
      selectedIndex: number | null;
    }
  | {
      gameType: "penalty_clash";
      type: "lock_choice";
      userId: string;
      zone: PenaltyZone;
      /** Shootout only: optional shot technique id for the shooter's hidden pick. */
      technique?: string;
    }
  | {
      /** Shootout only: swap the shooter for the NEXT attempt of the acting team. */
      gameType: "penalty_clash";
      type: "substitute";
      userId: string;
      shooterId: string;
    }
  | {
      /** Shootout only: closes an attempt whose lock deadline has passed (server auto-selects). */
      gameType: "penalty_clash";
      type: "force_timeout";
      userId: string;
    }
  | {
      /** Shootout only: a participant leaves; the opponent wins. */
      gameType: "penalty_clash";
      type: "forfeit";
      userId: string;
    }
  | {
      gameType: "penalty_clash";
      type: "resolve_round";
    }
  | {
      gameType: "penalty_clash";
      type: "next_round";
      shooterId?: string;
      keeperId?: string;
    }
  | {
      gameType: "dice_race";
      type: "unlock_roll";
      targetPlayerId: string;
      questionId: string;
    }
  | {
      gameType: "dice_race";
      type: "roll";
      playerId: string;
      seed: string;
    }
  | {
      gameType: "drop_zone";
      type: "award_tokens";
      targetPlayerId: string;
      questionId: string;
      tokens?: number;
    }
  | {
      gameType: "drop_zone";
      type: "complete_match";
    }
  | {
      gameType: "drop_zone";
      type: "drop";
      playerId: string;
      laneIndex: number;
    }
  | {
      gameType: "roll_and_drop";
      type: "unlock_roll";
      targetPlayerId: string;
      questionId: string;
    }
  | {
      gameType: "roll_and_drop";
      type: "complete_match";
    }
  | {
      gameType: "roll_and_drop";
      type: "roll";
      playerId: string;
      seed: string;
    }
  | {
      gameType: "roll_and_drop";
      type: "drop";
      playerId: string;
      laneIndex: number;
    }
  | {
      gameType: "chase";
      type: "submit_hot_seat";
      userId: string;
      optionId: string;
    }
  | {
      gameType: "chase";
      type: "submit_chaser";
      userId: string;
      optionId: string;
    }
  | {
      gameType: "chase";
      type: "advance_turn";
      userId: string;
    }
  | {
      gameType: "chase";
      type: "force_timeout";
      userId: string;
    }
  | {
      gameType: "chase";
      type: "forfeit";
      userId: string;
    }
  | {
      /** Player intent. `userId` is always resolved from the authenticated session, never the body. */
      gameType: "property_tycoon";
      type: "intent";
      userId: string;
      intentType: TycoonIntentType;
      payload?: Record<string, unknown>;
      expectedVersion?: number;
    }
  | {
      /** Server-only time progression + presence sync (never reachable from the public actions route). */
      gameType: "property_tycoon";
      type: "tick";
      connected?: Record<string, boolean>;
    }
  | {
      gameType: "property_tycoon";
      type: "abandon";
    }
  | {
      /** Server-only: credited after the ledger confirmed a capital top-up payment. */
      gameType: "property_tycoon";
      type: "topup";
      userId: string;
      packId: string;
    };

export type OrchestratedEngineState =
  | { gameType: "quiz_arena"; state: QuizArenaState }
  | { gameType: "quiz_game_show"; state: GameShowState }
  | {
      /** Legacy single-round engine. Kept only so historical matches and their tests still load. */
      gameType: "penalty_clash";
      format?: "round";
      state: PenaltyRoundState;
      scores: Record<string, number>;
      seq: number;
      maxRounds?: number;
      autoResolve?: boolean;
      status?: "live" | "completed";
      winnerId?: string | null;
    }
  | ShootoutEngineState
  | { gameType: "dice_race"; state: DiceRaceState; seq: number }
  | { gameType: "drop_zone"; state: DropZoneState; seq: number }
  | { gameType: "roll_and_drop"; state: RollAndDropState; seq: number }
  | { gameType: "chase"; state: ChaseMatchState; seq?: number }
  | { gameType: "property_tycoon"; state: TycoonState; seq: number };

export interface ArenaDispatchResult {
  deduplicated: boolean;
  nextEngine: OrchestratedEngineState;
  emittedEvents: ArenaEventEnvelope[];
  gameShowProjection?: ProjectedGameShowView;
  /** Property Tycoon only: the intent was refused. State/events may still carry timer progress. */
  tycoonRejection?: { code: string; reason: string };
}

function tycoonEventsToEnvelopes(input: {
  matchId: string;
  baseSeq: number;
  occurredAtMs: number;
  broadcastDelayMs: number;
  clientActionId: string;
  events: readonly TycoonEventOut[];
}): ArenaEventEnvelope[] {
  return input.events.map((evt, i) =>
    createArenaEvent({
      matchId: input.matchId,
      gameType: "property_tycoon",
      type: "tycoon.event",
      seq: input.baseSeq + i + 1,
      occurredAtMs: input.occurredAtMs,
      broadcastDelayMs: input.broadcastDelayMs,
      visibility: evt.visibility,
      idempotencyKey: `${input.matchId}:${input.clientActionId}:${i}`,
      payload: {
        kind: evt.kind,
        ...(evt.playerId ? { playerId: evt.playerId } : {}),
        ...(evt.recipientIds ? { recipientIds: evt.recipientIds } : {}),
        ...evt.payload,
      },
    }),
  );
}

/**
 * Unified server-side coordinator managing idempotency, game rule dispatch,
 * event accumulation, spectator projection, and reconnect catch-up.
 */
export class ArenaMatchCoordinator {
  private readonly deduplicator = new ActionDeduplicator<ArenaDispatchResult>(2000);
  private readonly eventLog: ArenaEventEnvelope[] = [];
  private engine: OrchestratedEngineState;

  constructor(
    initialEngine: OrchestratedEngineState,
    initialEvents: readonly ArenaEventEnvelope[] = [],
    private readonly broadcastDelayMs = 0,
    private readonly lifecycleStatus?: "scheduled" | "live" | "completed" | "cancelled"
  ) {
    this.engine = initialEngine;
    if (initialEvents.length > 0) {
      const ordered = dedupeAndOrderEvents(initialEvents, 0);
      this.eventLog.push(...ordered.events);
    }
  }

  getGameType(): CompetitionGameType {
    return this.engine.gameType;
  }

  getEngine(): OrchestratedEngineState {
    return this.engine;
  }

  dispatch(input: {
    clientActionId: string;
    occurredAtMs: number;
    action: ArenaCommandAction;
    lowDataMode?: boolean;
  }): ArenaDispatchResult {
    if (input.action.gameType !== this.engine.gameType) {
      throw new Error(
        `Action gameType ${input.action.gameType} does not match match engine ${this.engine.gameType}`
      );
    }

    const guarded = this.deduplicator.run(input.clientActionId, input.occurredAtMs, () => {
      const emittedEvents: ArenaEventEnvelope[] = [];

      if (this.engine.gameType === "quiz_arena" && input.action.gameType === "quiz_arena") {
        if (input.action.type === "submit_answer") {
          const currentQuestion = this.engine.state.questions[this.engine.state.roundIndex];
          if (
            input.action.questionId &&
            currentQuestion &&
            currentQuestion.id !== input.action.questionId
          ) {
            throw new Error("Question window closed; answer was for a previous round.");
          }
          const res = submitQuizArenaAnswer(this.engine.state, {
            userId: input.action.userId,
            selectedIndex: input.action.selectedIndex,
            occurredAtMs: input.occurredAtMs,
          });
          this.engine = { gameType: "quiz_arena", state: res.nextState };
          emittedEvents.push(...res.events);
        } else {
          const revealed = revealQuizArenaRound(this.engine.state, {
            occurredAtMs: input.occurredAtMs,
            forceTimeout: true,
          });
          this.engine = { gameType: "quiz_arena", state: revealed.nextState };
          emittedEvents.push(...revealed.events);
        }
        // Competitive queue matches use multiple questions. Without an advance step the
        // match stays in `round_revealed` forever, status never reaches `completed`, and
        // queue assignments stay held. Auto-open the next question after a reveal.
        if (
          this.engine.gameType === "quiz_arena" &&
          this.engine.state.phase === "round_revealed"
        ) {
          const advanced = advanceQuizArenaQuestion(
            this.engine.state,
            input.occurredAtMs + 1
          );
          this.engine = { gameType: "quiz_arena", state: advanced.nextState };
          emittedEvents.push(...advanced.events);
        }
      } else if (
        this.engine.gameType === "quiz_game_show" &&
        input.action.gameType === "quiz_game_show"
      ) {
        if (input.action.type === "start_turn_question") {
          const targetTurn =
            input.action.turnUserId?.trim() ||
            this.engine.state.activeTurnUserId ||
            this.engine.state.contestants.find((c) => !c.eliminated)?.userId;
          if (!targetTurn) {
            throw new Error("No active contestant available for turn question");
          }
          const res = startTurnQuestion(this.engine.state, targetTurn, input.occurredAtMs);
          this.engine = { gameType: "quiz_game_show", state: res.nextState };
          emittedEvents.push(...res.events);
        } else if (input.action.type === "eliminate_lowest") {
          const res = eliminateLowestContestants(this.engine.state, input.occurredAtMs);
          this.engine = { gameType: "quiz_game_show", state: res.nextState };
          emittedEvents.push(...res.events);
        } else if (input.action.type === "submit_turn_answer") {
          const res = submitTurnAnswer(this.engine.state, {
            userId: input.action.userId,
            selectedIndex: input.action.selectedIndex,
            occurredAtMs: input.occurredAtMs,
          });
          this.engine = { gameType: "quiz_game_show", state: res.nextState };
          emittedEvents.push(...res.events);
        } else if (input.action.type === "press_buzzer") {
          const res = pressShowBuzzer(this.engine.state, {
            userId: input.action.userId,
            occurredAtMs: input.occurredAtMs,
          });
          this.engine = { gameType: "quiz_game_show", state: res.nextState };
          emittedEvents.push(...res.events);
        } else {
          const res = submitBuzzAnswer(this.engine.state, {
            userId: input.action.userId,
            selectedIndex: input.action.selectedIndex,
            occurredAtMs: input.occurredAtMs,
          });
          this.engine = { gameType: "quiz_game_show", state: res.nextState };
          emittedEvents.push(...res.events);
        }
      } else if (
        this.engine.gameType === "penalty_clash" &&
        this.engine.format === "shootout" &&
        input.action.gameType === "penalty_clash"
      ) {
        const res = dispatchShootoutAction({
          engine: this.engine,
          action: input.action,
          occurredAtMs: input.occurredAtMs,
          broadcastDelayMs: this.broadcastDelayMs,
        });
        this.engine = res.engine;
        emittedEvents.push(...res.events);
      } else if (
        this.engine.gameType === "penalty_clash" &&
        this.engine.format !== "shootout" &&
        input.action.gameType === "penalty_clash"
      ) {
        if (this.engine.status === "completed") {
          throw new Error("Penalty Clash match is already completed");
        }
        if (
          input.action.type === "substitute" ||
          input.action.type === "force_timeout" ||
          input.action.type === "forfeit"
        ) {
          throw new Error(`Action ${input.action.type} requires a Penalty Clash shootout match`);
        }
        if (input.action.type === "lock_choice") {
          const nextRound = lockPenaltyChoice(
            this.engine.state,
            input.action.userId,
            input.action.zone
          );
          let nextSeq = this.engine.seq + 1;
          this.engine = { ...this.engine, state: nextRound, seq: nextSeq };
          emittedEvents.push(
            createArenaEvent({
              matchId: nextRound.matchId,
              tournamentId: nextRound.tournamentId,
              gameType: "penalty_clash",
              type: "penalty.choice_locked",
              seq: nextSeq,
              occurredAtMs: input.occurredAtMs,
              broadcastDelayMs: this.broadcastDelayMs,
              visibility: "public",
              idempotencyKey: `${nextRound.matchId}:${input.clientActionId}`,
              // Never include the selected zone. This event only marks progress and
              // participates in sequence/CAS and spectator-delay enforcement.
              payload: {
                lockedUserId: input.action.userId,
                shooterLocked: nextRound.shooterZone !== null,
                keeperLocked: nextRound.keeperZone !== null,
              },
            })
          );
          // Self-running member matches auto-resolve as soon as both hidden picks are locked.
          if (
            this.engine.autoResolve &&
            nextRound.shooterZone !== null &&
            nextRound.keeperZone !== null &&
            !nextRound.revealed
          ) {
            const res = resolvePenaltyRound(nextRound, {
              seqStart: nextSeq + 1,
              occurredAtMs: input.occurredAtMs,
              broadcastDelayMs: this.broadcastDelayMs,
              lowDataMode: input.lowDataMode,
            });
            const nextScores: Record<string, number> = {
              [res.nextState.shooterId]: this.engine.scores[res.nextState.shooterId] ?? 0,
              [res.nextState.keeperId]: this.engine.scores[res.nextState.keeperId] ?? 0,
              ...this.engine.scores,
            };
            if (res.nextState.outcome === "goal") {
              nextScores[res.nextState.shooterId] =
                (nextScores[res.nextState.shooterId] ?? 0) + 1;
            }
            nextSeq = nextSeq + res.events.length;
            const roundEvents = [...res.events];
            let nextStatus: "live" | "completed" = this.engine.status ?? "live";
            let winnerId: string | null = this.engine.winnerId ?? null;
            const maxRounds = this.engine.maxRounds;
            if (typeof maxRounds === "number" && maxRounds > 0 && res.nextState.round >= maxRounds) {
              const ranked = Object.entries(nextScores).sort((a, b) => b[1] - a[1]);
              if (ranked.length >= 2 && ranked[0][1] > ranked[1][1]) {
                nextStatus = "completed";
                winnerId = ranked[0][0];
                nextSeq += 1;
                roundEvents.push(
                  createArenaEvent({
                    matchId: res.nextState.matchId,
                    tournamentId: res.nextState.tournamentId,
                    gameType: "penalty_clash",
                    type: "winner.confirmed",
                    seq: nextSeq,
                    occurredAtMs: input.occurredAtMs + 40,
                    broadcastDelayMs: this.broadcastDelayMs,
                    visibility: "public",
                    idempotencyKey: `${res.nextState.matchId}:penalty-winner`,
                    payload: { winnerId, scores: nextScores, round: res.nextState.round },
                    visualHints: { confettiBurst: true, soundCue: "victory" },
                  })
                );
              }
            }
            this.engine = {
              ...this.engine,
              state: res.nextState,
              scores: nextScores,
              seq: nextSeq,
              status: nextStatus,
              winnerId,
            };
            emittedEvents.push(...roundEvents);
          }
        } else if (input.action.type === "next_round") {
          if (!this.engine.state.revealed) {
            throw new Error("Resolve the current penalty round before starting the next round");
          }
          const nextShooter = input.action.shooterId?.trim() || this.engine.state.keeperId;
          const nextKeeper = input.action.keeperId?.trim() || this.engine.state.shooterId;
          const nextState = createPenaltyRound({
            matchId: this.engine.state.matchId,
            tournamentId: this.engine.state.tournamentId,
            round: this.engine.state.round + 1,
            shooterId: nextShooter,
            keeperId: nextKeeper,
          });
          const nextSeq = this.engine.seq + 1;
          this.engine = {
            ...this.engine,
            state: nextState,
            scores: {
              [nextShooter]: this.engine.scores[nextShooter] ?? 0,
              [nextKeeper]: this.engine.scores[nextKeeper] ?? 0,
              ...this.engine.scores,
            },
            seq: nextSeq,
          };
          emittedEvents.push(
            createArenaEvent({
              matchId: nextState.matchId,
              tournamentId: nextState.tournamentId,
              gameType: "penalty_clash",
              type: "round.completed",
              seq: nextSeq,
              occurredAtMs: input.occurredAtMs,
              broadcastDelayMs: this.broadcastDelayMs,
              visibility: "public",
              idempotencyKey: `${nextState.matchId}:penalty-round:${nextState.round}`,
              payload: {
                round: nextState.round,
                shooterId: nextShooter,
                keeperId: nextKeeper,
              },
            })
          );
        } else {
          const res = resolvePenaltyRound(this.engine.state, {
            seqStart: this.engine.seq + 1,
            occurredAtMs: input.occurredAtMs,
            broadcastDelayMs: this.broadcastDelayMs,
            lowDataMode: input.lowDataMode,
          });
          const nextScores: Record<string, number> = {
            [res.nextState.shooterId]: this.engine.scores[res.nextState.shooterId] ?? 0,
            [res.nextState.keeperId]: this.engine.scores[res.nextState.keeperId] ?? 0,
            ...this.engine.scores,
          };
          if (res.nextState.outcome === "goal") {
            nextScores[res.nextState.shooterId] =
              (nextScores[res.nextState.shooterId] ?? 0) + 1;
          }
          let nextSeq = this.engine.seq + res.events.length;
          const roundEvents = [...res.events];
          let nextStatus: "live" | "completed" = this.engine.status ?? "live";
          let winnerId: string | null = this.engine.winnerId ?? null;
          const maxRounds = this.engine.maxRounds;
          if (typeof maxRounds === "number" && maxRounds > 0 && res.nextState.round >= maxRounds) {
            const ranked = Object.entries(nextScores).sort((a, b) => b[1] - a[1]);
            if (ranked.length >= 2 && ranked[0][1] > ranked[1][1]) {
              nextStatus = "completed";
              winnerId = ranked[0][0];
              nextSeq += 1;
              roundEvents.push(
                createArenaEvent({
                  matchId: res.nextState.matchId,
                  tournamentId: res.nextState.tournamentId,
                  gameType: "penalty_clash",
                  type: "winner.confirmed",
                  seq: nextSeq,
                  occurredAtMs: input.occurredAtMs + 40,
                  broadcastDelayMs: this.broadcastDelayMs,
                  visibility: "public",
                  idempotencyKey: `${res.nextState.matchId}:penalty-winner`,
                  payload: { winnerId, scores: nextScores, round: res.nextState.round },
                  visualHints: { confettiBurst: true, soundCue: "victory" },
                })
              );
            }
          }
          this.engine = {
            gameType: "penalty_clash",
            state: res.nextState,
            scores: nextScores,
            seq: nextSeq,
            ...(maxRounds !== undefined ? { maxRounds } : {}),
            status: nextStatus,
            winnerId,
          };
          emittedEvents.push(...roundEvents);
        }
      } else if (this.engine.gameType === "dice_race" && input.action.gameType === "dice_race") {
        if (input.action.type === "unlock_roll") {
          const nextState = unlockDiceRollFromQuiz(
            this.engine.state,
            input.action.targetPlayerId,
            input.action.questionId
          );
          const nextSeq = this.engine.seq + 1;
          this.engine = { gameType: "dice_race", state: nextState, seq: nextSeq };
          emittedEvents.push(
            createArenaEvent({
              matchId: nextState.matchId,
              tournamentId: nextState.tournamentId,
              gameType: "dice_race",
              type: "score.updated",
              seq: nextSeq,
              occurredAtMs: input.occurredAtMs,
              broadcastDelayMs: this.broadcastDelayMs,
              visibility: "public",
              idempotencyKey: `${nextState.matchId}:unlock:${input.clientActionId}`,
              payload: {
                playerId: input.action.targetPlayerId,
                unlockedRolls: nextState.unlockedRolls[input.action.targetPlayerId] ?? 0,
              },
            })
          );
        } else {
          const res = executeDiceRoll(this.engine.state, {
            playerId: input.action.playerId,
            seed: input.action.seed,
            seqStart: this.engine.seq + 1,
            occurredAtMs: input.occurredAtMs,
            broadcastDelayMs: this.broadcastDelayMs,
          });
          this.engine = {
            gameType: "dice_race",
            state: res.nextState,
            seq: this.engine.seq + res.events.length,
          };
          emittedEvents.push(...res.events);
        }
      } else if (this.engine.gameType === "drop_zone" && input.action.gameType === "drop_zone") {
        if (input.action.type === "award_tokens") {
          const nextState = awardDropZoneTokens(
            this.engine.state,
            input.action.targetPlayerId,
            input.action.questionId,
            input.action.tokens ?? 1
          );
          const nextSeq = this.engine.seq + 1;
          this.engine = { gameType: "drop_zone", state: nextState, seq: nextSeq };
          emittedEvents.push(
            createArenaEvent({
              matchId: nextState.matchId,
              tournamentId: nextState.tournamentId,
              gameType: "drop_zone",
              type: "score.updated",
              seq: nextSeq,
              occurredAtMs: input.occurredAtMs,
              broadcastDelayMs: this.broadcastDelayMs,
              visibility: "public",
              idempotencyKey: `${nextState.matchId}:award:${input.clientActionId}`,
              payload: {
                playerId: input.action.targetPlayerId,
                tokens: nextState.tokensByPlayer[input.action.targetPlayerId] ?? 0,
              },
            })
          );
        } else if (input.action.type === "complete_match") {
          const res = completeDropZoneMatch(this.engine.state, {
            seqStart: this.engine.seq + 1,
            occurredAtMs: input.occurredAtMs,
            broadcastDelayMs: this.broadcastDelayMs,
          });
          this.engine = {
            gameType: "drop_zone",
            state: res.nextState,
            seq: this.engine.seq + res.events.length,
          };
          emittedEvents.push(...res.events);
        } else {
          const res = executeTokenDrop(this.engine.state, {
            playerId: input.action.playerId,
            laneIndex: input.action.laneIndex,
            seqStart: this.engine.seq + 1,
            occurredAtMs: input.occurredAtMs,
            broadcastDelayMs: this.broadcastDelayMs,
          });
          this.engine = {
            gameType: "drop_zone",
            state: res.nextState,
            seq: this.engine.seq + res.events.length,
          };
          emittedEvents.push(...res.events);
        }
      } else if (
        this.engine.gameType === "roll_and_drop" &&
        input.action.gameType === "roll_and_drop"
      ) {
        if (input.action.type === "unlock_roll") {
          const nextState = unlockHybridRollFromQuiz(
            this.engine.state,
            input.action.targetPlayerId,
            input.action.questionId
          );
          const nextSeq = this.engine.seq + 1;
          this.engine = { gameType: "roll_and_drop", state: nextState, seq: nextSeq };
          emittedEvents.push(
            createArenaEvent({
              matchId: nextState.matchId,
              tournamentId: nextState.tournamentId,
              gameType: "roll_and_drop",
              type: "score.updated",
              seq: nextSeq,
              occurredAtMs: input.occurredAtMs,
              broadcastDelayMs: this.broadcastDelayMs,
              visibility: "public",
              idempotencyKey: `${nextState.matchId}:hybrid-unlock:${input.clientActionId}`,
              payload: {
                playerId: input.action.targetPlayerId,
                unlockedRolls: nextState.unlockedRolls[input.action.targetPlayerId] ?? 0,
              },
            })
          );
        } else if (input.action.type === "complete_match") {
          const res = completeRollAndDropMatch(this.engine.state, {
            seqStart: this.engine.seq + 1,
            occurredAtMs: input.occurredAtMs,
            broadcastDelayMs: this.broadcastDelayMs,
          });
          this.engine = {
            gameType: "roll_and_drop",
            state: res.nextState,
            seq: this.engine.seq + res.events.length,
          };
          emittedEvents.push(...res.events);
        } else if (input.action.type === "roll") {
          const res = executeHybridRoll(this.engine.state, {
            playerId: input.action.playerId,
            seed: input.action.seed,
            seqStart: this.engine.seq + 1,
            occurredAtMs: input.occurredAtMs,
            broadcastDelayMs: this.broadcastDelayMs,
          });
          this.engine = {
            gameType: "roll_and_drop",
            state: res.nextState,
            seq: this.engine.seq + res.events.length,
          };
          emittedEvents.push(...res.events);
        } else {
          const res = executeHybridDrop(this.engine.state, {
            playerId: input.action.playerId,
            laneIndex: input.action.laneIndex,
            seqStart: this.engine.seq + 1,
            occurredAtMs: input.occurredAtMs,
            broadcastDelayMs: this.broadcastDelayMs,
          });
          this.engine = {
            gameType: "roll_and_drop",
            state: res.nextState,
            seq: this.engine.seq + res.events.length,
          };
          emittedEvents.push(...res.events);
        }
      } else if (this.engine.gameType === "chase" && input.action.gameType === "chase") {
        const prev = this.engine.state;
        const baseSeq =
          this.engine.seq ??
          this.eventLog.reduce((max, e) => Math.max(max, e.seq), 0);
        let nextState: ChaseMatchState;
        let eventType: ArenaEventEnvelope["type"];
        let payload: Record<string, unknown> = {};

        if (input.action.type === "submit_hot_seat") {
          nextState = submitHotSeatAnswer({
            state: prev,
            userId: input.action.userId,
            optionId: input.action.optionId,
            nowMs: input.occurredAtMs,
          });
          eventType =
            nextState.phase === "question_revealed"
              ? "chase.question_revealed"
              : "chase.hot_seat_locked";
          payload = {
            turnNumber: prev.currentTurn?.turnNumber ?? nextState.turnCounter,
            hotSeatUserId: input.action.userId,
            phase: nextState.phase,
            revealed: nextState.phase === "question_revealed",
          };
        } else if (input.action.type === "submit_chaser") {
          nextState = submitChaserPrediction({
            state: prev,
            userId: input.action.userId,
            optionId: input.action.optionId,
            nowMs: input.occurredAtMs,
          });
          eventType =
            nextState.phase === "question_revealed"
              ? "chase.question_revealed"
              : "chase.chaser_locked";
          payload = {
            turnNumber: prev.currentTurn?.turnNumber ?? nextState.turnCounter,
            chaserUserId: input.action.userId,
            phase: nextState.phase,
            revealed: nextState.phase === "question_revealed",
          };
        } else if (input.action.type === "advance_turn") {
          nextState = advanceChaseTurn({
            state: prev,
            nowMs: input.occurredAtMs,
          });
          eventType =
            nextState.phase === "completed"
              ? "winner.confirmed"
              : nextState.eliminatedUserIds.length > prev.eliminatedUserIds.length
                ? "chase.stage_eliminated"
                : nextState.isSuddenDeath && !prev.isSuddenDeath
                  ? "chase.sudden_death_started"
                  : "chase.turn_advanced";
          payload = {
            stageNumber: nextState.stageNumber,
            turnCounter: nextState.turnCounter,
            winnerId: nextState.winnerId,
          };
        } else if (input.action.type === "force_timeout") {
          nextState = forceChaseTimeout({
            state: prev,
            nowMs: input.occurredAtMs,
          });
          eventType =
            nextState.phase === "completed"
              ? "winner.confirmed"
              : nextState.phase === "question_revealed"
                ? "chase.question_revealed"
                : nextState.phase === "chasers_turn"
                  ? "chase.hot_seat_locked"
                  : "chase.turn_advanced";
          payload = {
            timedOut: true,
            phase: nextState.phase,
            winnerId: nextState.winnerId,
          };
        } else {
          nextState = forfeitChasePlayer({
            state: prev,
            userId: input.action.userId,
            nowMs: input.occurredAtMs,
          });
          eventType =
            nextState.phase === "completed" ? "winner.confirmed" : "chase.forfeited";
          payload = {
            forfeitedUserId: input.action.userId,
            winnerId: nextState.winnerId,
          };
        }

        const nextSeq = baseSeq + 1;
        this.engine = { gameType: "chase", state: nextState, seq: nextSeq };
        emittedEvents.push(
          createArenaEvent({
            matchId: nextState.matchId,
            gameType: "chase",
            type: eventType,
            seq: nextSeq,
            occurredAtMs: input.occurredAtMs,
            broadcastDelayMs: this.broadcastDelayMs,
            visibility: "public",
            idempotencyKey: `${nextState.matchId}:${input.clientActionId}`,
            payload,
          }),
        );
      }

      let tycoonRejection: { code: string; reason: string } | undefined;
      if (this.engine.gameType === "property_tycoon" && input.action.gameType === "property_tycoon") {
        const prev = this.engine.state;
        const baseSeq =
          this.engine.seq ?? this.eventLog.reduce((max, e) => Math.max(max, e.seq), 0);
        const act = input.action;
        let nextState = prev;
        let outEvents: readonly TycoonEventOut[] = [];
        if (act.type === "intent") {
          const res = applyTycoonIntent(prev, {
            type: act.intentType,
            actorId: act.userId,
            clientActionId: input.clientActionId,
            nowMs: input.occurredAtMs,
            payload: act.payload,
            expectedVersion: act.expectedVersion,
          });
          nextState = res.state;
          outEvents = res.events;
          if (!res.ok) tycoonRejection = { code: res.code, reason: res.reason };
        } else if (act.type === "tick") {
          const res = tickTycoon(prev, input.occurredAtMs, { connected: act.connected });
          nextState = res.state;
          outEvents = res.events;
        } else if (act.type === "abandon") {
          const res = abandonTycoonMatch(prev, input.occurredAtMs);
          nextState = res.state;
          outEvents = res.events;
        } else {
          const res = applyAuthorisedTopUp(prev, {
            playerId: act.userId,
            packId: act.packId,
            nowMs: input.occurredAtMs,
          });
          nextState = res.state;
          outEvents = res.events;
          if (!res.ok) tycoonRejection = { code: res.code, reason: res.reason };
        }
        const envelopes = tycoonEventsToEnvelopes({
          matchId: prev.matchId,
          baseSeq,
          occurredAtMs: input.occurredAtMs,
          broadcastDelayMs: this.broadcastDelayMs,
          clientActionId: input.clientActionId,
          events: outEvents,
        });
        this.engine = { gameType: "property_tycoon", state: nextState, seq: baseSeq + envelopes.length };
        emittedEvents.push(...envelopes);
      }

      if (emittedEvents.length > 0) {
        const ordered = dedupeAndOrderEvents([...this.eventLog, ...emittedEvents], 0);
        this.eventLog.length = 0;
        this.eventLog.push(...ordered.events);
      }

      return {
        deduplicated: false,
        nextEngine: this.engine,
        emittedEvents,
        ...(tycoonRejection ? { tycoonRejection } : {}),
        ...(this.engine.gameType === "quiz_game_show"
          ? { gameShowProjection: projectGameShowForViewer(this.engine.state, "spectator") }
          : {}),
      };
    });

    if (guarded.deduplicated) {
      return { ...guarded.result, deduplicated: true, emittedEvents: [] };
    }
    return guarded.result;
  }

  projectForViewer(opts: ProjectMatchViewOptions): ProjectedMatchState {
    const applyLifecycleOverride = (projected: ProjectedMatchState): ProjectedMatchState => {
      if (this.lifecycleStatus === "cancelled") {
        return {
          ...projected,
          status: "cancelled",
          activeQuestion: null,
        };
      }
      if (this.lifecycleStatus === "scheduled") {
        return {
          ...projected,
          status: "scheduled",
          activeQuestion: opts.viewerRole === "host" ? projected.activeQuestion : null,
        };
      }
      return projected;
    };

    if (this.engine.gameType === "quiz_arena") {
      return applyLifecycleOverride(projectQuizArenaForViewer(this.engine.state, opts));
    }

    let authState: AuthoritativeMatchState;
    if (this.engine.gameType === "penalty_clash" && this.engine.format === "shootout") {
      const so = this.engine.state;
      const view = projectShootoutForViewer(so, opts.viewerUserId);
      const scores: Record<string, number> = {};
      for (const seat of ["home", "away"] as const) {
        const uid = so.seats[seat].userId;
        if (uid) scores[uid] = so.score[seat];
      }
      authState = {
        matchId: so.matchId,
        gameType: "penalty_clash",
        status: so.status === "completed" ? "completed" : "live",
        seq: this.engine.seq,
        round: so.attempts.length + 1,
        scores,
        eliminatedUserIds: [],
        activeQuestion: null,
        upcomingQuestions: [],
        submissionsByUser: {},
        penaltyRound: null,
        winnerId: so.winner ? so.seats[so.winner].userId : null,
        penaltyShootoutView: view,
      };
    } else if (this.engine.gameType === "penalty_clash") {diff --git a/src/lib/arena/projection.ts b/src/lib/arena/projection.ts
      const pr = this.engine.state;
      authState = {
        matchId: pr.matchId,
        tournamentId: pr.tournamentId,
        gameType: "penalty_clash",
        status: this.engine.status === "completed" ? "completed" : "live",
        seq: this.engine.seq,
        round: pr.round,
        scores: {
          [pr.shooterId]: this.engine.scores[pr.shooterId] ?? 0,
          [pr.keeperId]: this.engine.scores[pr.keeperId] ?? 0,
          ...this.engine.scores,
        },
        eliminatedUserIds: [],
        activeQuestion: null,
        upcomingQuestions: [],
        submissionsByUser: {},
        penaltyRound: {
          round: pr.round,
          shooterId: pr.shooterId,
          keeperId: pr.keeperId,
          shooterLocked: pr.shooterZone !== null,
          keeperLocked: pr.keeperZone !== null,
          shooterZone: pr.shooterZone,
          keeperZone: pr.keeperZone,
          revealed: pr.revealed,
          outcome: pr.outcome,
        },
        winnerId: this.engine.winnerId ?? null,
      };
    } else if (this.engine.gameType === "quiz_game_show") {
      const gs = this.engine.state;
      const q = gs.questions[gs.questionIndex] ?? null;
      const scores: Record<string, number> = {};
      for (const c of gs.contestants) scores[c.userId] = c.score;
      const gameShowView = projectGameShowForViewer(
        gs,
        opts.viewerRole === "host" ? "host" : "spectator",
      );
      authState = {
        matchId: gs.matchId,
        tournamentId: gs.tournamentId,
        gameType: "quiz_game_show",
        status: gs.phase === "completed" ? "completed" : "live",
        seq: gs.seq,
        round: gs.round,
        scores,
        eliminatedUserIds: gs.contestants.filter((c) => c.eliminated).map((c) => c.userId),
        activeQuestion: q
          ? {
              questionId: q.questionId,
              prompt: q.prompt,
              options: q.options,
              correctIndex: q.correctIndex,
              explanation: q.explanation,
              openedAtMs: gs.buzzOpenedAtMs ?? 0,
              closesAtMs: 0,
              answerRevealed: gs.phase === "round_reveal",
            }
          : null,
        upcomingQuestions: gs.questions.slice(gs.questionIndex + 1).map((u) => ({
          questionId: u.questionId,
          prompt: u.prompt,
          options: u.options,
          correctIndex: u.correctIndex,
          explanation: u.explanation,
          openedAtMs: 0,
          closesAtMs: 0,
          answerRevealed: false,
        })),
        submissionsByUser: {},
        penaltyRound: null,
        winnerId: gs.winnerId,
        gameShowMeta: {
          phase: gs.phase,
          activeTurnUserId: gs.activeTurnUserId,
          activeBuzzerUserId: gs.activeBuzzerUserId,
        },
        gameShowView,
      };
    } else if (this.engine.gameType === "dice_race") {
      const dr = this.engine.state;
      authState = {
        matchId: dr.matchId,
        tournamentId: dr.tournamentId,
        gameType: "dice_race",
        status: dr.status,
        seq: this.engine.seq,
        round: dr.turnCount + 1,
        scores: dr.positions,
        eliminatedUserIds: [],
        activeQuestion: null,
        upcomingQuestions: [],
        submissionsByUser: {},
        penaltyRound: null,
        winnerId: dr.winnerId,
        diceRaceState: dr,
      };
    } else if (this.engine.gameType === "drop_zone") {
      const dz = this.engine.state;
      authState = {
        matchId: dz.matchId,
        tournamentId: dz.tournamentId,
        gameType: "drop_zone",
        status: dz.status,
        seq: this.engine.seq,
        round: dz.dropCount + 1,
        scores: dz.scores,
        eliminatedUserIds: [],
        activeQuestion: null,
        upcomingQuestions: [],
        submissionsByUser: {},
        penaltyRound: null,
        winnerId: dz.winnerId ?? null,
        dropZoneState: dz,
      };
    } else if (this.engine.gameType === "chase") {
      const ch = this.engine.state;
      const chaseView = projectChaseForViewer(ch, opts.viewerRole, opts.viewerUserId);
      authState = {
        matchId: ch.matchId,
        gameType: "chase",
        status: ch.phase === "completed" ? "completed" : "live",
        seq:
          this.engine.seq ??
          this.eventLog.reduce((max, evt) => Math.max(max, evt.seq), 0),
        round: ch.stageNumber,
        scores: ch.cumulativeScores,
        eliminatedUserIds: ch.eliminatedUserIds,
        activeQuestion: null,
        upcomingQuestions: [],
        submissionsByUser: {},
        penaltyRound: null,
        winnerId: ch.winnerId,
        chaseView,
      };
    } else if (this.engine.gameType === "property_tycoon") {
      // Generic arena projection exposes only lobby-safe facts. The full board view is served by
      // `projectTycoonForViewer` through the dedicated /api/property-tycoon routes.
      const pt = this.engine.state;
      const standings = pt.result?.standings ?? computeStandings(pt);
      const scores: Record<string, number> = {};
      for (const row of standings) scores[row.playerId] = row.netWorth;
      authState = {
        matchId: pt.matchId,
        gameType: "property_tycoon",
        status: pt.status === "COMPLETED" ? "completed" : "live",
        seq: this.engine.seq,
        round: pt.round,
        scores,
        eliminatedUserIds: pt.players.filter((p) => p.isBankrupt).map((p) => p.id),
        activeQuestion: null,
        upcomingQuestions: [],
        submissionsByUser: {},
        penaltyRound: null,
        winnerId: pt.result?.winnerId ?? null,
      };
    } else {
      const rd = this.engine.state;
      authState = {
        matchId: rd.matchId,
        tournamentId: rd.tournamentId,
        gameType: "roll_and_drop",
        status: rd.status,
        seq: this.engine.seq,
        round: rd.rollCount + 1,
        scores: rd.deck.scores,
        eliminatedUserIds: [],
        activeQuestion: null,
        upcomingQuestions: [],
        submissionsByUser: {},
        penaltyRound: null,
        winnerId: rd.winnerId ?? null,
        rollAndDropState: rd,
      };
    }

    return applyLifecycleOverride(projectMatchStateForViewer(authState, opts));
  }

  reconnectFromSeq(input: {
    lastAckSeq: number;
    nowMs: number;
    mode: SpectatorViewMode;
    viewerRole: ViewerRole;
    viewerUserId?: string;
  }): ReconnectSyncResponse {
    const visibleEvents = filterEventsForSpectator(this.eventLog, {
      nowMs: input.nowMs,
      delayMs: this.broadcastDelayMs,
      mode: input.mode,
      viewerRole: input.viewerRole,
    });
    const delta = visibleEvents.filter((e) => e.seq > input.lastAckSeq);
    const ordered = dedupeAndOrderEvents(delta, input.lastAckSeq);

    return {
      snapshot: this.projectForViewer({
        viewerRole: input.viewerRole,
        viewerUserId: input.viewerUserId,
        mode: input.mode,
      }),
      deltaEvents: ordered.events,
      highestSeq: ordered.highestSeq,
      missingSeqRanges: ordered.missingSeqRanges,
      requiresFullSnapshot: ordered.missingSeqRanges.length > 0,
    };
  }
}
