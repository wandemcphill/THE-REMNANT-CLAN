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
  projectGameShowForViewer,
  pressShowBuzzer,
  submitBuzzAnswer,
  submitTurnAnswer,
  type GameShowState,
  type ProjectedGameShowView,
} from "@/lib/games/game-show";
import {
  lockPenaltyChoice,
  resolvePenaltyRound,
  type PenaltyRoundState,
  type PenaltyZone,
} from "@/lib/games/penalty-clash";
import { executeDiceRoll, type DiceRaceState } from "@/lib/games/dice-race";
import { executeTokenDrop, type DropZoneState } from "@/lib/games/drop-zone";
import {
  executeHybridDrop,
  executeHybridRoll,
  type RollAndDropState,
} from "@/lib/games/roll-and-drop";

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
  blockedReason?: "match_not_completed";
  isReplayFair: boolean;
  events: ArenaEventEnvelope[];
}

/**
 * Produce an archived replay event stream that preserves match chronology while
 * stripping spoilers if the overarching tournament is still in progress.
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

  const ordered = dedupeAndOrderEvents(input.events, 0);
  const filtered = filterEventsForSpectator(ordered.events, {
    nowMs: input.nowMs,
    delayMs: input.broadcastDelayMs ?? 0,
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
    }
  | {
      /** Close an open round after `roundClosesAtMs` when someone never answered. */
      gameType: "quiz_arena";
      type: "force_timeout";
      userId: string;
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
    }
  | {
      gameType: "penalty_clash";
      type: "resolve_round";
    }
  | {
      gameType: "dice_race";
      type: "roll";
      playerId: string;
      seed: string;
    }
  | {
      gameType: "drop_zone";
      type: "drop";
      playerId: string;
      laneIndex: number;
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
    };

export type OrchestratedEngineState =
  | { gameType: "quiz_arena"; state: QuizArenaState }
  | { gameType: "quiz_game_show"; state: GameShowState }
  | { gameType: "penalty_clash"; state: PenaltyRoundState; scores: Record<string, number>; seq: number }
  | { gameType: "dice_race"; state: DiceRaceState; seq: number }
  | { gameType: "drop_zone"; state: DropZoneState; seq: number }
  | { gameType: "roll_and_drop"; state: RollAndDropState; seq: number };

export interface ArenaDispatchResult {
  deduplicated: boolean;
  nextEngine: OrchestratedEngineState;
  emittedEvents: ArenaEventEnvelope[];
  gameShowProjection?: ProjectedGameShowView;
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
    private readonly broadcastDelayMs = 0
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
        if (input.action.type === "submit_turn_answer") {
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
        input.action.gameType === "penalty_clash"
      ) {
        if (input.action.type === "lock_choice") {
          const nextRound = lockPenaltyChoice(
            this.engine.state,
            input.action.userId,
            input.action.zone
          );
          const nextSeq = this.engine.seq + 1;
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
        } else {
          const res = resolvePenaltyRound(this.engine.state, {
            seqStart: this.engine.seq + 1,
            occurredAtMs: input.occurredAtMs,
            broadcastDelayMs: this.broadcastDelayMs,
            lowDataMode: input.lowDataMode,
          });
          const nextScores = { ...this.engine.scores };
          if (res.nextState.outcome === "goal") {
            nextScores[res.nextState.shooterId] =
              (nextScores[res.nextState.shooterId] ?? 0) + 1;
          }
          this.engine = {
            gameType: "penalty_clash",
            state: res.nextState,
            scores: nextScores,
            seq: this.engine.seq + res.events.length,
          };
          emittedEvents.push(...res.events);
        }
      } else if (this.engine.gameType === "dice_race" && input.action.gameType === "dice_race") {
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
      } else if (this.engine.gameType === "drop_zone" && input.action.gameType === "drop_zone") {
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
      } else if (
        this.engine.gameType === "roll_and_drop" &&
        input.action.gameType === "roll_and_drop"
      ) {
        if (input.action.type === "roll") {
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
    if (this.engine.gameType === "quiz_arena") {
      return projectQuizArenaForViewer(this.engine.state, opts);
    }

    let authState: AuthoritativeMatchState;
    if (this.engine.gameType === "penalty_clash") {
      const pr = this.engine.state;
      authState = {
        matchId: pr.matchId,
        tournamentId: pr.tournamentId,
        gameType: "penalty_clash",
        status: "live",
        seq: this.engine.seq,
        round: pr.round,
        scores: this.engine.scores,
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
        winnerId: null,
      };
    } else if (this.engine.gameType === "quiz_game_show") {
      const gs = this.engine.state;
      const q = gs.questions[gs.questionIndex] ?? null;
      const scores: Record<string, number> = {};
      for (const c of gs.contestants) scores[c.userId] = c.score;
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
        winnerId: null,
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
        winnerId: null,
      };
    }

    return projectMatchStateForViewer(authState, opts);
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
