/**
 * Quick-match queue. A bucket is EXACTLY {ruleset id, ruleset version, player count, stake}: players never meet
 * across stakes, rulesets or table sizes, and paid buckets never contain computer players (there are none here at
 * all: server matches are human-only). Stake is escrowed before the ticket exists; a cancelled / expired ticket
 * refunds it.
 */
import { randomUUID } from "node:crypto";
import { BUILTIN_RULESETS } from "@/lib/games/whot/rulesets/presets";
import type { WhotRuleset } from "@/lib/games/whot/rulesets/types";
import { openEntry, reconcilePendingEntry, refundEntry, type LedgerDeps } from "./ledger";
import type { WhotMatchService } from "./match-service";
import { isSuspended, loadSettings, paidPlayGate, validateStake, whotRealValueEnv } from "./settings";
import { StoreConflictError, fail, ok, type MatchRow, type QueueTicketRow, type ServiceResult, type WhotStore } from "./types";

export interface ProfileLookup {
  (userId: string): Promise<{ displayName: string; avatarId: string }>;
}

export interface MatchmakingDeps {
  store: WhotStore;
  matches: WhotMatchService;
  ledger: LedgerDeps;
  profile: ProfileLookup;
  realValue?: () => boolean;
  now?: () => number;
}

export const bucketKey = (rulesetId: string, version: string, players: number, stake: number) => `${rulesetId}|${version}|${players}|${stake}`;

export function resolveRuleset(rulesetId: string, paid: boolean): WhotRuleset | null {
  const r = BUILTIN_RULESETS.find((x) => x.id === rulesetId);
  if (!r) return null;
  if (paid && !r.approvedForPaidCompetitive) return null;
  return r;
}

export type QueueStatus =
  | { state: "idle" }
  | { state: "queued"; ticketId: string; bucketKey: string; stakeTrc: number; playerCount: number; rulesetId: string; waitingForSeconds: number; expiresAt: number; queuedPlayers: number }
  | { state: "matched"; matchId: string };

export class WhotMatchmakingService {
  constructor(private readonly deps: MatchmakingDeps) {}
  private get store() {
    return this.deps.store;
  }
  private now() {
    return (this.deps.now ?? Date.now)();
  }

  async enqueue(userId: string, input: { rulesetId: string; playerCount: number; stake: number; termsAccepted?: boolean }): Promise<ServiceResult<{ status: QueueStatus }>> {
    const now = this.now();
    const settings = await loadSettings(this.store, now);
    if (!settings.enabled) return fail(503, "DISABLED", "TRC Whot Arena is switched off");
    if (await isSuspended(this.store, userId, now)) return fail(403, "SUSPENDED", "Your account is suspended from TRC Whot Arena.");
    const stakeCheck = validateStake(settings, input.stake, { tierOnly: true });
    if (!stakeCheck.ok) return stakeCheck;
    const paid = input.stake > 0;
    if (paid && input.termsAccepted !== true) {
      return fail(400, "TERMS_REQUIRED", "Confirm the TRC Coin matchmaking buy-in is reserved in escrow and the fixed 10% platform commission is deducted before payouts.");
    }
    const ruleset = resolveRuleset(input.rulesetId, paid);
    if (!ruleset) return fail(400, "RULESET_NOT_ALLOWED", paid ? "Only approved rulesets can be played for TRC Coin" : "Unknown ruleset");
    if (!Number.isInteger(input.playerCount) || input.playerCount < ruleset.minPlayers || input.playerCount > Math.min(6, ruleset.maxPlayers)) {
      return fail(400, "INVALID_PLAYER_COUNT", `This ruleset supports ${ruleset.minPlayers}-${ruleset.maxPlayers} players`);
    }
    if (paid) {
      const gate = await paidPlayGate({ store: this.store, realValue: this.deps.realValue ?? whotRealValueEnv, now: this.deps.now }, settings, userId);
      if (!gate.ok) return gate;
    }
    const active = await this.deps.matches.activeMatchFor(userId);
    if (active) return fail(409, "ALREADY_IN_MATCH", `You are already in a live match (${active.id})`);
    const existing = await this.store.one("queueTickets", { userId, status: "queued" });
    if (existing) return fail(409, "ALREADY_QUEUED", "You are already in the queue");

    const ticketId = randomUUID();
    const entry = await openEntry(this.deps.ledger, { userId, sourceType: "queue", sourceId: ticketId, stakeTrc: input.stake });
    if (!entry.ok) return entry;
    const profile = await this.deps.profile(userId);
    const key = bucketKey(ruleset.id, ruleset.version, input.playerCount, input.stake);
    try {
      await this.store.insert("queueTickets", {
        id: ticketId,
        userId,
        bucketKey: key,
        rulesetId: ruleset.id,
        rulesetVersion: ruleset.version,
        playerCount: input.playerCount,
        stakeTrc: input.stake,
        entryId: entry.entry.id,
        status: "queued",
        matchId: null,
        displayName: profile.displayName,
        avatarId: profile.avatarId,
        enqueuedAt: now,
        lastSeenAt: now,
        expiresAt: now + settings.queueTtlSeconds * 1000,
      });
    } catch (err) {
      await refundEntry(this.deps.ledger, entry.entry.id);
      if (err instanceof StoreConflictError) return fail(409, "ALREADY_QUEUED", "You are already in the queue");
      throw err;
    }
    await this.tryMatch(key, ruleset, input.playerCount, input.stake);
    return ok({ status: await this.status(userId) });
  }

  /** Pairs up a bucket. Claim happens first (skip-locked RPC), the match row second; a failure refunds everyone. */
  async tryMatch(key: string, ruleset: WhotRuleset, playerCount: number, stake: number): Promise<MatchRow | null> {
    const matchId = randomUUID();
    const claimed = await this.store.claimQueue(key, playerCount, matchId);
    if (claimed.length < playerCount) return null;
    try {
      return await this.deps.matches.createMatch({
        id: matchId,
        kind: "quick",
        ranked: true,
        title: stake > 0 ? `Quick match · ${stake} TRC` : "Quick match",
        ruleset,
        stake,
        seats: claimed.map((c) => ({ userId: c.userId, displayName: c.displayName, avatarId: c.avatarId, entryId: c.entryId })),
      });
    } catch (err) {
      console.error("[whot] match creation failed after claim", err);
      for (const c of claimed) {
        await this.store.update("queueTickets", { id: c.ticketId }, { status: "expired" });
        if (c.entryId) await refundEntry(this.deps.ledger, c.entryId);
      }
      return null;
    }
  }

  async status(userId: string): Promise<QueueStatus> {
    const now = this.now();
    const live = await this.deps.matches.activeMatchFor(userId);
    if (live) return { state: "matched", matchId: live.id };
    const t = await this.store.one("queueTickets", { userId, status: "queued" });
    if (!t) {
      const recent = await this.store.select("queueTickets", { userId, status: "matched" }, { order: ["enqueuedAt", "desc"], limit: 1 });
      const m = recent[0]?.matchId;
      if (m && recent[0] && now - recent[0].lastSeenAt < 10 * 60_000) {
        const match = await this.store.one("matches", { id: m });
        if (match) return { state: "matched", matchId: match.id };
      }
      return { state: "idle" };
    }
    const settings = await loadSettings(this.store, now);
    // Polling is the keep-alive: a vanished client's ticket expires and is refunded by the sweeper.
    await this.store.update("queueTickets", { id: t.id, status: "queued" }, { lastSeenAt: now, expiresAt: now + settings.queueTtlSeconds * 1000 });
    const peers = await this.store.count("queueTickets", { bucketKey: t.bucketKey, status: "queued" });
    return { state: "queued", ticketId: t.id, bucketKey: t.bucketKey, stakeTrc: t.stakeTrc, playerCount: t.playerCount, rulesetId: t.rulesetId, waitingForSeconds: Math.floor((now - t.enqueuedAt) / 1000), expiresAt: now + settings.queueTtlSeconds * 1000, queuedPlayers: peers };
  }

  async cancel(userId: string): Promise<ServiceResult<{ status: QueueStatus }>> {
    const t = await this.store.one("queueTickets", { userId, status: "queued" });
    if (!t) return ok({ status: await this.status(userId) });
    // CAS: if the ticket was matched in the meantime this update touches nothing and the match wins.
    const [row] = await this.store.update("queueTickets", { id: t.id, status: "queued" }, { status: "cancelled" });
    if (row?.entryId) {
      const r = await refundEntry(this.deps.ledger, row.entryId);
      if (!r.ok) console.error("[whot] queue refund pending", r.message);
    }
    return ok({ status: await this.status(userId) });
  }

  /** Expired tickets, tickets orphaned between claim and match creation, and stuck pending holds. */
  async sweep(): Promise<{ expired: number; recovered: number; reconciled: number }> {
    const now = this.now();
    let expired = 0;
    let recovered = 0;
    let reconciled = 0;
    for (const t of await this.store.select("queueTickets", { status: "queued", expiresAt: { lt: now } })) {
      const [row] = await this.store.update("queueTickets", { id: t.id, status: "queued" }, { status: "expired" });
      if (row) {
        expired += 1;
        if (row.entryId) await refundEntry(this.deps.ledger, row.entryId);
      }
    }
    for (const t of await this.store.select("queueTickets", { status: "matched", lastSeenAt: { lt: now - 60_000 } })) {
      if (!t.matchId) continue;
      const match = await this.store.one("matches", { id: t.matchId });
      if (match) continue;
      // Claimed, but the match row was never created (crash): give the stake back.
      const [row] = await this.store.update("queueTickets", { id: t.id, status: "matched" }, { status: "expired" });
      if (row?.entryId) {
        await refundEntry(this.deps.ledger, row.entryId);
        recovered += 1;
      }
    }
    for (const e of await this.store.select("entries", { status: "pending", createdAt: { lt: now - 60_000 } })) {
      const r = await reconcilePendingEntry(this.deps.ledger, e);
      if (r.ok || r.code === "INSUFFICIENT_FUNDS") reconciled += 1;
    }
    return { expired, recovered, reconciled };
  }

  /** Public, aggregate-only lobby numbers (no user identities). */
  async lobby(): Promise<{ buckets: { rulesetId: string; playerCount: number; stakeTrc: number; queued: number }[] }> {
    const now = this.now();
    const tickets = await this.store.select("queueTickets", { status: "queued", expiresAt: { gt: now } });
    const map = new Map<string, { rulesetId: string; playerCount: number; stakeTrc: number; queued: number }>();
    for (const t of tickets) {
      const cur = map.get(t.bucketKey) ?? { rulesetId: t.rulesetId, playerCount: t.playerCount, stakeTrc: t.stakeTrc, queued: 0 };
      cur.queued += 1;
      map.set(t.bucketKey, cur);
    }
    return { buckets: [...map.values()] };
  }
}

export type { QueueTicketRow };
