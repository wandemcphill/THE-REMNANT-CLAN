import { test } from "vitest";
import assert from "node:assert/strict";
import { WhotProfileService } from "./profile-service";
import type { PreferenceRow, WhotStore } from "./types";

function makeService() {
  const rows = new Map<string, PreferenceRow>();
  const store = {
    one: async (_table: string, where: { userId: string }) => rows.get(where.userId) ?? null,
    upsert: async (_table: string, row: Partial<PreferenceRow>) => {
      if (!row.userId) throw new Error("userId required");
      const previous = rows.get(row.userId);
      const next = {
        userId: row.userId,
        data: row.data ?? previous?.data ?? {},
        highestAiLevel: row.highestAiLevel ?? previous?.highestAiLevel ?? 1,
        updatedAt: row.updatedAt ?? previous?.updatedAt ?? 0,
      };
      rows.set(row.userId, next);
      return next;
    },
  } as unknown as WhotStore;
  return { service: new WhotProfileService(store, async () => null), rows };
}

test("WHOT practice ladder advances after at least three wins in five unique games", async () => {
  const { service, rows } = makeService();
  const results = [true, false, true, false, true];
  let last: Awaited<ReturnType<typeof service.recordPracticeResult>> | null = null;

  for (let i = 0; i < results.length; i += 1) {
    last = await service.recordPracticeResult("member-1", {
      level: 1,
      won: results[i],
      matchId: `practice-win-${i + 1}`,
    });
    assert.equal(last.ok, true);
  }

  assert.ok(last?.ok);
  if (!last?.ok) return;
  assert.equal(last.promoted, true);
  assert.equal(last.challengeReset, false);
  assert.equal(last.highestAiLevel, 2);
  assert.deepEqual(
    {
      level: last.aiPracticeProgress.level,
      gamesPlayed: last.aiPracticeProgress.gamesPlayed,
      wins: last.aiPracticeProgress.wins,
    },
    { level: 2, gamesPlayed: 0, wins: 0 },
  );

  const saved = rows.get("member-1");
  assert.equal(saved?.highestAiLevel, 2);
});

test("WHOT practice ladder resets a five-game challenge with fewer than three wins", async () => {
  const { service, rows } = makeService();
  const results = [true, false, true, false, false];
  let last: Awaited<ReturnType<typeof service.recordPracticeResult>> | null = null;

  for (let i = 0; i < results.length; i += 1) {
    last = await service.recordPracticeResult("member-2", {
      level: 1,
      won: results[i],
      matchId: `practice-reset-${i + 1}`,
    });
    assert.equal(last.ok, true);
  }

  assert.ok(last?.ok);
  if (!last?.ok) return;
  assert.equal(last.promoted, false);
  assert.equal(last.challengeReset, true);
  assert.equal(last.highestAiLevel, 1);
  assert.deepEqual(
    {
      level: last.aiPracticeProgress.level,
      gamesPlayed: last.aiPracticeProgress.gamesPlayed,
      wins: last.aiPracticeProgress.wins,
    },
    { level: 1, gamesPlayed: 0, wins: 0 },
  );
  assert.equal(rows.get("member-2")?.highestAiLevel, 1);
});

test("WHOT practice ladder counts a completed match only once", async () => {
  const { service } = makeService();
  const first = await service.recordPracticeResult("member-3", {
    level: 1,
    won: true,
    matchId: "duplicate-practice-match",
  });
  const replay = await service.recordPracticeResult("member-3", {
    level: 1,
    won: true,
    matchId: "duplicate-practice-match",
  });

  assert.equal(first.ok, true);
  assert.equal(replay.ok, true);
  if (!first.ok || !replay.ok) return;
  assert.equal(replay.replayed, true);
  assert.equal(replay.aiPracticeProgress.gamesPlayed, 1);
  assert.equal(replay.aiPracticeProgress.wins, 1);
});

test("WHOT practice ladder rejects levels outside the five-level progression", async () => {
  const { service } = makeService();
  const result = await service.recordPracticeResult("member-4", {
    level: 6,
    won: true,
    matchId: "invalid-level",
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "INVALID_LEVEL");
});
