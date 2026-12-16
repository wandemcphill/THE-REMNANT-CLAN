/**
 * In-memory Penalty Clash store for unit tests and the local rehearsal runtime.
 * It mirrors the semantics of the SQL migration (paid-operation replay/mismatch rules, idempotent finalisation,
 * one trophy per tournament, practice never feeding `overall`) so the service layer can be tested without a database.
 * It has a toy wallet only for rehearsal; it is NEVER selected when TRC_ARENA_DB_ENABLED=1.
 */

import { randomUUID } from "node:crypto";
import { aggregateLeaderboard } from "./records";
import { DEFAULT_PC_SETTINGS, quoteFor } from "./settings";
import type { PcPaidArgs, PcQueueResult, PcRoomPatch, PcStore } from "./store";
import {
  PcError,
  type PcCareerIdentity,
  type PcCareerSession,
  type PcFinalizePayload,
  type PcFixture,
  type PcInvite,
  type PcInviteStatus,
  type PcLeaderboardMetric,
  type PcLineup,
  type PcMatchSummary,
  type PcPaidOperation,
  type PcPaidResult,
  type PcProfileRef,
  type PcRoom,
  type PcRoomStatus,
  type PcSettings,
  type PcStatsChannel,
  type PcStatsRow,
  type PcStoredCharacter,
  type PcTournament,
  type PcTournamentEntry,
  type PcTournamentStatus,
  type PcTrophy,
} from "./types";

interface PaidOp {
  id: string;
  userId: string;
  operation: PcPaidOperation;
  key: string;
  hash: string;
  amount: number;
  pricingVersion: number;
  resourceId: string;
  txn: string | null;
  createdAt: number;
  result: PcPaidResult;
  refunded?: boolean;
}

const emptyStats = (userId: string, channel: PcStatsChannel): PcStatsRow => ({
  userId, channel, shootoutsPlayed: 0, wins: 0, losses: 0, penaltiesTaken: 0, goalsScored: 0, savesSuffered: 0,
  penaltiesFaced: 0, savesMade: 0, goalsConceded: 0, currentWinStreak: 0, bestWinStreak: 0,
  tournamentAppearances: 0, tournamentWins: 0, runnerUpFinishes: 0,
});

const code = () => {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => a[Math.floor(Math.random() * a.length)]).join("");
};

export class MemoryPcStore implements PcStore {
  settings: PcSettings = { ...DEFAULT_PC_SETTINGS };
  profiles = new Map<string, PcProfileRef>();
  blocks = new Set<string>();
  follows = new Set<string>(); // `${follower}>${target}`
  wallet = new Map<string, number>();
  platformFee = 0;
  lineups = new Map<string, PcLineup[]>();
  characters = new Map<string, Map<string, PcStoredCharacter>>();
  careerIdentities = new Map<string, PcCareerIdentity>();
  ops: PaidOp[] = [];
  rooms = new Map<string, PcRoom>();
  invites = new Map<string, PcInvite>();
  matches = new Map<string, PcMatchSummary>();
  matchPayloads = new Map<string, PcFinalizePayload>();
  careerSessions = new Map<string, PcCareerSession>();
  tournaments = new Map<string, PcTournament>();
  entries = new Map<string, PcTournamentEntry[]>();
  fixtures = new Map<string, PcFixture[]>();
  trophies: PcTrophy[] = [];
  stats = new Map<string, PcStatsRow>();
  settingsAudit: { adminUserId: string; before: PcSettings; after: PcSettings }[] = [];

  /* test helpers */
  addProfile(id: string, username: string, displayName = username) {
    this.profiles.set(id, { id, username, displayName });
  }
  fund(userId: string, amount: number) {
    this.wallet.set(userId, (this.wallet.get(userId) ?? 0) + amount);
  }
  balance(userId: string) {
    return this.wallet.get(userId) ?? 0;
  }

  async getSpendableBalance(userId: string) {
    return this.balance(userId);
  }

  async getSettings() {
    return { ...this.settings };
  }
  async updateSettings(patch: Partial<PcSettings>, adminUserId: string) {
    const before = { ...this.settings };
    const next = { ...this.settings, ...patch };
    const priceChanged =
      before.pricesEnabled !== next.pricesEnabled || before.roomFeeTrc !== next.roomFeeTrc ||
      before.tournamentFeeTrc !== next.tournamentFeeTrc || before.careerFeeTrc !== next.careerFeeTrc ||
      before.careerModel !== next.careerModel;
    if (priceChanged) next.pricingVersion = before.pricingVersion + 1;
    this.settings = next;
    this.settingsAudit.push({ adminUserId, before, after: { ...next } });
    return { ...next };
  }

  async getProfiles(ids: string[]) {
    return ids.map((i) => this.profiles.get(i)).filter((p): p is PcProfileRef => Boolean(p));
  }
  async findProfilesByUsername(usernames: string[]) {
    const want = new Set(usernames.map((u) => u.replace(/^@+/, "").toLowerCase()));
    return [...this.profiles.values()].filter((p) => want.has(p.username.toLowerCase()));
  }
  async isBlockedEitherWay(a: string, b: string) {
    return this.blocks.has(`${a}>${b}`) || this.blocks.has(`${b}>${a}`);
  }
  async listMutualFollows(userId: string, limit: number) {
    return [...this.profiles.values()]
      .filter((p) => this.follows.has(`${userId}>${p.id}`) && this.follows.has(`${p.id}>${userId}`))
      .slice(0, limit);
  }

  async getActiveLineup(userId: string) {
    const list = this.lineups.get(userId) ?? [];
    return list[list.length - 1] ?? null;
  }
  async saveLineup(userId: string, input: Parameters<PcStore["saveLineup"]>[1]) {
    const list = this.lineups.get(userId) ?? [];
    const lineup: PcLineup = {
      userId, version: list.length + 1, teamName: input.roster.teamName, roster: input.roster,
      environment: input.environment, ballSkin: input.ballSkin, customBall: input.customBall, createdAt: new Date().toISOString(),
    };
    this.lineups.set(userId, [...list, lineup]);
    return lineup;
  }
  async listCharacters(userId: string) {
    return [...(this.characters.get(userId)?.values() ?? [])];
  }
  async saveCharacter(userId: string, characterId: string, kind: "shooter" | "goalkeeper", appearance: PcStoredCharacter["appearance"]) {
    const m = this.characters.get(userId) ?? new Map();
    m.set(characterId, { characterId, kind, appearance, updatedAt: new Date().toISOString() });
    this.characters.set(userId, m);
  }
  async deleteCharacter(userId: string, characterId: string) {
    this.characters.get(userId)?.delete(characterId);
  }
  async getCareerIdentity(userId: string) {
    return this.careerIdentities.get(userId) ?? null;
  }
  async saveCareerIdentity(identity: PcCareerIdentity) {
    this.careerIdentities.set(identity.userId, identity);
  }

  /* ───── paid operations (mirrors trc_pc_*_paid) ───── */
  async hasActiveSeasonPass(userId: string, days: number) {
    const since = Date.now() - days * 86_400_000;
    return this.ops.some((o) => o.userId === userId && o.operation === "career" && o.amount > 0 && o.createdAt > since);
  }

  private async paid(
    operation: PcPaidOperation,
    args: PcPaidArgs,
    payload: unknown,
    create: (amount: number, opId: string) => { resourceId: string; extra?: Partial<PcPaidResult> },
  ): Promise<PcPaidResult> {
    const key = args.idempotencyKey?.trim() ?? "";
    if (!args.userId || key.length < 8) throw new PcError("invalid_request", "user, and an idempotency key of at least 8 characters, are required", 400);
    if (args.confirm !== true) throw new PcError("invalid_request", "Explicit confirmation is required before any TRC Coin is spent", 400);
    const s = this.settings;
    if (!s.enabled) throw new PcError("disabled", "Penalty Clash is disabled", 503);
    const seasonPass = operation === "career" && (await this.hasActiveSeasonPass(args.userId, s.seasonPassDays));
    const quote = quoteFor(s, operation, { seasonPassActive: seasonPass });
    if (args.expectedAmount !== quote.amount) {
      throw new PcError("price_changed", `Price changed (quoted ${args.expectedAmount}, current ${quote.amount}). Review the new price and confirm again.`, 409);
    }
    const hash = JSON.stringify({ operation, u: args.userId, amount: quote.amount, pv: s.pricingVersion, payload });
    const existing = this.ops.find((o) => o.userId === args.userId && o.operation === operation && o.key === key);
    if (existing) {
      if (existing.hash !== hash) throw new PcError("invalid_request", "Idempotency key was already used with a different request", 400);
      return { ...existing.result, replayed: true };
    }
    if (quote.amount > 0) {
      if (this.balance(args.userId) < quote.amount) throw new PcError("insufficient_balance", "Insufficient Ordinary TRC Coin for this Penalty Clash fee", 402);
      this.wallet.set(args.userId, this.balance(args.userId) - quote.amount);
      this.platformFee += quote.amount;
    }
    const opId = randomUUID();
    const { resourceId, extra } = create(quote.amount, opId);
    const result: PcPaidResult = {
      replayed: false, resourceId, amount: quote.amount, operationId: opId,
      ledgerTransactionId: quote.amount > 0 ? randomUUID() : null, ...extra,
    };
    this.ops.push({
      id: opId, userId: args.userId, operation, key, hash, amount: quote.amount, pricingVersion: s.pricingVersion,
      resourceId, txn: result.ledgerTransactionId, createdAt: Date.now(), result,
    });
    return result;
  }

  createRoomPaid(args: Parameters<PcStore["createRoomPaid"]>[0]) {
    return this.paid("room", args, args.room, () => {
      const id = randomUUID();
      const roomCode = code();
      this.rooms.set(id, {
        id, code: roomCode, hostUserId: args.userId, guestUserId: null, name: args.room.name, status: "waiting",
        config: args.room.config, hostReady: false, guestReady: false, arenaMatchId: null,
        expiresAt: new Date(Date.now() + this.settings.roomTtlMinutes * 60_000).toISOString(), createdAt: new Date().toISOString(),
      });
      return { resourceId: id, extra: { code: roomCode } };
    });
  }

  createTournamentPaid(args: Parameters<PcStore["createTournamentPaid"]>[0]) {
    const t = args.tournament;
    if (!this.settings.tournamentSizes.includes(t.maxEntries)) throw new PcError("invalid_request", `Tournament size ${t.maxEntries} is not allowed`, 400);
    if (!this.settings.tournamentFormats.includes(t.format)) throw new PcError("invalid_request", `Tournament format ${t.format} is not allowed`, 400);
    return this.paid("tournament", args, t, () => {
      const id = randomUUID();
      const joinCode = code();
      this.tournaments.set(id, {
        id, organiserUserId: args.userId, name: t.name, description: t.description, visibility: t.visibility, joinCode,
        format: t.format, maxEntries: t.maxEntries, penaltiesPerTeam: t.penaltiesPerTeam, environment: t.environment,
        ballSkin: t.ballSkin, status: "registration", edition: t.edition, championUserId: null, runnerUpUserId: null,
        finalScore: null, createdAt: new Date().toISOString(), completedAt: null,
      });
      this.entries.set(id, t.organiserPlays ? [{ tournamentId: id, userId: args.userId, seed: null, teamName: t.organiserTeamName }] : []);
      return { resourceId: id, extra: { code: joinCode } };
    });
  }

  startCareerPaid(args: Parameters<PcStore["startCareerPaid"]>[0]) {
    const c = args.career;
    return this.paid("career", args, { format: c.format, config: c.config, target: c.targetAttempts }, () => {
      const id = randomUUID();
      this.careerSessions.set(id, {
        id, userId: args.userId, format: c.format, status: "active", targetAttempts: c.targetAttempts, goals: 0, saves: 0,
        arenaMatchId: c.matchId, startedAt: new Date().toISOString(), completedAt: null, config: c.config,
      });
      return { resourceId: id };
    });
  }

  /* ───── rooms + invites ───── */
  async getRoom(id: string) { return this.rooms.get(id) ?? null; }
  async getRoomByCode(c: string) { return [...this.rooms.values()].find((r) => r.code === c.toUpperCase()) ?? null; }
  async listRoomsForUser(userId: string, limit: number) {
    return [...this.rooms.values()].filter((r) => r.hostUserId === userId || r.guestUserId === userId).slice(0, limit);
  }
  async updateRoom(id: string, patch: PcRoomPatch, expectStatus?: PcRoomStatus[]) {
    const r = this.rooms.get(id);
    if (!r || (expectStatus && !expectStatus.includes(r.status))) return null;
    const next = { ...r, ...patch } as PcRoom;
    this.rooms.set(id, next);
    return next;
  }
  async createInvite(roomId: string, fromUserId: string, toUserId: string) {
    const existing = [...this.invites.values()].find((i) => i.roomId === roomId && i.toUserId === toUserId);
    if (existing) {
      const re = { ...existing, status: "pending" as const, fromUserId };
      this.invites.set(existing.id, re);
      return re;
    }
    const inv: PcInvite = { id: randomUUID(), roomId, fromUserId, toUserId, status: "pending", createdAt: new Date().toISOString() };
    this.invites.set(inv.id, inv);
    return inv;
  }
  async getInvite(id: string) { return this.invites.get(id) ?? null; }
  async listInvitesForUser(userId: string) { return [...this.invites.values()].filter((i) => i.toUserId === userId && i.status === "pending"); }
  async listInvitesForRoom(roomId: string) { return [...this.invites.values()].filter((i) => i.roomId === roomId); }
  async updateInvite(id: string, status: PcInviteStatus) {
    const i = this.invites.get(id);
    if (!i || i.status !== "pending") return null;
    const next = { ...i, status };
    this.invites.set(id, next);
    return next;
  }
  async expireDueRooms(nowIso: string) {
    let n = 0;
    for (const r of this.rooms.values()) {
      if ((r.status === "waiting" || r.status === "ready") && r.expiresAt < nowIso) {
        r.status = "expired";
        n += 1;
      }
    }
    return n;
  }

  /* ───── finalisation (mirrors trc_pc_finalize_match) ───── */
  async finalizeMatch(payload: PcFinalizePayload) {
    const m = payload.match as Record<string, any>;
    const id = String(m.id);
    if (this.matches.has(id)) return { finalized: false, already: true };
    const mode = String(m.mode) as PcMatchSummary["mode"];
    const winner = (m.winner_user_id as string | null) || null;
    this.matches.set(id, {
      id, mode, homeTeam: m.home_team, awayTeam: m.away_team, homeScore: m.home_score, awayScore: m.away_score,
      winnerUserId: winner, homeUserId: m.home_user_id ?? null, awayUserId: m.away_user_id ?? null,
      completedReason: m.completed_reason, attemptCount: m.attempt_count, completedAt: new Date().toISOString(),
      tournamentId: m.tournament_id ?? null,
    });
    this.matchPayloads.set(id, payload);
    const atts = payload.attempts as Record<string, any>[];
    for (const seat of ["home", "away"] as const) {
      const uid = m[`${seat}_user_id`] as string | undefined;
      if (!uid) continue;
      const counted = m.completed_reason === "decided" || m.completed_reason === "forfeit"; // a loss to the computer has no winning user
      const won = winner === uid;
      const mine = atts.filter((a) => a.seat === seat);
      const theirs = atts.filter((a) => a.seat !== seat);
      for (const channel of (mode === "practice" ? ["practice"] : [mode, "overall"]) as PcStatsChannel[]) {
        const key = `${uid}|${channel}`;
        const s = this.stats.get(key) ?? emptyStats(uid, channel);
        const c = counted && mode !== "practice";
        s.shootoutsPlayed += c ? 1 : 0;
        s.wins += c && won ? 1 : 0;
        s.losses += c && !won ? 1 : 0;
        s.penaltiesTaken += mine.length;
        s.goalsScored += mine.filter((a) => a.outcome === "GOAL").length;
        s.savesSuffered += mine.filter((a) => a.outcome === "SAVE").length;
        s.penaltiesFaced += theirs.length;
        s.savesMade += theirs.filter((a) => a.outcome === "SAVE").length;
        s.goalsConceded += theirs.filter((a) => a.outcome === "GOAL").length;
        if (c) {
          s.currentWinStreak = won ? s.currentWinStreak + 1 : 0;
          s.bestWinStreak = Math.max(s.bestWinStreak, s.currentWinStreak);
        }
        this.stats.set(key, s);
      }
    }
    const tid = m.tournament_id as string | undefined;
    const fk = m.fixture_key as string | undefined;
    if (tid && fk) {
      const fx = this.fixtures.get(tid)?.find((f) => f.fixtureKey === fk);
      if (fx && fx.status !== "completed") {
        const homeIsSlot1 = fx.slot1UserId === m.home_user_id;
        fx.status = "completed";
        fx.winnerUserId = winner;
        fx.slot1Score = homeIsSlot1 ? m.home_score : m.away_score;
        fx.slot2Score = homeIsSlot1 ? m.away_score : m.home_score;
        fx.arenaMatchId = id;
      }
    }
    const sid = m.career_session_id as string | undefined;
    if (sid) {
      const s = this.careerSessions.get(sid);
      if (s && s.status === "active") {
        s.status = m.completed_reason === "drill_finished" ? "completed" : "abandoned";
        s.completedAt = new Date().toISOString();
        s.goals = atts.filter((a) => a.shooter_user_id && a.outcome === "GOAL").length;
        s.saves = atts.filter((a) => !a.shooter_user_id && a.outcome === "SAVE").length;
      }
    }
    return { finalized: true, already: false };
  }

  async listMatchesForUser(userId: string, limit: number) {
    return [...this.matches.values()].filter((m) => m.homeUserId === userId || m.awayUserId === userId).slice(-limit).reverse();
  }
  async listCareerSessions(userId: string, limit: number) {
    return [...this.careerSessions.values()].filter((s) => s.userId === userId).slice(-limit).reverse();
  }
  async getCareerSession(id: string) { return this.careerSessions.get(id) ?? null; }

  /* ───── tournaments ───── */
  async getTournament(id: string) { return this.tournaments.get(id) ?? null; }
  async getTournamentByCode(c: string) { return [...this.tournaments.values()].find((t) => t.joinCode === c.toUpperCase()) ?? null; }
  async listTournaments(opts: { userId?: string; status?: PcTournamentStatus[]; limit: number }) {
    return [...this.tournaments.values()]
      .filter((t) => (opts.status ? opts.status.includes(t.status) : true))
      .filter((t) => t.visibility === "public" || (opts.userId && (t.organiserUserId === opts.userId || (this.entries.get(t.id) ?? []).some((e) => e.userId === opts.userId))))
      .slice(0, opts.limit);
  }
  async listEntries(id: string) { return [...(this.entries.get(id) ?? [])]; }
  async addEntry(id: string, userId: string, teamName: string) {
    const list = this.entries.get(id) ?? [];
    if (list.some((e) => e.userId === userId)) return false;
    this.entries.set(id, [...list, { tournamentId: id, userId, seed: null, teamName }]);
    return true;
  }
  async removeEntry(id: string, userId: string) {
    this.entries.set(id, (this.entries.get(id) ?? []).filter((e) => e.userId !== userId));
  }
  async setTournamentStatus(id: string, status: PcTournamentStatus, expect: PcTournamentStatus[]) {
    const t = this.tournaments.get(id);
    if (!t || !expect.includes(t.status)) return false;
    t.status = status;
    return true;
  }
  async cancelTournament(tournamentId: string, organiserUserId: string) {
    const t = this.tournaments.get(tournamentId);
    if (!t) throw new PcError("not_found", "tournament not found", 404);
    if (t.organiserUserId !== organiserUserId) throw new PcError("forbidden", "only the organiser can cancel", 403);
    const op = this.ops.find((o) => o.operation === "tournament" && o.resourceId === tournamentId);
    if (t.status === "cancelled") return { cancelled: true, already: true, refunded: Boolean(op?.refunded), amount: op?.amount ?? 0 };
    if (t.status !== "registration") throw new PcError("closed", "only tournaments still in registration can be cancelled", 409);
    t.status = "cancelled";
    let refunded = false;
    if (op && op.amount > 0 && !op.refunded) {
      op.refunded = true;
      this.wallet.set(op.userId, this.balance(op.userId) + op.amount);
      this.platformFee -= op.amount;
      refunded = true;
    }
    return { cancelled: true, already: false, refunded, amount: op?.amount ?? 0 };
  }

  /* ───── quick-match queue ───── */
  queueTickets = new Map<string, number>();
  queueAssignments = new Map<string, { matchId: string; homeUserId: string; awayUserId: string }>();

  async queueJoin(userId: string): Promise<PcQueueResult> {
    this.queueAssignments.delete(userId);
    if (this.queueTickets.has(userId)) return { status: "waiting" };
    const waiting = [...this.queueTickets.entries()].sort((a, b) => a[1] - b[1]);
    for (const [opp] of waiting) {
      if (opp === userId || (await this.isBlockedEitherWay(userId, opp))) continue;
      this.queueTickets.delete(opp);
      const a = { matchId: randomUUID(), homeUserId: opp, awayUserId: userId };
      this.queueAssignments.set(opp, a);
      return { status: "matched", ...a };
    }
    this.queueTickets.set(userId, Date.now());
    return { status: "waiting" };
  }
  async queueStatus(userId: string): Promise<PcQueueResult> {
    const a = this.queueAssignments.get(userId);
    if (a) {
      this.queueAssignments.delete(userId);
      return { status: "matched", ...a };
    }
    return this.queueTickets.has(userId) ? { status: "waiting" } : { status: "idle" };
  }
  async queueLeave(userId: string) {
    return this.queueTickets.delete(userId);
  }

  async seedEntries(id: string, order: string[]) {
    const list = this.entries.get(id) ?? [];
    for (const e of list) e.seed = order.indexOf(e.userId) + 1 || null;
  }
  async upsertFixtures(id: string, fixtures: PcFixture[]) {
    const list = this.fixtures.get(id) ?? [];
    for (const f of fixtures) if (!list.some((x) => x.fixtureKey === f.fixtureKey)) list.push({ ...f });
    this.fixtures.set(id, list);
  }
  async listFixtures(id: string) {
    return (this.fixtures.get(id) ?? []).map((f) => ({ ...f, checkins: [...(this.checkins.get(`${id}|${f.fixtureKey}`) ?? [])] })).sort((a, b) => a.roundNumber - b.roundNumber || a.position - b.position);
  }
  async updateFixture(id: string, key: string, patch: Partial<PcFixture>, expect?: PcFixture["status"][]) {
    const f = this.fixtures.get(id)?.find((x) => x.fixtureKey === key);
    if (!f || (expect && !expect.includes(f.status))) return null;
    Object.assign(f, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
    return { ...f };
  }
  checkins = new Map<string, string[]>();
  async checkinFixture(tournamentId: string, fixtureKey: string, userId: string) {
    const f = this.fixtures.get(tournamentId)?.find((x) => x.fixtureKey === fixtureKey);
    if (!f) throw new PcError("not_found", "fixture not found", 404);
    if (userId !== f.slot1UserId && userId !== f.slot2UserId) throw new PcError("forbidden", "not a participant of this fixture", 403);
    const k = `${tournamentId}|${fixtureKey}`;
    const have = this.checkins.get(k) ?? [];
    if (f.status === "live") return { status: "live" as const, launch: false, arenaMatchId: f.arenaMatchId, checkins: have };
    if (f.status !== "ready") throw new PcError("not_ready", `fixture is not ready (status ${f.status})`, 409);
    if (!have.includes(userId)) have.push(userId);
    this.checkins.set(k, have);
    if (f.slot1UserId && f.slot2UserId && have.includes(f.slot1UserId) && have.includes(f.slot2UserId)) {
      f.status = "live";
      f.arenaMatchId = randomUUID();
      return { status: "live" as const, launch: true, arenaMatchId: f.arenaMatchId, checkins: have };
    }
    return { status: "ready" as const, launch: false, arenaMatchId: null, checkins: have };
  }

  async completeTournament(input: { tournamentId: string; championUserId: string; runnerUpUserId: string | null; finalScore: string }) {
    const t = this.tournaments.get(input.tournamentId);
    if (!t) throw new PcError("not_found", "tournament not found", 404);
    if (t.status === "completed") return { completed: false, already: true };
    if (t.status !== "in_progress") throw new PcError("invalid_request", "tournament is not in progress", 400);
    const entries = this.entries.get(t.id) ?? [];
    if (!entries.some((e) => e.userId === input.championUserId)) throw new PcError("invalid_request", "champion is not an entrant", 400);
    t.status = "completed";
    t.championUserId = input.championUserId;
    t.runnerUpUserId = input.runnerUpUserId;
    t.finalScore = input.finalScore;
    t.completedAt = new Date().toISOString();
    const runner = entries.find((e) => e.userId === input.runnerUpUserId);
    if (!this.trophies.some((x) => x.tournamentId === t.id)) {
      const variants = ["gold_chalice", "obsidian_crown", "emerald_shield"] as const;
      this.trophies.push({
        id: randomUUID(), userId: input.championUserId, tournamentId: t.id, tournamentName: t.name, edition: t.edition,
        participantsCount: entries.length, runnerUpName: runner?.teamName ?? "Finalist", finalScore: input.finalScore,
        styleVariant: variants[this.trophies.filter((x) => x.userId === input.championUserId).length % 3], wonAt: new Date().toISOString(),
      });
      const bump = (uid: string, f: (s: PcStatsRow) => void) => {
        const k = `${uid}|tournament`;
        const s = this.stats.get(k) ?? emptyStats(uid, "tournament");
        f(s);
        this.stats.set(k, s);
      };
      for (const e of entries) bump(e.userId, (s) => { s.tournamentAppearances += 1; });
      bump(input.championUserId, (s) => { s.tournamentWins += 1; });
      if (input.runnerUpUserId) bump(input.runnerUpUserId, (s) => { s.runnerUpFinishes += 1; });
    }
    return { completed: true, already: false };
  }

  async listTrophies(userId: string) { return this.trophies.filter((t) => t.userId === userId); }
  async listStats(userId: string) { return [...this.stats.values()].filter((s) => s.userId === userId); }
  async leaderboard(metric: PcLeaderboardMetric, limit: number) {
    return aggregateLeaderboard([...this.stats.values()], metric, this.profiles, limit);
  }
}
