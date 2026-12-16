import { randomUUID } from "node:crypto";
import type { RulesetId } from "@/lib/games/ludo/types";
import type { LudoMatchService } from "./match-service";
import { rulesetEnabled, rulesetVersionFor } from "./settings";
import { fail, type LudoStore, type QueueTicket, type ServiceResult } from "./types";

export type QueueStatus =
  | { state: "idle" }
  | { state: "queued"; ticket: QueueTicket; waiting: number; expiresInMs: number }
  | { state: "matched"; matchId: string };

/**
 * Free public matchmaking. A ticket belongs to exactly one bucket (ruleset, ruleset version, player count);
 * the database claim is bucket-scoped, so Classic and Naija — or two ruleset versions — can never be mixed.
 * No fee is charged and no TRC Coin moves anywhere in this service.
 */
export class LudoMatchmakingService {
  constructor(
    private readonly deps: { store: LudoStore; matches: LudoMatchService; now?: () => number }
  ) {}

  private now(): number {
    return (this.deps.now ?? (() => Date.now()))();
  }

  async join(userId: string, input: { rulesetId: RulesetId; playerCount: number }): Promise<ServiceResult<{ status: QueueStatus }>> {
    const { store } = this.deps;
    if (input.rulesetId !== "classic" && input.rulesetId !== "naija") return fail(400, "BAD_RULESET", "Unknown ruleset");
    if (![2, 3, 4].includes(input.playerCount)) return fail(400, "BAD_PLAYER_COUNT", "Choose 2, 3 or 4 players");
    const settings = await this.deps.matches.settings();
    if (!rulesetEnabled(settings, input.rulesetId)) return fail(403, "RULESET_DISABLED", "This ruleset is currently unavailable");
    if (await store.getSuspension(userId)) return fail(403, "SUSPENDED", "Your Ludo access is suspended");

    const active = await store.findActiveMatchForUser(userId);
    if (active) return { ok: true, status: { state: "matched", matchId: active.id } };
    if (await store.findActiveSeatForUser(userId)) {
      return fail(409, "IN_ROOM", "Leave your private room before joining quick play");
    }

    const now = this.now();
    const version = rulesetVersionFor(input.rulesetId);
    const ticket: QueueTicket = {
      id: randomUUID(),
      userId,
      rulesetId: input.rulesetId,
      rulesetVersion: version,
      playerCount: input.playerCount,
      status: "queued",
      matchId: null,
      enqueuedAtMs: now,
      lastSeenAtMs: now,
      expiresAtMs: now + settings.queueTtlSeconds * 1000,
    };
    const { ticket: stored, inserted } = await store.insertTicket(ticket);
    if (!inserted && (stored.rulesetId !== input.rulesetId || stored.playerCount !== input.playerCount)) {
      return fail(409, "ALREADY_QUEUED", "You are already in another queue; cancel it first");
    }
    await this.tryMatch(input.rulesetId, version, input.playerCount);
    return { ok: true, status: await this.statusFor(userId) };
  }

  async status(userId: string): Promise<ServiceResult<{ status: QueueStatus }>> {
    const t = await this.deps.store.getActiveTicket(userId);
    if (t) {
      // Polling is the keep-alive: an abandoned tab stops extending the ticket and it expires.
      const settings = await this.deps.matches.settings();
      const now = this.now();
      await this.deps.store.updateTicket(t.id, { lastSeenAtMs: now, expiresAtMs: now + settings.queueTtlSeconds * 1000 });
      // Re-attempt in case another player arrived between polls.
      await this.tryMatch(t.rulesetId, t.rulesetVersion, t.playerCount);
    }
    return { ok: true, status: await this.statusFor(userId) };
  }

  private async statusFor(userId: string): Promise<QueueStatus> {
    const { store } = this.deps;
    const ticket = await store.getActiveTicket(userId);
    if (ticket) {
      const buckets = await store.countQueue();
      const waiting =
        buckets.find((b) => b.rulesetId === ticket.rulesetId && b.rulesetVersion === ticket.rulesetVersion && b.playerCount === ticket.playerCount)
          ?.queued ?? 1;
      return { state: "queued", ticket, waiting, expiresInMs: Math.max(0, ticket.expiresAtMs - this.now()) };
    }
    const active = await store.findActiveMatchForUser(userId);
    if (active) return { state: "matched", matchId: active.id };
    return { state: "idle" };
  }

  async cancel(userId: string): Promise<ServiceResult<{ cancelled: boolean }>> {
    const t = await this.deps.store.getActiveTicket(userId);
    if (!t) return { ok: true, cancelled: false };
    await this.deps.store.updateTicket(t.id, { status: "cancelled" });
    return { ok: true, cancelled: true };
  }

  /** Atomically claims a full bucket and creates the match. Safe to call concurrently from any worker. */
  async tryMatch(rulesetId: RulesetId, version: string, playerCount: number): Promise<string | null> {
    const { store, matches } = this.deps;
    const matchId = randomUUID();
    const userIds = await store.claimQueue(rulesetId, version, playerCount, matchId, this.now());
    if (userIds.length !== playerCount) return null;
    try {
      const names = await Promise.all(userIds.map((id) => store.getUser(id)));
      await matches.createMatch({
        kind: "quick",
        rulesetId,
        matchId,
        participants: userIds.map((id, i) => ({ userId: id, displayName: names[i]?.displayName ?? "Player" })),
      });
      return matchId;
    } catch (err) {
      // The tickets were claimed but the match could not be built: put everyone back at the front-ish of
      // the queue instead of stranding them in a match that does not exist.
      console.error("[ludo] match creation failed after claim", err);
      const now = this.now();
      const settings = await matches.settings();
      for (const userId of userIds) {
        await store.insertTicket({
          id: randomUUID(),
          userId,
          rulesetId,
          rulesetVersion: version,
          playerCount,
          status: "queued",
          matchId: null,
          enqueuedAtMs: now,
          lastSeenAtMs: now,
          expiresAtMs: now + settings.queueTtlSeconds * 1000,
        });
      }
      return null;
    }
  }

  /** Housekeeping for the sweeper: expire stale tickets. */
  async sweep(): Promise<{ expired: number }> {
    return { expired: await this.deps.store.expireTickets(this.now()) };
  }
}
