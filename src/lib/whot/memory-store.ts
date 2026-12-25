/**
 * In-memory WhotStore (+ simulated wallet). Used by unit/service tests and as the "rehearsal" store when the
 * persistent database is not enabled. It mirrors the constraints and RPC semantics of the SQL migration
 * (20261360) so service logic can be exercised without a database; the SQL itself is proven by
 * scripts/db/whot-migration.test.mjs.
 */
import { randomUUID } from "node:crypto";
import {
  ESCROW_ACCOUNT,
  FEE_ACCOUNT,
  StoreConflictError,
  type CoinPostInput,
  type CoinPostResult,
  type CoinPoster,
  type CommitInput,
  type CommitResult,
  type LeaderboardRow,
  type QueueClaim,
  type ResultRow,
  type SeatTakeResult,
  type SelectOptions,
  type TableName,
  type TableRows,
  type Where,
  type WhotStore,
} from "./types";

type AnyRow = Record<string, unknown>;

interface UniqueSpec {
  cols: string[];
  when?: (r: AnyRow) => boolean;
}
interface TableSpec {
  pk: string[];
  uniques?: UniqueSpec[];
  autoTs?: string[];
  autoId?: boolean;
}

const ACTIVE_ENTRY = new Set(["pending", "held", "free", "in_match"]);

const SPEC: Record<TableName, TableSpec> = {
  settings: { pk: ["id"] },
  suspensions: { pk: ["userId"], autoTs: ["suspendedAt"] },
  paidEligibility: { pk: ["userId"], autoTs: ["updatedAt"] },
  rooms: { pk: ["id"], autoId: true, autoTs: ["createdAt", "updatedAt"], uniques: [{ cols: ["code"] }] },
  roomSeats: {
    pk: ["roomId", "userId"],
    autoTs: ["joinedAt"],
    uniques: [{ cols: ["roomId", "seat"], when: (r) => r.leftAt == null }],
  },
  waitlist: {
    pk: ["id"],
    autoId: true,
    autoTs: ["createdAt"],
    uniques: [{ cols: ["roomId", "userId"], when: (r) => r.status === "queued" }],
  },
  tournaments: { pk: ["id"], autoId: true, autoTs: ["createdAt"], uniques: [{ cols: ["code"] }] },
  tournamentEntries: {
    pk: ["tournamentId", "userId"],
    autoTs: ["registeredAt"],
    uniques: [{ cols: ["tournamentId", "slot"] }],
  },
  tournamentTables: {
    pk: ["id"],
    autoId: true,
    autoTs: ["createdAt"],
    uniques: [{ cols: ["tournamentId", "roundNumber", "tableNumber"] }],
  },
  matches: { pk: ["id"], autoId: true, autoTs: ["createdAt", "updatedAt"] },
  matchPlayers: { pk: ["matchId", "seat"], uniques: [{ cols: ["matchId", "userId"] }] },
  matchEvents: {
    pk: ["id"],
    autoTs: ["createdAt"],
    uniques: [{ cols: ["matchId", "seq"] }, { cols: ["matchId", "clientActionId"], when: (r) => r.clientActionId != null }],
  },
  spectators: { pk: ["matchId", "userId"], autoTs: ["joinedAt", "lastSeenAt"] },
  entries: {
    pk: ["id"],
    autoId: true,
    autoTs: ["createdAt", "updatedAt"],
    uniques: [
      { cols: ["holdKey"], when: (r) => r.holdKey != null },
      { cols: ["sourceType", "sourceId", "userId"], when: (r) => ACTIVE_ENTRY.has(String(r.status)) },
    ],
  },
  ledgerRefs: { pk: ["id"], autoId: true, autoTs: ["createdAt", "updatedAt"], uniques: [{ cols: ["idempotencyKey"] }] },
  queueTickets: {
    pk: ["id"],
    autoId: true,
    autoTs: ["enqueuedAt", "lastSeenAt"],
    uniques: [{ cols: ["userId"], when: (r) => r.status === "queued" }],
  },
  matchHistory: { pk: ["id"], autoId: true, autoTs: ["finishedAt"], uniques: [{ cols: ["userId", "matchId"] }] },
  playerStats: { pk: ["userId"], autoTs: ["updatedAt"] },
  preferences: { pk: ["userId"], autoTs: ["updatedAt"] },
  savedRulesets: { pk: ["id"], autoId: true, autoTs: ["createdAt"], uniques: [{ cols: ["userId", "name"] }] },
  socialEvents: {
    pk: ["id"],
    autoId: true,
    autoTs: ["createdAt"],
    uniques: [{ cols: ["matchId", "userId", "clientEventId"], when: (r) => r.clientEventId != null }],
  },
  disputes: { pk: ["id"], autoId: true, autoTs: ["createdAt"], uniques: [{ cols: ["matchId", "raisedBy"] }] },
};

const clone = <T>(v: T): T => structuredClone(v);

function matchesCond(value: unknown, cond: unknown): boolean {
  if (cond !== null && typeof cond === "object" && !Array.isArray(cond)) {
    const c = cond as Record<string, unknown>;
    if ("in" in c && !(c.in as unknown[]).includes(value)) return false;
    if ("ne" in c && value === c.ne) return false;
    if ("lt" in c && !(value != null && (value as number) < (c.lt as number))) return false;
    if ("lte" in c && !(value != null && (value as number) <= (c.lte as number))) return false;
    if ("gt" in c && !(value != null && (value as number) > (c.gt as number))) return false;
    if ("gte" in c && !(value != null && (value as number) >= (c.gte as number))) return false;
    if ("isNull" in c && (value == null) !== Boolean(c.isNull)) return false;
    return true;
  }
  return (value ?? null) === (cond ?? null);
}

const matchesWhere = (row: AnyRow, where?: Record<string, unknown>) =>
  !where || Object.entries(where).every(([k, c]) => matchesCond(row[k], c));

/** Simulated TRC wallet + escrow with the same shape rules and idempotency as trc_whot_post. */
export class MemoryLedger implements CoinPoster {
  readonly balances = new Map<string, number>();
  private readonly byKey = new Map<string, string>();
  readonly journal: { txnId: string; key: string; reason: string; postings: { account_code: string; amount: number }[] }[] = [];
  /** Test hook: make the next N posts throw (simulates a ledger outage). */
  failNext = 0;
  /** Test hook: throw AFTER applying (outcome unknown to the caller) on the next N posts. */
  ambiguousNext = 0;

  fund(userId: string, amount: number): void {
    this.balances.set(`user:${userId}:trc_coin`, (this.balances.get(`user:${userId}:trc_coin`) ?? 0) + amount);
  }
  fundDailyBonus(userId: string, amount: number): void {
    this.balances.set(`user:${userId}:trc_coin:daily_bonus`, (this.balances.get(`user:${userId}:trc_coin:daily_bonus`) ?? 0) + amount);
  }
  fundReferral(userId: string, amount: number): void {
    this.balances.set(`user:${userId}:trc_coin:referral`, (this.balances.get(`user:${userId}:trc_coin:referral`) ?? 0) + amount);
  }
  balance(code: string): number {
    return this.balances.get(code) ?? 0;
  }
  wallet(userId: string): number {
    return this.balance(`user:${userId}:trc_coin`);
  }
  /** Sum of every account: must equal what was funded (nothing minted, nothing burned). */
  total(): number {
    let t = 0;
    for (const v of this.balances.values()) t += v;
    return t;
  }

  async post(input: CoinPostInput): Promise<CoinPostResult> {
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new Error("ledger unavailable");
    }
    const prior = this.byKey.get(input.idempotency_key);
    if (prior) return { ok: true, transaction_id: prior, replayed: true };
    const postings = input.postings.map((p) => ({ account_code: p.account_code, amount: Number(p.amount) }));
    if (postings.length < 2 || postings.length > 4) throw new Error("two to four postings required");
    let escrow = 0;
    let user = 0;
    let dailyBonus = 0;
    let referral = 0;
    let fee = false;
    for (const p of postings) {
      if (p.account_code === ESCROW_ACCOUNT) escrow += p.amount;
      else if (p.account_code === FEE_ACCOUNT) {
        fee = true;
        if (p.amount <= 0 || input.reason !== "whot_commission") throw new Error("platform fee only permitted for commission");
      } else if (/^user:[0-9a-f-]{36}:trc_coin$/.test(p.account_code)) user += p.amount;
      else if (/^user:[0-9a-f-]{36}:trc_coin:daily_bonus$/.test(p.account_code)) dailyBonus += p.amount;
      else if (/^user:[0-9a-f-]{36}:trc_coin:referral$/.test(p.account_code)) referral += p.amount;
      else throw new Error(`account ${p.account_code} not permitted for whot posting`);
    }
    const hasUser = postings.some((p) => /^user:[0-9a-f-]{36}:trc_coin$/.test(p.account_code));
    const hasDailyBonus = postings.some((p) => p.account_code.endsWith(":trc_coin:daily_bonus"));
    const hasReferral = postings.some((p) => p.account_code.endsWith(":trc_coin:referral"));
    const hasEscrow = postings.some((p) => p.account_code === ESCROW_ACCOUNT);
    if (input.reason === "whot_entry_hold" && !(hasEscrow && (hasUser || hasDailyBonus || hasReferral) && user <= 0 && dailyBonus <= 0 && referral <= 0 && user + dailyBonus + referral < 0 && escrow > 0)) throw new Error("entry hold must debit member wallets and credit escrow");
    if ((input.reason === "whot_entry_refund" || input.reason === "whot_prize_payout") && !(hasEscrow && (hasUser || hasDailyBonus || hasReferral) && user >= 0 && dailyBonus >= 0 && referral >= 0 && user + dailyBonus + referral > 0 && escrow < 0)) throw new Error(`${input.reason} must debit escrow and credit member wallets`);
    if (input.reason === "whot_commission" && !(hasEscrow && fee && !hasUser && !hasDailyBonus && !hasReferral && escrow < 0)) throw new Error("commission must debit escrow and credit the platform fee account only");
    if (Math.abs(postings.reduce((a, p) => a + p.amount, 0)) > 1e-9) throw new Error("postings must balance");
    for (const p of postings) {
      if (p.amount < 0 && this.balance(p.account_code) + p.amount < -1e-9) throw new Error("insufficient balance");
    }
    for (const p of postings) this.balances.set(p.account_code, this.balance(p.account_code) + p.amount);
    const txnId = randomUUID();
    this.byKey.set(input.idempotency_key, txnId);
    this.journal.push({ txnId, key: input.idempotency_key, reason: input.reason, postings });
    if (this.ambiguousNext > 0) {
      this.ambiguousNext -= 1;
      throw new Error("connection reset");
    }
    return { ok: true, transaction_id: txnId, replayed: false };
  }
}

export class InMemoryWhotStore implements WhotStore {
  readonly ledger: MemoryLedger;
  /** Null disables money movement entirely (rehearsal runtime): the in-memory ledger only exists for tests. */
  poster: CoinPoster | null;
  readonly profiles = new Map<string, string>();
  private readonly tables = new Map<TableName, AnyRow[]>();
  private eventId = 0;
  private waitSeq = 0;
  /** Injectable clock for deterministic tests. */
  now: () => number = () => Date.now();

  async dailyBonusWalletBalance(userId: string): Promise<number> {
    return Math.max(0, this.ledger.balance(`user:${userId}:trc_coin:daily_bonus`));
  }
  async referralWalletBalance(userId: string): Promise<number> {
    return Math.max(0, this.ledger.balance(`user:${userId}:trc_coin:referral`));
  }

  constructor(ledger = new MemoryLedger(), opts: { withLedger?: boolean } = {}) {
    this.ledger = ledger;
    this.poster = opts.withLedger === false ? null : ledger;
    this.tables.set("settings", [{ id: 1, enabled: true, paidEnabled: false, stakeTiers: [100, 500, 1000, 2000, 5000, 10000], minStakeTrc: 50, maxStakeTrc: 100000, turnTimerSeconds: 30, reconnectGraceSeconds: 90, maxMissedTurns: 3, queueTtlSeconds: 120, roomTtlMinutes: 180, maxActiveRoomsPerHost: 3, updatedAt: null }]);
  }

  private rows(t: TableName): AnyRow[] {
    let r = this.tables.get(t);
    if (!r) {
      r = [];
      this.tables.set(t, r);
    }
    return r;
  }

  private checkUnique(t: TableName, candidate: AnyRow, ignore?: AnyRow): void {
    const spec = SPEC[t];
    const all = this.rows(t);
    const same = (a: AnyRow, b: AnyRow, cols: string[]) => cols.every((c) => (a[c] ?? null) === (b[c] ?? null));
    for (const row of all) {
      if (row === ignore) continue;
      if (same(row, candidate, spec.pk)) throw new StoreConflictError(`${t}: duplicate primary key`);
      for (const u of spec.uniques ?? []) {
        if (u.when && !(u.when(row) && u.when(candidate))) continue;
        if (u.cols.some((c) => candidate[c] == null)) continue;
        if (same(row, candidate, u.cols)) throw new StoreConflictError(`${t}: duplicate ${u.cols.join(",")}`);
      }
    }
  }

  async select<T extends TableName>(table: T, where?: Where<T>, opts?: SelectOptions<T>): Promise<TableRows[T][]> {
    let out = this.rows(table).filter((r) => matchesWhere(r, where as Record<string, unknown>));
    if (opts?.order) {
      const [col, dir] = opts.order;
      out = out.slice().sort((a, b) => {
        const av = a[col] as number | string | null;
        const bv = b[col] as number | string | null;
        if (av === bv) return 0;
        if (av == null) return 1;
        if (bv == null) return -1;
        return (av < bv ? -1 : 1) * (dir === "asc" ? 1 : -1);
      });
    }
    if (opts?.limit != null) out = out.slice(0, opts.limit);
    return out.map((r) => clone(r) as unknown as TableRows[T]);
  }

  async one<T extends TableName>(table: T, where: Where<T>): Promise<TableRows[T] | null> {
    return (await this.select(table, where, { limit: 1 } as SelectOptions<T>))[0] ?? null;
  }

  async count<T extends TableName>(table: T, where?: Where<T>): Promise<number> {
    return this.rows(table).filter((r) => matchesWhere(r, where as Record<string, unknown>)).length;
  }

  async insert<T extends TableName>(table: T, row: Partial<TableRows[T]>): Promise<TableRows[T]> {
    const spec = SPEC[table];
    const next: AnyRow = clone(row as AnyRow);
    const now = this.now();
    if (spec.autoId && next.id == null) next.id = randomUUID();
    for (const col of spec.autoTs ?? []) if (next[col] == null) next[col] = now;
    if (table === "matchEvents") next.id = ++this.eventId;
    if (table === "waitlist") next.seq = ++this.waitSeq;
    this.checkUnique(table, next);
    this.rows(table).push(next);
    return clone(next) as unknown as TableRows[T];
  }

  async update<T extends TableName>(table: T, where: Where<T>, patch: Partial<TableRows[T]>): Promise<TableRows[T][]> {
    const hits = this.rows(table).filter((r) => matchesWhere(r, where as Record<string, unknown>));
    const out: AnyRow[] = [];
    for (const row of hits) {
      const merged = { ...row, ...clone(patch as AnyRow) };
      this.checkUnique(table, merged, row);
      Object.assign(row, merged);
      out.push(clone(row));
    }
    return out as unknown as TableRows[T][];
  }

  async upsert<T extends TableName>(table: T, row: Partial<TableRows[T]>, conflict: (keyof TableRows[T] & string)[]): Promise<TableRows[T]> {
    const where: Record<string, unknown> = {};
    for (const c of conflict) where[c] = (row as AnyRow)[c];
    const hit = this.rows(table).find((r) => matchesWhere(r, where));
    if (hit) {
      const merged = { ...hit, ...clone(row as AnyRow) };
      this.checkUnique(table, merged, hit);
      Object.assign(hit, merged);
      return clone(hit) as unknown as TableRows[T];
    }
    return this.insert(table, row);
  }

  async remove<T extends TableName>(table: T, where: Where<T>): Promise<number> {
    const all = this.rows(table);
    const keep = all.filter((r) => !matchesWhere(r, where as Record<string, unknown>));
    const removed = all.length - keep.length;
    this.tables.set(table, keep);
    return removed;
  }

  // ── RPC mirrors ─────────────────────────────────────────────────────────────

  async commitMatch(input: CommitInput): Promise<CommitResult> {
    const match = this.rows("matches").find((m) => m.id === input.matchId);
    if (!match) return { ok: false, reason: "not_found" };
    if (match.stateVersion !== input.expectedVersion) return { ok: false, reason: "version_conflict", version: match.stateVersion as number };
    if (["completed", "cancelled", "abandoned"].includes(match.status as string) && input.status !== match.status) {
      return { ok: false, reason: "terminal" };
    }
    const events = this.rows("matchEvents");
    const added: AnyRow[] = [];
    for (const e of input.events) {
      const dup = [...events, ...added].some(
        (x) => x.matchId === input.matchId && (x.seq === e.seq || (e.clientActionId != null && x.clientActionId === e.clientActionId))
      );
      if (dup) return { ok: false, reason: "duplicate_action" };
      added.push({
        id: ++this.eventId,
        matchId: input.matchId,
        seq: e.seq,
        type: e.type,
        actorUserId: e.actorUserId,
        clientActionId: e.clientActionId,
        payload: clone(e.payload),
        createdAt: this.now(),
      });
    }
    events.push(...added);
    const now = this.now();
    const p = input.patch;
    match.state = clone(input.state);
    match.stateVersion = (match.stateVersion as number) + 1;
    match.status = input.status;
    if (p.eventSeq != null) match.eventSeq = p.eventSeq;
    match.turnDeadlineAt = p.turnDeadlineAt ?? null;
    if (p.winnerUserId) match.winnerUserId = p.winnerUserId;
    if (p.result) match.result = clone(p.result);
    if (p.prize) match.prize = clone(p.prize);
    if (p.settlementStatus) match.settlementStatus = p.settlementStatus;
    if (input.status === "live" && match.startedAt == null) match.startedAt = now;
    if (["completed", "cancelled", "abandoned"].includes(input.status) && match.completedAt == null) match.completedAt = now;
    match.updatedAt = now;
    return { ok: true, version: match.stateVersion as number };
  }

  async claimQueue(bucketKey: string, count: number, matchId: string): Promise<QueueClaim[]> {
    const now = this.now();
    const pool = this.rows("queueTickets")
      .filter((t) => t.status === "queued" && (t.expiresAt as number) > now && t.bucketKey === bucketKey)
      .sort((a, b) => (a.enqueuedAt as number) - (b.enqueuedAt as number))
      .slice(0, count);
    if (pool.length < count) return [];
    for (const t of pool) {
      t.status = "matched";
      t.matchId = matchId;
    }
    return pool.map((t) => ({
      ticketId: t.id as string,
      userId: t.userId as string,
      entryId: (t.entryId as string | null) ?? null,
      displayName: t.displayName as string,
      avatarId: t.avatarId as string,
    }));
  }

  async takeRoomSeat(roomId: string, userId: string, entryId: string | null): Promise<SeatTakeResult> {
    const room = this.rows("rooms").find((r) => r.id === roomId);
    if (!room) return { ok: false, reason: "not_found" };
    if (room.status !== "open") return { ok: false, reason: "closed" };
    const now = this.now();
    if (room.regOpensAt != null && (room.regOpensAt as number) > now) return { ok: false, reason: "not_open" };
    if (room.regClosesAt != null && (room.regClosesAt as number) <= now) return { ok: false, reason: "closed" };
    const seats = this.rows("roomSeats");
    const active = seats.filter((s) => s.roomId === roomId && s.leftAt == null);
    if (active.some((s) => s.userId === userId)) return { ok: false, reason: "already_seated" };
    let seat = -1;
    for (let i = 0; i < (room.maxPlayers as number); i++) {
      if (!active.some((s) => s.seat === i)) {
        seat = i;
        break;
      }
    }
    if (seat < 0) return { ok: false, reason: "full" };
    const name = this.profiles.get(userId) ?? "Player";
    const prior = seats.find((s) => s.roomId === roomId && s.userId === userId);
    if (prior) Object.assign(prior, { seat, entryId, ready: false, leftAt: null, joinedAt: now });
    else seats.push({ roomId, userId, seat, entryId, ready: false, displayName: name, avatarId: "modern_male_young", joinedAt: now, leftAt: null });
    room.version = (room.version as number) + 1;
    room.updatedAt = now;
    return { ok: true, seat };
  }

  async takeTournamentSlot(tournamentId: string, userId: string, entryId: string | null): Promise<SeatTakeResult> {
    const t = this.rows("tournaments").find((r) => r.id === tournamentId);
    if (!t) return { ok: false, reason: "not_found" };
    const now = this.now();
    if (t.status !== "registration" || (t.regClosesAt != null && (t.regClosesAt as number) <= now)) return { ok: false, reason: "closed" };
    const entries = this.rows("tournamentEntries");
    const mine = entries.filter((e) => e.tournamentId === tournamentId);
    if (mine.some((e) => e.userId === userId && e.status !== "withdrawn")) return { ok: false, reason: "already_registered" };
    let slot = -1;
    for (let i = 1; i <= (t.size as number); i++) {
      if (!mine.some((e) => e.slot === i)) {
        slot = i;
        break;
      }
    }
    if (slot < 0) return { ok: false, reason: "full" };
    this.tables.set(
      "tournamentEntries",
      entries.filter((e) => !(e.tournamentId === tournamentId && e.userId === userId && e.status === "withdrawn"))
    );
    this.rows("tournamentEntries").push({
      tournamentId,
      userId,
      slot,
      entryId,
      status: "registered",
      displayName: this.profiles.get(userId) ?? "Player",
      avatarId: "modern_male_young",
      eliminatedRound: null,
      registeredAt: now,
    });
    t.version = (t.version as number) + 1;
    return { ok: true, slot };
  }

  async recordResult(matchId: string, rows: ResultRow[]): Promise<number> {
    const m = this.rows("matches").find((x) => x.id === matchId);
    if (!m) throw new Error("match not found");
    if (m.status !== "completed") throw new Error("only completed matches can be recorded");
    let inserted = 0;
    for (const r of rows) {
      const exists = this.rows("matchHistory").some((h) => h.userId === r.userId && h.matchId === matchId);
      if (exists) continue;
      inserted += 1;
      this.rows("matchHistory").push({
        id: randomUUID(),
        userId: r.userId,
        matchId,
        kind: m.kind,
        ranked: m.ranked,
        mode: (m.stakeTrc as number) > 0 ? "paid" : "free",
        stakeTrc: m.stakeTrc,
        playerCount: m.playerCount,
        position: r.position,
        won: r.won,
        forfeited: r.forfeited,
        score: r.score,
        prizeTrc: r.prizeTrc,
        rulesetId: m.rulesetId,
        tournamentChampion: r.tournamentChampion,
        rankPoints: r.rankPoints,
        finishedAt: (m.completedAt as number | null) ?? this.now(),
      });
      const stats =
        this.rows("playerStats").find((s) => s.userId === r.userId) ??
        (() => {
          const s: AnyRow = { userId: r.userId, gamesPlayed: 0, wins: 0, losses: 0, forfeits: 0, rankedPlayed: 0, rankedWins: 0, paidPlayed: 0, paidWins: 0, tournamentsPlayed: 0, tournamentsWon: 0, rankPoints: 0, currentStreak: 0, bestStreak: 0, lastPlayedAt: null, updatedAt: this.now() };
          this.rows("playerStats").push(s);
          return s;
        })();
      const paid = (m.stakeTrc as number) > 0;
      const bump = (k: string, by = 1) => (stats[k] = (stats[k] as number) + by);
      bump("gamesPlayed");
      if (r.won) bump("wins");
      else bump("losses");
      if (r.forfeited) bump("forfeits");
      if (m.ranked) {
        bump("rankedPlayed");
        if (r.won) bump("rankedWins");
      }
      if (paid) {
        bump("paidPlayed");
        if (r.won) bump("paidWins");
      }
      if (r.tournamentPlayed) bump("tournamentsPlayed");
      if (r.tournamentChampion) bump("tournamentsWon");
      stats.rankPoints = Math.max(0, (stats.rankPoints as number) + r.rankPoints);
      stats.currentStreak = r.won ? (stats.currentStreak as number) + 1 : 0;
      stats.bestStreak = Math.max(stats.bestStreak as number, stats.currentStreak as number);
      stats.lastPlayedAt = this.now();
      stats.updatedAt = this.now();
    }
    return inserted;
  }

  async leaderboard(category: string, period: string, limit: number): Promise<LeaderboardRow[]> {
    const cats = ["overall", "most_wins", "win_rate", "games_played", "competitive", "tournament_champions"];
    if (!cats.includes(category)) throw new Error("invalid category");
    const d = new Date(this.now());
    const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    const since =
      period === "daily"
        ? day
        : period === "weekly"
          ? day - ((d.getUTCDay() + 6) % 7) * 86_400_000
          : period === "monthly"
            ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)
            : period === "all_time"
              ? -Infinity
              : null;
    if (since === null) throw new Error("invalid period");
    const byUser = new Map<string, { played: number; won: number; pts: number; comp: number; champs: number }>();
    for (const h of this.rows("matchHistory")) {
      if ((h.finishedAt as number) < since) continue;
      const a = byUser.get(h.userId as string) ?? { played: 0, won: 0, pts: 0, comp: 0, champs: 0 };
      a.played += 1;
      if (h.won) a.won += 1;
      a.pts += h.rankPoints as number;
      if (h.won && (h.ranked || h.mode === "paid" || h.kind === "tournament")) a.comp += 1;
      if (h.tournamentChampion) a.champs += 1;
      byUser.set(h.userId as string, a);
    }
    const rows: LeaderboardRow[] = [];
    for (const [userId, a] of byUser) {
      if (category === "win_rate" && a.played < 5) continue;
      if (category === "tournament_champions" && a.champs === 0) continue;
      if (category === "competitive" && a.comp === 0) continue;
      const rate = a.played ? Math.round((10000 * a.won) / a.played) / 100 : 0;
      const value =
        category === "overall" ? a.pts : category === "most_wins" ? a.won : category === "win_rate" ? rate : category === "games_played" ? a.played : category === "competitive" ? a.comp : a.champs;
      const name = this.profiles.get(userId) ?? "Player";
      rows.push({ userId, displayName: name, username: name, rankValue: value, gamesPlayed: a.played, wins: a.won, winRate: rate });
    }
    rows.sort((a, b) => b.rankValue - a.rankValue || b.wins - a.wins || a.gamesPlayed - b.gamesPlayed);
    return rows.slice(0, Math.max(1, Math.min(limit || 50, 100)));
  }
}
