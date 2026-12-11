/**
 * In-memory Arena queue for local rehearsal / Vitest multi-account evidence.
 *
 * Mirrors the durable ticket + assignment contract exercised by
 * `scripts/db/arena-queue-claim.test.mjs` (claim hold, terminal release, requeue)
 * without touching Postgres or flipping `TRC_ARENA_DB_ENABLED`.
 *
 * Production Render still requires owner-set `TRC_ARENA_DB_ENABLED=1` and
 * `TRC_ARENA_RNG_SALT` — this module is never a production store.
 */

import { randomUUID } from "node:crypto";
import {
  buildQueuedQuizMatch,
  claimKeepsEveryTicket,
  groupForUser,
  SERVER_QUEUE_RATING,
} from "@/lib/arena/queue-match";
import type { MatchmakingQueueMode, QueueTicket } from "@/lib/arena/matchmaking-leaderboards";
import type { ArenaMatchLifecycleStatus, ArenaServerService } from "@/lib/arena/server-service";

export type RehearsalQueueStatus = "idle" | "queued" | "matched";

export interface RehearsalQueueTicket {
  userId: string;
  mode: MatchmakingQueueMode;
  collectionId: string;
  rating: number;
  enqueuedAtMs: number;
}

export interface RehearsalQueueAssignment {
  userId: string;
  matchId: string;
  assignedAtMs: number;
}

const IN_FLIGHT_GRACE_MS = 30_000;

export class RehearsalArenaQueue {
  private readonly tickets = new Map<string, RehearsalQueueTicket>();
  private readonly assignments = new Map<string, RehearsalQueueAssignment>();
  private readonly matchStatus = new Map<string, ArenaMatchLifecycleStatus>();

  enqueue(input: {
    userId: string;
    mode: MatchmakingQueueMode;
    collectionId?: string;
    nowMs: number;
  }): RehearsalQueueTicket {
    const existing = this.tickets.get(input.userId);
    const collectionId = (input.collectionId ?? "global").trim() || "global";
    if (
      existing &&
      existing.mode === input.mode &&
      existing.collectionId === collectionId
    ) {
      return { ...existing };
    }
    const ticket: RehearsalQueueTicket = {
      userId: input.userId,
      mode: input.mode,
      collectionId,
      rating: SERVER_QUEUE_RATING,
      enqueuedAtMs: input.nowMs,
    };
    this.tickets.set(input.userId, ticket);
    return { ...ticket };
  }

  leave(userId: string): void {
    this.tickets.delete(userId);
  }

  /** Live / scheduled / fresh in-flight only — finished matches release. */
  activeMatch(userId: string, nowMs: number): string | null {
    const assignment = this.assignments.get(userId);
    if (!assignment) return null;
    const status = this.matchStatus.get(assignment.matchId);
    if (status === "completed" || status === "cancelled") {
      this.releaseMatch(assignment.matchId);
      return null;
    }
    if (status === "scheduled" || status === "live") {
      return assignment.matchId;
    }
    // Missing match row: keep fresh claims, drop stale ones (mirrors 20261279).
    if (nowMs - assignment.assignedAtMs > IN_FLIGHT_GRACE_MS) {
      this.assignments.delete(userId);
      return null;
    }
    return assignment.matchId;
  }

  statusFor(userId: string, nowMs: number): {
    status: RehearsalQueueStatus;
    matchId?: string;
    ticket?: RehearsalQueueTicket;
  } {
    const held = this.activeMatch(userId, nowMs);
    if (held) return { status: "matched", matchId: held };
    const ticket = this.tickets.get(userId);
    if (!ticket) return { status: "idle" };
    return { status: "queued", ticket: { ...ticket } };
  }

  setMatchStatus(matchId: string, status: ArenaMatchLifecycleStatus): void {
    this.matchStatus.set(matchId, status);
    if (status === "completed" || status === "cancelled") {
      this.releaseMatch(matchId);
    }
  }

  releaseMatch(matchId: string): void {
    for (const [userId, assignment] of this.assignments) {
      if (assignment.matchId === matchId) this.assignments.delete(userId);
    }
  }

  /**
   * Attempt to pair the caller with waiting tickets, claim the group, and
   * register a live Quiz Arena match on the rehearsal service.
   */
  async joinAndMaybeMatch(input: {
    userId: string;
    mode: MatchmakingQueueMode;
    collectionId?: string;
    nowMs: number;
    serverRngSalt: string;
    service: ArenaServerService;
    matchId?: string;
  }): Promise<{ status: RehearsalQueueStatus; matchId?: string; ticket?: RehearsalQueueTicket }> {
    const held = this.activeMatch(input.userId, input.nowMs);
    if (held) return { status: "matched", matchId: held };

    this.enqueue({
      userId: input.userId,
      mode: input.mode,
      collectionId: input.collectionId,
      nowMs: input.nowMs,
    });

    const waiting = Array.from(this.tickets.values()).filter(
      (ticket) =>
        ticket.mode === input.mode &&
        ticket.collectionId === (input.collectionId?.trim() || "global")
    ) as QueueTicket[];

    const group = groupForUser(waiting, input.userId, input.nowMs);
    if (!group) {
      return this.statusFor(input.userId, input.nowMs);
    }

    const claimed = group.participantIds.map((userId) => {
      const ticket = this.tickets.get(userId);
      if (!ticket) throw new Error(`Missing ticket for matched user ${userId}`);
      return { userId, enqueuedAtMs: ticket.enqueuedAtMs };
    });
    const waitingSnap = waiting.map((ticket) => ({
      userId: ticket.userId,
      enqueuedAtMs: ticket.enqueuedAtMs,
    }));
    if (!claimKeepsEveryTicket(waitingSnap, claimed)) {
      return this.statusFor(input.userId, input.nowMs);
    }

    // Live assignment blocks a second claim for any member (durable PK semantics).
    // Never redirect the caller into a different member's active match.
    for (const member of claimed) {
      const existing = this.activeMatch(member.userId, input.nowMs);
      if (existing) {
        this.tickets.delete(member.userId);
        if (member.userId === input.userId) {
          return { status: "matched", matchId: existing };
        }
        return this.statusFor(input.userId, input.nowMs);
      }
    }

    const matchId = input.matchId ?? randomUUID();
    for (const member of claimed) {
      this.tickets.delete(member.userId);
      this.assignments.set(member.userId, {
        userId: member.userId,
        matchId,
        assignedAtMs: input.nowMs,
      });
    }

    try {
      const built = buildQueuedQuizMatch({
        mode: input.mode,
        participantIds: group.participantIds,
        serverRngSalt: input.serverRngSalt,
        nowMs: input.nowMs,
        matchId,
      });
      await input.service.registerMatch({
        matchId: built.matchId,
        status: "live",
        broadcastDelayMs: 0,
        initialEngine: built.initialEngine,
        initialEvents: built.initialEvents,
      });
      this.matchStatus.set(matchId, "live");
    } catch (err) {
      // Restore tickets and drop the in-flight claim (mirrors restore_queue_group).
      this.releaseMatch(matchId);
      this.matchStatus.delete(matchId);
      for (const member of claimed) {
        const prior = waiting.find((ticket) => ticket.userId === member.userId);
        if (prior) {
          this.tickets.set(member.userId, {
            userId: prior.userId,
            mode: prior.mode,
            collectionId: prior.collectionId,
            rating: prior.rating,
            enqueuedAtMs: prior.enqueuedAtMs,
          });
        }
      }
      throw err;
    }

    return { status: "matched", matchId };
  }

  /** Sync assignment release from the authoritative match record status. */
  syncFromService(
    service: ArenaServerService,
    matchId: string
  ): Promise<ArenaMatchLifecycleStatus | null> {
    return service.getMatchRecord(matchId).then((record) => {
      if (!record) return null;
      this.setMatchStatus(matchId, record.status);
      return record.status;
    });
  }
}
