import { test } from "vitest";
import assert from "node:assert/strict";
import { WhotProfileService } from "./profile-service";
import { StoreConflictError, type PreferenceRow, type WhotStore } from "./types";

function makeService() {
  const rows = new Map<string, PreferenceRow>();
  const store = {
    one: async (_table: string, where: { userId: string }) => rows.get(where.userId) ?? null,
    insert: async (_table: string, row: Partial<PreferenceRow>) => {
      if (!row.userId) throw new Error("userId required");
      if (rows.has(row.userId)) throw new StoreConflictError();
      const next: PreferenceRow = {
        userId: row.userId,
        data: row.data ?? {},
        highestAiLevel: row.highestAiLevel ?? 1,
        updatedAt: row.updatedAt ?? 0,
      };
      rows.set(row.userId, next);
      return next;
    },
    update: async (_table: string, where: { userId: string; updatedAt: number }, patch: Partial<PreferenceRow>) => {
      const previous = rows.get(where.userId);
      if (!previous || previous.updatedAt !== where.updatedAt) return [];
      const next: PreferenceRow = { ...previous, ...patch, userId: where.userId };
      rows.set(where.userId, next);
      return [next];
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


test("WHOT practice ladder keeps concurrent unique results with compare-and-set writes", async () => {
  const { service } = makeService();
  const [first, second] = await Promise.all([
    service.recordPracticeResult("member-concurrent", { level: 1, won: true, matchId: "concurrent-a" }),
    service.recordPracticeResult("member-concurrent", { level: 1, won: false, matchId: "concurrent-b" }),
  ]);

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  const latest = await service.getPreferences("member-concurrent");
  assert.equal(latest.highestAiLevel, 1);
  assert.equal(latest.aiPracticeProgress.gamesPlayed, 2);
  assert.equal(latest.aiPracticeProgress.wins, 1);
  assert.equal(latest.aiPracticeProgress.processedMatchIds.length, 2);
});


test("legacy 20-tier WHOT unlock data resets to Level 1 for the five-level ladder", async () => {
  const { service, rows } = makeService();
  await (rows as Map<string, PreferenceRow>).set("legacy-member", {
    userId: "legacy-member",
    data: {},
    highestAiLevel: 18,
    updatedAt: 100,
  });

  const profile = await service.getPreferences("legacy-member");
  assert.equal(profile.highestAiLevel, 1);
  assert.deepEqual(
    {
      version: profile.aiPracticeProgress.version,
      level: profile.aiPracticeProgress.level,
      gamesPlayed: profile.aiPracticeProgress.gamesPlayed,
    },
    { version: 1, level: 1, gamesPlayed: 0 },
  );

  const firstResult = await service.recordPracticeResult("legacy-member", {
    level: 1,
    won: true,
    matchId: "legacy-reset-first-game",
  });
  assert.equal(firstResult.ok, true);
  const saved = rows.get("legacy-member");
  assert.equal(saved?.highestAiLevel, 1);
});
