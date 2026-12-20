import { randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { getStudioHost } from "@/games/trc-quiz-arena/engine/cosmetics";
import {
  buildTournamentStandings,
  estimateTournamentProgression,
  generateInitialBracket,
  getEffectiveAdvancingPerMatch,
  recordMatchResultAndAdvance,
} from "@/games/trc-quiz-arena/tournaments/bracketEngine";
import { calculateEntryPaymentPreview } from "@/games/trc-quiz-arena/tournaments/prizePool";
import { getMinimumRecommendedPoolSize } from "@/games/trc-quiz-arena/modes/elada-ladder/EladaLadderEngine";
import { clampResponseDeadlineSeconds, normalizeCompetitiveMode } from "@/games/trc-quiz-arena/config/scoringConfig";
import type {
  MatchParticipant,
  Tournament,
  TournamentFilters,
  TournamentMatch,
  TournamentPublicSummary,
  TournamentSettings,
} from "@/games/trc-quiz-arena/tournaments/types";
import type { AvatarId, ContestantCount } from "@/games/trc-quiz-arena/types";
import {
  createSixDigitCodeSecret,
  evaluatePaidEntryCompliance,
  generateCSPRNGSixDigitCode,
  generateCSPRNGSpectateToken,
  generateHighEntropyPublicSlug,
  isValidSixDigitCode,
  readQuizArenaComplianceEnv,
  sha256Hex,
  validatePrizeDistributionTiers,
  verifySixDigitCodeSecret,
} from "./compliance";
import { QuizArenaLedgerService } from "./ledger";
import type { QuizArenaMatchEngineService } from "./match-engine-service";
import {
  getPrivateQuestionById,
  selectTournamentCohortDeck,
  type StoredExposureRow,
} from "./question-service";
import type {
  MatchPlayerRecord,
  ParticipantRecord,
  QuizArenaStore,
  TournamentRecord,
} from "./store-types";

const MAX_ROOM_CODE_FAILS = 5;
const SHORT_LOCK_MS = 30_000;
const FULL_LOCK_MS = 5 * 60_000;

export class QuizArenaTournamentService {
  constructor(
    private readonly store: QuizArenaStore,
    private readonly matchEngine: QuizArenaMatchEngineService,
    private readonly ledger: QuizArenaLedgerService,
    private readonly hooks: {
      now?: () => number;
      broadcastTournament?: (tournamentId: string, version: number) => void;
    } = {}
  ) {}

  private now(): number {
    return (this.hooks.now ?? Date.now)();
  }

  private toPublicSummary(
    t: TournamentRecord,
    participants: ParticipantRecord[],
    spectatorCount: number,
    viewerUserId: string | null
  ): TournamentPublicSummary {
    const preview = calculateEntryPaymentPreview({
      entryType: t.entryType,
      entryFeeCoins: t.entryFeeCoins,
      registeredCount: participants.length,
      maxCapacity: t.maxCapacity,
      prizeDistribution: t.prizeDistribution,
    });
    return {
      id: t.id,
      publicSlug: t.publicSlug,
      title: t.title,
      description: t.description,
      organizerName: t.organizerDisplayName,
      organizerAvatarId: t.organizerAvatarId,
      artworkTheme: t.artworkTheme,
      category: t.category,
      officialHostId: t.officialHostId,
      competitiveMode: t.competitiveMode,
      matchFormat: t.matchFormat,
      advancingPerMatch: t.advancingPerMatch,
      difficulty: t.difficulty,
      questionsPerMatch: t.questionsPerMatch,
      registeredCount: participants.length,
      maxCapacity: t.maxCapacity,
      remainingSeats: Math.max(0, t.maxCapacity - participants.length),
      status: t.status,
      visibility: t.visibility,
      isRoomLocked: t.isRoomLocked,
      allowSpectators: t.allowSpectators,
      allowSpectatorsWithoutCode: t.allowSpectatorsWithoutCode,
      entryType: t.entryType,
      entryFeeCoins: t.entryFeeCoins,
      netPrizePoolCoins: preview.netPrizePoolCoins,
      scheduledStartIso: t.scheduledStartAtIso ?? t.createdAtIso,
      launchMode: t.launchMode,
      spectatorCount,
      isUserJoined: Boolean(
        viewerUserId && participants.some((p) => p.userId === viewerUserId)
      ),
      isUserOrganizer: viewerUserId === t.organizerId,
      championName: t.resultState?.champion?.displayName ?? null,
    };
  }

  /**
   * Projects safe client Tournament DTO — NEVER includes roomCodeHash, roomCodeSalt,
   * plaintext room code, or private tokens for non-organizers.
   */
  async toClientTournament(
    t: TournamentRecord,
    viewerUserId: string | null
  ): Promise<Tournament> {
    const [participants, spectatorCount] = await Promise.all([
      this.store.listParticipants(t.id),
      this.store.countSpectators(t.id),
    ]);
    const isOrganizer = viewerUserId === t.organizerId;

    return {
      id: t.id,
      inviteSlug: t.publicSlug,
      spectatorToken: isOrganizer ? t.spectatorTokenPublic ?? "" : "",
      organizerId: t.organizerId,
      organizerName: t.organizerDisplayName,
      organizerAvatarId: t.organizerAvatarId,
      createdAtIso: t.createdAtIso,
      startedAtIso: t.startedAtIso,
      completedAtIso: t.completedAtIso,
      status: t.status,
      rulesLocked: t.rulesLocked,
      usedQuestionIds: [],
      settings: {
        title: t.title,
        description: t.description,
        category: t.category,
        countrySubtopic: t.countrySubtopic,
        artworkTheme: t.artworkTheme,
        officialHostId: t.officialHostId,
        competitiveMode: t.competitiveMode,
        matchFormat: t.matchFormat,
        advancingPerMatch: t.advancingPerMatch,
        maxCapacity: t.maxCapacity,
        difficulty: t.difficulty,
        questionsPerMatch: t.questionsPerMatch,
        responseDeadlineSeconds: t.responseDeadlineSeconds,
        aiLevel: t.aiLevel as TournamentSettings["aiLevel"],
        launchMode: t.launchMode,
        scheduledStartIso: t.scheduledStartAtIso ?? t.createdAtIso,
        registrationDeadlineIso: t.registrationDeadlineAtIso ?? t.createdAtIso,
        checkInWindowMinutes: t.checkInWindowMinutes,
        visibility: t.visibility,
        isRoomLocked: t.isRoomLocked,
        // Hashed at rest — never leaked in reads
        roomCode: null,
        allowSpectators: t.allowSpectators,
        allowSpectatorsWithoutCode: t.allowSpectatorsWithoutCode,
        entryType: t.entryType,
        entryFeeCoins: t.entryFeeCoins,
        prizeDistribution: t.prizeDistribution,
      },
      contestants: participants.map((p) => ({
        id: p.userId,
        displayName: p.displayNameSnapshot,
        avatarId: p.avatarIdSnapshot,
        studioOutfitId: p.outfitIdSnapshot,
        studioNameplateId: p.nameplateIdSnapshot,
        seed: p.seed,
        registeredAtIso: p.joinedAtIso,
        checkedIn: p.checkedIn,
        eliminatedInRound: p.eliminatedInRound,
        finalPlacement: p.finalPlacement,
        cumulativeScore: p.cumulativeScore,
        matchesPlayed: p.matchesPlayed,
        matchesWon: p.matchesWon,
        isHuman: true,
        isSimulated: false,
        isOrganizer: p.isOrganizer,
      })),
      spectatorSlug: t.publicSlug,
      spectators: Array.from({ length: spectatorCount }, (_, idx) => ({
        id: `spec-${idx + 1}`,
        displayName: `Spectator ${idx + 1}`,
        joinedAtIso: t.createdAtIso,
        watchingMatchId: null,
      })),
      bracket: t.bracketState,
      result: t.resultState,
      isSeededDemo: false,
    };
  }

  async createTournament(params: {
    organizerId: string;
    settings: TournamentSettings;
    organizerAvatarId?: AvatarId;
  }): Promise<
    | { ok: true; tournament: Tournament; revealedOneTimeRoomCode: string | null }
    | { ok: false; status: number; code: string; error: string }
  > {
    const dbSettings = await this.store.getSettings();
    const envFlags = readQuizArenaComplianceEnv();
    if (!envFlags.tournamentsEnabled || !dbSettings.tournamentsEnabled) {
      return {
        ok: false,
        status: 503,
        code: "TOURNAMENTS_DISABLED",
        error: "Quiz Arena tournaments are temporarily disabled.",
      };
    }

    const identity = await this.store.getCanonicalUserIdentity(params.organizerId);
    if (!identity) {
      return {
        ok: false,
        status: 401,
        code: "PROFILE_REQUIRED",
        error: "Authenticated TRC account is required to create a tournament.",
      };
    }

    const s = params.settings;
    const title = (s.title ?? "").trim();
    if (title.length < 3 || title.length > 80) {
      return { ok: false, status: 400, code: "INVALID_TITLE", error: "Tournament title must be 3–80 characters." };
    }

    const mode = normalizeCompetitiveMode(s.competitiveMode);
    if (![2, 3, 4, 6].includes(s.matchFormat)) {
      return { ok: false, status: 400, code: "INVALID_FORMAT", error: "Match format must be 2, 3, 4, or 6 players." };
    }
    const maxCapacity = Math.floor(s.maxCapacity);
    if (maxCapacity < 2 || maxCapacity > 60) {
      return { ok: false, status: 400, code: "INVALID_CAPACITY", error: "Capacity must be between 2 and 60 competitors." };
    }

    const effectiveAdvancing = getEffectiveAdvancingPerMatch(
      s.matchFormat,
      s.advancingPerMatch,
      mode
    );
    const progression = estimateTournamentProgression(
      maxCapacity,
      s.matchFormat,
      effectiveAdvancing,
      mode
    );
    if (!progression.valid) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_PROGRESSION",
        error: progression.validationError ?? "Invalid elimination progression.",
      };
    }

    const prizeValid = validatePrizeDistributionTiers(s.prizeDistribution);
    if (!prizeValid.valid) {
      return { ok: false, status: 400, code: "INVALID_PRIZES", error: prizeValid.error! };
    }

    // Validate host against canonical central registry
    const host = getStudioHost(s.officialHostId);
    if (!host) {
      return { ok: false, status: 400, code: "INVALID_HOST", error: "Unknown official tournament host." };
    }

    let revealedCode: string | null = null;
    let roomCodeHash: string | null = null;
    let roomCodeSalt: string | null = null;
    if (s.isRoomLocked) {
      const candidate = s.roomCode?.trim();
      revealedCode =
        candidate && isValidSixDigitCode(candidate)
          ? candidate
          : generateCSPRNGSixDigitCode();
      const secret = createSixDigitCodeSecret(revealedCode);
      roomCodeHash = secret.hash;
      roomCodeSalt = secret.salt;
    }

    const spectateToken = generateCSPRNGSpectateToken();
    const publicSlug = generateHighEntropyPublicSlug(title);
    const profile = await this.store.getOrCreateProfile(params.organizerId);

    const record = await this.store.createTournament({
      id: randomUUID(),
      publicSlug,
      organizerId: params.organizerId,
      organizerDisplayName: identity.displayName,
      organizerAvatarId: params.organizerAvatarId ?? profile.avatarId,
      officialHostId: host.id,
      title,
      description: (s.description ?? "").trim().slice(0, 300),
      artworkTheme: s.artworkTheme ?? "royal-gold",
      category: s.category ?? "mixed",
      countrySubtopic: s.category === "countries" ? s.countrySubtopic : undefined,
      difficulty: s.difficulty ?? "standard",
      competitiveMode: mode,
      matchFormat: s.matchFormat,
      advancingPerMatch: effectiveAdvancing,
      maxCapacity,
      questionsPerMatch: Math.max(3, Math.min(25, Math.floor(s.questionsPerMatch || 5))),
      responseDeadlineSeconds: clampResponseDeadlineSeconds(s.responseDeadlineSeconds),
      aiLevel: s.aiLevel ?? "contender",
      launchMode: s.launchMode === "SCHEDULED" ? "SCHEDULED" : "MANUAL",
      scheduledStartAtIso: s.scheduledStartIso ?? null,
      registrationDeadlineAtIso: s.registrationDeadlineIso ?? null,
      checkInWindowMinutes: Math.max(5, Math.min(60, Math.floor(s.checkInWindowMinutes || 10))),
      visibility: s.visibility === "PRIVATE" ? "PRIVATE" : "PUBLIC",
      isRoomLocked: Boolean(s.isRoomLocked),
      roomCodeHash,
      roomCodeSalt,
      spectateTokenHash: sha256Hex(spectateToken),
      spectatorTokenPublic: spectateToken,
      allowSpectators: Boolean(s.allowSpectators),
      allowSpectatorsWithoutCode: Boolean(s.allowSpectatorsWithoutCode),
      entryType: s.entryType === "COIN_ENTRY" ? "COIN_ENTRY" : "FREE",
      entryFeeCoins: s.entryType === "COIN_ENTRY" ? Math.max(0, Math.floor(s.entryFeeCoins || 0)) : 0,
      platformFeeBpsSnapshot: dbSettings.platformFeeBps,
      prizeDistribution: s.prizeDistribution,
      status: "UPCOMING",
      rulesLocked: false,
      usedQuestionIds: [],
      bracketState: null,
      resultState: null,
      settlementStatus: "none",
      startedAtIso: null,
      completedAtIso: null,
    });

    await this.store.takeTournamentSlot({
      tournamentId: record.id,
      userId: params.organizerId,
      snapshot: {
        avatarId: profile.avatarId,
        outfitId: profile.outfitId,
        nameplateId: profile.nameplateId,
      },
      entryId: null,
    });

    if (record.isRoomLocked) {
      await this.store.appendRoomCodeAudit({
        tournamentId: record.id,
        actorUserId: params.organizerId,
        action: "created",
        meta: { isRoomLocked: true },
      });
    }
    await this.store.appendTournamentAudit({
      tournamentId: record.id,
      actorUserId: params.organizerId,
      eventType: "tournament_created",
      details: {
        mode,
        matchFormat: record.matchFormat,
        advancingPerMatch: record.advancingPerMatch,
        maxCapacity: record.maxCapacity,
        entryType: record.entryType,
        platformFeeBpsSnapshot: record.platformFeeBpsSnapshot,
      },
    });

    const dto = await this.toClientTournament(record, params.organizerId);
    return {
      ok: true,
      tournament: dto,
      revealedOneTimeRoomCode: revealedCode,
    };
  }

  async listDiscoverable(filters: TournamentFilters, viewerUserId: string | null) {
    const all = await this.store.listTournaments(200);
    const matchesQuery = (t: TournamentRecord) => {
      if (t.visibility !== "PUBLIC") return false;
      if (filters.competitiveMode && filters.competitiveMode !== "ALL") {
        if (t.competitiveMode !== filters.competitiveMode) return false;
      }
      if (filters.matchFormat && filters.matchFormat !== "ALL") {
        if (t.matchFormat !== filters.matchFormat) return false;
      }
      if (filters.status && filters.status !== "ALL") {
        if (t.status !== filters.status) return false;
      }
      if (filters.entryType && filters.entryType !== "ALL") {
        if (t.entryType !== filters.entryType) return false;
      }
      if (filters.lockFilter === "OPEN" && t.isRoomLocked) return false;
      if (filters.lockFilter === "LOCKED" && !t.isRoomLocked) return false;
      if (filters.searchQuery?.trim()) {
        const q = filters.searchQuery.trim().toLowerCase();
        if (
          !t.title.toLowerCase().includes(q) &&
          !t.organizerDisplayName.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    };

    const visible = all.filter(matchesQuery);
    return Promise.all(
      visible.map(async (t) => {
        const [parts, specCount] = await Promise.all([
          this.store.listParticipants(t.id),
          this.store.countSpectators(t.id),
        ]);
        return this.toPublicSummary(t, parts, specCount, viewerUserId);
      })
    );
  }

  async getMyTournaments(userId: string | null) {
    if (!userId) {
      return {
        created: [] as TournamentPublicSummary[],
        joined: [] as TournamentPublicSummary[],
        upcoming: [] as TournamentPublicSummary[],
        active: [] as TournamentPublicSummary[],
        completed: [] as TournamentPublicSummary[],
        spectatorHistory: [] as TournamentPublicSummary[],
      };
    }

    const [all, userParts] = await Promise.all([
      this.store.listTournaments(200),
      this.store.listParticipantsForUser(userId),
    ]);
    const joinedSet = new Set(userParts.map((p) => p.tournamentId));
    const relevant = all.filter(
      (t) => t.organizerId === userId || joinedSet.has(t.id)
    );
    const summaries = await Promise.all(
      relevant.map(async (t) => {
        const [parts, specs] = await Promise.all([
          this.store.listParticipants(t.id),
          this.store.countSpectators(t.id),
        ]);
        return this.toPublicSummary(t, parts, specs, userId);
      })
    );

    return {
      created: summaries.filter((s) => s.isUserOrganizer),
      joined: summaries.filter((s) => s.isUserJoined),
      upcoming: summaries.filter((s) => s.status === "UPCOMING" || s.status === "REGISTRATION_PAUSED"),
      active: summaries.filter((s) => s.status === "LIVE"),
      completed: summaries.filter((s) => s.status === "COMPLETED" || s.status === "CANCELLED"),
      spectatorHistory: [],
    };
  }

  async joinTournament(params: {
    tournamentIdOrSlug: string;
    userId: string;
    roomCode?: string;
    ipAddress?: string;
    idempotencyKey?: string;
    jurisdiction?: string;
  }) {
    const t =
      (await this.store.getTournamentById(params.tournamentIdOrSlug)) ??
      (await this.store.getTournamentBySlug(params.tournamentIdOrSlug));
    if (!t) {
      return { ok: false as const, status: 404, code: "NOT_FOUND", error: "Tournament not found." };
    }

    // Paid-entry guard MUST reject fail-closed before touching slots or coins!
    if (t.entryType === "COIN_ENTRY" && t.entryFeeCoins > 0) {
      const dbSettings = await this.store.getSettings();
      const elig = await this.store.getPaidEligibility(params.userId);
      const gate = evaluatePaidEntryCompliance({
        settings: dbSettings,
        eligibility: elig,
        jurisdiction: params.jurisdiction,
      });
      if (!gate.allowed) {
        return {
          ok: false as const,
          status: 403,
          code: gate.code ?? "PAID_ENTRY_DISABLED",
          error: gate.reason!,
        };
      }
    }

    const participants = await this.store.listParticipants(t.id);
    if (participants.some((p) => p.userId === params.userId)) {
      return {
        ok: true as const,
        tournament: await this.toClientTournament(t, params.userId),
      };
    }

    // 6-Digit Room Lock check + rate-limited lockout
    const ipHash = sha256Hex(params.ipAddress ?? "unknown-ip").slice(0, 24);
    if (t.isRoomLocked && params.userId !== t.organizerId) {
      const attempt = await this.store.getRoomCodeAttempt(t.id, params.userId, ipHash);
      const nowMs = this.now();
      if (attempt?.lockedUntilIso && Date.parse(attempt.lockedUntilIso) > nowMs) {
        const waitSec = Math.ceil((Date.parse(attempt.lockedUntilIso) - nowMs) / 1000);
        return {
          ok: false as const,
          status: 429,
          code: "ROOM_CODE_RATE_LIMITED",
          error: `Too many incorrect room code attempts. Try again in ${waitSec}s.`,
          retryAfterSeconds: waitSec,
        };
      }

      const valid = verifySixDigitCodeSecret(
        (params.roomCode ?? "").trim(),
        t.roomCodeSalt,
        t.roomCodeHash
      );
      if (!valid) {
        const fails = (attempt?.failedCount ?? 0) + 1;
        const lockDurationMs =
          fails >= MAX_ROOM_CODE_FAILS ? FULL_LOCK_MS : fails >= 3 ? SHORT_LOCK_MS : 0;
        const lockedUntilIso =
          lockDurationMs > 0 ? new Date(nowMs + lockDurationMs).toISOString() : null;
        await this.store.upsertRoomCodeAttempt({
          tournamentId: t.id,
          userId: params.userId,
          ipHash,
          failedCount: fails,
          lockedUntilIso,
          lastAttemptAtIso: new Date(nowMs).toISOString(),
        });
        return {
          ok: false as const,
          status: lockDurationMs > 0 ? 429 : 403,
          code: lockDurationMs > 0 ? "ROOM_CODE_LOCKED_OUT" : "INVALID_ROOM_CODE",
          error:
            lockDurationMs > 0
              ? `Incorrect code. Entry locked temporarily after ${fails} failed attempts.`
              : `Incorrect 6-digit access code (${Math.max(0, MAX_ROOM_CODE_FAILS - fails)} attempts remaining).`,
        };
      }

      await this.store.clearRoomCodeAttempts(t.id, params.userId, ipHash);
    }

    // Create entry record (plus fail-closed hold if ever paid-enabled)
    const entryId = randomUUID();
    await this.store.createEntry({
      id: entryId,
      tournamentId: t.id,
      userId: params.userId,
      entryFeeCoins: t.entryType === "COIN_ENTRY" ? t.entryFeeCoins : 0,
      status: t.entryType === "COIN_ENTRY" ? "pending" : "free",
      idempotencyKey: params.idempotencyKey ?? `qa-join:${t.id}:${params.userId}`,
    });

    if (t.entryType === "COIN_ENTRY" && t.entryFeeCoins > 0) {
      const holdRes = await this.ledger.holdEntryFee({
        tournament: t,
        userId: params.userId,
        entryId,
        jurisdiction: params.jurisdiction,
      });
      if (!holdRes.ok) {
        return {
          ok: false as const,
          status: 403,
          code: "PAID_ENTRY_REJECTED",
          error: holdRes.reason,
        };
      }
    }

    const profile = await this.store.getOrCreateProfile(params.userId);
    const slotRes = await this.store.takeTournamentSlot({
      tournamentId: t.id,
      userId: params.userId,
      snapshot: {
        avatarId: profile.avatarId,
        outfitId: profile.outfitId,
        nameplateId: profile.nameplateId,
      },
      entryId,
    });

    if (!slotRes.ok) {
      const errMap: Record<string, string> = {
        full: `Tournament is at full capacity (${t.maxCapacity} competitors).`,
        already_registered: "Already registered in this tournament.",
        registration_closed: "Registration is currently closed.",
        deadline_passed: "Registration deadline has passed.",
      };
      return {
        ok: false as const,
        status: 409,
        code: slotRes.reason.toUpperCase(),
        error: errMap[slotRes.reason] ?? "Unable to register seat.",
      };
    }

    const refreshed = await this.store.getTournamentById(t.id);
    this.hooks.broadcastTournament?.(t.id, refreshed?.version ?? t.version + 1);
    return {
      ok: true as const,
      tournament: await this.toClientTournament(refreshed!, params.userId),
    };
  }

  async rotateRoomCode(params: { tournamentId: string; organizerId: string }) {
    const t = await this.store.getTournamentById(params.tournamentId);
    if (!t) return { ok: false as const, status: 404, error: "Tournament not found." };
    if (t.organizerId !== params.organizerId) {
      return { ok: false as const, status: 403, error: "Only the organizer can manage the room code." };
    }

    const newCode = generateCSPRNGSixDigitCode();
    const { salt, hash } = createSixDigitCodeSecret(newCode);
    await this.store.updateTournament(t.id, {
      isRoomLocked: true,
      roomCodeSalt: salt,
      roomCodeHash: hash,
    });
    await this.store.appendRoomCodeAudit({
      tournamentId: t.id,
      actorUserId: params.organizerId,
      action: "rotated",
      meta: {},
    });

    const updated = await this.store.getTournamentById(t.id);
    this.hooks.broadcastTournament?.(t.id, updated?.version ?? t.version + 1);
    return {
      ok: true as const,
      newCode,
      newRoomCode: newCode,
      tournament: await this.toClientTournament(updated!, params.organizerId),
    };
  }

  async setRoomLock(params: { tournamentId: string; organizerId: string; locked: boolean }) {
    const t = await this.store.getTournamentById(params.tournamentId);
    if (!t) return { ok: false as const, status: 404, error: "Tournament not found." };
    if (t.organizerId !== params.organizerId) {
      return { ok: false as const, status: 403, error: "Organizer only." };
    }

    let revealedCode: string | null = null;
    if (params.locked) {
      revealedCode = generateCSPRNGSixDigitCode();
      const { salt, hash } = createSixDigitCodeSecret(revealedCode);
      await this.store.updateTournament(t.id, {
        isRoomLocked: true,
        roomCodeSalt: salt,
        roomCodeHash: hash,
      });
    } else {
      await this.store.updateTournament(t.id, {
        isRoomLocked: false,
      });
    }
    await this.store.appendRoomCodeAudit({
      tournamentId: t.id,
      actorUserId: params.organizerId,
      action: params.locked ? "locked" : "unlocked",
      meta: {},
    });
    const updated = await this.store.getTournamentById(t.id);
    this.hooks.broadcastTournament?.(t.id, updated?.version ?? t.version + 1);
    return {
      ok: true as const,
      tournament: await this.toClientTournament(updated!, params.organizerId),
      newCode: revealedCode,
      revealedOneTimeRoomCode: revealedCode,
    };
  }

  async authorizeSpectator(params: {
    tournamentIdOrSlug: string;
    viewerUserId: string | null;
    spectatorToken?: string;
  }) {
    const t =
      (await this.store.getTournamentById(params.tournamentIdOrSlug)) ??
      (await this.store.getTournamentBySlug(params.tournamentIdOrSlug));
    if (!t) return { allowed: false as const, status: 404, reason: "Tournament room not found." };
    if (t.status === "CANCELLED") {
      return { allowed: false as const, status: 403, reason: "Tournament was cancelled." };
    }
    if (!t.allowSpectators) {
      return { allowed: false as const, status: 403, reason: "Spectators are disabled for this tournament." };
    }

    const parts = await this.store.listParticipants(t.id);
    const isRegisteredOrOrg =
      Boolean(params.viewerUserId) &&
      (params.viewerUserId === t.organizerId ||
        parts.some((p) => p.userId === params.viewerUserId));

    if (t.visibility === "PRIVATE" && !isRegisteredOrOrg) {
      const token = (params.spectatorToken ?? "").trim();
      const presentedHash = token ? sha256Hex(token) : "";
      const validToken =
        Boolean(t.spectateTokenHash) &&
        presentedHash.length === t.spectateTokenHash!.length &&
        timingSafeEqual(
          Buffer.from(presentedHash, "utf8"),
          Buffer.from(t.spectateTokenHash!, "utf8")
        );
      if (!validToken) {
        return {
          allowed: false as const,
          status: 403,
          reason: "This private room requires the organizer's signed spectator link.",
        };
      }
    }

    const sessionId = randomUUID();
    await this.store.recordSpectatorSession({
      id: sessionId,
      tournamentId: t.id,
      viewerUserId: params.viewerUserId,
      sessionTokenHash: sha256Hex(sessionId),
      role: "spectator",
    });

    return {
      allowed: true as const,
      spectatorSessionId: sessionId,
      tournament: await this.toClientTournament(t, params.viewerUserId),
    };
  }

  /**
   * Starts a tournament:
   * - Validates >= 2 confirmed entrants
   * - Assigns CSPRNG fair seed & logs seeding audit
   * - Builds Round 1 elimination bracket with fair byes
   * - Selects frozen common-unseen cohort question decks for every Round 1 match
   */
  async startTournament(params: { tournamentId: string; organizerId: string }) {
    const t = await this.store.getTournamentById(params.tournamentId);
    if (!t) return { ok: false as const, status: 404, error: "Tournament not found." };
    if (t.organizerId !== params.organizerId) {
      return { ok: false as const, status: 403, error: "Only the organizer can start the tournament." };
    }
    if (t.status !== "UPCOMING" && t.status !== "REGISTRATION_PAUSED") {
      return { ok: false as const, status: 409, error: `Cannot start tournament from status ${t.status}.` };
    }

    const participants = await this.store.listParticipants(t.id);
    if (participants.length < 2) {
      return { ok: false as const, status: 400, error: "At least 2 confirmed competitors are required." };
    }

    // CSPRNG fair shuffle for seeds (never biased by organizer preference or registration order)
    const shuffled = [...participants];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = randomInt(0, i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    for (let i = 0; i < shuffled.length; i += 1) {
      shuffled[i].seed = i + 1;
      await this.store.updateParticipant(t.id, shuffled[i].userId, {
        seed: i + 1,
        status: "active",
      });
    }

    const seedNum = randomInt(1, 2_147_483_000);
    await this.store.appendTournamentAudit({
      tournamentId: t.id,
      actorUserId: params.organizerId,
      eventType: "tournament_started_seeding",
      details: {
        seed: seedNum,
        seeds: shuffled.map((p) => ({ userId: p.userId, seed: p.seed })),
      },
    });

    const refreshedRecord = await this.store.getTournamentById(t.id);
    const clientT = await this.toClientTournament(refreshedRecord!, params.organizerId);
    const bracket = generateInitialBracket(clientT, seedNum);

    const usedIds = [...t.usedQuestionIds];
    const round1 = bracket.rounds[0];

    // Assign real UUIDs and verified common-unseen decks to Round 1 matches
    const createdMatches: Array<{ match: TournamentMatch; questionIds: string[]; players: MatchPlayerRecord[] }> = [];
    for (const bm of round1.matches) {
      const matchId = randomUUID();
      bm.id = matchId;
      const needed =
        t.competitiveMode === "ELADA_LADDER"
          ? getMinimumRecommendedPoolSize(bm.participants.length as ContestantCount)
          : t.questionsPerMatch;

      const userIds = bm.participants.map((p) => p.contestantId);
      const exposuresByUser = new Map<string, StoredExposureRow[]>();
      await Promise.all(
        userIds.map(async (uid) => {
          exposuresByUser.set(uid, await this.store.listExposures(uid));
        })
      );

      const deckRes = selectTournamentCohortDeck({
        exposuresByUser,
        participantUserIds: userIds,
        tournamentUsedQuestionIds: usedIds,
        category: t.category,
        subtopic: t.countrySubtopic,
        difficulty: t.difficulty,
        count: needed,
        seed: bm.matchSeed,
      });

      if (!deckRes.ok) {
        return {
          ok: false as const,
          status: 409,
          error: deckRes.message,
        };
      }

      const qIds = deckRes.questions.map((q) => q.id);
      usedIds.push(...qIds);

      const matchPlayers: MatchPlayerRecord[] = bm.participants.map((mp, idx) => ({
        matchId,
        userId: mp.contestantId,
        seat: idx,
        displayName: mp.displayName,
        avatarId: mp.avatarId,
        outfitId: mp.studioOutfitId ?? "classic-navy",
        nameplateId: mp.studioNameplateId ?? "studio-standard",
        connected: true,
        lastHeartbeatAtIso: new Date(this.now()).toISOString(),
        score: 0,
        correctCount: 0,
        incorrectCount: 0,
        skippedCount: 0,
        perfectSpeedCount: 0,
        ladderRung: 0,
        advanced: false,
        placement: null,
      }));

      createdMatches.push({ match: bm, questionIds: qIds, players: matchPlayers });
    }

    for (const entry of createdMatches) {
      const authState = this.matchEngine.createInitialAuthoritativeState({
        tournament: refreshedRecord!,
        matchId: entry.match.id,
        players: entry.players,
        questionIds: entry.questionIds,
        seed: entry.match.matchSeed,
      });

      await this.store.createMatch({
        id: entry.match.id,
        tournamentId: t.id,
        roundNumber: round1.roundNumber,
        matchNumber: entry.match.matchNumberInRound,
        label: entry.match.label,
        isFinal: entry.match.isFinal,
        isBye: false,
        advancingSlots: (entry.match.advancingSlots === 2 ? 2 : 1) as 1 | 2,
        competitiveMode: t.competitiveMode,
        status: "LIVE",
        questionIds: entry.questionIds,
        authoritativeState: authState as unknown as Record<string, unknown>,
        suddenDeathPlayed: false,
        suddenDeathNote: null,
        startedAtIso: new Date(this.now()).toISOString(),
        completedAtIso: null,
      });
      await this.store.upsertMatchPlayers(entry.players);

      // For simultaneous Stage 1 Standard formats, question #1 is immediately revealed to participants
      if (t.competitiveMode !== "ELADA_LADDER" && entry.questionIds[0]) {
        const firstQ = deckQuestionMeta(entry.questionIds[0]);
        if (firstQ) {
          await this.store.recordExposures(
            entry.players.map((p) => p.userId),
            [
              {
                ...firstQ,
                lastMode: "tournament",
                lastTournamentId: t.id,
                lastMatchId: entry.match.id,
                exposureSource: "match_round_start",
                outcome: "revealed",
              },
            ]
          );
        }
      }
    }

    const updated = await this.store.updateTournament(t.id, {
      status: "LIVE",
      rulesLocked: true,
      startedAtIso: new Date(this.now()).toISOString(),
      usedQuestionIds: usedIds,
      bracketState: bracket,
    });
    this.hooks.broadcastTournament?.(t.id, updated?.version ?? t.version + 1);
    return {
      ok: true as const,
      tournament: await this.toClientTournament(updated!, params.organizerId),
    };
  }

  /**
   * Handles completed match result -> updates bracket & creates next-round authoritative matches
   * OR completes tournament + awards Champion entitlements + executes compliance-gated settlement.
   */
  async onMatchCompleted(
    tournamentId: string,
    matchId: string,
    participants: MatchParticipant[],
    opts: {
      suddenDeathPlayed: boolean;
      suddenDeathNote?: string;
      suddenDeathWinnerIds?: string[];
    }
  ) {
    const t = await this.store.getTournamentById(tournamentId);
    if (!t || !t.bracketState) return;

    const currentDto = await this.toClientTournament(t, t.organizerId);
    const updatedDto = recordMatchResultAndAdvance({
      tournament: currentDto,
      matchId,
      participants,
      suddenDeathPlayed: opts.suddenDeathPlayed,
      suddenDeathNote: opts.suddenDeathNote,
      suddenDeathWinnerIds: opts.suddenDeathWinnerIds,
    });

    // Update participant rows in store
    for (const c of updatedDto.contestants) {
      await this.store.updateParticipant(t.id, c.id, {
        cumulativeScore: c.cumulativeScore,
        matchesPlayed: c.matchesPlayed,
        matchesWon: c.matchesWon,
        eliminatedInRound: c.eliminatedInRound,
        finalPlacement: c.finalPlacement,
        status:
          updatedDto.bracket?.championId === c.id
            ? "champion"
            : c.eliminatedInRound !== null
              ? "eliminated"
              : "active",
      });
    }

    const usedIds = [...t.usedQuestionIds];
    const nextBracket = updatedDto.bracket!;
    // Persist newly added round matches if round advanced
    const latestRound = nextBracket.rounds[nextBracket.rounds.length - 1];
    const existingMatches = await this.store.listMatchesForTournament(t.id);
    const existingMatchIds = new Set(existingMatches.map((m) => m.id));

    for (const bm of latestRound.matches) {
      if (existingMatchIds.has(bm.id)) continue;
      bm.id = randomUUID();
      const needed =
        t.competitiveMode === "ELADA_LADDER"
          ? getMinimumRecommendedPoolSize(bm.participants.length as ContestantCount)
          : t.questionsPerMatch;

      const userIds = bm.participants.map((p) => p.contestantId);
      const exposuresByUser = new Map<string, StoredExposureRow[]>();
      await Promise.all(
        userIds.map(async (uid) => {
          exposuresByUser.set(uid, await this.store.listExposures(uid));
        })
      );
      const deckRes = selectTournamentCohortDeck({
        exposuresByUser,
        participantUserIds: userIds,
        tournamentUsedQuestionIds: usedIds,
        category: t.category,
        subtopic: t.countrySubtopic,
        difficulty: t.difficulty,
        count: needed,
        seed: bm.matchSeed,
      });

      const qIds = deckRes.ok ? deckRes.questions.map((q) => q.id) : [];
      usedIds.push(...qIds);

      const matchPlayers: MatchPlayerRecord[] = bm.participants.map((mp, idx) => ({
        matchId: bm.id,
        userId: mp.contestantId,
        seat: idx,
        displayName: mp.displayName,
        avatarId: mp.avatarId,
        outfitId: mp.studioOutfitId ?? "classic-navy",
        nameplateId: mp.studioNameplateId ?? "studio-standard",
        connected: true,
        lastHeartbeatAtIso: new Date(this.now()).toISOString(),
        score: 0,
        correctCount: 0,
        incorrectCount: 0,
        skippedCount: 0,
        perfectSpeedCount: 0,
        ladderRung: 0,
        advanced: false,
        placement: null,
      }));

      const authState = this.matchEngine.createInitialAuthoritativeState({
        tournament: t,
        matchId: bm.id,
        players: matchPlayers,
        questionIds: qIds,
        seed: bm.matchSeed,
      });

      await this.store.createMatch({
        id: bm.id,
        tournamentId: t.id,
        roundNumber: latestRound.roundNumber,
        matchNumber: bm.matchNumberInRound,
        label: bm.label,
        isFinal: bm.isFinal,
        isBye: false,
        advancingSlots: (bm.advancingSlots === 2 ? 2 : 1) as 1 | 2,
        competitiveMode: t.competitiveMode,
        status: deckRes.ok ? "LIVE" : "CANCELLED",
        questionIds: qIds,
        authoritativeState: authState as unknown as Record<string, unknown>,
        suddenDeathPlayed: false,
        suddenDeathNote: deckRes.ok ? null : deckRes.message,
        startedAtIso: new Date(this.now()).toISOString(),
        completedAtIso: null,
      });
      await this.store.upsertMatchPlayers(matchPlayers);
    }

    const saved = await this.store.updateTournament(t.id, {
      status: updatedDto.status,
      completedAtIso: updatedDto.completedAtIso ?? null,
      usedQuestionIds: usedIds,
      bracketState: nextBracket,
      resultState: updatedDto.result,
    });

    if (updatedDto.status === "COMPLETED" && nextBracket.championId) {
      await this.store.updateStats(nextBracket.championId, (prev) => ({
        ...prev,
        tournamentsWon: prev.tournamentsWon + 1,
      }));
      await this.store.grantEntitlement({
        userId: nextBracket.championId,
        cosmeticId: "tournament-champ-regalia",
        category: "outfit",
        unlockSource: "tournament_champion",
        referenceEvent: t.id,
        grantedBy: null,
      });
      await this.store.grantEntitlement({
        userId: nextBracket.championId,
        cosmeticId: "golden-crown-badge",
        category: "nameplate",
        unlockSource: "tournament_champion",
        referenceEvent: t.id,
        grantedBy: null,
      });
      if (saved) {
        await this.ledger.settleCompletedTournament(saved);
      }
    }

    this.hooks.broadcastTournament?.(t.id, saved?.version ?? t.version + 1);
  }

  async cancelTournament(params: { tournamentId: string; actorUserId: string; isStaff?: boolean }) {
    const t = await this.store.getTournamentById(params.tournamentId);
    if (!t) return { ok: false as const, status: 404, error: "Tournament not found." };
    if (t.organizerId !== params.actorUserId && !params.isStaff) {
      return { ok: false as const, status: 403, error: "Only the organizer or staff can cancel." };
    }
    if (t.status === "COMPLETED" || t.status === "CANCELLED") {
      return { ok: false as const, status: 409, error: `Tournament already ${t.status}.` };
    }
    await this.ledger.refundTournamentEntries(t);
    const updated = await this.store.updateTournament(t.id, {
      status: "CANCELLED",
      completedAtIso: new Date(this.now()).toISOString(),
    });
    await this.store.appendTournamentAudit({
      tournamentId: t.id,
      actorUserId: params.actorUserId,
      eventType: "tournament_cancelled",
      details: { byStaff: Boolean(params.isStaff) },
    });
    this.hooks.broadcastTournament?.(t.id, updated?.version ?? t.version + 1);
    return {
      ok: true as const,
      tournament: await this.toClientTournament(updated!, params.actorUserId),
    };
  }
}

function deckQuestionMeta(questionId: string) {
  const q = getPrivateQuestionById(questionId);
  if (!q) return null;
  return {
    questionId: q.id,
    canonicalFactId: q.canonicalFactId,
    category: q.category,
    subcategory: q.subcategory,
  };
}
