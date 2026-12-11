/**
 * Multi-account Quiz Arena evidence without flipping production env.
 *
 * Pattern: in-memory rehearsal queue + InMemoryArenaStore
 * Lifecycle: queue → match → complete (or cancel / timeout) → requeue
 *
 * Live Render still needs owner-set TRC_ARENA_DB_ENABLED=1 + TRC_ARENA_RNG_SALT.
 * Disposable PG covers the same assignment release contract in
 * scripts/db/arena-queue-claim.test.mjs.
 */

import { describe, expect, it } from "vitest";
import { RehearsalArenaQueue } from "@/lib/arena/rehearsal-queue";
import {
  ArenaServerService,
  InMemoryArenaStore,
  type ArenaMatchLifecycleStatus,
} from "@/lib/arena/server-service";
import type { MatchmakingQueueMode } from "@/lib/arena/matchmaking-leaderboards";

const SALT = "rehearsal-multi-account-salt";

async function playQuizToCompletion(input: {
  service: ArenaServerService;
  matchId: string;
  participantIds: readonly string[];
  startMs: number;
}): Promise<number> {
  let t = input.startMs;
  for (;;) {
    const record = await input.service.getMatchRecord(input.matchId);
    expect(record).toBeTruthy();
    if (!record || record.engine.gameType !== "quiz_arena") {
      throw new Error("expected quiz_arena engine");
    }
    if (record.status === "completed" || record.engine.state.phase === "completed") {
      return t;
    }
    expect(record.status).toBe("live");
    expect(record.engine.state.phase).toBe("round_open");
    const round = record.engine.state.roundIndex;
    const correct = record.engine.state.questions[round].correctIndex;

    let lastStatus: ArenaMatchLifecycleStatus = record.status;
    for (const userId of input.participantIds) {
      if (record.engine.state.eliminatedUserIds.includes(userId)) continue;
      const result = await input.service.dispatchCommand({
        matchId: input.matchId,
        clientActionId: `${userId}-r${round}-${t}`,
        occurredAtMs: t,
        action: {
          gameType: "quiz_arena",
          type: "submit_answer",
          userId,
          selectedIndex: correct,
        },
      });
      lastStatus = result.status;
      t += 250;
    }

    if (lastStatus === "completed") return t;
    t += 500;
  }
}

async function runQueuedLifecycle(input: {
  mode: MatchmakingQueueMode;
  accounts: readonly string[];
}): Promise<void> {
  const queue = new RehearsalArenaQueue();
  const service = new ArenaServerService(new InMemoryArenaStore());
  let now = 10_000;

  // One account alone stays queued.
  const first = await queue.joinAndMaybeMatch({
    userId: input.accounts[0],
    mode: input.mode,
    nowMs: now,
    serverRngSalt: SALT,
    service,
  });
  expect(first.status).toBe("queued");

  // Remaining accounts fill the group and create a live match.
  let matchId: string | undefined;
  for (let i = 1; i < input.accounts.length; i += 1) {
    now += 100;
    const result = await queue.joinAndMaybeMatch({
      userId: input.accounts[i],
      mode: input.mode,
      nowMs: now,
      serverRngSalt: SALT,
      service,
    });
    if (i < input.accounts.length - 1) {
      expect(result.status).toBe("queued");
    } else {
      expect(result.status).toBe("matched");
      matchId = result.matchId;
    }
  }
  expect(matchId).toBeTruthy();
  if (!matchId) return;

  for (const userId of input.accounts) {
    expect(queue.statusFor(userId, now).status).toBe("matched");
    expect(queue.statusFor(userId, now).matchId).toBe(matchId);
  }

  // Live hold: a second join while the match is live returns the same matchId.
  now += 1_000;
  const blocked = await queue.joinAndMaybeMatch({
    userId: input.accounts[0],
    mode: input.mode,
    nowMs: now,
    serverRngSalt: SALT,
    service,
  });
  expect(blocked).toEqual({ status: "matched", matchId });

  now = await playQuizToCompletion({
    service,
    matchId,
    participantIds: input.accounts,
    startMs: now + 500,
  });

  const done = await service.getMatchRecord(matchId);
  expect(done?.status).toBe("completed");
  await queue.syncFromService(service, matchId);
  for (const userId of input.accounts) {
    expect(queue.statusFor(userId, now).status).toBe("idle");
  }

  // Requeue: same accounts form a second match.
  now += 5_000;
  let secondMatchId: string | undefined;
  for (let i = 0; i < input.accounts.length; i += 1) {
    now += 100;
    const result = await queue.joinAndMaybeMatch({
      userId: input.accounts[i],
      mode: input.mode,
      nowMs: now,
      serverRngSalt: SALT,
      service,
    });
    if (i < input.accounts.length - 1) {
      expect(result.status).toBe("queued");
    } else {
      expect(result.status).toBe("matched");
      secondMatchId = result.matchId;
    }
  }
  expect(secondMatchId).toBeTruthy();
  expect(secondMatchId).not.toBe(matchId);

  for (const userId of input.accounts) {
    expect(queue.activeMatch(userId, now)).toBe(secondMatchId);
  }
}

describe("Arena rehearsal multi-account (queue → match → complete → requeue)", () => {
  it("runs Quiz Arena 1v1 through complete and a second queue", async () => {
    await runQueuedLifecycle({
      mode: "duel_1v1",
      accounts: ["acct-a", "acct-b"],
    });
  });

  it("runs Quiz Arena three-player through complete and a second queue", async () => {
    await runQueuedLifecycle({
      mode: "three_player",
      accounts: ["acct-x", "acct-y", "acct-z"],
    });
  });

  it("cancels a stuck live match and lets both accounts requeue", async () => {
    const queue = new RehearsalArenaQueue();
    const service = new ArenaServerService(new InMemoryArenaStore());
    let now = 20_000;

    await queue.joinAndMaybeMatch({
      userId: "c1",
      mode: "duel_1v1",
      nowMs: now,
      serverRngSalt: SALT,
      service,
    });
    now += 50;
    const matched = await queue.joinAndMaybeMatch({
      userId: "c2",
      mode: "duel_1v1",
      nowMs: now,
      serverRngSalt: SALT,
      service,
    });
    expect(matched.status).toBe("matched");
    const matchId = matched.matchId!;
    expect(queue.activeMatch("c1", now)).toBe(matchId);

    const cancel = await service.cancelMatch({
      matchId,
      reason: "stuck_live_rehearsal",
      clientActionId: "cancel-stuck",
    });
    expect(cancel.cancelledNow || cancel.alreadyTerminal).toBe(true);
    expect(cancel.status).toBe("cancelled");
    await queue.syncFromService(service, matchId);
    expect(queue.statusFor("c1", now).status).toBe("idle");
    expect(queue.statusFor("c2", now).status).toBe("idle");

    now += 1_000;
    await queue.joinAndMaybeMatch({
      userId: "c1",
      mode: "duel_1v1",
      nowMs: now,
      serverRngSalt: SALT,
      service,
    });
    now += 50;
    const again = await queue.joinAndMaybeMatch({
      userId: "c2",
      mode: "duel_1v1",
      nowMs: now,
      serverRngSalt: SALT,
      service,
    });
    expect(again.status).toBe("matched");
    expect(again.matchId).not.toBe(matchId);
  });

  it("finishes a timed-out round via snapshot and releases for requeue", async () => {
    const queue = new RehearsalArenaQueue();
    const service = new ArenaServerService(new InMemoryArenaStore());
    let now = 30_000;

    await queue.joinAndMaybeMatch({
      userId: "t1",
      mode: "duel_1v1",
      nowMs: now,
      serverRngSalt: SALT,
      service,
    });
    now += 50;
    const matched = await queue.joinAndMaybeMatch({
      userId: "t2",
      mode: "duel_1v1",
      nowMs: now,
      serverRngSalt: SALT,
      service,
    });
    const matchId = matched.matchId!;
    const live = await service.getMatchRecord(matchId);
    expect(live?.engine.gameType).toBe("quiz_arena");
    if (live?.engine.gameType !== "quiz_arena") return;

    // Answer one question as t1 only; leave t2 hanging past roundClosesAtMs.
    // Multi-question queued builds use 5 rounds — force timeouts until completed.
    let t = now + 1_000;
    for (let guard = 0; guard < 12; guard += 1) {
      const record = await service.getMatchRecord(matchId);
      if (!record || record.engine.gameType !== "quiz_arena") break;
      if (record.status === "completed") break;

      if (record.engine.state.phase === "round_open") {
        const already = record.engine.state.submissions["t1"];
        if (!already) {
          await service.dispatchCommand({
            matchId,
            clientActionId: `t1-partial-${guard}`,
            occurredAtMs: t,
            action: {
              gameType: "quiz_arena",
              type: "submit_answer",
              userId: "t1",
              selectedIndex: record.engine.state.questions[record.engine.state.roundIndex].correctIndex,
            },
          });
          t += 200;
        }
        const closesAt = record.engine.state.roundClosesAtMs;
        const snap = await service.getViewerSnapshot({
          matchId,
          nowMs: Math.max(t, closesAt + 1),
          mode: "low_data",
          viewerRole: "contestant",
          viewerUserId: "t1",
        });
        t = Math.max(t, closesAt + 1) + 500;
        if (snap.snapshot.status === "completed") break;
      } else {
        t += 500;
      }
    }

    const finished = await service.getMatchRecord(matchId);
    expect(finished?.status).toBe("completed");
    await queue.syncFromService(service, matchId);
    expect(queue.statusFor("t1", t).status).toBe("idle");
    expect(queue.statusFor("t2", t).status).toBe("idle");

    t += 1_000;
    await queue.joinAndMaybeMatch({
      userId: "t1",
      mode: "duel_1v1",
      nowMs: t,
      serverRngSalt: SALT,
      service,
    });
    t += 50;
    const requeued = await queue.joinAndMaybeMatch({
      userId: "t2",
      mode: "duel_1v1",
      nowMs: t,
      serverRngSalt: SALT,
      service,
    });
    expect(requeued.status).toBe("matched");
    expect(requeued.matchId).not.toBe(matchId);
  });

  it("restores tickets when match create fails without RNG salt", async () => {
    const queue = new RehearsalArenaQueue();
    const service = new ArenaServerService(new InMemoryArenaStore());
    const now = 40_000;

    await queue.joinAndMaybeMatch({
      userId: "s1",
      mode: "duel_1v1",
      nowMs: now,
      serverRngSalt: SALT,
      service,
    });
    await expect(
      queue.joinAndMaybeMatch({
        userId: "s2",
        mode: "duel_1v1",
        nowMs: now + 50,
        serverRngSalt: "   ",
        service,
      })
    ).rejects.toThrow(/TRC_ARENA_RNG_SALT/);

    expect(queue.statusFor("s1", now + 50).status).toBe("queued");
    expect(queue.statusFor("s2", now + 50).status).toBe("queued");
    expect(queue.activeMatch("s1", now + 50)).toBeNull();
  });

});

