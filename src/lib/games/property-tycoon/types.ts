/**
 * Lagos Property Tycoon — authoritative state, intent and snapshot contracts.
 *
 * Everything in `TycoonState` is server-owned. The Godot/React client only ever sends
 * `TycoonIntent`s and renders `TycoonSnapshot`s produced by `projectTycoonForViewer`.
 */

export type EconomyMode = "FRIENDLY" | "EQUAL_CAPITAL" | "CAPITALIST";
export type CompletionObjective = "TIMED_CHAMPIONSHIP" | "BANKRUPTCY_CHAMPIONSHIP";
export type PrizeStructure = "WINNER_TAKES_ALL" | "TOP_THREE_SPLIT";
export type PrisonId = "kirikiri_prison" | "ikoyi_prison";
export type VehicleId = "veh_yellow_danfo" | "veh_white_korope";

export type TurnPhase =
  | "AWAITING_ROLL"
  | "AWAITING_ACTION"
  | "AWAITING_EVENT"
  | "AWAITING_DEBT"
  | "COMPLETED";

export type MatchStatus = "ACTIVE" | "PAUSED" | "COMPLETED";

export interface TycoonConfig {
  mode: EconomyMode;
  objective: CompletionObjective;
  prizeStructure: PrizeStructure;
  /** Timed championship length in seconds of play-clock; 0 for bankruptcy championship. */
  durationSec: number;
  turnTimerSec: number;
  seasonIntervalSec: number;
  platformFeePct: number;
  /** Real-value modes: in-game cash is a closed pot (bank can only pay what it has received). */
  closedPot: boolean;
}

export interface TycoonSeat {
  userId: string;
  displayName: string;
  seat: number;
  /** Starting in-game cash. Server derived from mode + room tier, never client supplied. */
  startingCash: number;
}

export interface PrisonState {
  assignmentId: string;
  prisonId: PrisonId;
  vehicleId: VehicleId;
  turnsRemaining: number;
  bailAmount: number;
  offenceCode: string;
  ruleId: string;
}

export interface PendingDebt {
  creditorId: string | null; // null => bank
  amount: number;
  reason: string;
  resumePhase: "AWAITING_ROLL" | "AWAITING_ACTION";
}

export interface PendingMove {
  remainingSteps: number;
  destinationTile: number;
  zoneId: string;
}

export interface TycoonPlayer {
  id: string;
  seat: number;
  name: string;
  archetype: string;
  colorHex: string;
  cash: number;
  tileIndex: number;
  prison: PrisonState | null;
  prisonVisits: number;
  skipTurns: number;
  isBankrupt: boolean;
  eliminatedOrder: number | null;
  connected: boolean;
  consecutiveTimeouts: number;
  pauseQuotaUsed: number;
  /** Total cash added via authorised capital top-ups (capitalist mode). */
  topUpCash: number;
  startingCash: number;
  /** Seasonal windows opened but not yet paid, and windows already paid (never charged twice). */
  seasonDue: number[];
  seasonSettled: number[];
  pendingDebt: PendingDebt | null;
  /** Movement interrupted by a traffic zone; resumed on the player's next playable turn. */
  pendingMove: PendingMove | null;
}

export interface PropertyRuntime {
  ownerId: string | null;
  level: number; // 0..4
  utilities: string[];
  mortgaged: boolean;
}

export interface EventChoiceView {
  id: string;
  label: string;
  cashDelta: number;
  turnDelay: number;
  outcomeText: string;
}

export interface ActiveEvent {
  instanceId: string;
  eventId: string;
  category: string;
  title: string;
  subtitle: string;
  dialogue: string;
  sceneRef: string;
  targetPlayerId: string;
  tileIndex: number | null;
  districtId: string | null;
  propertyId: string | null;
  isSeasonal: boolean;
  seasonWindow: number | null;
  choices: EventChoiceView[];
  /** Phase to return to once the event resolves. */
  resumePhase: "AWAITING_ROLL" | "AWAITING_ACTION";
  checkpoint: { type: "POLICE" | "AGBERO"; checkpointId: string } | null;
  traffic: { zoneId: string } | null;
  openedAtPlayMs: number;
}

export interface TrafficZoneInstance {
  zoneId: string;
  startedRound: number;
  untilRound: number;
  trappedPlayerIds: string[];
}

export interface PrisonTransit {
  assignmentId: string;
  playerId: string;
  prisonId: PrisonId;
  vehicleId: VehicleId;
  fromTile: number;
  toTile: number;
  startedPlayMs: number;
  durationMs: number;
}

export interface TradeOffer {
  id: string;
  fromId: string;
  toId: string;
  offerPropertyIds: string[];
  requestPropertyIds: string[];
  offerCash: number;
  requestCash: number;
  createdPlayMs: number;
  expiresPlayMs: number;
}

export interface PauseState {
  status: "ACTIVE" | "PAUSE_REQUESTED" | "PAUSED" | "RESUME_WAITING";
  requestedBy: string | null;
  requestExpiresPlayMs: number | null;
  approvals: Record<string, boolean>;
  ready: Record<string, boolean>;
  pausedAtMs: number | null;
  totalPauses: number;
}

export interface SeasonWindow {
  windowIndex: number;
  scheduleId: string;
  eventId: string;
  label: string;
  openedAtPlayMs: number;
}

export interface StandingRow {
  rank: number;
  playerId: string;
  name: string;
  cash: number;
  propertyValue: number;
  buildingValue: number;
  debt: number;
  netWorth: number;
  isBankrupt: boolean;
}

export interface MatchResult {
  reason: "TIMER_EXPIRED" | "LAST_SURVIVOR" | "ABANDONED";
  winnerId: string | null;
  standings: StandingRow[];
  /** Percentage shares of the prize pool per rank (sum 100); ledger layer converts to coin. */
  prizeShares: { playerId: string; rank: number; sharePct: number }[];
  completedAtPlayMs: number;
}

export interface RecentEvent {
  n: number;
  kind: string;
  playerId?: string;
  payload: Record<string, unknown>;
  atPlayMs: number;
}

export interface TycoonState {
  schemaVersion: 1;
  matchId: string;
  config: TycoonConfig;
  /** SECRET. Never projected. */
  rngSeed: string;
  rngCounter: number;
  version: number;
  eventCounter: number;
  status: MatchStatus;
  turnPhase: TurnPhase;
  round: number;
  turnOrder: string[];
  currentPlayerId: string;
  players: TycoonPlayer[];
  properties: Record<string, PropertyRuntime>;
  bank: number;
  playClockMs: number;
  lastTickMs: number;
  startedAtMs: number;
  turnDeadlinePlayMs: number | null;
  lastDice: [number, number] | null;
  lastPath: number[];
  activeEvent: ActiveEvent | null;
  prisonTransit: PrisonTransit | null;
  traffic: TrafficZoneInstance[];
  trades: TradeOffer[];
  pause: PauseState;
  season: { current: SeasonWindow | null; opened: number };
  banner: string;
  recent: RecentEvent[];
  processedActionIds: string[];
  tradeCounter: number;
  instanceCounter: number;
  result: MatchResult | null;
}

/* ───────────────────────────── Intents ───────────────────────────── */

export type TycoonIntentType =
  | "ROLL_DICE"
  | "BUY_PROPERTY"
  | "DECLINE_PROPERTY"
  | "UPGRADE_PROPERTY"
  | "SELL_BUILDING"
  | "INSTALL_UTILITY"
  | "TOGGLE_MORTGAGE"
  | "RESOLVE_EVENT_CHOICE"
  | "PAY_PRISON_BAIL"
  | "ROLL_PRISON_ESCAPE"
  | "SERVE_PRISON_TURN"
  | "PROPOSE_TRADE"
  | "RESPOND_TRADE"
  | "CANCEL_TRADE"
  | "PAY_DEBT"
  | "DECLARE_BANKRUPTCY"
  | "END_TURN"
  | "REQUEST_PAUSE"
  | "APPROVE_PAUSE"
  | "DENY_PAUSE"
  | "MARK_READY_TO_RESUME"
  | "FORFEIT_MATCH";

export const TYCOON_INTENT_TYPES: readonly TycoonIntentType[] = [
  "ROLL_DICE",
  "BUY_PROPERTY",
  "DECLINE_PROPERTY",
  "UPGRADE_PROPERTY",
  "SELL_BUILDING",
  "INSTALL_UTILITY",
  "TOGGLE_MORTGAGE",
  "RESOLVE_EVENT_CHOICE",
  "PAY_PRISON_BAIL",
  "ROLL_PRISON_ESCAPE",
  "SERVE_PRISON_TURN",
  "PROPOSE_TRADE",
  "RESPOND_TRADE",
  "CANCEL_TRADE",
  "PAY_DEBT",
  "DECLARE_BANKRUPTCY",
  "END_TURN",
  "REQUEST_PAUSE",
  "APPROVE_PAUSE",
  "DENY_PAUSE",
  "MARK_READY_TO_RESUME",
  "FORFEIT_MATCH",
];

export interface TycoonIntent {
  type: TycoonIntentType;
  /** Authenticated user id resolved server-side. Never a client-supplied field. */
  actorId: string;
  clientActionId: string;
  nowMs: number;
  /** Optional optimistic concurrency guard: reject when the client acted on stale state. */
  expectedVersion?: number;
  payload?: Record<string, unknown>;
}

export type RejectCode =
  | "NOT_FOUND"
  | "MATCH_NOT_ACTIVE"
  | "PAUSED"
  | "NOT_YOUR_TURN"
  | "WRONG_PHASE"
  | "BAD_PAYLOAD"
  | "INSUFFICIENT_FUNDS"
  | "NOT_OWNER"
  | "RULE_VIOLATION"
  | "STALE_STATE"
  | "ELIMINATED"
  | "UNKNOWN_INTENT";

export interface TycoonEventOut {
  kind: string;
  visibility: "public" | "player_only" | "host_only";
  playerId?: string;
  /** For player_only: the user ids permitted to see this event. */
  recipientIds?: string[];
  payload: Record<string, unknown>;
}

export type IntentResult =
  | { ok: true; deduplicated: boolean; state: TycoonState; events: TycoonEventOut[] }
  | { ok: false; code: RejectCode; reason: string; state: TycoonState; events: TycoonEventOut[] };

export interface TickResult {
  state: TycoonState;
  events: TycoonEventOut[];
  changed: boolean;
}

/* ──────────────────────────── Snapshot ───────────────────────────── */

export type ViewerRole = "player" | "spectator";

export interface SnapshotPlayer {
  id: string;
  seat: number;
  name: string;
  archetype: string;
  colorHex: string;
  cash: number;
  debt: number;
  tileIndex: number;
  prison: { prisonId: PrisonId; vehicleId: VehicleId; turnsRemaining: number; bailAmount: number } | null;
  skipTurns: number;
  isBankrupt: boolean;
  connected: boolean;
  propertyIds: string[];
  netWorth: number;
  hasPendingMove: boolean;
}

export interface SnapshotProperty {
  ownerId: string | null;
  level: number;
  utilities: string[];
  mortgaged: boolean;
  rent: number;
}

export interface TycoonSnapshot {
  schema: "trc.property-tycoon.snapshot/1";
  matchId: string;
  snapshotVersion: number;
  stateHash: string;
  serverTimeMs: number;
  status: MatchStatus;
  turnPhase: TurnPhase;
  round: number;
  room: {
    mode: EconomyMode;
    objective: CompletionObjective;
    prizeStructure: PrizeStructure;
    durationSec: number;
    realValue: boolean;
    platformFeePct: number;
  };
  clock: {
    playClockMs: number;
    remainingMs: number | null;
    turnDeadlineInMs: number | null;
  };
  viewer: { role: ViewerRole; playerId: string | null; availableActions: TycoonIntentType[] };
  currentPlayerId: string;
  turnOrder: string[];
  lastDice: [number, number] | null;
  lastPath: number[];
  players: SnapshotPlayer[];
  properties: Record<string, SnapshotProperty>;
  activeEvent: {
    instanceId: string;
    eventId: string;
    category: string;
    title: string;
    subtitle: string;
    dialogue: string;
    sceneRef: string;
    targetPlayerId: string;
    tileIndex: number | null;
    districtId: string | null;
    isSeasonal: boolean;
    checkpoint: { type: "POLICE" | "AGBERO"; checkpointId: string } | null;
    traffic: { zoneId: string } | null;
    /** Only present for the target player; spectators and other players never see options. */
    choices: EventChoiceView[] | null;
  } | null;
  prisonTransit: PrisonTransit | null;
  traffic: {
    zones: {
      zoneId: string;
      title: string;
      message: string;
      districtId: string;
      affectedTileIndices: number[];
      intensity: string;
      vehicleQueueCount: number;
      untilRound: number;
      trappedPlayerIds: string[];
      alternativeRouteCost: number;
    }[];
  };
  /** Trades only for the two parties; always empty for spectators. */
  trades: TradeOffer[];
  pause: {
    status: PauseState["status"];
    requestedBy: string | null;
    approvals: Record<string, boolean>;
    ready: Record<string, boolean>;
  };
  season: {
    current: { windowIndex: number; label: string; eventId: string } | null;
    nextWindowInMs: number;
    myObligationDue: boolean;
  };
  standings: StandingRow[];
  banner: string;
  recentEvents: RecentEvent[];
  result: MatchResult | null;
  /** Mode-level capabilities the UI must honour. */
  capabilities: { topUpAllowed: boolean; topUpPacks: { packId: string; label: string; cash: number }[] };
}
