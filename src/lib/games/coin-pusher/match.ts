import { createArenaEvent, type ArenaEventEnvelope } from "@/lib/arena/events";
import { sha256Hex } from "@/lib/arena/sha256";
import { evaluateBoardForComputer } from "./computer";
import { BoardStateManager } from "./engine/BoardStateManager";
import { DEFAULT_MACHINE_CONFIG, DEFAULT_PUSHER_CONFIG, DEFAULT_TRAJECTORY_CONFIG } from "./engine/config";
import { computeDailyBoardSeed, getUtcDateKey } from "./engine/dailyTournament";
import { DeterministicSimulationController } from "./engine/DeterministicSimulationController";
import { createInitialPusherState } from "./engine/scenarios";
import {
  coinCatalogFromRules,
  DROP_ZONE_COMPUTER_ID,
  isDropZoneComputer,
  resolveCoinPusherRules,
  type CoinPusherRules,
} from "./rules";
export { isDropZoneComputer };
import type {
  BoardState,
  CoinState,
  CoinTypeDefinition,
  CollectedCoinRecord,
  ComputerDifficulty,
  PusherConfig,
  PusherState,
} from "./types";

export type CoinPusherPlayMode = "solo" | "public" | "private" | "daily_tournament";
export type CoinPusherPhase =
  | "waiting"
  | "awaiting_answer"
  | "awaiting_opponent_answer"
  | "computer_answering"
  | "awaiting_drop"
  | "computer_aiming"
  | "resolving"
  | "completed";

export interface DropZoneQuizQuestion {
  questionId: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
  subject?: string;
}

export interface CoinPusherSeat {
  playerId: string;
  displayName: string;
  avatarUrl?: string;
  initials: string;
  accentColor: string;
  isComputer: boolean;
  difficulty?: ComputerDifficulty;
  tagline?: string;
}

export interface CoinPusherReplay {
  simulationId: string;
  simulationSeed: number;
  dropId: string;
  dropPosition: number;
  playerId: string;
  coinToDrop: CoinState;
  initialBoard: BoardState;
  initialPusher: PusherState;
  collectedCoinIds: string[];
  collectedCoins: CollectedCoinRecord[];
  pointsEarned: number;
  finalBoard: BoardState;
  finalPusher: PusherState;
}

export interface ComputerDropIntent {
  dropPosition: number;
  slotIndex?: number;
  reasoning: string;
  decisionSeed: number;
}

export interface CoinPusherDropRecord {
  turnId: string;
  dropId: string;
  simulationId: string;
  playerId: string;
  collectedCoinIds: string[];
  pointValues: number[];
  pointsAwarded: number;
  boardVersion: number;
  atMs: number;
}

/**
 * Authoritative Drop Zone match. The shelf lives here, not on the browser.
 * `version` distinguishes this coin pusher from the older Roll & Drop shelf state.
 */
export interface CoinPusherMatchState {
  version: 1;
  matchId: string;
  tournamentId?: string;
  status: "waiting" | "live" | "completed";
  mode: CoinPusherPlayMode;
  ranked: boolean;
  inviteCodeHash?: string;
  dailyDateKey?: string;
  dailyTournamentCode?: string;
  dailyBoardSeed?: number;
  rules: CoinPusherRules;
  seats: CoinPusherSeat[];
  openSeat: boolean;
  activePlayerIndex: number;
  turnNumber: number;
  turnId: string;
  dropsRemaining: number;
  dropsUsedThisTurn: number;
  turnPoints: number;
  collectedThisTurn: CollectedCoinRecord[];
  phase: CoinPusherPhase;
  /** When the current phase began. Snapshot polls use this to unblock a stalled turn. */
  phaseStartedAtMs: number;
  board: BoardState;
  pusher: PusherState;
  /** Commit time of the current pusher pose. A live table holds this pose until the next drop replay. */
  pusherAtMs?: number;
  coinToDrop: CoinState;
  nextCoinSerial: number;
  scores: Record<string, number>;
  coinsCollectedByPlayer: Record<string, number>;
  turnsCompletedByPlayer: Record<string, number>;
  replay: CoinPusherReplay | null;
  computerIntent: ComputerDropIntent | null;
  history: CoinPusherDropRecord[];
  ackedSimulationIds: string[];
  releasedTurnIds: string[];
  winnerId: string | null;
  /** Server-only question deck. Never included in the browser Drop Zone state. */
  quizQuestions?: DropZoneQuizQuestion[];
  quizQuestionIndex?: number;
  quizQuestionStarterIndex?: number;
  quizAttemptedPlayerIds?: string[];
  quizAnswerRevealed?: boolean;
  quizQuestionOpenedAtMs?: number;
  /** Present only on browser-safe projected snapshots. */
  quizEnabled?: boolean;
  quizQuestionCount?: number;
  activeQuizPlayerId?: string | null;
  lastIncorrectAnswererId?: string | null;
}

export type ProjectedCoinPusherMatchState = Omit<
  CoinPusherMatchState,
  "inviteCodeHash" | "quizQuestions" | "quizQuestionStarterIndex" | "quizAttemptedPlayerIds"
> & {
  quizEnabled: boolean;
  quizQuestionCount: number;
  activeQuizPlayerId: string | null;
  lastIncorrectAnswererId: string | null;
}

export type CoinPusherAction =
  | {
      type: "drop";
      playerId: string;
      dropPosition: number;
      slotIndex?: number;
    }
  | { type: "ack_simulation"; playerId: string; simulationId: string }
  | { type: "release_computer"; playerId: string }
  | { type: "submit_answer"; playerId: string; questionId: string; selectedIndex: number }
  /** Internal maintenance only; deliberately not exposed by the HTTP action allowlist. */
  | { type: "answer_computer"; playerId: string }
  /** Internal deadline action; a missed answer is treated as incorrect. */
  | { type: "timeout_answer"; playerId: string }
  | {
      type: "join";
      playerId: string;
      inviteCode?: string;
      displayName?: string;
      avatarUrl?: string;
      initials?: string;
    }
  | { type: "complete_match" };

const CLIENT_SCORE_FIELDS = ["pointsEarned", "collectedCoinIds", "collectedCoins", "finalBoardState", "scores", "boardState"] as const;

export function isCoinPusherMatchState(value: unknown): value is CoinPusherMatchState {
  if (!value || typeof value !== "object") return false;
  const state = value as CoinPusherMatchState;
  return state.version === 1 && Array.isArray(state.seats) && Array.isArray(state.board?.coins);
}

export function hashInviteCode(code: string): string {
  return sha256Hex(`trc-drop-zone-invite:${code.trim().toUpperCase()}`);
}

export function pusherConfigFor(rules: CoinPusherRules): PusherConfig {
  return { ...DEFAULT_PUSHER_CONFIG, cycleDurationSeconds: rules.pusherCycleSeconds };
}

function seedFrom(text: string): number {
  return Number.parseInt(sha256Hex(text).slice(0, 8), 16) >>> 0;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "P";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

export function buildCoinPusherSeat(input: {
  playerId: string;
  displayName: string;
  avatarUrl?: string | null;
  accentColor?: string;
}): CoinPusherSeat {
  const name = input.displayName.trim().slice(0, 40) || "Player";
  return {
    playerId: input.playerId,
    displayName: name,
    ...(input.avatarUrl ? { avatarUrl: input.avatarUrl } : {}),
    initials: initialsOf(name),
    accentColor: input.accentColor ?? "#D4AF37",
    isComputer: false,
  };
}

export function createCoinPusherMatchStartEvents(
  state: CoinPusherMatchState,
  occurredAtMs: number = Date.now(),
): ArenaEventEnvelope[] {
  return [
    createArenaEvent({
      matchId: state.matchId,
      gameType: "drop_zone",
      type: "match.started",
      seq: 1,
      occurredAtMs,
      visibility: "public",
      idempotencyKey: `${state.matchId}:start`,
      payload: {
        mode: state.mode,
        playerIds: state.seats.map((item) => item.playerId),
        ...(state.dailyDateKey
          ? { dailyDateKey: state.dailyDateKey, dailyBoardSeed: state.dailyBoardSeed }
          : {}),
      },
    }),
  ];
}

function catalog(rules: CoinPusherRules): Record<string, CoinTypeDefinition> {
  return coinCatalogFromRules(rules);
}

function makeCoin(state: Pick<CoinPusherMatchState, "matchId" | "rules" | "dailyDateKey">, serial: number, seed: number): CoinState {
  const types = state.rules.coinTypes;
  const def = types[seed % types.length] ?? types[0];
  return BoardStateManager.createCoinFromDefinition(
    `${state.matchId}-coin-${serial}`,
    def,
    0,
    DEFAULT_MACHINE_CONFIG.dropOriginY,
    DEFAULT_MACHINE_CONFIG.upperBoardZ,
    { physicsState: "queued" },
  );
}

function emptyTallies(seats: CoinPusherSeat[]): Record<string, number> {
  return Object.fromEntries(seats.map((seat) => [seat.playerId, 0]));
}

export function createCoinPusherMatch(input: {
  matchId: string;
  seats: CoinPusherSeat[];
  mode: CoinPusherPlayMode;
  ranked?: boolean;
  inviteCodeHash?: string;
  dailyDateKey?: string;
  rules?: unknown;
  quizQuestions?: DropZoneQuizQuestion[];
  nowMs?: number;
}): CoinPusherMatchState {
  if (!input.matchId.trim()) throw new Error("matchId is required");
  if (input.seats.length < 1) throw new Error("At least one seat is required");
  const isDaily = input.mode === "daily_tournament";
  const quizQuestions = Array.isArray(input.quizQuestions)
    ? input.quizQuestions
        .filter((question) =>
          question &&
          typeof question.questionId === "string" &&
          typeof question.prompt === "string" &&
          Array.isArray(question.options) &&
          question.options.length >= 2 &&
          Number.isInteger(question.correctIndex) &&
          question.correctIndex >= 0 &&
          question.correctIndex < question.options.length,
        )
        .map((question) => ({
          ...question,
          options: question.options.slice(0, 6).map((option) => String(option).slice(0, 500)),
          prompt: question.prompt.slice(0, 1200),
          ...(question.explanation ? { explanation: question.explanation.slice(0, 1200) } : {}),
          ...(question.subject ? { subject: question.subject.slice(0, 80) } : {}),
        }))
    : [];
  const quizEnabled = quizQuestions.length > 0;
  const resolvedRules = resolveCoinPusherRules(
    isDaily
      ? {
          ...(typeof input.rules === "object" && input.rules !== null ? input.rules : {}),
          dropsPerTurn: quizEnabled ? 1 : 6,
          rounds: quizEnabled ? 6 : 1,
        }
      : quizEnabled
        ? {
            ...(typeof input.rules === "object" && input.rules !== null ? input.rules : {}),
            dropsPerTurn: 1,
          }
        : input.rules,
  );
  const rules: CoinPusherRules = isDaily ? { ...resolvedRules, maxPlayers: 1 } : resolvedRules;
  if (input.seats.length > rules.maxPlayers) {
    throw new Error(`Drop Zone seats cannot exceed ${rules.maxPlayers}`);
  }
  const humans = input.seats.filter((seat) => !seat.isComputer);
  if (humans.length < 1) throw new Error("A human player is required");
  if (isDaily && (humans.length !== 1 || input.seats.length !== 1)) {
    throw new Error("Daily Seeded Tournament takes one human seat");
  }
  const nowMs = input.nowMs ?? Date.now();
  const dailyDateKey = isDaily
    ? input.dailyDateKey?.trim() || getUtcDateKey(new Date(nowMs))
    : undefined;
  const dailyBoardSeed = dailyDateKey ? computeDailyBoardSeed(dailyDateKey) : undefined;
  const dailyTournamentCode = dailyDateKey ? `TRC-${dailyDateKey.replace(/-/g, "")}` : undefined;
  const waiting = !isDaily && input.mode !== "solo" && humans.length < rules.maxPlayers;
  const boardSeed = dailyBoardSeed ?? seedFrom(`${input.matchId}|board`);
  const board = BoardStateManager.createInitialBoard(
    DEFAULT_MACHINE_CONFIG,
    boardSeed,
    catalog(rules),
  );
  const serial = board.coins.length + 1;
  const seeded = makeCoin(
    { matchId: input.matchId, rules, ...(dailyDateKey ? { dailyDateKey } : {}) },
    serial,
    dailyDateKey ? seedFrom(`daily|${dailyDateKey}|coin|${serial}`) : seedFrom(`${input.matchId}|coin|${serial}`),
  );
  const scores = emptyTallies(input.seats);
  const created: CoinPusherMatchState = {
    version: 1,
    matchId: input.matchId,
    status: waiting ? "waiting" : "live",
    mode: input.mode,
    ranked: input.ranked ?? (!isDaily && input.mode !== "solo" && !waiting && humans.length >= 2),
    ...(input.inviteCodeHash ? { inviteCodeHash: input.inviteCodeHash } : {}),
    ...(dailyDateKey ? { dailyDateKey, dailyTournamentCode, dailyBoardSeed } : {}),
    rules,
    seats: input.seats.map((seat) => ({ ...seat })),
    openSeat: waiting,
    activePlayerIndex: 0,
    turnNumber: 1,
    turnId: `${input.matchId}:turn:1`,
    dropsRemaining: rules.dropsPerTurn,
    dropsUsedThisTurn: 0,
    turnPoints: 0,
    collectedThisTurn: [],
    phase: waiting
      ? "waiting"
      : quizEnabled
        ? input.seats[0]?.isComputer ? "computer_answering" : "awaiting_answer"
        : input.seats[0]?.isComputer ? "computer_aiming" : "awaiting_drop",
    phaseStartedAtMs: input.nowMs ?? Date.now(),
    board,
    pusher: createInitialPusherState(0.08, pusherConfigFor(rules), true),
    pusherAtMs: input.nowMs ?? Date.now(),
    coinToDrop: seeded,
    nextCoinSerial: serial + 1,
    scores,
    coinsCollectedByPlayer: emptyTallies(input.seats),
    turnsCompletedByPlayer: emptyTallies(input.seats),
    replay: null,
    computerIntent: null,
    history: [],
    ackedSimulationIds: [],
    releasedTurnIds: [],
    winnerId: null,
    ...(quizEnabled
      ? {
          quizQuestions,
          quizQuestionIndex: 0,
          quizQuestionStarterIndex: 0,
          quizAttemptedPlayerIds: [],
          quizAnswerRevealed: false,
          quizQuestionOpenedAtMs: nowMs,
        }
      : {}),
  };
  return withComputerAimIfNeeded(created);
}

function humanAckPlayerId(state: CoinPusherMatchState): string | null {
  const dropper = state.seats.find((seat) => seat.playerId === state.replay?.playerId);
  if (dropper && !dropper.isComputer) return dropper.playerId;
  return state.seats.find((seat) => !seat.isComputer)?.playerId ?? null;
}

function activeSeat(state: CoinPusherMatchState): CoinPusherSeat {
  const seat = state.seats[state.activePlayerIndex];
  if (!seat) throw new Error("Drop Zone has no active player");
  return seat;
}

function rejectClientScores(action: CoinPusherAction): void {
  const raw = action as unknown as Record<string, unknown>;
  for (const field of CLIENT_SCORE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(raw, field)) {
      throw new Error("Client cannot submit scores, collected coins, or board positions");
    }
  }
}

function assertHumanSeat(state: CoinPusherMatchState, playerId: string): CoinPusherSeat {
  const seat = state.seats.find((item) => item.playerId === playerId);
  if (!seat || seat.isComputer) throw new Error("Unknown player");
  return seat;
}

function resolveDropPosition(state: CoinPusherMatchState, dropPosition: number, slotIndex?: number): number {
  if (state.rules.dropControlMode === "fixed_slots") {
    const slots = state.rules.fixedDropSlots;
    if (!Number.isInteger(slotIndex) || slotIndex == null || slotIndex < 0 || slotIndex >= slots) {
      throw new Error(`slotIndex must be an integer from 0 to ${slots - 1}`);
    }
    if (slots === 1) return 0;
    return Number((-1 + (2 * slotIndex) / (slots - 1)).toFixed(4));
  }
  if (typeof dropPosition !== "number" || !Number.isFinite(dropPosition)) {
    throw new Error("dropPosition must be a finite number from -1 to 1");
  }
  return Number(Math.max(-1, Math.min(1, dropPosition)).toFixed(4));
}

function uniqueCollected(state: CoinPusherMatchState, coins: CollectedCoinRecord[]): CollectedCoinRecord[] {
  const seen = new Set(state.board.collectedCoinIds);
  const fresh: CollectedCoinRecord[] = [];
  for (const coin of coins) {
    if (seen.has(coin.coinId)) continue;
    seen.add(coin.coinId);
    fresh.push(coin);
  }
  return fresh;
}

function computerIntentFor(state: CoinPusherMatchState): ComputerDropIntent {
  const seat = activeSeat(state);
  if (!seat.isComputer || !seat.difficulty) {
    throw new Error("The active seat is not a computer opponent");
  }
  const decisionSeed = seedFrom(`${state.matchId}|${state.turnId}|${state.dropsUsedThisTurn}|cpu`);
  const players = state.seats.map((item, index) => ({
    playerId: item.playerId,
    displayName: item.displayName,
    avatarUrl: item.avatarUrl,
    initials: item.initials,
    accentColor: item.accentColor,
    orderIndex: index,
    score: state.scores[item.playerId] ?? 0,
    totalCoinsCollected: state.coinsCollectedByPlayer[item.playerId] ?? 0,
    turnsCompleted: state.turnsCompletedByPlayer[item.playerId] ?? 0,
    isComputer: item.isComputer,
    difficulty: item.difficulty,
    tagline: item.tagline,
  }));
  const decision = evaluateBoardForComputer({
    boardState: state.board,
    pusherState: state.pusher,
    pusherConfig: pusherConfigFor(state.rules),
    machineConfig: DEFAULT_MACHINE_CONFIG,
    trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
    coinToDrop: state.coinToDrop,
    difficulty: seat.difficulty,
    dropControlMode: state.rules.dropControlMode,
    fixedSlotCount: state.rules.fixedDropSlots,
    players,
    computerPlayerId: seat.playerId,
    decisionSeed,
  });
  return {
    dropPosition: decision.selectedDropPosition,
    ...(decision.slotIndex !== undefined ? { slotIndex: decision.slotIndex } : {}),
    reasoning: decision.reasoning,
    decisionSeed,
  };
}

function withComputerAimIfNeeded(state: CoinPusherMatchState): CoinPusherMatchState {
  if (state.phase !== "computer_aiming") return state;
  if (state.computerIntent) return state;
  return { ...state, computerIntent: computerIntentFor(state) };
}

function finishMatch(state: CoinPusherMatchState, atMs: number, seq: number, delay: number): {
  nextState: CoinPusherMatchState;
  events: ArenaEventEnvelope[];
} {
  // Drop Zone Quiz is won by the player who physically collects the most coins.
  // The legacy coin-pusher mode retains its existing points-based winner rule.
  const winningMetric = quizEnabled(state) ? state.coinsCollectedByPlayer : state.scores;
  const ranked = Object.entries(winningMetric).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const winnerId =
    ranked.length > 0 &&
    ranked[0][1] > 0 &&
    (ranked.length === 1 || ranked[0][1] !== ranked[1][1])
      ? ranked[0][0]
      : null;
  const nextState: CoinPusherMatchState = {
    ...state,
    status: "completed",
    phase: "completed",
    phaseStartedAtMs: atMs,
    openSeat: false,
    replay: null,
    computerIntent: null,
    winnerId,
  };
  return {
    nextState,
    events: [
      createArenaEvent({
        matchId: state.matchId,
        tournamentId: state.tournamentId,
        gameType: "drop_zone",
        type: winnerId ? "winner.confirmed" : "round.completed",
        seq,
        occurredAtMs: atMs,
        broadcastDelayMs: delay,
        visibility: "public",
        idempotencyKey: `${state.matchId}:complete`,
        payload: {
          winnerId,
          scores: state.scores,
          coinsCollectedByPlayer: state.coinsCollectedByPlayer,
          winnerMetric: quizEnabled(state) ? "coins_collected" : "points",
          boardVersion: state.board.boardVersion,
        },
        ...(winnerId ? { visualHints: { confettiBurst: true, soundCue: "victory", bannerText: "Drop Zone winner" } } : {}),
      }),
    ],
  };
}

const QUESTION_ANSWER_TIMEOUT_MS = 25_000;
const COMPUTER_ANSWER_GRACE_MS = 2_500;

function quizEnabled(state: CoinPusherMatchState): boolean {
  return Boolean(state.quizQuestions?.length);
}

function currentQuizQuestion(state: CoinPusherMatchState): DropZoneQuizQuestion | null {
  return state.quizQuestions?.[state.quizQuestionIndex ?? 0] ?? null;
}

function deterministicComputerAnswer(state: CoinPusherMatchState, playerId: string): number {
  const question = currentQuizQuestion(state);
  if (!question) return 0;
  const seat = state.seats.find((item) => item.playerId === playerId);
  const accuracy = seat?.difficulty === "easy" ? 42 : seat?.difficulty === "hard" ? 82 : 64;
  const roll = seedFrom(`${state.matchId}|${question.questionId}|${playerId}|answer`) % 100;
  if (roll < accuracy) return question.correctIndex;
  const wrongSeed = seedFrom(`${state.matchId}|${question.questionId}|${playerId}|wrong`);
  const wrongOption = wrongSeed % (question.options.length - 1);
  return wrongOption >= question.correctIndex ? wrongOption + 1 : wrongOption;
}

function questionEvent(
  state: CoinPusherMatchState,
  type: ArenaEventEnvelope["type"],
  seq: number,
  atMs: number,
  payload: Record<string, unknown>,
  delay: number,
): ArenaEventEnvelope {
  return createArenaEvent({
    matchId: state.matchId,
    tournamentId: state.tournamentId,
    gameType: "drop_zone",
    type,
    seq,
    occurredAtMs: atMs,
    broadcastDelayMs: delay,
    visibility: "public",
    idempotencyKey: `${state.matchId}:quiz:${state.quizQuestionIndex ?? 0}:${type}:${seq}`,
    payload: { questionId: currentQuizQuestion(state)?.questionId ?? null, ...payload },
  });
}

function nextQuestionAfterBothMissed(
  state: CoinPusherMatchState,
  atMs: number,
): CoinPusherMatchState {
  const starterIndex = state.quizQuestionStarterIndex ?? state.activePlayerIndex;
  const starterId = state.seats[starterIndex]?.playerId;
  const turnsCompletedByPlayer = starterId
    ? {
        ...state.turnsCompletedByPlayer,
        [starterId]: (state.turnsCompletedByPlayer[starterId] ?? 0) + 1,
      }
    : state.turnsCompletedByPlayer;
  const everyoneDone = state.seats.every(
    (item) => (turnsCompletedByPlayer[item.playerId] ?? 0) >= state.rules.rounds,
  );
  const nextQuestionIndex = (state.quizQuestionIndex ?? 0) + 1;
  if (everyoneDone || nextQuestionIndex >= (state.quizQuestions?.length ?? 0)) {
    return {
      ...state,
      turnsCompletedByPlayer,
      quizAnswerRevealed: true,
      status: "completed",
      phase: "completed",
      phaseStartedAtMs: atMs,
      openSeat: false,
      replay: null,
      computerIntent: null,
    };
  }
  const nextIndex = (starterIndex + 1) % state.seats.length;
  const nextSeat = state.seats[nextIndex];
  const nextTurn = state.turnNumber + 1;
  return {
    ...state,
    turnsCompletedByPlayer,
    activePlayerIndex: nextIndex,
    turnNumber: nextTurn,
    turnId: `${state.matchId}:turn:${nextTurn}`,
    dropsRemaining: 1,
    dropsUsedThisTurn: 0,
    turnPoints: 0,
    collectedThisTurn: [],
    phase: nextSeat?.isComputer ? "computer_answering" : "awaiting_answer",
    phaseStartedAtMs: atMs,
    replay: null,
    computerIntent: null,
    quizQuestionIndex: nextQuestionIndex,
    quizQuestionStarterIndex: nextIndex,
    quizAttemptedPlayerIds: [],
    quizAnswerRevealed: false,
    quizQuestionOpenedAtMs: atMs,
  };
}

function resolveQuizAnswer(
  state: CoinPusherMatchState,
  playerId: string,
  selectedIndex: number | null,
  ctx: { seqStart: number; occurredAtMs: number; delay: number },
): { nextState: CoinPusherMatchState; events: ArenaEventEnvelope[] } {
  const question = currentQuizQuestion(state);
  if (!quizEnabled(state) || !question) throw new Error("No active Drop Zone question");
  const seat = activeSeat(state);
  if (seat.playerId !== playerId) throw new Error("It is not your question to answer");
  const attempted = state.quizAttemptedPlayerIds ?? [];
  if (attempted.includes(playerId)) throw new Error("You have already answered this question");
  const isCorrect = selectedIndex !== null && selectedIndex === question.correctIndex;

  if (isCorrect) {
    const nextState: CoinPusherMatchState = {
      ...state,
      phase: seat.isComputer ? "computer_aiming" : "awaiting_drop",
      phaseStartedAtMs: ctx.occurredAtMs,
      activePlayerIndex: state.activePlayerIndex,
      dropsRemaining: 1,
      quizAttemptedPlayerIds: [...attempted, playerId],
      quizAnswerRevealed: true,
      computerIntent: null,
    };
    return {
      nextState: withComputerAimIfNeeded(nextState),
      events: [
        questionEvent(state, "question.answered", ctx.seqStart, ctx.occurredAtMs, {
          playerId,
          correct: true,
          correctIndex: question.correctIndex,
          awardedCoinPush: true,
        }, ctx.delay),
      ],
    };
  }

  const nextAttempted = [...attempted, playerId];
  const nextIndex = (state.activePlayerIndex + 1) % state.seats.length;
  if (nextAttempted.length < state.seats.length) {
    const nextSeat = state.seats[nextIndex];
    const passed: CoinPusherMatchState = {
      ...state,
      activePlayerIndex: nextIndex,
      phase: nextSeat?.isComputer ? "computer_answering" : "awaiting_opponent_answer",
      phaseStartedAtMs: ctx.occurredAtMs,
      quizAttemptedPlayerIds: nextAttempted,
      quizAnswerRevealed: false,
      quizQuestionOpenedAtMs: ctx.occurredAtMs,
      computerIntent: null,
    };
    return {
      nextState: passed,
      events: [
        questionEvent(state, "question.passed", ctx.seqStart, ctx.occurredAtMs, {
          playerId,
          passedToPlayerId: nextSeat?.playerId ?? null,
        }, ctx.delay),
      ],
    };
  }

  const advanced = nextQuestionAfterBothMissed(state, ctx.occurredAtMs);
  if (advanced.status === "completed") {
    const done = finishMatch(advanced, ctx.occurredAtMs, ctx.seqStart + 1, ctx.delay);
    return {
      nextState: done.nextState,
      events: [
        questionEvent(state, "question.missed", ctx.seqStart, ctx.occurredAtMs, {
          playerId,
          correctIndex: question.correctIndex,
          explanation: question.explanation ?? null,
          nextQuestion: false,
        }, ctx.delay),
        ...done.events,
      ],
    };
  }
  return {
    nextState: advanced,
    events: [
      questionEvent(state, "question.missed", ctx.seqStart, ctx.occurredAtMs, {
        playerId,
        correctIndex: question.correctIndex,
        explanation: question.explanation ?? null,
        nextQuestion: true,
      }, ctx.delay),
    ],
  };
}

function advanceAfterResolvedDrop(state: CoinPusherMatchState, atMs: number): CoinPusherMatchState {
  const seat = activeSeat(state);
  const dropsRemaining = state.dropsRemaining;
  if (dropsRemaining > 0) {
    const next = {
      ...state,
      phase: seat.isComputer ? ("computer_aiming" as const) : ("awaiting_drop" as const),
      phaseStartedAtMs: atMs,
      replay: null,
      computerIntent: null,
    };
    return withComputerAimIfNeeded(next);
  }

  const quizMode = quizEnabled(state);
  const starterIndex = state.quizQuestionStarterIndex ?? state.activePlayerIndex;
  const completedTurnSeat = quizMode ? state.seats[starterIndex] ?? seat : seat;
  const turnsCompletedByPlayer = {
    ...state.turnsCompletedByPlayer,
    [completedTurnSeat.playerId]: (state.turnsCompletedByPlayer[completedTurnSeat.playerId] ?? 0) + 1,
  };
  const everyoneDone = state.seats.every(
    (item) => (turnsCompletedByPlayer[item.playerId] ?? 0) >= state.rules.rounds,
  );
  if (everyoneDone) {
    return {
      ...state,
      turnsCompletedByPlayer,
      phase: "completed",
      phaseStartedAtMs: atMs,
      status: "completed",
      replay: null,
      computerIntent: null,
    };
  }

  const nextIndex = quizMode
    ? (starterIndex + 1) % state.seats.length
    : (state.activePlayerIndex + 1) % state.seats.length;
  const nextTurn = state.turnNumber + 1;
  const nextQuestionIndex = (state.quizQuestionIndex ?? -1) + 1;
  const quizDeckExhausted = quizMode && nextQuestionIndex >= (state.quizQuestions?.length ?? 0);
  const moved: CoinPusherMatchState = {
    ...state,
    turnsCompletedByPlayer,
    activePlayerIndex: nextIndex,
    turnNumber: nextTurn,
    turnId: `${state.matchId}:turn:${nextTurn}`,
    dropsRemaining: quizMode ? 1 : state.rules.dropsPerTurn,
    dropsUsedThisTurn: 0,
    turnPoints: 0,
    collectedThisTurn: [],
    phase: quizMode
      ? state.seats[nextIndex]?.isComputer ? "computer_answering" : "awaiting_answer"
      : state.seats[nextIndex]?.isComputer ? "computer_aiming" : "awaiting_drop",
    phaseStartedAtMs: atMs,
    replay: null,
    computerIntent: null,
    ...(quizMode
      ? {
          quizQuestionIndex: nextQuestionIndex,
          quizQuestionStarterIndex: nextIndex,
          quizAttemptedPlayerIds: [],
          quizAnswerRevealed: false,
          quizQuestionOpenedAtMs: atMs,
        }
      : {}),
    ...(quizDeckExhausted
      ? { phase: "completed" as const, status: "completed" as const, winnerId: null }
      : {}),
  };
  return quizDeckExhausted ? moved : withComputerAimIfNeeded(moved);
}

function commitSimulation(
  state: CoinPusherMatchState,
  input: {
    playerId: string;
    dropPosition: number;
    seedText: string;
    dropKey: string;
    atMs: number;
    seqStart: number;
    delay: number;
  },
): { nextState: CoinPusherMatchState; events: ArenaEventEnvelope[] } {
  const simulationSeed = seedFrom(input.seedText);
  const simulationId = `sim-${input.dropKey}`;
  const dropId = `drop-${input.dropKey}`;
  const result = DeterministicSimulationController.simulateDrop({
    simulationId,
    dropId,
    simulationSeed,
    dropPosition: input.dropPosition,
    playerId: input.playerId,
    coinToDrop: state.coinToDrop,
    boardState: state.board,
    pusherState: state.pusher,
    pusherConfig: pusherConfigFor(state.rules),
    machineConfig: DEFAULT_MACHINE_CONFIG,
    trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
  });
  const collectedCoins = uniqueCollected(state, result.collectedCoins);
  const collectedCoinIds = collectedCoins.map((coin) => coin.coinId);
  const pointsEarned = collectedCoins.reduce((sum, coin) => sum + coin.pointValue, 0);
  const removed = new Set(collectedCoinIds);
  const finalBoard: BoardState = {
    ...result.finalBoardState,
    coins: result.finalBoardState.coins.filter((coin) => !removed.has(coin.coinId) && coin.physicsState !== "collected"),
    collectedCoinIds: Array.from(new Set([...state.board.collectedCoinIds, ...result.finalBoardState.collectedCoinIds, ...collectedCoinIds])),
  };
  const scores = { ...state.scores, [input.playerId]: (state.scores[input.playerId] ?? 0) + pointsEarned };
  const coinsCollectedByPlayer = {
    ...state.coinsCollectedByPlayer,
    [input.playerId]: (state.coinsCollectedByPlayer[input.playerId] ?? 0) + collectedCoins.length,
  };
  const serial = state.nextCoinSerial;
  const nextCoin = makeCoin(
    state,
    serial,
    state.dailyDateKey
      ? seedFrom(`daily|${state.dailyDateKey}|coin|${serial}`)
      : seedFrom(`${state.matchId}|coin|${serial}|${dropId}`),
  );
  const replay: CoinPusherReplay = {
    simulationId,
    simulationSeed,
    dropId,
    dropPosition: input.dropPosition,
    playerId: input.playerId,
    coinToDrop: state.coinToDrop,
    initialBoard: BoardStateManager.cloneBoard(state.board),
    initialPusher: { ...state.pusher },
    collectedCoinIds,
    collectedCoins,
    pointsEarned,
    finalBoard,
    finalPusher: result.finalPusherState,
  };
  const history: CoinPusherDropRecord[] = [
    ...state.history,
    {
      turnId: state.turnId,
      dropId,
      simulationId,
      playerId: input.playerId,
      collectedCoinIds,
      pointValues: collectedCoins.map((coin) => coin.pointValue),
      pointsAwarded: pointsEarned,
      boardVersion: finalBoard.boardVersion,
      atMs: input.atMs,
    },
  ];
  const nextState: CoinPusherMatchState = {
    ...state,
    phase: "resolving",
    phaseStartedAtMs: input.atMs,
    board: finalBoard,
    pusher: result.finalPusherState,
    pusherAtMs: input.atMs + Math.round(DEFAULT_TRAJECTORY_CONFIG.durationSeconds * 1000),
    scores,
    coinsCollectedByPlayer,
    dropsRemaining: state.dropsRemaining - 1,
    dropsUsedThisTurn: state.dropsUsedThisTurn + 1,
    turnPoints: state.turnPoints + pointsEarned,
    collectedThisTurn: [...state.collectedThisTurn, ...collectedCoins],
    coinToDrop: nextCoin,
    nextCoinSerial: serial + 1,
    replay,
    computerIntent: null,
    history,
  };
  const events = [
    createArenaEvent({
      matchId: state.matchId,
      tournamentId: state.tournamentId,
      gameType: "drop_zone",
      type: "drop.token_landed",
      seq: input.seqStart,
      occurredAtMs: input.atMs,
      broadcastDelayMs: input.delay,
      visibility: "public",
      idempotencyKey: `${state.matchId}:${dropId}`,
      payload: {
        dropId,
        simulationId,
        simulationSeed,
        turnId: state.turnId,
        playerId: input.playerId,
        dropPosition: input.dropPosition,
        collectedCoinIds,
        collectedCoins: collectedCoins.map((coin) => ({
          coinId: coin.coinId,
          coinType: coin.coinType,
          pointValue: coin.pointValue,
          depositedByPlayerId: coin.depositedByPlayerId ?? null,
        })),
        pointsEarned,
        boardVersion: finalBoard.boardVersion,
      },
    }),
    createArenaEvent({
      matchId: state.matchId,
      tournamentId: state.tournamentId,
      gameType: "drop_zone",
      type: "score.updated",
      seq: input.seqStart + 1,
      occurredAtMs: input.atMs,
      broadcastDelayMs: input.delay,
      visibility: "public",
      idempotencyKey: `${state.matchId}:${dropId}:score`,
      payload: {
        playerId: input.playerId,
        pointsEarned,
        score: scores[input.playerId],
        turnId: state.turnId,
        zeroScore: pointsEarned === 0,
      },
    }),
  ];
  return { nextState, events };
}

export function applyCoinPusherAction(
  state: CoinPusherMatchState,
  action: CoinPusherAction,
  ctx: { seqStart: number; occurredAtMs: number; broadcastDelayMs?: number; clientActionId: string },
): { nextState: CoinPusherMatchState; events: ArenaEventEnvelope[] } {
  rejectClientScores(action);
  const delay = ctx.broadcastDelayMs ?? 0;
  if (state.status === "completed" || state.phase === "completed") {
    throw new Error("Drop Zone match is already completed");
  }

  if (action.type === "complete_match") {
    return finishMatch(state, ctx.occurredAtMs, ctx.seqStart, delay);
  }

  if (action.type === "join") {
    if (!quizEnabled(state)) {
      throw new Error("This older Drop Zone room has no quiz deck. Start a new Drop Zone Quiz match.");
    }
    if (!state.openSeat || state.status !== "waiting") throw new Error("This Drop Zone table is not open");
    assertHumanSeatOrNew(state, action.playerId);
    if (state.seats.some((seat) => seat.playerId === action.playerId)) {
      throw new Error("You are already seated");
    }
    if (state.mode === "private") {
      const code = action.inviteCode ?? "";
      if (!state.inviteCodeHash || hashInviteCode(code) !== state.inviteCodeHash) {
        throw new Error("Invalid invite code");
      }
    }
    const humans = state.seats.filter((seat) => !seat.isComputer).length;
    if (humans >= state.rules.maxPlayers) throw new Error("This Drop Zone table is full");
    const name = (action.displayName ?? "Player").trim().slice(0, 40) || "Player";
    const seat: CoinPusherSeat = {
      playerId: action.playerId,
      displayName: name,
      ...(action.avatarUrl ? { avatarUrl: action.avatarUrl } : {}),
      initials: (action.initials ?? initialsOf(name)).slice(0, 3),
      accentColor: "#38BDF8",
      isComputer: false,
    };
    const seats = [...state.seats, seat];
    const filled = seats.filter((item) => !item.isComputer).length >= state.rules.maxPlayers;
    let next: CoinPusherMatchState = {
      ...state,
      seats,
      scores: { ...state.scores, [seat.playerId]: 0 },
      coinsCollectedByPlayer: { ...state.coinsCollectedByPlayer, [seat.playerId]: 0 },
      turnsCompletedByPlayer: { ...state.turnsCompletedByPlayer, [seat.playerId]: 0 },
      openSeat: !filled,
      status: filled ? "live" : "waiting",
      phase: filled
        ? quizEnabled(state) ? "awaiting_answer" : "awaiting_drop"
        : "waiting",
      ...(filled && quizEnabled(state)
        ? {
            quizQuestionIndex: 0,
            quizQuestionStarterIndex: 0,
            quizAttemptedPlayerIds: [],
            quizAnswerRevealed: false,
            quizQuestionOpenedAtMs: ctx.occurredAtMs,
            dropsRemaining: 1,
          }
        : {}),
      phaseStartedAtMs: ctx.occurredAtMs,
      ranked: state.mode !== "solo" && state.mode !== "daily_tournament" && filled,
    };
    next = withComputerAimIfNeeded(next);
    return {
      nextState: next,
      events: [
        createArenaEvent({
          matchId: state.matchId,
          gameType: "drop_zone",
          type: "contestant.joined",
          seq: ctx.seqStart,
          occurredAtMs: ctx.occurredAtMs,
          broadcastDelayMs: delay,
          visibility: "public",
          idempotencyKey: `${state.matchId}:join:${action.playerId}`,
          payload: { playerId: action.playerId, started: filled },
        }),
      ],
    };
  }

  if (state.status !== "live") throw new Error("Drop Zone is waiting for players");

  if (action.type === "answer_computer") {
    const seat = activeSeat(state);
    if (state.phase !== "computer_answering" || !seat.isComputer || seat.playerId !== action.playerId) {
      throw new Error("The computer is not ready to answer");
    }
    return resolveQuizAnswer(state, seat.playerId, deterministicComputerAnswer(state, seat.playerId), {
      seqStart: ctx.seqStart,
      occurredAtMs: ctx.occurredAtMs,
      delay,
    });
  }

  assertHumanSeat(state, action.playerId);

  if (action.type === "submit_answer" || action.type === "timeout_answer") {
    if (!quizEnabled(state)) throw new Error("Drop Zone quiz is not enabled for this match");
    if (state.phase !== "awaiting_answer" && state.phase !== "awaiting_opponent_answer") {
      throw new Error("The question is not accepting answers");
    }
    if (action.type === "submit_answer") {
      const question = currentQuizQuestion(state);
      if (!question || action.questionId !== question.questionId) {
        throw new Error("That question has expired. Refresh the match.");
      }
      if (!Number.isInteger(action.selectedIndex) || action.selectedIndex < 0 || action.selectedIndex >= question.options.length) {
        throw new Error("Choose one of the available answers");
      }
      return resolveQuizAnswer(state, action.playerId, action.selectedIndex, {
        seqStart: ctx.seqStart,
        occurredAtMs: ctx.occurredAtMs,
        delay,
      });
    }
    return resolveQuizAnswer(state, action.playerId, null, {
      seqStart: ctx.seqStart,
      occurredAtMs: ctx.occurredAtMs,
      delay,
    });
  }

  if (action.type === "ack_simulation") {
    if (state.ackedSimulationIds.includes(action.simulationId)) {
      return { nextState: state, events: [] };
    }
    if (state.phase !== "resolving" || state.replay?.simulationId !== action.simulationId) {
      throw new Error("No matching drop is waiting for acknowledgement");
    }
    const ackPlayerId = humanAckPlayerId(state);
    if (ackPlayerId && action.playerId !== ackPlayerId) {
      throw new Error("Only the player who dropped can acknowledge this result");
    }
    const advanced = advanceAfterResolvedDrop(
      { ...state, ackedSimulationIds: [...state.ackedSimulationIds, action.simulationId].slice(-24) },
      ctx.occurredAtMs,
    );
    if (advanced.status === "completed") {
      const done = finishMatch(advanced, ctx.occurredAtMs, ctx.seqStart, delay);
      return {
        nextState: { ...done.nextState, ackedSimulationIds: advanced.ackedSimulationIds },
        events: done.events,
      };
    }
    return {
      nextState: advanced,
      events: [
        createArenaEvent({
          matchId: state.matchId,
          gameType: "drop_zone",
          type: "round.completed",
          seq: ctx.seqStart,
          occurredAtMs: ctx.occurredAtMs,
          broadcastDelayMs: delay,
          visibility: "public",
          idempotencyKey: `${state.matchId}:ack:${action.simulationId}`,
          payload: {
            simulationId: action.simulationId,
            activePlayerId: advanced.seats[advanced.activePlayerIndex]?.playerId ?? null,
            phase: advanced.phase,
            dropsRemaining: advanced.dropsRemaining,
            turnId: advanced.turnId,
          },
        }),
      ],
    };
  }

  if (action.type === "release_computer") {
    const seat = activeSeat(state);
    if (state.phase !== "computer_aiming" || !seat.isComputer) {
      if (state.releasedTurnIds.includes(state.turnId)) return { nextState: state, events: [] };
      throw new Error("The computer is not ready to drop");
    }
    const intent = state.computerIntent ?? computerIntentFor(state);
    const dropPosition = resolveDropPosition(state, intent.dropPosition, intent.slotIndex);
    const committed = commitSimulation(
      { ...state, releasedTurnIds: [...state.releasedTurnIds, state.turnId].slice(-24), computerIntent: intent },
      {
        playerId: seat.playerId,
        dropPosition,
        seedText: `${state.matchId}|${state.turnId}|${intent.decisionSeed}|cpu-drop`,
        dropKey: `${state.turnId}-${state.dropsUsedThisTurn + 1}`,
        atMs: ctx.occurredAtMs,
        seqStart: ctx.seqStart,
        delay,
      },
    );
    return committed;
  }

  if (action.type !== "drop") {
    throw new Error("Unsupported Drop Zone action");
  }

  const seat = activeSeat(state);
  if (state.phase !== "awaiting_drop") throw new Error("A drop is already being resolved");
  if (seat.isComputer || seat.playerId !== action.playerId) {
    throw new Error("It is not your turn");
  }
  if (state.dropsRemaining < 1) throw new Error("No drops remaining this turn");
  const dropPosition = resolveDropPosition(state, action.dropPosition, action.slotIndex);
  return commitSimulation(state, {
    playerId: seat.playerId,
    dropPosition,
    seedText: state.dailyDateKey
      ? `daily|${state.dailyDateKey}|drop|${state.history.length}|${dropPosition}`
      : `${state.matchId}|${ctx.clientActionId}|drop`,
    dropKey: ctx.clientActionId,
    atMs: ctx.occurredAtMs,
    seqStart: ctx.seqStart,
    delay,
  });
}

function assertHumanSeatOrNew(state: CoinPusherMatchState, playerId: string): void {
  if (!playerId.trim() || isDropZoneComputer(playerId)) throw new Error("Unknown player");
  if (state.seats.some((seat) => seat.playerId === playerId && seat.isComputer)) {
    throw new Error("Unknown player");
  }
}

const ACK_GRACE_MS = 2_000;
const COMPUTER_RELEASE_GRACE_MS = 8_000;

/**
 * A committed drop or a stored computer aim must not wait forever for the browser.
 * Returns the maintenance action a snapshot poll should apply, or null when the
 * phase is still inside its animation window.
 */
export function dueDropZoneMaintenance(state: CoinPusherMatchState, nowMs: number): CoinPusherAction | null {
  const started = state.phaseStartedAtMs ?? 0;
  if (started <= 0 || state.status !== "live") return null;
  const actorId = state.phase === "resolving"
    ? humanAckPlayerId(state)
    : state.seats[state.activePlayerIndex]?.playerId ?? null;
  if (!actorId) return null;
  if (state.phase === "resolving" && state.replay) {
    const waitMs = Math.ceil(DEFAULT_TRAJECTORY_CONFIG.durationSeconds * 1000) + ACK_GRACE_MS;
    if (nowMs - started < waitMs) return null;
    return { type: "ack_simulation", playerId: actorId, simulationId: state.replay.simulationId };
  }
  if (
    state.phase === "awaiting_answer" ||
    state.phase === "awaiting_opponent_answer"
  ) {
    if (nowMs - started >= QUESTION_ANSWER_TIMEOUT_MS) {
      return { type: "timeout_answer", playerId: actorId };
    }
  }
  if (state.phase === "computer_answering" && nowMs - started >= COMPUTER_ANSWER_GRACE_MS) {
    return { type: "answer_computer", playerId: actorId };
  }
  if (state.phase === "computer_aiming" && nowMs - started >= COMPUTER_RELEASE_GRACE_MS) {
    return { type: "release_computer", playerId: state.seats.find((seat) => !seat.isComputer)?.playerId ?? actorId };
  }
  return null;
}

/** Snapshot copy. The invite hash never leaves the authoritative record. */
export function projectCoinPusherState(
  state: CoinPusherMatchState,
  mode: "full_broadcast" | "low_data",
): ProjectedCoinPusherMatchState {
  const {
    inviteCodeHash: _hidden,
    quizQuestions: _privateDeck,
    quizQuestionStarterIndex: _privateStarter,
    quizAttemptedPlayerIds: attempted = [],
    ...rest
  } = state;
  const projected: ProjectedCoinPusherMatchState = {
    ...rest,
    quizEnabled: quizEnabled(state),
    quizQuestionCount: state.quizQuestions?.length ?? 0,
    activeQuizPlayerId: state.seats[state.activePlayerIndex]?.playerId ?? null,
    lastIncorrectAnswererId:
      !state.quizAnswerRevealed ||
      (state.status === "completed" && attempted.length >= state.seats.length)
        ? attempted[attempted.length - 1] ?? null
        : null,
  };
  if (mode === "low_data") return { ...projected, replay: null };
  return projected;
}

export function coinPusherWinnerForPayout(state: CoinPusherMatchState): string | null {
  if (!state.ranked || !state.winnerId || isDropZoneComputer(state.winnerId)) return null;
  return state.winnerId;
}
