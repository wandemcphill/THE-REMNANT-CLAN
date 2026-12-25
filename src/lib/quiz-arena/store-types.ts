import type {
  AvatarId,
  CompetitiveMode,
  Difficulty,
  HostId,
  QuizCategoryId,
  StudioNameplateId,
  StudioOutfitId,
} from "@/games/trc-quiz-arena/types";
import type {
  ArtworkThemeId,
  PrizeDistribution,
  TournamentBracket,
  TournamentMatchFormat,
  TournamentResult,
  TournamentStatus,
  TournamentVisibility,
} from "@/games/trc-quiz-arena/tournaments/types";
import type {
  PaidEligibilityRecord,
  QuizArenaSettingsRecord,
} from "./compliance";
import type { StoredExposureRow } from "./question-service";

export interface QuizArenaProfileRecord {
  userId: string;
  avatarId: AvatarId;
  outfitId: StudioOutfitId;
  nameplateId: StudioNameplateId;
  preferredHostId: HostId;
  updatedAtIso: string;
}

export interface CosmeticEntitlementRecord {
  userId: string;
  cosmeticId: string;
  category: "outfit" | "nameplate" | "avatar" | "host";
  unlockSource: string;
  referenceEvent: string;
  grantedBy: string | null;
  unlockedAtIso: string;
}

export interface QuizArenaStatsRecord {
  userId: string;
  gamesPlayed: number;
  wins: number;
  bestScore: number;
  bestStreak: number;
  totalCorrect: number;
  totalAnswered: number;
  totalSkipped: number;
  perfectSpeedCount: number;
  unlockedBadgeCount: number;
  tournamentsWon: number;
  tournamentsFinalist: number;
  ladderMatchesWon: number;
  achievements: Record<string, { badgeId: string; unlockedAtIso: string }>;
  dailyProgress: {
    completedDates: Record<
      string,
      { rawScore: number; totalWithBonus: number; completedAtIso: string }
    >;
    currentStreak: number;
    bestStreak: number;
    lastCompletedDateKey: string | null;
  };
  updatedAtIso: string;
}

export interface SoloSessionRecord {
  id: string;
  userId: string | null;
  guestSessionId: string | null;
  mode: "solo" | "daily" | "ELADA_LADDER";
  competitiveMode: CompetitiveMode;
  config: Record<string, unknown>;
  questionIds: string[];
  secretAnswers: Record<string, { correctIndex: 0 | 1 | 2 | 3; explanation: string }>;
  revealedIndices: number[];
  answers: Record<
    string,
    {
      selectedOptionIndex: number | null;
      skipped: boolean;
      elapsedMs: number;
      pointsDelta: number;
      outcome: "correct" | "incorrect" | "skipped" | "timeout";
    }
  >;
  status: "active" | "completed" | "abandoned";
  createdAtIso: string;
  updatedAtIso: string;
}

export interface TournamentRecord {
  id: string;
  publicSlug: string;
  organizerId: string;
  organizerDisplayName: string;
  organizerAvatarId: AvatarId;
  officialHostId: HostId;
  title: string;
  description: string;
  artworkTheme: ArtworkThemeId;
  category: QuizCategoryId;
  countrySubtopic?: string;
  difficulty: Difficulty;
  competitiveMode: CompetitiveMode;
  matchFormat: TournamentMatchFormat;
  advancingPerMatch: 1 | 2;
  maxCapacity: number;
  questionsPerMatch: number;
  responseDeadlineSeconds: number;
  aiLevel: string;
  launchMode: "MANUAL" | "SCHEDULED";
  scheduledStartAtIso: string | null;
  registrationDeadlineAtIso: string | null;
  checkInWindowMinutes: number;
  visibility: TournamentVisibility;
  isRoomLocked: boolean;
  roomCodeHash: string | null;
  roomCodeSalt: string | null;
  spectateTokenHash: string | null;
  spectatorTokenPublic: string | null;
  allowSpectators: boolean;
  allowSpectatorsWithoutCode: boolean;
  entryType: "FREE" | "COIN_ENTRY";
  entryFeeCoins: number;
  platformFeeBpsSnapshot: number;
  prizeDistribution: PrizeDistribution;
  status: TournamentStatus;
  rulesLocked: boolean;
  usedQuestionIds: string[];
  bracketState: TournamentBracket | null;
  resultState: TournamentResult | null;
  settlementStatus:
    | "none"
    | "pending"
    | "held_dispute"
    | "settled"
    | "refunded"
    | "failed";
  version: number;
  createdAtIso: string;
  startedAtIso: string | null;
  completedAtIso: string | null;
  updatedAtIso: string;
}

export interface ParticipantRecord {
  id: string;
  tournamentId: string;
  userId: string;
  displayNameSnapshot: string;
  avatarIdSnapshot: AvatarId;
  outfitIdSnapshot: StudioOutfitId;
  nameplateIdSnapshot: StudioNameplateId;
  seed: number;
  checkedIn: boolean;
  eliminatedInRound: number | null;
  finalPlacement: number | null;
  cumulativeScore: number;
  matchesPlayed: number;
  matchesWon: number;
  isOrganizer: boolean;
  entryId: string | null;
  status: "registered" | "checked_in" | "active" | "eliminated" | "champion" | "withdrawn";
  joinedAtIso: string;
}

export interface RoomCodeAttemptRecord {
  tournamentId: string;
  userId: string | null;
  ipHash: string;
  failedCount: number;
  lockedUntilIso: string | null;
  lastAttemptAtIso: string;
}

export interface RoomCodeAuditRecord {
  id: number;
  tournamentId: string;
  actorUserId: string | null;
  action: "created" | "rotated" | "locked" | "unlocked" | "admin_viewed";
  meta: Record<string, unknown>;
  createdAtIso: string;
}

export interface MatchRecord {
  id: string;
  tournamentId: string;
  roundNumber: number;
  matchNumber: number;
  label: string;
  isFinal: boolean;
  isBye: boolean;
  advancingSlots: 1 | 2;
  competitiveMode: CompetitiveMode;
  status: "PENDING" | "READY" | "LIVE" | "COMPLETED" | "CANCELLED" | "DISPUTED";
  questionIds: string[];
  authoritativeState: Record<string, unknown>;
  stateVersion: number;
  suddenDeathPlayed: boolean;
  suddenDeathNote: string | null;
  createdAtIso: string;
  startedAtIso: string | null;
  completedAtIso: string | null;
  updatedAtIso: string;
}

export interface MatchPlayerRecord {
  matchId: string;
  userId: string;
  seat: number;
  displayName: string;
  avatarId: AvatarId;
  outfitId: StudioOutfitId;
  nameplateId: StudioNameplateId;
  connected: boolean;
  lastHeartbeatAtIso: string;
  score: number;
  correctCount: number;
  incorrectCount: number;
  skippedCount: number;
  perfectSpeedCount: number;
  ladderRung: number;
  advanced: boolean;
  placement: number | null;
}

export interface MatchEventRecord {
  id?: number;
  matchId: string;
  seq: number;
  eventType: string;
  actorUserId: string | null;
  clientActionId: string | null;
  payload: Record<string, unknown>;
  createdAtIso: string;
}

export interface SpectatorSessionRecord {
  id: string;
  tournamentId: string;
  viewerUserId: string | null;
  sessionTokenHash: string;
  role: "spectator";
  createdAtIso: string;
  lastSeenAtIso: string;
}

export interface QuizArenaEntryRecord {
  id: string;
  tournamentId: string;
  userId: string;
  entryFeeCoins: number;
  dailyBonusEntryFeeCoins?: number;
  referralEntryFeeCoins?: number;
  walletSplitLocked?: boolean;
  status: "pending" | "held" | "free" | "in_tournament" | "settled" | "refunded" | "failed";
  idempotencyKey: string | null;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface QuizArenaLedgerRefRecord {
  id: string;
  tournamentId: string;
  userId: string | null;
  kind: "entry_hold" | "entry_refund" | "prize_payout" | "commission";
  amountTrc: number;
  idempotencyKey: string;
  status: "pending" | "posted" | "failed";
  txnId: string | null;
  meta: Record<string, unknown> | null;
  error: string | null;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface DisputeRecord {
  id: string;
  tournamentId: string;
  matchId: string | null;
  raisedBy: string;
  category:
    | "result_dispute"
    | "payout_dispute"
    | "suspicious_event"
    | "collusion"
    | "technical_failure";
  reason: string;
  status: "open" | "investigating" | "upheld" | "refunded" | "dismissed";
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAtIso: string | null;
  createdAtIso: string;
}

export interface TournamentAuditRecord {
  id: number;
  tournamentId: string;
  actorUserId: string | null;
  eventType: string;
  details: Record<string, unknown>;
  createdAtIso: string;
}

export interface CoinPostCall {
  idempotency_key: string;
  reference: string;
  reason:
    | "quiz_arena_entry_hold"
    | "quiz_arena_entry_refund"
    | "quiz_arena_prize_payout"
    | "quiz_arena_commission";
  source_tag: string;
  actor_user_id?: string | null;
  counterparty_user_id?: string | null;
  metadata?: Record<string, unknown>;
  postings: Array<{ account_code: string; amount: string }>;
}

export interface CoinPoster {
  post(payload: CoinPostCall): Promise<{
    ok: boolean;
    transaction_id?: string;
    replayed?: boolean;
  }>;
}

export interface QuizArenaStore {
  getSettings(): Promise<QuizArenaSettingsRecord>;
  updateSettings(
    patch: Partial<QuizArenaSettingsRecord>,
    updatedBy: string
  ): Promise<QuizArenaSettingsRecord>;

  getCanonicalUserIdentity(userId: string): Promise<{
    userId: string;
    displayName: string;
  } | null>;
  getPaidEligibility(userId: string): Promise<PaidEligibilityRecord | null>;
  getDailyBonusBalance(userId: string): Promise<number>;
  getReferralBalance(userId: string): Promise<number>;

  getOrCreateProfile(userId: string): Promise<QuizArenaProfileRecord>;
  updateProfile(
    userId: string,
    patch: Partial<
      Pick<
        QuizArenaProfileRecord,
        "avatarId" | "outfitId" | "nameplateId" | "preferredHostId"
      >
    >
  ): Promise<QuizArenaProfileRecord>;

  getEntitlements(userId: string): Promise<CosmeticEntitlementRecord[]>;
  grantEntitlement(rec: Omit<CosmeticEntitlementRecord, "unlockedAtIso">): Promise<void>;

  getOrCreateStats(userId: string): Promise<QuizArenaStatsRecord>;
  updateStats(
    userId: string,
    updater: (prev: QuizArenaStatsRecord) => QuizArenaStatsRecord
  ): Promise<QuizArenaStatsRecord>;

  // Exposure history (userId vs isolated guestId)
  listExposures(userId: string): Promise<StoredExposureRow[]>;
  recordExposures(
    userIds: readonly string[],
    items: Array<{
      questionId: string;
      canonicalFactId?: string;
      category: string;
      subcategory?: string;
      lastMode: string;
      lastTournamentId?: string;
      lastMatchId?: string;
      exposureSource: string;
      outcome: StoredExposureRow["outcome"];
      fallbackUsed?: boolean;
    }>
  ): Promise<void>;

  // Solo sessions
  createSoloSession(
    session: Omit<SoloSessionRecord, "createdAtIso" | "updatedAtIso">
  ): Promise<SoloSessionRecord>;
  getSoloSession(sessionId: string): Promise<SoloSessionRecord | null>;
  updateSoloSession(
    sessionId: string,
    patch: Partial<SoloSessionRecord>
  ): Promise<SoloSessionRecord | null>;

  // Tournaments & seats
  createTournament(
    t: Omit<TournamentRecord, "version" | "createdAtIso" | "updatedAtIso">
  ): Promise<TournamentRecord>;
  getTournamentById(id: string): Promise<TournamentRecord | null>;
  getTournamentBySlug(slug: string): Promise<TournamentRecord | null>;
  listTournaments(limit?: number): Promise<TournamentRecord[]>;
  updateTournament(
    id: string,
    patch: Partial<TournamentRecord>
  ): Promise<TournamentRecord | null>;

  listParticipants(tournamentId: string): Promise<ParticipantRecord[]>;
  listParticipantsForUser(userId: string): Promise<ParticipantRecord[]>;
  takeTournamentSlot(params: {
    tournamentId: string;
    userId: string;
    snapshot: {
      avatarId: AvatarId;
      outfitId: StudioOutfitId;
      nameplateId: StudioNameplateId;
    };
    entryId: string | null;
  }): Promise<{ ok: true; seed: number; displayName: string } | { ok: false; reason: string }>;
  updateParticipant(
    tournamentId: string,
    userId: string,
    patch: Partial<ParticipantRecord>
  ): Promise<ParticipantRecord | null>;

  // Room code attempts & audits
  getRoomCodeAttempt(
    tournamentId: string,
    userId: string | null,
    ipHash: string
  ): Promise<RoomCodeAttemptRecord | null>;
  upsertRoomCodeAttempt(attempt: RoomCodeAttemptRecord): Promise<void>;
  clearRoomCodeAttempts(tournamentId: string, userId: string | null, ipHash: string): Promise<void>;
  appendRoomCodeAudit(entry: Omit<RoomCodeAuditRecord, "id" | "createdAtIso">): Promise<void>;
  appendTournamentAudit(entry: Omit<TournamentAuditRecord, "id" | "createdAtIso">): Promise<void>;
  listTournamentAudit(tournamentId: string): Promise<TournamentAuditRecord[]>;

  // Matches
  createMatch(match: Omit<MatchRecord, "stateVersion" | "createdAtIso" | "updatedAtIso">): Promise<MatchRecord>;
  upsertMatchPlayers(players: MatchPlayerRecord[]): Promise<void>;
  getMatchById(matchId: string): Promise<MatchRecord | null>;
  listMatchesForTournament(tournamentId: string): Promise<MatchRecord[]>;
  listMatchPlayers(matchId: string): Promise<MatchPlayerRecord[]>;
  commitMatchState(params: {
    matchId: string;
    expectedVersion: number;
    newState: Record<string, unknown>;
    status: MatchRecord["status"];
    events: Array<{
      seq: number;
      eventType: string;
      actorUserId: string | null;
      clientActionId: string | null;
      payload: Record<string, unknown>;
    }>;
    patch?: {
      suddenDeathPlayed?: boolean;
      suddenDeathNote?: string | null;
    };
    playerUpdates?: MatchPlayerRecord[];
  }): Promise<{ ok: true; version: number } | { ok: false; reason: string; version?: number }>;

  // Spectators
  recordSpectatorSession(session: Omit<SpectatorSessionRecord, "createdAtIso" | "lastSeenAtIso">): Promise<void>;
  countSpectators(tournamentId: string): Promise<number>;

  // Ledger, entries & disputes
  createEntry(entry: Omit<QuizArenaEntryRecord, "createdAtIso" | "updatedAtIso">): Promise<QuizArenaEntryRecord>;
  listEntries(tournamentId: string): Promise<QuizArenaEntryRecord[]>;
  updateEntry(entryId: string, patch: Partial<QuizArenaEntryRecord>): Promise<void>;
  insertLedgerRef(ref: Omit<QuizArenaLedgerRefRecord, "id" | "createdAtIso" | "updatedAtIso">): Promise<{ ok: true; row: QuizArenaLedgerRefRecord } | { ok: false; existing: QuizArenaLedgerRefRecord }>;
  updateLedgerRef(idempotencyKey: string, patch: Partial<QuizArenaLedgerRefRecord>): Promise<void>;
  listLedgerRefs(tournamentId?: string): Promise<QuizArenaLedgerRefRecord[]>;
  createDispute(dispute: Omit<DisputeRecord, "id" | "createdAtIso">): Promise<DisputeRecord>;
  listDisputes(tournamentId?: string): Promise<DisputeRecord[]>;
  updateDispute(disputeId: string, patch: Partial<DisputeRecord>): Promise<DisputeRecord | null>;

  coinPoster?: CoinPoster;
}
