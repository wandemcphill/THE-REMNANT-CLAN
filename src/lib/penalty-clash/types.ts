/**
 * Persistence-facing types for Penalty Clash (rooms, tournaments, trophies, statistics, pricing).
 * The pure shootout engine lives in `shootout.ts`; everything here describes rows the store layer reads/writes.
 */

import type {
  BallSkinId,
  CareerFormat,
  CharacterAppearance,
  CustomBallConfig,
  GameModeType,
  StadiumEnvironmentConfig,
  TeamRoster,
  TournamentFormat,
} from "./game-types";

export type PcCareerModel = "session" | "challenge" | "season_pass";

export interface PcSettings {
  enabled: boolean;
  rankedEnabled: boolean;
  pricesEnabled: boolean;
  roomFeeTrc: number;
  tournamentFeeTrc: number;
  careerFeeTrc: number;
  careerModel: PcCareerModel;
  seasonPassDays: number;
  careerSessionAttempts: number;
  tournamentSizes: number[];
  tournamentFormats: TournamentFormat[];
  penaltiesPerTeamDefault: number;
  maxSubstitutions: number;
  lockTimeoutSeconds: number;
  roomTtlMinutes: number;
  rulesVersion: string;
  pricingVersion: number;
}

export type PcPaidOperation = "room" | "tournament" | "career";

/** What a member is shown BEFORE they confirm a spend. Computed on the server from the live settings. */
export interface PcQuote {
  operation: PcPaidOperation;
  /** Effective amount in ordinary TRC Coin (0 = free). */
  amount: number;
  pricesEnabled: boolean;
  pricingVersion: number;
  requiresConfirmation: boolean;
  /** Career only: the member already holds a valid season pass, so this start is free. */
  seasonPassActive?: boolean;
  careerModel?: PcCareerModel;
}

export interface PcPaidResult {
  replayed: boolean;
  resourceId: string;
  amount: number;
  operationId: string;
  ledgerTransactionId: string | null;
  code?: string;
  seasonPass?: boolean;
}

export interface PcLineup {
  userId: string;
  version: number;
  teamName: string;
  roster: TeamRoster;
  environment: StadiumEnvironmentConfig;
  ballSkin: BallSkinId;
  customBall: CustomBallConfig | null;
  createdAt: string;
}

export interface PcStoredCharacter {
  characterId: string;
  kind: "shooter" | "goalkeeper";
  appearance: CharacterAppearance;
  updatedAt: string;
}

export interface PcProfileRef {
  id: string;
  username: string;
  displayName: string;
}

export type PcRoomStatus = "waiting" | "ready" | "active" | "completed" | "cancelled" | "expired";

export interface PcRoomConfig {
  penaltiesPerTeam: number;
  shooterCountLimit: number;
  allowSubstitutions: boolean;
  environment: StadiumEnvironmentConfig;
  ballSkin: BallSkinId;
}

export interface PcRoom {
  id: string;
  code: string;
  hostUserId: string;
  guestUserId: string | null;
  name: string;
  status: PcRoomStatus;
  config: PcRoomConfig;
  hostReady: boolean;
  guestReady: boolean;
  arenaMatchId: string | null;
  expiresAt: string;
  createdAt: string;
}

export type PcInviteStatus = "pending" | "accepted" | "declined" | "revoked" | "expired";

export interface PcInvite {
  id: string;
  roomId: string;
  fromUserId: string;
  toUserId: string;
  status: PcInviteStatus;
  createdAt: string;
}

export type PcTournamentStatus = "registration" | "in_progress" | "completed" | "cancelled";

export interface PcTournament {
  id: string;
  organiserUserId: string;
  name: string;
  description: string;
  visibility: "public" | "private";
  joinCode: string | null;
  format: TournamentFormat;
  maxEntries: number;
  penaltiesPerTeam: number;
  environment: StadiumEnvironmentConfig;
  ballSkin: BallSkinId;
  status: PcTournamentStatus;
  edition: string;
  championUserId: string | null;
  runnerUpUserId: string | null;
  finalScore: string | null;
  createdAt: string;
  /** When the final was decided (set once, with the trophy). Null until then. */
  completedAt: string | null;
}

export interface PcTournamentEntry {
  tournamentId: string;
  userId: string;
  seed: number | null;
  teamName: string;
}

export type PcFixtureStatus = "pending" | "ready" | "live" | "completed" | "bye";

export interface PcFixture {
  tournamentId: string;
  fixtureKey: string;
  roundNumber: number;
  position: number;
  label: string | null;
  slot1UserId: string | null;
  slot2UserId: string | null;
  status: PcFixtureStatus;
  winnerUserId: string | null;
  slot1Score: number | null;
  slot2Score: number | null;
  arenaMatchId: string | null;
  winnerNextKey: string | null;
  winnerNextSlot: 1 | 2 | null;
  /** Players who have checked in for this fixture (the match starts when both have). */
  checkins?: string[];
}

export interface PcTrophy {
  id: string;
  userId: string;
  tournamentId: string;
  tournamentName: string;
  edition: string;
  participantsCount: number;
  runnerUpName: string;
  finalScore: string;
  styleVariant: "gold_chalice" | "obsidian_crown" | "emerald_shield";
  wonAt: string;
}

export type PcStatsChannel = "overall" | Exclude<GameModeType, never>;

export interface PcStatsRow {
  userId: string;
  channel: PcStatsChannel;
  shootoutsPlayed: number;
  wins: number;
  losses: number;
  penaltiesTaken: number;
  goalsScored: number;
  savesSuffered: number;
  penaltiesFaced: number;
  savesMade: number;
  goalsConceded: number;
  currentWinStreak: number;
  bestWinStreak: number;
  tournamentAppearances: number;
  tournamentWins: number;
  runnerUpFinishes: number;
}

export interface PcLeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  value: number;
  shootoutsPlayed: number;
  wins: number;
}

export type PcLeaderboardMetric = "wins" | "goals" | "saves" | "win_streak" | "tournament_wins";

export interface PcMatchSummary {
  id: string;
  mode: GameModeType;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  winnerUserId: string | null;
  homeUserId: string | null;
  awayUserId: string | null;
  completedReason: "decided" | "forfeit" | "drill_finished";
  attemptCount: number;
  completedAt: string;
  tournamentId: string | null;
}

export interface PcCareerSession {
  id: string;
  userId: string;
  format: CareerFormat;
  status: "active" | "completed" | "abandoned";
  targetAttempts: number;
  goals: number;
  saves: number;
  arenaMatchId: string;
  startedAt: string;
  completedAt: string | null;
  config: Record<string, unknown>;
}

export interface PcCareerIdentity {
  userId: string;
  shooter: CharacterAppearance;
  goalkeeper: CharacterAppearance;
  environment: StadiumEnvironmentConfig;
  ballSkin: BallSkinId;
}

/** Payload handed to `trc_pc_finalize_match` (snake_case, exactly what the SQL function reads). */
export interface PcFinalizePayload {
  match: Record<string, unknown>;
  attempts: Record<string, unknown>[];
  substitutions: Record<string, unknown>[];
}

export class PcError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 400,
  ) {
    super(message);
    this.name = "PcError";
  }
}
