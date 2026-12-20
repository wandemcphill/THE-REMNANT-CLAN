import {
  clampResponseDeadlineSeconds,
  normalizeCompetitiveMode,
} from '../config/scoringConfig';
import {
  buildTournamentStandings,
  estimateTournamentProgression,
  generateInitialBracket,
  MAX_TOURNAMENT_CAPACITY,
  MIN_TOURNAMENT_CAPACITY,
  recordMatchResultAndAdvance,
  simulatePendingMatchesInCurrentRound,
} from './bracketEngine';
import {
  calculateEntryPaymentPreview,
  validatePrizeDistribution,
} from './prizePool';
import {
  createSeededDemoTournaments,
  generateSimulatedContestants,
} from './seedTournaments';
import { generateRoomSpectatorToken } from './roomLinks';
import type {
  JoinTournamentRequest,
  JoinTournamentResponse,
  MatchActionAck,
  MyTournamentsResponse,
  SpectatorAccessRequest,
  SpectatorAccessResponse,
  TournamentService,
} from './TournamentService';
import type {
  CreateTournamentInput,
  MatchParticipant,
  RoomCodeVerificationResult,
  Tournament,
  TournamentBracket,
  TournamentContestant,
  TournamentFilters,
  TournamentMatch,
  TournamentPublicSummary,
  TournamentResult,
  TournamentStandingRow,
} from './types';

const STORAGE_KEY = 'trc_quiz_arena_tournaments_v1';
const SPECTATOR_HISTORY_KEY = 'trc_quiz_arena_spectator_history_v1';
const MAX_CODE_ATTEMPTS = 5;
const CODE_LOCKOUT_MS = 30_000;

const SIX_DIGIT_REGEX = /^\d{6}$/;

export function isValidSixDigitRoomCode(code: string): boolean {
  return SIX_DIGIT_REGEX.test(code);
}

export function generateSixDigitRoomCode(): string {
  const num = Math.floor(Math.random() * 1_000_000);
  return String(num).padStart(6, '0');
}

function safeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const k = '__trc_t_probe__';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return window.localStorage;
  } catch {
    return null;
  }
}

export function toPublicSummary(
  t: Tournament,
  viewerUserId?: string
): TournamentPublicSummary {
  const prizePreview = calculateEntryPaymentPreview({
    entryType: t.settings.entryType,
    entryFeeCoins: t.settings.entryFeeCoins,
    registeredCount: t.contestants.length,
    maxCapacity: t.settings.maxCapacity,
    prizeDistribution: t.settings.prizeDistribution,
  });
  const champion =
    t.result?.champion?.displayName ??
    (t.bracket?.championId
      ? t.contestants.find((c) => c.id === t.bracket?.championId)?.displayName ??
        null
      : null);

  return {
    id: t.id,
    publicSlug: t.inviteSlug,
    title: t.settings.title,
    description: t.settings.description,
    organizerName: t.organizerName,
    organizerAvatarId: t.organizerAvatarId,
    artworkTheme: t.settings.artworkTheme,
    category: t.settings.category,
    officialHostId: t.settings.officialHostId ?? 'chidi',
    competitiveMode: t.settings.competitiveMode,
    matchFormat: t.settings.matchFormat,
    advancingPerMatch:
      t.settings.competitiveMode === 'ELADA_LADDER' ? 1 : t.settings.advancingPerMatch,
    difficulty: t.settings.difficulty,
    questionsPerMatch: t.settings.questionsPerMatch,
    registeredCount: t.contestants.length,
    maxCapacity: t.settings.maxCapacity,
    remainingSeats: Math.max(0, t.settings.maxCapacity - t.contestants.length),
    status: t.status,
    visibility: t.settings.visibility,
    isRoomLocked: t.settings.isRoomLocked,
    allowSpectators: t.settings.allowSpectators,
    allowSpectatorsWithoutCode: t.settings.allowSpectatorsWithoutCode,
    entryType: t.settings.entryType,
    entryFeeCoins: t.settings.entryFeeCoins,
    netPrizePoolCoins: prizePreview.netPrizePoolCoins,
    scheduledStartIso: t.settings.scheduledStartIso,
    launchMode: t.settings.launchMode,
    spectatorCount: t.spectators.length,
    isUserJoined: Boolean(
      viewerUserId && t.contestants.some((c) => c.id === viewerUserId)
    ),
    isUserOrganizer: Boolean(viewerUserId && t.organizerId === viewerUserId),
    championName: champion,
    // SECURITY: roomCode is intentionally omitted from all public summaries!
  };
}

interface RateLimitEntry {
  failedAttempts: number;
  lockedUntilMs: number;
}

/**
 * Local persistent mock implementation of `TournamentService`.
 *
 * SECURITY NOTE: In this local browser prototype, 6-digit room code verification
 * and rate-limiting are simulated client-side. Production TRC deployments must
 * move room-code hashing, rate-limiting, authoritative response timing, and escrow to the backend.
 */
export class MockTournamentService implements TournamentService {
  private memoryStore: Tournament[] | null = null;
  private spectatorHistoryIds: string[] = [];
  private rateLimits = new Map<string, RateLimitEntry>();

  constructor(private readonly useLocalStorage = true) {
    this.hydrate();
  }

  private hydrate(): void {
    if (this.useLocalStorage) {
      const storage = safeStorage();
      if (storage) {
        try {
          const raw = storage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as Tournament[];
            if (Array.isArray(parsed) && parsed.length > 0) {
              this.memoryStore = parsed;
            }
          }
          const rawHist = storage.getItem(SPECTATOR_HISTORY_KEY);
          if (rawHist) {
            const parsedHist = JSON.parse(rawHist) as string[];
            if (Array.isArray(parsedHist)) {
              this.spectatorHistoryIds = parsedHist;
            }
          }
        } catch {
          this.memoryStore = null;
        }
      }
    }

    if (!this.memoryStore || this.memoryStore.length === 0) {
      this.memoryStore = createSeededDemoTournaments();
      this.persist();
    }

    // Backfill room-scoped spectatorToken, usedQuestionIds, responseDeadlineSeconds,
    // and migrate any legacy FASTEST_FINGER records to SPEED_CHALLENGE.
    this.memoryStore = this.memoryStore.map((t) => {
      const normalizedMode = normalizeCompetitiveMode(t.settings.competitiveMode);
      const normalizedDeadline = clampResponseDeadlineSeconds(
        t.settings.responseDeadlineSeconds
      );
      const normalizedBracket = t.bracket
        ? {
            ...t.bracket,
            rounds: t.bracket.rounds.map((r) => ({
              ...r,
              matches: r.matches.map((m) => ({
                ...m,
                participants: m.participants.map((p) => {
                  const legacy = p as MatchParticipant & { buzzerWins?: number };
                  return {
                    ...p,
                    perfectSpeedCount:
                      typeof p.perfectSpeedCount === 'number'
                        ? p.perfectSpeedCount
                        : (legacy.buzzerWins ?? 0),
                  };
                }),
              })),
            })),
          }
        : null;

      return {
        ...t,
        settings: {
          ...t.settings,
          competitiveMode: normalizedMode,
          responseDeadlineSeconds: normalizedDeadline,
        },
        bracket: normalizedBracket,
        spectatorToken:
          t.spectatorToken ?? generateRoomSpectatorToken(t.id, t.inviteSlug),
        usedQuestionIds: Array.isArray(t.usedQuestionIds) ? t.usedQuestionIds : [],
      };
    });
  }

  private persist(): void {
    if (!this.useLocalStorage) return;
    const storage = safeStorage();
    if (!storage || !this.memoryStore) return;
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(this.memoryStore));
      storage.setItem(
        SPECTATOR_HISTORY_KEY,
        JSON.stringify(this.spectatorHistoryIds)
      );
    } catch {
      // Ignore storage quota issues; memoryStore remains authoritative in session
    }
  }

  private listAll(): Tournament[] {
    if (!this.memoryStore) this.hydrate();
    return this.memoryStore ?? [];
  }

  private saveTournament(updated: Tournament): Tournament {
    const all = this.listAll();
    const exists = all.some((t) => t.id === updated.id);
    this.memoryStore = exists
      ? all.map((t) => (t.id === updated.id ? updated : t))
      : [updated, ...all];
    this.persist();
    return updated;
  }

  async createTournament(input: CreateTournamentInput): Promise<Tournament> {
    const { settings } = input;
    if (!settings.title || settings.title.trim().length < 3) {
      throw new Error('Tournament name must be at least 3 characters.');
    }
    if (
      settings.maxCapacity < MIN_TOURNAMENT_CAPACITY ||
      settings.maxCapacity > MAX_TOURNAMENT_CAPACITY
    ) {
      throw new Error(
        `Tournament capacity must be between ${MIN_TOURNAMENT_CAPACITY} and ${MAX_TOURNAMENT_CAPACITY}.`
      );
    }

    const normalizedMode = normalizeCompetitiveMode(settings.competitiveMode);
    const normalizedDeadline = clampResponseDeadlineSeconds(
      settings.responseDeadlineSeconds
    );
    const normalizedAdvancing =
      normalizedMode === 'ELADA_LADDER' || settings.matchFormat === 2
        ? 1
        : settings.advancingPerMatch;

    const plan = estimateTournamentProgression(
      settings.maxCapacity,
      settings.matchFormat,
      normalizedAdvancing,
      normalizedMode
    );
    if (!plan.valid) {
      throw new Error(plan.validationError ?? 'Invalid tournament format.');
    }
    settings.competitiveMode = normalizedMode;
    settings.responseDeadlineSeconds = normalizedDeadline;
    settings.advancingPerMatch = normalizedAdvancing;
    settings.officialHostId = settings.officialHostId ?? 'chidi';

    if (settings.isRoomLocked) {
      if (!settings.roomCode || !isValidSixDigitRoomCode(settings.roomCode)) {
        throw new Error(
          'Locked contestant rooms require an exact 6-digit numeric access code.'
        );
      }
    }

    const prizeCheck = validatePrizeDistribution(settings.prizeDistribution);
    if (!prizeCheck.valid) {
      throw new Error(prizeCheck.error ?? 'Prize distribution must total 100%.');
    }

    const id = `trc-custom-${Date.now().toString(36)}-${Math.floor(
      Math.random() * 999
    )}`;
    const slugBase = settings.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    const nowIso = new Date().toISOString();

    const organizerSeat: TournamentContestant = {
      id: input.organizerId,
      displayName: input.organizerName.trim() || 'You',
      avatarId: input.organizerAvatarId,
      isHuman: true,
      isOrganizer: true,
      isSimulated: false,
      seed: 1,
      registeredAtIso: nowIso,
      checkedIn: true,
      eliminatedInRound: null,
      finalPlacement: null,
      cumulativeScore: 0,
      matchesPlayed: 0,
      matchesWon: 0,
    };

    const inviteSlug = `${slugBase || 'arena'}-${id.slice(-4)}`;
    const created: Tournament = {
      id,
      createdAtIso: nowIso,
      startedAtIso: null,
      completedAtIso: null,
      organizerId: input.organizerId,
      organizerName: input.organizerName.trim() || 'You',
      organizerAvatarId: input.organizerAvatarId,
      status: 'UPCOMING',
      rulesLocked: false,
      settings: {
        ...settings,
        title: settings.title.trim(),
        description: settings.description.trim(),
        roomCode: settings.isRoomLocked ? settings.roomCode : null,
        entryFeeCoins:
          settings.entryType === 'COIN_ENTRY'
            ? Math.max(0, Math.round(settings.entryFeeCoins))
            : 0,
      },
      contestants: [organizerSeat],
      spectators: [],
      bracket: null,
      result: null,
      inviteSlug,
      spectatorSlug: `watch-${slugBase || 'arena'}-${id.slice(-4)}`,
      spectatorToken: generateRoomSpectatorToken(id, inviteSlug),
      usedQuestionIds: [],
      isSeededDemo: false,
    };

    return this.saveTournament(created);
  }

  async getDiscoverableTournaments(
    filters: TournamentFilters = {},
    viewerUserId?: string
  ): Promise<TournamentPublicSummary[]> {
    const query = (filters.searchQuery ?? '').trim().toLowerCase();
    return this.listAll()
      .filter((t) => t.settings.visibility === 'PUBLIC')
      .filter((t) => {
        if (
          filters.competitiveMode &&
          filters.competitiveMode !== 'ALL' &&
          t.settings.competitiveMode !== filters.competitiveMode
        ) {
          return false;
        }
        if (
          filters.matchFormat &&
          filters.matchFormat !== 'ALL' &&
          t.settings.matchFormat !== filters.matchFormat
        ) {
          return false;
        }
        if (
          filters.entryType &&
          filters.entryType !== 'ALL' &&
          t.settings.entryType !== filters.entryType
        ) {
          return false;
        }
        if (filters.lockFilter === 'LOCKED' && !t.settings.isRoomLocked) {
          return false;
        }
        if (filters.lockFilter === 'OPEN' && t.settings.isRoomLocked) {
          return false;
        }
        if (
          filters.status &&
          filters.status !== 'ALL' &&
          t.status !== filters.status
        ) {
          return false;
        }
        if (query) {
          const hay =
            `${t.settings.title} ${t.settings.description} ${t.organizerName} ${t.settings.category}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      })
      .map((t) => toPublicSummary(t, viewerUserId));
  }

  async getMyTournaments(viewerUserId: string): Promise<MyTournamentsResponse> {
    const all = this.listAll();
    const created = all
      .filter((t) => t.organizerId === viewerUserId)
      .map((t) => toPublicSummary(t, viewerUserId));
    const joined = all
      .filter((t) => t.contestants.some((c) => c.id === viewerUserId))
      .map((t) => toPublicSummary(t, viewerUserId));
    const mineIds = new Set([...created, ...joined].map((s) => s.id));
    const mine = all.filter((t) => mineIds.has(t.id));

    const upcoming = mine
      .filter(
        (t) => t.status === 'UPCOMING' || t.status === 'REGISTRATION_PAUSED'
      )
      .map((t) => toPublicSummary(t, viewerUserId));
    const active = mine
      .filter((t) => t.status === 'LIVE')
      .map((t) => toPublicSummary(t, viewerUserId));
    const completed = mine
      .filter((t) => t.status === 'COMPLETED' || t.status === 'CANCELLED')
      .map((t) => toPublicSummary(t, viewerUserId));

    const histSet = new Set(this.spectatorHistoryIds);
    const spectatorHistory = all
      .filter((t) => histSet.has(t.id))
      .map((t) => toPublicSummary(t, viewerUserId));

    return {
      created,
      joined,
      upcoming,
      active,
      completed,
      spectatorHistory,
    };
  }

  async getTournament(tournamentId: string): Promise<Tournament | null> {
    return this.listAll().find((t) => t.id === tournamentId) ?? null;
  }

  async getTournamentBySlug(publicSlug: string): Promise<Tournament | null> {
    const cleaned = publicSlug.trim().toLowerCase();
    if (!cleaned) return null;
    return (
      this.listAll().find(
        (t) =>
          t.inviteSlug.toLowerCase() === cleaned ||
          t.spectatorSlug.toLowerCase() === cleaned ||
          t.id.toLowerCase() === cleaned
      ) ?? null
    );
  }

  async validateSpectatorToken(
    tournamentId: string,
    token?: string
  ): Promise<boolean> {
    const t = await this.getTournament(tournamentId);
    if (!t || !t.settings.allowSpectators) return false;
    if (t.settings.visibility === 'PUBLIC') return true;
    const expectedToken =
      t.spectatorToken ?? generateRoomSpectatorToken(t.id, t.inviteSlug);
    return Boolean(token && token.trim() === expectedToken);
  }

  async recordTournamentUsedQuestions(
    tournamentId: string,
    questionIds: string[]
  ): Promise<Tournament | null> {
    const t = await this.getTournament(tournamentId);
    if (!t) return null;
    if (questionIds.length === 0) return t;
    const merged = Array.from(
      new Set([...(t.usedQuestionIds ?? []), ...questionIds])
    );
    return this.saveTournament({
      ...t,
      usedQuestionIds: merged,
    });
  }

  async verifyRoomCode(
    tournamentId: string,
    code: string,
    attemptActorId = 'player'
  ): Promise<RoomCodeVerificationResult> {
    const t = await this.getTournament(tournamentId);
    if (!t) {
      return {
        valid: false,
        lockedOut: false,
        remainingAttempts: 0,
        retryAfterSeconds: 0,
        message: 'Tournament not found.',
      };
    }

    if (!t.settings.isRoomLocked) {
      return {
        valid: true,
        lockedOut: false,
        remainingAttempts: MAX_CODE_ATTEMPTS,
        retryAfterSeconds: 0,
        message: 'This room is open — no access code required.',
      };
    }

    const rateKey = `${tournamentId}::${attemptActorId}`;
    const now = Date.now();
    const entry = this.rateLimits.get(rateKey) ?? {
      failedAttempts: 0,
      lockedUntilMs: 0,
    };

    if (entry.lockedUntilMs > now) {
      const retrySec = Math.ceil((entry.lockedUntilMs - now) / 1000);
      return {
        valid: false,
        lockedOut: true,
        remainingAttempts: 0,
        retryAfterSeconds: retrySec,
        message: `Too many invalid attempts (mock rate limit). Please wait ${retrySec}s before trying again.`,
      };
    }

    const cleaned = code.trim();
    if (!isValidSixDigitRoomCode(cleaned)) {
      return {
        valid: false,
        lockedOut: false,
        remainingAttempts: Math.max(1, MAX_CODE_ATTEMPTS - entry.failedAttempts),
        retryAfterSeconds: 0,
        message:
          'Enter exactly 6 numeric digits (leading zeros such as 042819 are preserved).',
      };
    }

    if (cleaned === t.settings.roomCode) {
      this.rateLimits.delete(rateKey);
      return {
        valid: true,
        lockedOut: false,
        remainingAttempts: MAX_CODE_ATTEMPTS,
        retryAfterSeconds: 0,
        message: 'Access code verified! Entering contestant room…',
      };
    }

    const nextFailed = entry.failedAttempts + 1;
    const isNowLocked = nextFailed >= MAX_CODE_ATTEMPTS;
    this.rateLimits.set(rateKey, {
      failedAttempts: isNowLocked ? 0 : nextFailed,
      lockedUntilMs: isNowLocked ? now + CODE_LOCKOUT_MS : 0,
    });

    if (isNowLocked) {
      return {
        valid: false,
        lockedOut: true,
        remainingAttempts: 0,
        retryAfterSeconds: Math.ceil(CODE_LOCKOUT_MS / 1000),
        message:
          'Maximum invalid code tries reached (mock rate limit). Cooldown active for 30s.',
      };
    }

    const remaining = MAX_CODE_ATTEMPTS - nextFailed;
    return {
      valid: false,
      lockedOut: false,
      remainingAttempts: remaining,
      retryAfterSeconds: 0,
      message: `Invalid 6-digit room code. ${remaining} ${
        remaining === 1 ? 'attempt' : 'attempts'
      } remaining before cooldown.`,
    };
  }

  async joinTournament(
    request: JoinTournamentRequest
  ): Promise<JoinTournamentResponse> {
    const t = await this.getTournament(request.tournamentId);
    if (!t) {
      return { success: false, tournament: null, error: 'Tournament not found.' };
    }

    if (t.contestants.some((c) => c.id === request.userId)) {
      return { success: true, tournament: t };
    }

    if (t.status === 'REGISTRATION_PAUSED') {
      return {
        success: false,
        tournament: t,
        error: 'Registration is currently paused by the organizer.',
      };
    }

    if (t.status !== 'UPCOMING') {
      return {
        success: false,
        tournament: t,
        error: 'Registration is closed because this tournament has already started or ended.',
      };
    }

    if (t.contestants.length >= t.settings.maxCapacity) {
      return {
        success: false,
        tournament: t,
        error: `This tournament is full (${t.settings.maxCapacity}/${t.settings.maxCapacity} seats).`,
      };
    }

    if (t.settings.isRoomLocked && t.organizerId !== request.userId) {
      const verification = await this.verifyRoomCode(
        t.id,
        request.roomCode ?? '',
        request.userId
      );
      if (!verification.valid) {
        return {
          success: false,
          tournament: t,
          error: verification.message,
          codeVerification: verification,
        };
      }
    }

    const newSeat: TournamentContestant = {
      id: request.userId,
      displayName: request.displayName.trim() || 'You',
      avatarId: request.avatarId,
      isHuman: true,
      isOrganizer: t.organizerId === request.userId,
      isSimulated: false,
      seed: t.contestants.length + 1,
      registeredAtIso: new Date().toISOString(),
      checkedIn: true,
      eliminatedInRound: null,
      finalPlacement: null,
      cumulativeScore: 0,
      matchesPlayed: 0,
      matchesWon: 0,
    };

    const updated = this.saveTournament({
      ...t,
      contestants: [...t.contestants, newSeat],
    });

    return { success: true, tournament: updated };
  }

  async requestSpectatorAccess(
    request: SpectatorAccessRequest
  ): Promise<SpectatorAccessResponse> {
    const t = await this.getTournament(request.tournamentId);
    if (!t) {
      return {
        allowed: false,
        readOnly: true,
        tournament: null,
        reason: 'Tournament not found.',
      };
    }

    if (!t.settings.allowSpectators) {
      return {
        allowed: false,
        readOnly: true,
        tournament: t,
        reason: 'Spectators are disabled for this tournament by the organizer.',
      };
    }

    // Independent spectator permission:
    // - Public rooms (even if contestant room is locked) allow spectators without a 6-digit code
    //   whenever allowSpectatorsWithoutCode is true.
    // - Private rooms require either a valid room-scoped spectatorToken / spectatorSlug,
    //   OR the viewer to be the organizer / already registered contestant.
    if (t.settings.visibility === 'PRIVATE') {
      const isAuthorizedMember =
        t.organizerId === request.spectatorId ||
        t.contestants.some((c) => c.id === request.spectatorId);
      const expectedToken =
        t.spectatorToken ?? generateRoomSpectatorToken(t.id, t.inviteSlug);
      const tokenValid =
        Boolean(request.spectatorToken) &&
        request.spectatorToken === expectedToken;
      const slugValid =
        Boolean(request.spectatorSlug) &&
        request.spectatorSlug === t.spectatorSlug;

      if (!isAuthorizedMember && !tokenValid && !slugValid) {
        return {
          allowed: false,
          readOnly: true,
          tournament: t,
          reason:
            'Private room spectator access requires the signed room spectator link from the organizer.',
        };
      }
    }

    const alreadyWatching = t.spectators.some(
      (s) => s.id === request.spectatorId
    );
    const nextSpectators = alreadyWatching
      ? t.spectators
      : [
          ...t.spectators,
          {
            id: request.spectatorId,
            displayName: request.displayName.trim() || 'Spectator',
            joinedAtIso: new Date().toISOString(),
            watchingMatchId: null,
          },
        ];

    if (!this.spectatorHistoryIds.includes(t.id)) {
      this.spectatorHistoryIds = [t.id, ...this.spectatorHistoryIds].slice(
        0,
        25
      );
    }

    const updated = this.saveTournament({
      ...t,
      spectators: nextSpectators,
    });

    return {
      allowed: true,
      readOnly: true,
      tournament: updated,
    };
  }

  async checkInContestant(
    tournamentId: string,
    contestantId: string
  ): Promise<Tournament | null> {
    const t = await this.getTournament(tournamentId);
    if (!t) return null;
    const updated = this.saveTournament({
      ...t,
      contestants: t.contestants.map((c) =>
        c.id === contestantId ? { ...c, checkedIn: true } : c
      ),
    });
    return updated;
  }

  async startTournament(
    tournamentId: string,
    organizerId: string
  ): Promise<{ success: boolean; tournament: Tournament | null; error?: string }> {
    const t = await this.getTournament(tournamentId);
    if (!t) {
      return { success: false, tournament: null, error: 'Tournament not found.' };
    }
    if (t.status === 'LIVE' || t.status === 'COMPLETED') {
      return {
        success: false,
        tournament: t,
        error: 'Tournament has already started.',
      };
    }
    if (t.status === 'CANCELLED') {
      return {
        success: false,
        tournament: t,
        error: 'Cancelled tournaments cannot be started.',
      };
    }
    if (!t.isSeededDemo && t.organizerId !== organizerId) {
      return {
        success: false,
        tournament: t,
        error: 'Only the tournament organizer can launch this tournament.',
      };
    }
    if (t.contestants.length < 2) {
      return {
        success: false,
        tournament: t,
        error:
          'At least 2 registered competitors are required to start. Use "Fill Demo Competitors" or invite players.',
      };
    }

    const seed =
      Math.abs(
        t.id.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)
      ) + 2026;
    const bracket = generateInitialBracket(t, seed);

    const updated = this.saveTournament({
      ...t,
      status: 'LIVE',
      rulesLocked: true, // Permanent lock on scoring & format rules once started
      startedAtIso: new Date().toISOString(),
      contestants: t.contestants.map((c) => ({ ...c, checkedIn: true })),
      bracket,
    });

    return { success: true, tournament: updated };
  }

  async getBracket(tournamentId: string): Promise<TournamentBracket | null> {
    const t = await this.getTournament(tournamentId);
    return t?.bracket ?? null;
  }

  async getMatch(
    tournamentId: string,
    matchId: string
  ): Promise<TournamentMatch | null> {
    const t = await this.getTournament(tournamentId);
    if (!t?.bracket) return null;
    for (const round of t.bracket.rounds) {
      const found = round.matches.find((m) => m.id === matchId);
      if (found) return found;
    }
    return null;
  }

  async submitAnswer(
    _tournamentId: string,
    matchId: string,
    contestantId: string,
    _optionIndex: number,
    _elapsedMs?: number
  ): Promise<MatchActionAck> {
    return {
      accepted: true,
      matchId,
      contestantId,
      serverTimestampMs: Date.now(),
    };
  }

  async submitSkip(
    _tournamentId: string,
    matchId: string,
    contestantId: string
  ): Promise<MatchActionAck> {
    return {
      accepted: true,
      matchId,
      contestantId,
      serverTimestampMs: Date.now(),
    };
  }

  async recordCompletedMatch(params: {
    tournamentId: string;
    matchId: string;
    participants: MatchParticipant[];
    suddenDeathPlayed?: boolean;
    suddenDeathNote?: string;
    suddenDeathWinnerIds?: string[];
  }): Promise<Tournament | null> {
    const t = await this.getTournament(params.tournamentId);
    if (!t) return null;
    const advanced = recordMatchResultAndAdvance({
      tournament: t,
      matchId: params.matchId,
      participants: params.participants,
      suddenDeathPlayed: params.suddenDeathPlayed,
      suddenDeathNote: params.suddenDeathNote,
      suddenDeathWinnerIds: params.suddenDeathWinnerIds,
    });
    return this.saveTournament(advanced);
  }

  async getTournamentStandings(
    tournamentId: string
  ): Promise<TournamentStandingRow[]> {
    const t = await this.getTournament(tournamentId);
    if (!t) return [];
    return buildTournamentStandings(t);
  }

  async advanceTournament(
    tournamentId: string,
    includeHumanMatches = false
  ): Promise<Tournament | null> {
    const t = await this.getTournament(tournamentId);
    if (!t) return null;
    const updated = simulatePendingMatchesInCurrentRound(t, includeHumanMatches);
    return this.saveTournament(updated);
  }

  async cancelTournament(
    tournamentId: string,
    organizerId: string
  ): Promise<{ success: boolean; tournament: Tournament | null; error?: string }> {
    const t = await this.getTournament(tournamentId);
    if (!t) {
      return { success: false, tournament: null, error: 'Tournament not found.' };
    }
    if (t.status === 'LIVE' || t.status === 'COMPLETED') {
      return {
        success: false,
        tournament: t,
        error: 'Live or completed tournaments cannot be cancelled.',
      };
    }
    if (t.organizerId !== organizerId) {
      return {
        success: false,
        tournament: t,
        error: 'Only the organizer can cancel this tournament.',
      };
    }
    const updated = this.saveTournament({
      ...t,
      status: 'CANCELLED',
    });
    return { success: true, tournament: updated };
  }

  async getTournamentResults(
    tournamentId: string
  ): Promise<TournamentResult | null> {
    const t = await this.getTournament(tournamentId);
    return t?.result ?? null;
  }

  async toggleRegistrationPause(
    tournamentId: string,
    organizerId: string
  ): Promise<Tournament | null> {
    const t = await this.getTournament(tournamentId);
    if (!t || t.organizerId !== organizerId) return t;
    if (t.status !== 'UPCOMING' && t.status !== 'REGISTRATION_PAUSED') return t;
    const nextStatus =
      t.status === 'UPCOMING' ? 'REGISTRATION_PAUSED' : 'UPCOMING';
    return this.saveTournament({ ...t, status: nextStatus });
  }

  async updateRoomLock(
    tournamentId: string,
    organizerId: string,
    isRoomLocked: boolean,
    customCode?: string
  ): Promise<{ success: boolean; tournament: Tournament | null; error?: string }> {
    const t = await this.getTournament(tournamentId);
    if (!t) {
      return { success: false, tournament: null, error: 'Tournament not found.' };
    }
    if (t.organizerId !== organizerId) {
      return {
        success: false,
        tournament: t,
        error: 'Only the organizer can modify room lock settings.',
      };
    }
    if (t.rulesLocked) {
      return {
        success: false,
        tournament: t,
        error: 'Tournament settings are locked once competition begins.',
      };
    }

    let nextCode: string | null = null;
    if (isRoomLocked) {
      nextCode = customCode ?? t.settings.roomCode ?? generateSixDigitRoomCode();
      if (!isValidSixDigitRoomCode(nextCode)) {
        return {
          success: false,
          tournament: t,
          error: 'Room code must be exactly 6 numeric digits (e.g. 042819).',
        };
      }
    }

    const updated = this.saveTournament({
      ...t,
      settings: {
        ...t.settings,
        isRoomLocked,
        roomCode: nextCode,
      },
    });
    return { success: true, tournament: updated };
  }

  async rotateRoomCode(
    tournamentId: string,
    organizerId: string
  ): Promise<{
    success: boolean;
    newCode: string | null;
    tournament: Tournament | null;
    error?: string;
  }> {
    const t = await this.getTournament(tournamentId);
    if (!t) {
      return {
        success: false,
        newCode: null,
        tournament: null,
        error: 'Tournament not found.',
      };
    }
    if (t.organizerId !== organizerId) {
      return {
        success: false,
        newCode: null,
        tournament: t,
        error: 'Only the organizer can rotate the room access code.',
      };
    }

    let fresh = generateSixDigitRoomCode();
    if (fresh === t.settings.roomCode) {
      fresh = generateSixDigitRoomCode();
    }

    const updated = this.saveTournament({
      ...t,
      settings: {
        ...t.settings,
        isRoomLocked: true,
        roomCode: fresh,
      },
    });

    return { success: true, newCode: fresh, tournament: updated };
  }

  async fillDemoContestants(
    tournamentId: string,
    targetCount?: number
  ): Promise<Tournament | null> {
    const t = await this.getTournament(tournamentId);
    if (!t) return null;
    if (t.status !== 'UPCOMING' && t.status !== 'REGISTRATION_PAUSED') return t;

    const desiredTotal = Math.min(
      t.settings.maxCapacity,
      Math.max(t.contestants.length, targetCount ?? t.settings.maxCapacity)
    );
    const toAdd = desiredTotal - t.contestants.length;
    if (toAdd <= 0) return t;

    const existingNames = new Set(
      t.contestants.map((c) => c.displayName.toLowerCase())
    );
    const extra = generateSimulatedContestants({
      count: toAdd,
      startSeed: t.contestants.length + 1,
      excludeNames: existingNames,
      idPrefix: `${t.id}-sim`,
    });

    return this.saveTournament({
      ...t,
      contestants: [...t.contestants, ...extra],
    });
  }

  async resetDemoTournaments(): Promise<void> {
    this.memoryStore = createSeededDemoTournaments();
    this.spectatorHistoryIds = [];
    this.rateLimits.clear();
    this.persist();
  }
}

export const defaultTournamentService = new MockTournamentService(true);
