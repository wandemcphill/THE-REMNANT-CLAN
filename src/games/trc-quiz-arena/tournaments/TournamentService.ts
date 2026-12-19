import type { AvatarId } from '../types';
import type {
  CreateTournamentInput,
  MatchParticipant,
  RoomCodeVerificationResult,
  Tournament,
  TournamentBracket,
  TournamentFilters,
  TournamentMatch,
  TournamentPublicSummary,
  TournamentResult,
  TournamentStandingRow,
} from './types';

export interface MyTournamentsResponse {
  created: TournamentPublicSummary[];
  joined: TournamentPublicSummary[];
  upcoming: TournamentPublicSummary[];
  active: TournamentPublicSummary[];
  completed: TournamentPublicSummary[];
  spectatorHistory: TournamentPublicSummary[];
}

export interface JoinTournamentRequest {
  tournamentId: string;
  userId: string;
  displayName: string;
  avatarId: AvatarId;
  roomCode?: string;
}

export interface JoinTournamentResponse {
  success: boolean;
  tournament: Tournament | null;
  error?: string;
  codeVerification?: RoomCodeVerificationResult;
}

export interface SpectatorAccessRequest {
  tournamentId: string;
  spectatorId: string;
  displayName: string;
  spectatorSlug?: string;
  spectatorToken?: string;
}

export interface SpectatorAccessResponse {
  allowed: boolean;
  readOnly: true;
  tournament: Tournament | null;
  reason?: string;
}

export interface MatchActionAck {
  accepted: boolean;
  matchId: string;
  contestantId: string;
  serverTimestampMs: number;
  message?: string;
}

/**
 * Typed Backend Service Contract for TRC Quiz Arena Multiplayer Tournaments.
 *
 * Local demo uses `MockTournamentService` (browser localStorage + deterministic simulation).
 * In production TRC / Antigravity integration, replace the service instance with an HTTP/WebSocket
 * implementation backed by authoritative server validation, room-code hashing, and wallet escrow.
 */
export interface TournamentService {
  /** POST /tournaments */
  createTournament(input: CreateTournamentInput): Promise<Tournament>;

  /** GET /tournaments (public discoverable summaries — NEVER exposes roomCode) */
  getDiscoverableTournaments(
    filters?: TournamentFilters,
    viewerUserId?: string
  ): Promise<TournamentPublicSummary[]>;

  /** GET /tournaments/mine */
  getMyTournaments(viewerUserId: string): Promise<MyTournamentsResponse>;

  /** GET /tournaments/:id */
  getTournament(tournamentId: string): Promise<Tournament | null>;

  /** GET /tournaments/by-slug/:publicSlug */
  getTournamentBySlug(publicSlug: string): Promise<Tournament | null>;

  /** Validates a room-scoped spectator token for a specific tournament */
  validateSpectatorToken(tournamentId: string, token?: string): Promise<boolean>;

  /** Records revealed question IDs so they are never repeated across rounds in the same tournament */
  recordTournamentUsedQuestions(
    tournamentId: string,
    questionIds: string[]
  ): Promise<Tournament | null>;

  /** POST /tournaments/:id/join */
  joinTournament(request: JoinTournamentRequest): Promise<JoinTournamentResponse>;

  /** POST /tournaments/:id/verify-code */
  verifyRoomCode(
    tournamentId: string,
    code: string,
    attemptActorId?: string
  ): Promise<RoomCodeVerificationResult>;

  /** POST /tournaments/:id/spectate */
  requestSpectatorAccess(
    request: SpectatorAccessRequest
  ): Promise<SpectatorAccessResponse>;

  /** POST /tournaments/:id/check-in */
  checkInContestant(
    tournamentId: string,
    contestantId: string
  ): Promise<Tournament | null>;

  /** POST /tournaments/:id/start */
  startTournament(
    tournamentId: string,
    organizerId: string
  ): Promise<{ success: boolean; tournament: Tournament | null; error?: string }>;

  /** GET /tournaments/:id/bracket */
  getBracket(tournamentId: string): Promise<TournamentBracket | null>;

  /** GET /matches/:id */
  getMatch(
    tournamentId: string,
    matchId: string
  ): Promise<TournamentMatch | null>;

  /** POST /matches/:id/answer (authoritative speed-scoring submission hook) */
  submitAnswer(
    tournamentId: string,
    matchId: string,
    contestantId: string,
    optionIndex: number,
    elapsedMs?: number
  ): Promise<MatchActionAck>;

  /** POST /matches/:id/skip (Risk & Reward and Elada Stage 1 only) */
  submitSkip(
    tournamentId: string,
    matchId: string,
    contestantId: string
  ): Promise<MatchActionAck>;

  /** Records a completed match result into the bracket and advances round/champion */
  recordCompletedMatch(params: {
    tournamentId: string;
    matchId: string;
    participants: MatchParticipant[];
    suddenDeathPlayed?: boolean;
    suddenDeathNote?: string;
    suddenDeathWinnerIds?: string[];
  }): Promise<Tournament | null>;

  /** GET /tournaments/:id/standings */
  getTournamentStandings(tournamentId: string): Promise<TournamentStandingRow[]>;

  /** POST /tournaments/:id/advance (simulates pending AI heats in current round) */
  advanceTournament(
    tournamentId: string,
    includeHumanMatches?: boolean
  ): Promise<Tournament | null>;

  /** POST /tournaments/:id/cancel (unstarted tournaments only) */
  cancelTournament(
    tournamentId: string,
    organizerId: string
  ): Promise<{ success: boolean; tournament: Tournament | null; error?: string }>;

  /** GET /tournaments/:id/results */
  getTournamentResults(tournamentId: string): Promise<TournamentResult | null>;

  // ---- Organizer Room Management Controls (Local + Production) ----
  toggleRegistrationPause(
    tournamentId: string,
    organizerId: string
  ): Promise<Tournament | null>;

  updateRoomLock(
    tournamentId: string,
    organizerId: string,
    isRoomLocked: boolean,
    customCode?: string
  ): Promise<{ success: boolean; tournament: Tournament | null; error?: string }>;

  rotateRoomCode(
    tournamentId: string,
    organizerId: string
  ): Promise<{ success: boolean; newCode: string | null; tournament: Tournament | null; error?: string }>;

  fillDemoContestants(
    tournamentId: string,
    targetCount?: number
  ): Promise<Tournament | null>;

  resetDemoTournaments(): Promise<void>;
}
