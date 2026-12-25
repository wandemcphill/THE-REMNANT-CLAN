import { randomUUID } from "node:crypto";
import { defaultQuizArenaSettings, type QuizArenaSettingsRecord } from "./compliance";
import type { StoredExposureRow } from "./question-service";
import type {
  CoinPostCall,
  CoinPoster,
  CosmeticEntitlementRecord,
  DisputeRecord,
  MatchEventRecord,
  MatchPlayerRecord,
  MatchRecord,
  ParticipantRecord,
  QuizArenaEntryRecord,
  QuizArenaLedgerRefRecord,
  QuizArenaProfileRecord,
  QuizArenaStatsRecord,
  QuizArenaStore,
  RoomCodeAttemptRecord,
  RoomCodeAuditRecord,
  SoloSessionRecord,
  SpectatorSessionRecord,
  TournamentAuditRecord,
  TournamentRecord,
} from "./store-types";
import type { PaidEligibilityRecord } from "./compliance";

/**
 * Isolated non-production mock ledger backing `InMemoryQuizArenaStore` tests for
 * double-entry balance invariants, 10% platform commission, splits, refunds, and idempotency.
 */
export class MockQuizArenaCoinLedger implements CoinPoster {
  public balances = new Map<string, number>();
  public transactions = new Map<string, { id: string; payload: CoinPostCall }>();

  seedBalance(userId: string, coins: number): void {
    this.balances.set(`user:${userId}:trc_coin`, coins);
  }

  seedDailyBonusBalance(userId: string, coins: number): void {
    this.balances.set(`user:${userId}:trc_coin:daily_bonus`, coins);
  }

  seedReferralBalance(userId: string, coins: number): void {
    this.balances.set(`user:${userId}:trc_coin:referral`, coins);
  }

  getBalance(accountCode: string): number {
    return this.balances.get(accountCode) ?? 0;
  }

  async post(payload: CoinPostCall) {
    const existing = this.transactions.get(payload.idempotency_key);
    if (existing) {
      return { ok: true, transaction_id: existing.id, replayed: true };
    }

    if (payload.postings.length < 2 || payload.postings.length > 4) {
      throw new Error("Two to four balanced postings required");
    }

    let sum = 0;
    const nextBalances = new Map(this.balances);
    for (const p of payload.postings) {
      const delta = Number(p.amount);
      if (!Number.isFinite(delta) || delta === 0) {
        throw new Error("Invalid ledger amount");
      }
      sum += delta;
      const restricted = p.account_code.endsWith(":trc_coin:daily_bonus") || p.account_code.endsWith(":trc_coin:referral");
      if (restricted) {
        const allowed = ["quiz_arena_entry_hold", "quiz_arena_entry_refund", "quiz_arena_prize_payout"].includes(payload.reason);
        const shouldDebit = payload.reason === "quiz_arena_entry_hold";
        if (!allowed || (shouldDebit ? delta >= 0 : delta <= 0)) {
          throw new Error("Restricted reward TRC is only allowed for Quiz Arena wager holds, refunds and prize credits");
        }
      }
      const cur = nextBalances.get(p.account_code) ?? 0;
      const updated = cur + delta;
      if (updated < 0) {
        throw new Error(`Insufficient balance on ${p.account_code}`);
      }
      nextBalances.set(p.account_code, updated);
    }

    if (sum !== 0) {
      throw new Error("Ledger postings must balance to zero");
    }

    const txnId = randomUUID();
    this.balances = nextBalances;
    this.transactions.set(payload.idempotency_key, { id: txnId, payload });
    return { ok: true, transaction_id: txnId, replayed: false };
  }
}

export class InMemoryQuizArenaStore implements QuizArenaStore {
  public settings: QuizArenaSettingsRecord = defaultQuizArenaSettings();
  public users = new Map<string, { userId: string; displayName: string }>();
  public paidEligibilities = new Map<string, PaidEligibilityRecord>();
  public profiles = new Map<string, QuizArenaProfileRecord>();
  public entitlements = new Map<string, CosmeticEntitlementRecord[]>();
  public stats = new Map<string, QuizArenaStatsRecord>();
  public exposures = new Map<string, Map<string, StoredExposureRow>>();
  public soloSessions = new Map<string, SoloSessionRecord>();
  public tournaments = new Map<string, TournamentRecord>();
  public participants = new Map<string, ParticipantRecord[]>();
  public roomCodeAttempts = new Map<string, RoomCodeAttemptRecord>();
  public roomCodeAudits: RoomCodeAuditRecord[] = [];
  public tournamentAudits: TournamentAuditRecord[] = [];
  public matches = new Map<string, MatchRecord>();
  public matchPlayers = new Map<string, MatchPlayerRecord[]>();
  public matchEvents = new Map<string, MatchEventRecord[]>();
  public spectators = new Map<string, SpectatorSessionRecord[]>();
  public entries = new Map<string, QuizArenaEntryRecord>();
  public ledgerRefs = new Map<string, QuizArenaLedgerRefRecord>();
  public disputes = new Map<string, DisputeRecord>();
  public coinPoster?: CoinPoster;
  private auditSeq = 1;

  constructor(opts?: { withMockLedger?: boolean }) {
    if (opts?.withMockLedger) {
      this.coinPoster = new MockQuizArenaCoinLedger();
    }
  }

  seedUser(userId: string, displayName: string): void {
    this.users.set(userId, { userId, displayName });
  }

  async getSettings() {
    return { ...this.settings, allowedJurisdictions: [...this.settings.allowedJurisdictions] };
  }

  async updateSettings(patch: Partial<QuizArenaSettingsRecord>, updatedBy: string) {
    this.settings = {
      ...this.settings,
      ...patch,
      updatedBy,
      updatedAtIso: new Date().toISOString(),
    };
    return this.getSettings();
  }

  async getCanonicalUserIdentity(userId: string) {
    return this.users.get(userId) ?? { userId, displayName: `Member ${userId.slice(0, 6)}` };
  }

  async getPaidEligibility(userId: string) {
    return this.paidEligibilities.get(userId) ?? null;
  }

  async getDailyBonusBalance(userId: string): Promise<number> {
    return this.coinPoster instanceof MockQuizArenaCoinLedger
      ? Math.max(0, this.coinPoster.getBalance(`user:${userId}:trc_coin:daily_bonus`))
      : 0;
  }

  async getReferralBalance(userId: string): Promise<number> {
    return this.coinPoster instanceof MockQuizArenaCoinLedger
      ? Math.max(0, this.coinPoster.getBalance(`user:${userId}:trc_coin:referral`))
      : 0;
  }

  async getOrCreateProfile(userId: string) {
    const existing = this.profiles.get(userId);
    if (existing) return { ...existing };
    const created: QuizArenaProfileRecord = {
      userId,
      avatarId: "player",
      outfitId: "classic-navy",
      nameplateId: "studio-standard",
      preferredHostId: "chidi",
      updatedAtIso: new Date().toISOString(),
    };
    this.profiles.set(userId, created);
    return { ...created };
  }

  async updateProfile(
    userId: string,
    patch: Partial<Pick<QuizArenaProfileRecord, "avatarId" | "outfitId" | "nameplateId" | "preferredHostId">>
  ) {
    const cur = await this.getOrCreateProfile(userId);
    const updated: QuizArenaProfileRecord = {
      ...cur,
      ...patch,
      updatedAtIso: new Date().toISOString(),
    };
    this.profiles.set(userId, updated);
    return { ...updated };
  }

  async getEntitlements(userId: string) {
    return [...(this.entitlements.get(userId) ?? [])];
  }

  async grantEntitlement(rec: Omit<CosmeticEntitlementRecord, "unlockedAtIso">) {
    const list = this.entitlements.get(rec.userId) ?? [];
    if (list.some((x) => x.cosmeticId === rec.cosmeticId)) return;
    list.push({ ...rec, unlockedAtIso: new Date().toISOString() });
    this.entitlements.set(rec.userId, list);
  }

  async getOrCreateStats(userId: string): Promise<QuizArenaStatsRecord> {
    const existing = this.stats.get(userId);
    if (existing) return structuredClone(existing);
    const created: QuizArenaStatsRecord = {
      userId,
      gamesPlayed: 0,
      wins: 0,
      bestScore: 0,
      bestStreak: 0,
      totalCorrect: 0,
      totalAnswered: 0,
      totalSkipped: 0,
      perfectSpeedCount: 0,
      unlockedBadgeCount: 0,
      tournamentsWon: 0,
      tournamentsFinalist: 0,
      ladderMatchesWon: 0,
      achievements: {},
      dailyProgress: {
        completedDates: {},
        currentStreak: 0,
        bestStreak: 0,
        lastCompletedDateKey: null,
      },
      updatedAtIso: new Date().toISOString(),
    };
    this.stats.set(userId, created);
    return structuredClone(created);
  }

  async updateStats(
    userId: string,
    updater: (prev: QuizArenaStatsRecord) => QuizArenaStatsRecord
  ) {
    const prev = await this.getOrCreateStats(userId);
    const next = { ...updater(prev), updatedAtIso: new Date().toISOString() };
    this.stats.set(userId, next);
    return structuredClone(next);
  }

  async listExposures(userId: string) {
    const m = this.exposures.get(userId);
    return m ? Array.from(m.values()) : [];
  }

  async recordExposures(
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
  ) {
    const now = new Date().toISOString();
    for (const uid of userIds) {
      let m = this.exposures.get(uid);
      if (!m) {
        m = new Map();
        this.exposures.set(uid, m);
      }
      for (const item of items) {
        const prev = m.get(item.questionId);
        m.set(item.questionId, {
          userId: uid,
          questionId: item.questionId,
          canonicalFactId: item.canonicalFactId ?? prev?.canonicalFactId,
          category: item.category,
          subcategory: item.subcategory ?? prev?.subcategory,
          lastMode: item.lastMode,
          lastTournamentId: item.lastTournamentId ?? prev?.lastTournamentId,
          lastMatchId: item.lastMatchId ?? prev?.lastMatchId,
          exposureSource: item.exposureSource,
          outcome: item.outcome,
          fallbackUsed: Boolean(item.fallbackUsed || prev?.fallbackUsed),
          exposureCount: (prev?.exposureCount ?? 0) + 1,
          firstSeenAtIso: prev?.firstSeenAtIso ?? now,
          lastSeenAtIso: now,
        });
      }
    }
  }

  async createSoloSession(session: Omit<SoloSessionRecord, "createdAtIso" | "updatedAtIso">) {
    const now = new Date().toISOString();
    const rec: SoloSessionRecord = {
      ...structuredClone(session),
      createdAtIso: now,
      updatedAtIso: now,
    };
    this.soloSessions.set(rec.id, rec);
    return structuredClone(rec);
  }

  async getSoloSession(sessionId: string) {
    const s = this.soloSessions.get(sessionId);
    return s ? structuredClone(s) : null;
  }

  async updateSoloSession(sessionId: string, patch: Partial<SoloSessionRecord>) {
    const cur = this.soloSessions.get(sessionId);
    if (!cur) return null;
    const next: SoloSessionRecord = {
      ...cur,
      ...patch,
      updatedAtIso: new Date().toISOString(),
    };
    this.soloSessions.set(sessionId, next);
    return structuredClone(next);
  }

  async createTournament(
    t: Omit<TournamentRecord, "version" | "createdAtIso" | "updatedAtIso">
  ) {
    const now = new Date().toISOString();
    const rec: TournamentRecord = {
      ...structuredClone(t),
      version: 1,
      createdAtIso: now,
      updatedAtIso: now,
    };
    this.tournaments.set(rec.id, rec);
    return structuredClone(rec);
  }

  async getTournamentById(id: string) {
    const t = this.tournaments.get(id);
    return t ? structuredClone(t) : null;
  }

  async getTournamentBySlug(slug: string) {
    for (const t of this.tournaments.values()) {
      if (t.publicSlug.toLowerCase() === slug.toLowerCase()) {
        return structuredClone(t);
      }
    }
    return null;
  }

  async listTournaments(limit = 200) {
    return Array.from(this.tournaments.values())
      .sort((a, b) => Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso))
      .slice(0, limit)
      .map((t) => structuredClone(t));
  }

  async updateTournament(id: string, patch: Partial<TournamentRecord>) {
    const cur = this.tournaments.get(id);
    if (!cur) return null;
    const next: TournamentRecord = {
      ...cur,
      ...patch,
      version: cur.version + 1,
      updatedAtIso: new Date().toISOString(),
    };
    this.tournaments.set(id, next);
    return structuredClone(next);
  }

  async listParticipants(tournamentId: string) {
    return (this.participants.get(tournamentId) ?? [])
      .filter((p) => p.status !== "withdrawn")
      .sort((a, b) => a.seed - b.seed)
      .map((p) => ({ ...p }));
  }

  async listParticipantsForUser(userId: string) {
    const out: ParticipantRecord[] = [];
    for (const list of this.participants.values()) {
      for (const p of list) {
        if (p.userId === userId && p.status !== "withdrawn") {
          out.push({ ...p });
        }
      }
    }
    return out;
  }

  async takeTournamentSlot(params: {
    tournamentId: string;
    userId: string;
    snapshot: {
      avatarId: QuizArenaProfileRecord["avatarId"];
      outfitId: QuizArenaProfileRecord["outfitId"];
      nameplateId: QuizArenaProfileRecord["nameplateId"];
    };
    entryId: string | null;
  }) {
    const t = this.tournaments.get(params.tournamentId);
    if (!t) return { ok: false as const, reason: "not_found" };
    if (t.status !== "UPCOMING") return { ok: false as const, reason: "registration_closed" };
    if (t.registrationDeadlineAtIso && Date.parse(t.registrationDeadlineAtIso) <= Date.now()) {
      return { ok: false as const, reason: "deadline_passed" };
    }

    const list = this.participants.get(params.tournamentId) ?? [];
    const active = list.filter((p) => p.status !== "withdrawn");
    if (active.some((p) => p.userId === params.userId)) {
      return { ok: false as const, reason: "already_registered" };
    }
    if (active.length >= t.maxCapacity || active.length >= 60) {
      return { ok: false as const, reason: "full" };
    }

    const identity = await this.getCanonicalUserIdentity(params.userId);
    const displayName = identity?.displayName || "TRC Challenger";
    const seed = active.length + 1;
    const rec: ParticipantRecord = {
      id: randomUUID(),
      tournamentId: params.tournamentId,
      userId: params.userId,
      displayNameSnapshot: displayName,
      avatarIdSnapshot: params.snapshot.avatarId,
      outfitIdSnapshot: params.snapshot.outfitId,
      nameplateIdSnapshot: params.snapshot.nameplateId,
      seed,
      checkedIn: params.userId === t.organizerId,
      eliminatedInRound: null,
      finalPlacement: null,
      cumulativeScore: 0,
      matchesPlayed: 0,
      matchesWon: 0,
      isOrganizer: params.userId === t.organizerId,
      entryId: params.entryId,
      status: "registered",
      joinedAtIso: new Date().toISOString(),
    };
    this.participants.set(params.tournamentId, [...active, rec]);
    t.version += 1;
    return { ok: true as const, seed, displayName };
  }

  async updateParticipant(
    tournamentId: string,
    userId: string,
    patch: Partial<ParticipantRecord>
  ) {
    const list = this.participants.get(tournamentId) ?? [];
    const idx = list.findIndex((p) => p.userId === userId && p.status !== "withdrawn");
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...patch };
    return { ...list[idx] };
  }

  async getRoomCodeAttempt(tournamentId: string, userId: string | null, ipHash: string) {
    return this.roomCodeAttempts.get(`${tournamentId}::${userId ?? ""}::${ipHash}`) ?? null;
  }

  async upsertRoomCodeAttempt(attempt: RoomCodeAttemptRecord) {
    this.roomCodeAttempts.set(
      `${attempt.tournamentId}::${attempt.userId ?? ""}::${attempt.ipHash}`,
      { ...attempt }
    );
  }

  async clearRoomCodeAttempts(tournamentId: string, userId: string | null, ipHash: string) {
    this.roomCodeAttempts.delete(`${tournamentId}::${userId ?? ""}::${ipHash}`);
  }

  async appendRoomCodeAudit(entry: Omit<RoomCodeAuditRecord, "id" | "createdAtIso">) {
    this.roomCodeAudits.push({
      ...entry,
      id: this.auditSeq++,
      createdAtIso: new Date().toISOString(),
    });
  }

  async appendTournamentAudit(entry: Omit<TournamentAuditRecord, "id" | "createdAtIso">) {
    this.tournamentAudits.push({
      ...entry,
      id: this.auditSeq++,
      createdAtIso: new Date().toISOString(),
    });
  }

  async listTournamentAudit(tournamentId: string) {
    return this.tournamentAudits.filter((a) => a.tournamentId === tournamentId);
  }

  async createMatch(match: Omit<MatchRecord, "stateVersion" | "createdAtIso" | "updatedAtIso">) {
    const now = new Date().toISOString();
    const rec: MatchRecord = {
      ...structuredClone(match),
      stateVersion: 1,
      createdAtIso: now,
      updatedAtIso: now,
    };
    this.matches.set(rec.id, rec);
    return structuredClone(rec);
  }

  async upsertMatchPlayers(players: MatchPlayerRecord[]) {
    if (players.length === 0) return;
    const matchId = players[0].matchId;
    const cur = new Map((this.matchPlayers.get(matchId) ?? []).map((p) => [p.userId, p]));
    for (const p of players) cur.set(p.userId, { ...p });
    this.matchPlayers.set(matchId, Array.from(cur.values()).sort((a, b) => a.seat - b.seat));
  }

  async getMatchById(matchId: string) {
    const m = this.matches.get(matchId);
    return m ? structuredClone(m) : null;
  }

  async listMatchesForTournament(tournamentId: string) {
    return Array.from(this.matches.values())
      .filter((m) => m.tournamentId === tournamentId)
      .sort((a, b) => a.roundNumber - b.roundNumber || a.matchNumber - b.matchNumber)
      .map((m) => structuredClone(m));
  }

  async listMatchPlayers(matchId: string) {
    return (this.matchPlayers.get(matchId) ?? []).map((p) => ({ ...p }));
  }

  async commitMatchState(params: {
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
  }) {
    const cur = this.matches.get(params.matchId);
    if (!cur) return { ok: false as const, reason: "not_found" };
    if (cur.stateVersion !== params.expectedVersion) {
      return { ok: false as const, reason: "version_conflict", version: cur.stateVersion };
    }
    if ((cur.status === "COMPLETED" || cur.status === "CANCELLED") && params.status !== cur.status) {
      return { ok: false as const, reason: "terminal" };
    }

    const evList = this.matchEvents.get(params.matchId) ?? [];
    for (const ev of params.events) {
      if (
        ev.clientActionId &&
        evList.some(
          (x) => x.actorUserId === ev.actorUserId && x.clientActionId === ev.clientActionId
        )
      ) {
        return { ok: false as const, reason: "duplicate_action" };
      }
      if (evList.some((x) => x.seq === ev.seq)) {
        return { ok: false as const, reason: "duplicate_action" };
      }
    }

    const now = new Date().toISOString();
    for (const ev of params.events) {
      evList.push({
        id: this.auditSeq++,
        matchId: params.matchId,
        seq: ev.seq,
        eventType: ev.eventType,
        actorUserId: ev.actorUserId,
        clientActionId: ev.clientActionId,
        payload: ev.payload,
        createdAtIso: now,
      });
    }
    this.matchEvents.set(params.matchId, evList);

    const nextVersion = cur.stateVersion + 1;
    this.matches.set(params.matchId, {
      ...cur,
      authoritativeState: structuredClone(params.newState),
      stateVersion: nextVersion,
      status: params.status,
      suddenDeathPlayed: params.patch?.suddenDeathPlayed ?? cur.suddenDeathPlayed,
      suddenDeathNote:
        params.patch?.suddenDeathNote !== undefined ? params.patch.suddenDeathNote : cur.suddenDeathNote,
      startedAtIso: params.status === "LIVE" && !cur.startedAtIso ? now : cur.startedAtIso,
      completedAtIso:
        (params.status === "COMPLETED" || params.status === "CANCELLED") && !cur.completedAtIso
          ? now
          : cur.completedAtIso,
      updatedAtIso: now,
    });

    if (params.playerUpdates && params.playerUpdates.length > 0) {
      await this.upsertMatchPlayers(params.playerUpdates);
    }

    return { ok: true as const, version: nextVersion };
  }

  async recordSpectatorSession(
    session: Omit<SpectatorSessionRecord, "createdAtIso" | "lastSeenAtIso">
  ) {
    const now = new Date().toISOString();
    const list = this.spectators.get(session.tournamentId) ?? [];
    const idx = list.findIndex((s) => s.sessionTokenHash === session.sessionTokenHash);
    if (idx >= 0) {
      list[idx].lastSeenAtIso = now;
    } else {
      list.push({ ...session, createdAtIso: now, lastSeenAtIso: now });
      this.spectators.set(session.tournamentId, list);
    }
  }

  async countSpectators(tournamentId: string) {
    return (this.spectators.get(tournamentId) ?? []).length;
  }

  async createEntry(entry: Omit<QuizArenaEntryRecord, "createdAtIso" | "updatedAtIso">) {
    const now = new Date().toISOString();
    const rec: QuizArenaEntryRecord = { ...entry, createdAtIso: now, updatedAtIso: now };
    this.entries.set(rec.id, rec);
    return { ...rec };
  }

  async listEntries(tournamentId: string) {
    return Array.from(this.entries.values()).filter((e) => e.tournamentId === tournamentId);
  }

  async updateEntry(entryId: string, patch: Partial<QuizArenaEntryRecord>): Promise<void> {
    const existing = this.entries.get(entryId);
    if (!existing) return;
    this.entries.set(entryId, { ...existing, ...patch, updatedAtIso: new Date().toISOString() });
  }

  async insertLedgerRef(
    ref: Omit<QuizArenaLedgerRefRecord, "id" | "createdAtIso" | "updatedAtIso">
  ) {
    const existing = this.ledgerRefs.get(ref.idempotencyKey);
    if (existing) return { ok: false as const, existing: { ...existing } };
    const now = new Date().toISOString();
    const row: QuizArenaLedgerRefRecord = {
      ...ref,
      id: randomUUID(),
      createdAtIso: now,
      updatedAtIso: now,
    };
    this.ledgerRefs.set(ref.idempotencyKey, row);
    return { ok: true as const, row: { ...row } };
  }

  async updateLedgerRef(idempotencyKey: string, patch: Partial<QuizArenaLedgerRefRecord>) {
    const existing = this.ledgerRefs.get(idempotencyKey);
    if (!existing) return;
    this.ledgerRefs.set(idempotencyKey, {
      ...existing,
      ...patch,
      updatedAtIso: new Date().toISOString(),
    });
  }

  async listLedgerRefs(tournamentId?: string) {
    const all = Array.from(this.ledgerRefs.values());
    return tournamentId ? all.filter((r) => r.tournamentId === tournamentId) : all;
  }

  async createDispute(dispute: Omit<DisputeRecord, "id" | "createdAtIso">) {
    const rec: DisputeRecord = {
      ...dispute,
      id: randomUUID(),
      createdAtIso: new Date().toISOString(),
    };
    this.disputes.set(rec.id, rec);
    return { ...rec };
  }

  async listDisputes(tournamentId?: string) {
    const all = Array.from(this.disputes.values());
    return tournamentId ? all.filter((d) => d.tournamentId === tournamentId) : all;
  }

  async updateDispute(disputeId: string, patch: Partial<DisputeRecord>) {
    const cur = this.disputes.get(disputeId);
    if (!cur) return null;
    const next = { ...cur, ...patch };
    this.disputes.set(disputeId, next);
    return { ...next };
  }
}
