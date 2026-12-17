/**
 * In-memory ConnectionsStore (+ simulated DM threads and TRC wallet). Used by unit/service tests and rehearsal.
 * It mirrors the constraints, triggers and RPC semantics of migrations 20261370-20261372 so the same service code
 * is exercised without a database; the SQL itself is proven by scripts/db/connections-migration.test.mjs.
 */
import { randomUUID } from "node:crypto";
import {
  StoreConflictError,
  type CoinPostInput,
  type CoinPostResult,
  type CoinPoster,
  type ConnectionsStore,
  type DecisionResult,
  type ReactionResult,
  type SelectOptions,
  type ThreadMessage,
  type TableName,
  type TableRows,
  type Where,
} from "./store";
import type { InterestStatus, JobRow, MatchRow, OriginType, Pillar, RequestStatus } from "./types";

type AnyRow = Record<string, unknown>;
interface UniqueSpec { cols?: string[]; key?: (r: AnyRow) => string; when?: (r: AnyRow) => boolean }
interface TableSpec { pk: string[]; uniques?: UniqueSpec[]; autoTs?: string[]; autoId?: boolean | "seq"; appendOnly?: boolean }

const LIVE_INTEREST = new Set<InterestStatus>(["pending", "accepted", "saved_for_later"]);
const REQUEST_TERMINAL = new Set<RequestStatus>(["expired", "completed", "cancelled"]);

const SPEC: Record<TableName, TableSpec> = {
  settings: { pk: ["id"] },
  accounts: { pk: ["id"] },
  profiles: { pk: ["userId"], autoTs: ["createdAt", "updatedAt", "activatedAt", "lastActiveAt"] },
  dobs: { pk: ["userId"], autoTs: ["lockedAt"] },
  sensitive: { pk: ["userId"], autoTs: ["updatedAt"] },
  contacts: { pk: ["userId"], autoTs: ["updatedAt"] },
  geoPlaces: { pk: ["id"], autoTs: ["createdAt"] },
  questions: { pk: ["id"], autoTs: ["updatedAt"] },
  answers: { pk: ["userId", "questionId"], autoTs: ["updatedAt"] },
  media: {
    pk: ["id"], autoId: true, autoTs: ["createdAt"],
    uniques: [{ cols: ["ownerUserId"], when: (r) => r.isIntro === true && r.moderationStatus !== "removed" }],
  },
  photoPermissions: {
    pk: ["id"], autoId: true, autoTs: ["grantedAt"],
    uniques: [{ cols: ["ownerUserId", "granteeUserId", "scope"], when: (r) => r.revokedAt == null }],
  },
  verifications: { pk: ["id"], autoId: true, autoTs: ["createdAt", "updatedAt"], uniques: [{ cols: ["providerSessionId"], when: (r) => r.providerSessionId != null }] },
  webhookEvents: { pk: ["eventId"], autoTs: ["receivedAt"] },
  savedSearches: { pk: ["id"], autoId: true, autoTs: ["createdAt"], uniques: [{ cols: ["userId", "name"] }] },
  audit: { pk: ["id"], autoId: true, autoTs: ["createdAt"], appendOnly: true },
  reactions: { pk: ["actorUserId", "targetUserId", "pillar"], autoTs: ["createdAt"] },
  savedProfiles: { pk: ["userId", "targetUserId"], autoTs: ["createdAt"] },
  profileViews: { pk: ["viewerUserId", "targetUserId"], autoTs: ["viewedAt"] },
  matches: { pk: ["id"], autoId: true, autoTs: ["createdAt"], uniques: [{ cols: ["userA", "userB", "pillar"] }] },
  chatWhatsapp: { pk: ["matchId", "ownerUserId"], autoTs: ["updatedAt"] },
  chatChallenges: { pk: ["id"], autoId: true, autoTs: ["createdAt"], uniques: [{ cols: ["matchId"], when: (r) => r.status === "proposed" }] },
  requests: { pk: ["id"], autoId: true, autoTs: ["createdAt", "updatedAt"] },
  interests: {
    pk: ["id"], autoId: true, autoTs: ["createdAt"],
    uniques: [{ cols: ["requestId", "submitterUserId"], when: (r) => LIVE_INTEREST.has(r.status as InterestStatus) }],
  },
  introductions: {
    pk: ["id"], autoId: true, autoTs: ["createdAt", "updatedAt"],
    uniques: [{
      key: (r) => `${[String(r.participantA), String(r.participantB)].sort().join("|")}|${r.context}`,
      when: (r) => r.status === "pending",
    }],
  },
  waliLinks: {
    pk: ["id"], autoId: true, autoTs: ["createdAt"],
    uniques: [{ cols: ["inviteTokenHash"] }, { cols: ["memberUserId"], when: (r) => r.status === "pending" || r.status === "active" }],
  },
  waliAudit: { pk: ["id"], autoId: true, autoTs: ["createdAt"], appendOnly: true },
  activities: { pk: ["id"], autoId: true, autoTs: ["createdAt"] },
  activityRsvps: { pk: ["activityId", "userId"], autoTs: ["createdAt"] },
  reports: { pk: ["id"], autoId: true, autoTs: ["createdAt"] },
  rateEvents: { pk: ["id"], autoId: "seq", autoTs: ["createdAt"] },
  blocks: { pk: ["blockerUserId", "blockedUserId"], autoTs: ["createdAt"] },
  products: { pk: ["code"], autoTs: ["updatedAt"] },
  entitlements: { pk: ["id"], autoId: true, autoTs: ["createdAt"] },
  purchases: { pk: ["id"], autoId: true, autoTs: ["createdAt"], uniques: [{ cols: ["idempotencyKey"] }] },
  blueprints: { pk: ["id"], autoId: true, autoTs: ["createdAt", "updatedAt"] },
  blueprintCandidates: { pk: ["blueprintId", "candidateUserId"], autoTs: ["updatedAt"] },
  deliveries: { pk: ["id"], autoId: true, autoTs: ["createdAt"], uniques: [{ cols: ["blueprintId", "candidateUserId", "candidateVersion"] }] },
  jobs: { pk: ["id"], autoId: true, autoTs: ["createdAt"], uniques: [{ cols: ["dedupeKey"], when: (r) => r.status === "pending" }] },
};

const clone = <T>(v: T): T => structuredClone(v);

function matchesCond(value: unknown, cond: unknown): boolean {
  if (cond !== null && typeof cond === "object" && !Array.isArray(cond)) {
    const c = cond as Record<string, unknown>;
    if ("in" in c && !(c.in as unknown[]).includes(value)) return false;
    if ("ne" in c && (value ?? null) === (c.ne ?? null)) return false;
    if ("lt" in c && !(value != null && (value as number) < (c.lt as number))) return false;
    if ("lte" in c && !(value != null && (value as number) <= (c.lte as number))) return false;
    if ("gt" in c && !(value != null && (value as number) > (c.gt as number))) return false;
    if ("gte" in c && !(value != null && (value as number) >= (c.gte as number))) return false;
    if ("isNull" in c && (value == null) !== Boolean(c.isNull)) return false;
    if ("overlaps" in c && !(Array.isArray(value) && (c.overlaps as string[]).some((x) => value.includes(x)))) return false;
    if ("contains" in c && !(Array.isArray(value) && (c.contains as string[]).every((x) => value.includes(x)))) return false;
    return true;
  }
  return (value ?? null) === (cond ?? null);
}
const matchesWhere = (row: AnyRow, where?: Record<string, unknown>) => !where || Object.entries(where).every(([k, c]) => matchesCond(row[k], c));

/** Simulated TRC wallet with the same shape rules and idempotency as trc_connections_post. */
export class MemoryLedger implements CoinPoster {
  readonly balances = new Map<string, number>();
  readonly txns = new Map<string, { id: string; input: CoinPostInput }>();
  failNext: string | null = null;
  setBalance(userId: string, amount: number) { this.balances.set(`user:${userId}:trc_coin`, amount); }
  balanceOf(userId: string) { return this.balances.get(`user:${userId}:trc_coin`) ?? 0; }
  revenue() { return this.balances.get("platform:trc_coin:connections_revenue") ?? 0; }
  async post(input: CoinPostInput): Promise<CoinPostResult> {
    const prior = this.txns.get(input.idempotency_key);
    if (prior) return { transaction_id: prior.id, replayed: true };
    if (this.failNext) { const m = this.failNext; this.failNext = null; throw new Error(m); }
    if (input.postings.length !== 2) throw new Error("exactly two postings required");
    const sum = input.postings.reduce((s, p) => s + p.amount, 0);
    if (Math.abs(sum) > 1e-9) throw new Error("postings must balance");
    for (const p of input.postings) {
      const ok = p.account_code === "platform:trc_coin:connections_revenue" || /^user:[0-9a-f-]{36}:trc_coin$/.test(p.account_code);
      if (!ok) throw new Error(`account ${p.account_code} not permitted for connections posting`);
      const bal = this.balances.get(p.account_code) ?? 0;
      if (bal + p.amount < -1e-9 && p.account_code.startsWith("user:")) throw new Error("Insufficient TRC Coin balance");
    }
    for (const p of input.postings) this.balances.set(p.account_code, (this.balances.get(p.account_code) ?? 0) + p.amount);
    const id = randomUUID();
    this.txns.set(input.idempotency_key, { id, input });
    return { transaction_id: id };
  }
}

export interface MemThread { id: string; a: string; b: string; accessMode: string }
export interface MemMessage { id: string; threadId: string; senderId: string; body: string; metadata: Record<string, unknown>; kind: string; stickerId: string | null; createdAt: number }

export class MemoryConnectionsStore implements ConnectionsStore {
  private tables = new Map<TableName, AnyRow[]>();
  private seq = 0;
  readonly ledger = new MemoryLedger();
  readonly poster: CoinPoster | null = this.ledger;
  readonly threads = new Map<string, MemThread>();
  readonly messages: MemMessage[] = [];
  now: () => number = () => Date.now();

  constructor() {
    for (const name of Object.keys(SPEC) as TableName[]) this.tables.set(name, []);
  }

  private rows(t: TableName) { return this.tables.get(t)!; }

  private uniqueKey(spec: UniqueSpec, r: AnyRow) {
    return spec.key ? spec.key(r) : (spec.cols ?? []).map((c) => String(r[c] ?? "")).join("\u0001");
  }

  private checkUnique(t: TableName, row: AnyRow, ignore?: AnyRow) {
    const spec = SPEC[t];
    const pkKey = spec.pk.map((c) => String(row[c])).join("\u0001");
    for (const other of this.rows(t)) {
      if (other === ignore) continue;
      if (spec.pk.map((c) => String(other[c])).join("\u0001") === pkKey) throw new StoreConflictError(`${t}: duplicate primary key`);
      for (const u of spec.uniques ?? []) {
        if (u.when && !(u.when(row) && u.when(other))) continue;
        if (this.uniqueKey(u, row) === this.uniqueKey(u, other)) throw new StoreConflictError(`${t}: duplicate unique key`);
      }
    }
  }

  private beforeInsert(t: TableName, row: AnyRow) {
    if (t === "media") {
      if (row.moderationStatus !== "removed" && row.moderationStatus !== "rejected") {
        const live = this.rows("media").filter((m) => m.ownerUserId === row.ownerUserId && m.kind === row.kind && (m.moderationStatus === "pending" || m.moderationStatus === "approved")).length;
        if (row.kind === "photo" && live >= 10) throw new Error("A maximum of 10 profile photographs is allowed");
        if (row.kind === "video" && live >= 3) throw new Error("A maximum of 3 profile videos is allowed");
      }
      if (row.kind === "video" && !(Number(row.durationSeconds) > 0 && Number(row.durationSeconds) <= 60)) throw new Error("video duration check failed");
      if (row.isIntro && !(row.kind === "video" && Number(row.durationSeconds) <= 30)) throw new Error("intro video duration check failed");
    }
    if (t === "dobs") {
      const dob = String(row.dateOfBirth);
      const cutoff = new Date(this.now());
      cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 18);
      if (dob > cutoff.toISOString().slice(0, 10)) throw new Error("Connections is restricted to adults aged 18 and above");
    }
    if (t === "verifications" && row.provider === "manual" && !["pending", "manual_review"].includes(String(row.status))) {
      if (!row.reviewerId || !row.decisionReason) throw new Error("manual verification decisions require reviewer and reason");
    }
    if (t === "waliLinks") {
      const allowed = ["view_approved_profiles", "review_nikah_requests", "receive_match_milestones", "participate_family_intro_thread"];
      if (!((row.scopes as string[]) ?? []).every((s) => allowed.includes(s))) throw new Error("wali scope not allowed");
    }
  }

  async select<N extends TableName>(table: N, where?: Where<TableRows[N]>, opts?: SelectOptions<TableRows[N]>): Promise<TableRows[N][]> {
    let out = this.rows(table).filter((r) => matchesWhere(r, where as Record<string, unknown>));
    if (opts?.order) {
      const [k, dir] = opts.order;
      out = [...out].sort((a, b) => {
        const x = a[k] as number | string; const y = b[k] as number | string;
        if (x === y) return 0;
        if (x == null) return 1;
        if (y == null) return -1;
        return (x < y ? -1 : 1) * (dir === "asc" ? 1 : -1);
      });
    }
    if (opts?.offset) out = out.slice(opts.offset);
    if (opts?.limit != null) out = out.slice(0, opts.limit);
    return out.map(clone) as unknown as TableRows[N][];
  }
  async one<N extends TableName>(table: N, where: Where<TableRows[N]>) { return (await this.select(table, where, { limit: 1 } as SelectOptions<TableRows[N]>))[0] ?? null; }
  async count<N extends TableName>(table: N, where?: Where<TableRows[N]>) { return this.rows(table).filter((r) => matchesWhere(r, where as Record<string, unknown>)).length; }

  async insert<N extends TableName>(table: N, input: Partial<TableRows[N]>): Promise<TableRows[N]> {
    const spec = SPEC[table];
    const row: AnyRow = clone(input as AnyRow);
    const ts = this.now();
    if (spec.autoId === true && row.id == null) row.id = randomUUID();
    if (spec.autoId === "seq" && row.id == null) row.id = ++this.seq;
    for (const c of spec.autoTs ?? []) if (row[c] == null) row[c] = ts;
    this.beforeInsert(table, row);
    this.checkUnique(table, row);
    this.rows(table).push(row);
    return clone(row) as unknown as TableRows[N];
  }

  private beforeUpdate(table: TableName, row: AnyRow, patch: AnyRow) {
    if (SPEC[table].appendOnly) throw new Error(`${table} is append-only`);
    if (table === "dobs" && "dateOfBirth" in patch && patch.dateOfBirth !== row.dateOfBirth) throw new Error("Date of birth is locked");
    if (table === "requests" && "status" in patch && patch.status !== row.status) {
      const from = row.status as RequestStatus; const to = patch.status as RequestStatus;
      const okFrom: Record<string, RequestStatus[]> = {
        draft: ["published", "cancelled"],
        published: ["paused", "expired", "completed", "cancelled"],
        paused: ["published", "expired", "completed", "cancelled"],
      };
      if (REQUEST_TERMINAL.has(from) || !(okFrom[from] ?? []).includes(to)) throw new Error(`Invalid request transition ${from} -> ${to}`);
    }
    if (table === "media" && "moderationStatus" in patch && patch.moderationStatus !== row.moderationStatus
      && (patch.moderationStatus === "pending" || patch.moderationStatus === "approved")) {
      const live = this.rows("media").filter((m) => m !== row && m.ownerUserId === row.ownerUserId && m.kind === row.kind && (m.moderationStatus === "pending" || m.moderationStatus === "approved")).length;
      if (row.kind === "photo" && live >= 10) throw new Error("A maximum of 10 profile photographs is allowed");
      if (row.kind === "video" && live >= 3) throw new Error("A maximum of 3 profile videos is allowed");
    }
  }

  async update<N extends TableName>(table: N, where: Where<TableRows[N]>, patch: Partial<TableRows[N]>): Promise<TableRows[N][]> {
    const hit = this.rows(table).filter((r) => matchesWhere(r, where as Record<string, unknown>));
    const out: TableRows[N][] = [];
    for (const row of hit) {
      this.beforeUpdate(table, row, patch as AnyRow);
      const next = { ...row, ...clone(patch as AnyRow) };
      this.checkUnique(table, next, row);
      Object.assign(row, next);
      out.push(clone(row) as unknown as TableRows[N]);
    }
    return out;
  }

  async upsert<N extends TableName>(table: N, row: Partial<TableRows[N]>, conflict: (keyof TableRows[N] & string)[]): Promise<TableRows[N]> {
    const existing = this.rows(table).find((r) => conflict.every((c) => (r[c] ?? null) === ((row as AnyRow)[c] ?? null)));
    if (existing) {
      const where: AnyRow = {};
      for (const c of conflict) where[c] = existing[c];
      return (await this.update(table, where as Where<TableRows[N]>, row))[0];
    }
    return this.insert(table, row);
  }

  async remove<N extends TableName>(table: N, where: Where<TableRows[N]>): Promise<number> {
    if (SPEC[table].appendOnly) throw new Error(`${table} is append-only`);
    const keep: AnyRow[] = [];
    let n = 0;
    for (const r of this.rows(table)) {
      if (matchesWhere(r, where as Record<string, unknown>)) n += 1; else keep.push(r);
    }
    this.tables.set(table, keep);
    return n;
  }

  // ------------------------------------------------------------------ RPC mirrors
  private pairBlocked(a: string, b: string) {
    return this.rows("blocks").some((x) => (x.blockerUserId === a && x.blockedUserId === b) || (x.blockerUserId === b && x.blockedUserId === a));
  }

  async ensureMatch(a: string, b: string, pillar: Pillar, origin: OriginType, ref: string | null): Promise<string> {
    if (this.pairBlocked(a, b)) throw new Error("Blocked");
    const [ua, ub] = a < b ? [a, b] : [b, a];
    const ex = this.rows("matches").find((m) => m.userA === ua && m.userB === ub && m.pillar === pillar) as unknown as MatchRow | undefined;
    if (ex) {
      if (ex.status === "unmatched") Object.assign(ex, { status: "active", unmatchedAt: null, unmatchedBy: null, originType: origin, originRef: ref });
      return ex.id;
    }
    return (await this.insert("matches", { userA: ua, userB: ub, pillar, originType: origin, originRef: ref, status: "active", threadId: null, unmatchedAt: null, unmatchedBy: null })).id;
  }

  async recordReaction(actor: string, target: string, pillar: Pillar, kind: "like" | "pass"): Promise<ReactionResult> {
    if (actor === target) throw new Error("Invalid target");
    if (this.pairBlocked(actor, target)) throw new Error("Blocked");
    await this.upsert("reactions", { actorUserId: actor, targetUserId: target, pillar, kind, createdAt: this.now() }, ["actorUserId", "targetUserId", "pillar"]);
    const recip = this.rows("reactions").find((r) => r.actorUserId === target && r.targetUserId === actor && r.pillar === pillar && r.kind === "like");
    if (kind === "like" && recip) {
      const origin: OriginType = pillar === "love" ? "love_like" : pillar === "friends" ? "friends_like" : "nikah_like";
      return { matched: true, matchId: await this.ensureMatch(actor, target, pillar, origin, null) };
    }
    return { matched: false, matchId: null };
  }

  async decideInterest(interestId: string, ownerId: string, decision: "accepted" | "declined" | "saved_for_later"): Promise<DecisionResult> {
    const i = this.rows("interests").find((r) => r.id === interestId);
    if (!i) throw new Error("Submission not found");
    const r = this.rows("requests").find((x) => x.id === i.requestId)!;
    if (r.ownerUserId !== ownerId) throw new Error("Only the request owner may review submissions");
    if (this.pairBlocked(String(r.ownerUserId), String(i.submitterUserId))) throw new Error("Blocked");
    if (i.status === decision || i.status === "accepted") return { status: String(i.status), matchId: (i.matchId as string) ?? null, idempotent: true };
    if (["withdrawn", "expired", "blocked"].includes(String(i.status))) throw new Error(`Submission is ${i.status} and can no longer be reviewed`);
    if (!["published", "paused"].includes(String(r.status)) && decision === "accepted") throw new Error("Request is not open");
    let matchId: string | null = null;
    if (decision === "accepted") matchId = await this.ensureMatch(String(r.ownerUserId), String(i.submitterUserId), r.pillar as Pillar, "request_accepted", String(i.id));
    i.status = decision; i.reviewedAt = this.now(); if (matchId) i.matchId = matchId;
    return { status: decision, matchId, idempotent: false };
  }

  async respondIntroduction(introId: string, userId: string, accept: boolean): Promise<DecisionResult> {
    const i = this.rows("introductions").find((r) => r.id === introId);
    if (!i) throw new Error("Introduction not found");
    if (userId !== i.participantA && userId !== i.participantB) throw new Error("Not a participant");
    if (i.status !== "pending") return { status: String(i.status), matchId: (i.matchId as string) ?? null, idempotent: true };
    if ((i.expiresAt as number) < this.now()) { i.status = "expired"; i.updatedAt = this.now(); return { status: "expired", matchId: null, idempotent: false }; }
    if (this.pairBlocked(String(i.participantA), String(i.participantB))) throw new Error("Blocked");
    const key = userId === i.participantA ? "aStatus" : "bStatus";
    if (i[key] !== "pending") return { status: String(i.status), matchId: (i.matchId as string) ?? null, idempotent: true };
    i[key] = accept ? "accepted" : "declined";
    let status = "pending";
    let matchId: string | null = null;
    if (i.aStatus === "declined" || i.bStatus === "declined") status = "declined";
    else if (i.aStatus === "accepted" && i.bStatus === "accepted") {
      status = "connected";
      matchId = await this.ensureMatch(String(i.participantA), String(i.participantB), i.context as Pillar, "introduction_accepted", String(i.id));
    }
    i.status = status; i.matchId = matchId; i.updatedAt = this.now();
    return { status, matchId, idempotent: false };
  }

  async openThread(a: string, b: string): Promise<string> {
    const [ua, ub] = a < b ? [a, b] : [b, a];
    const active = this.rows("matches").some((m) => m.userA === ua && m.userB === ub && m.status === "active");
    if (!active) throw new Error("No active Connections match authorises this conversation");
    if (this.pairBlocked(a, b)) throw new Error("Blocked");
    let t = [...this.threads.values()].find((x) => x.a === ua && x.b === ub);
    if (!t) { t = { id: randomUUID(), a: ua, b: ub, accessMode: "connections" }; this.threads.set(t.id, t); }
    for (const m of this.rows("matches")) if (m.userA === ua && m.userB === ub && m.status === "active") m.threadId = t.id;
    return t.id;
  }

  async postThreadMessage(threadId: string, senderId: string, body: string, metadata: Record<string, unknown>, kind: "text" | "sticker" | "system" = "text", stickerId: string | null = null): Promise<string> {
    const t = this.threads.get(threadId);
    if (!t) throw new Error("Thread not found");
    if (senderId !== t.a && senderId !== t.b) throw new Error("Not a thread participant");
    if (t.accessMode === "connections") {
      const active = this.rows("matches").some((m) => m.userA === t.a && m.userB === t.b && m.status === "active");
      if (!active || this.pairBlocked(t.a, t.b)) throw new Error("Conversation is not authorised");
      if ("attachment_urls" in metadata || "attachment_type" in metadata || /\[trc-(img|vid)[:\]]/i.test(body)) {
        throw new Error("Pictures and videos cannot be shared in Connections conversations");
      }
    }
    const m: MemMessage = { id: randomUUID(), threadId, senderId, body, metadata, kind, stickerId, createdAt: this.now() + this.messages.length / 1000 };
    this.messages.push(m);
    return m.id;
  }

  async listThreadMessages(threadId: string, limit: number, beforeMs?: number): Promise<ThreadMessage[]> {
    return this.messages
      .filter((m) => m.threadId === threadId && (beforeMs == null || m.createdAt < beforeMs))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit)
      .map((m) => ({ id: m.id, senderId: m.senderId, body: m.body, kind: m.kind, metadata: clone(m.metadata), stickerId: m.stickerId, createdAt: m.createdAt }));
  }

  async blockUser(blocker: string, blocked: string, reason: string | null): Promise<void> {
    try { await this.insert("blocks", { blockerUserId: blocker, blockedUserId: blocked, reason, createdAt: this.now() }); }
    catch (e) { if (!(e instanceof StoreConflictError)) throw e; }
    const [ua, ub] = blocker < blocked ? [blocker, blocked] : [blocked, blocker];
    const ts = this.now();
    for (const m of this.rows("matches")) if (m.userA === ua && m.userB === ub && m.status === "active") Object.assign(m, { status: "unmatched", unmatchedAt: ts, unmatchedBy: blocker });
    for (const p of this.rows("photoPermissions")) {
      if (p.revokedAt == null && ((p.ownerUserId === blocker && p.granteeUserId === blocked) || (p.ownerUserId === blocked && p.granteeUserId === blocker))) p.revokedAt = ts;
    }
    for (const i of this.rows("interests")) {
      const req = this.rows("requests").find((r) => r.id === i.requestId);
      if (!req || !["pending", "saved_for_later"].includes(String(i.status))) continue;
      if ((req.ownerUserId === blocker && i.submitterUserId === blocked) || (req.ownerUserId === blocked && i.submitterUserId === blocker)) { i.status = "blocked"; i.reviewedAt = ts; }
    }
    for (const i of this.rows("introductions")) {
      if (i.status === "pending" && ((i.participantA === blocker && i.participantB === blocked) || (i.participantA === blocked && i.participantB === blocker))) { i.status = "revoked"; i.updatedAt = ts; }
    }
    for (const c of this.rows("chatChallenges")) {
      const m = this.rows("matches").find((x) => x.id === c.matchId);
      if (m && c.status === "proposed" && m.userA === ua && m.userB === ub) { c.status = "cancelled"; c.respondedAt = ts; }
    }
  }

  async claimJobs(limit: number): Promise<JobRow[]> {
    const ts = this.now();
    const due = this.rows("jobs")
      .filter((j) => (j.status === "pending" && (j.runAfter as number) <= ts) || (j.status === "running" && (j.lockedAt as number) < ts - 600_000 && (j.attempts as number) < (j.maxAttempts as number)))
      .sort((a, b) => (a.runAfter as number) - (b.runAfter as number))
      .slice(0, Math.max(1, Math.min(limit, 200)));
    for (const j of due) { j.status = "running"; j.lockedAt = ts; j.attempts = (j.attempts as number) + 1; }
    return due.map((j) => clone(j) as unknown as JobRow);
  }

  // ------------------------------------------------------------------ test helpers
  seedAccount(id: string, username: string, role = "member") { this.rows("accounts").push({ id, username, role }); }
  all<N extends TableName>(t: N): TableRows[N][] { return this.rows(t).map(clone) as unknown as TableRows[N][]; }
}
