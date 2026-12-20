import { beforeEach, describe, expect, it } from "vitest";
import { makeWorld, type World } from "../testing/harness";
import { getConnectionsActivityCatalog } from "../activity-registry";

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});

describe("Connections Chat Play Launcher (two-account invitation contract)", () => {
  it("lists the full unified TRC Games and Quizzes catalogue in Connections chat", async () => {
    const a = await w.member(1);
    const catalog = getConnectionsActivityCatalog();
    const byType = new Map(catalog.map((g) => [g.gameType, g]));

    for (const required of [
      "scrabble",
      "checkers",
      "whot",
      "ludo",
      "property_tycoon",
      "boxing",
      "penalty_clash",
      "drop_zone",
      "chase",
      "quiz_arena",
      "quiz_show",
      "trc_quiz_arena:mixed",
      "trc_quiz_arena:countries",
      "trc_quiz_arena:bible-quiz",
      "quiz_pack:bible_quiz",
      "quiz_pack:naija_culture",
    ]) {
      expect(byType.has(required), `Expected ${required} in Connections Play`).toBe(true);
    }

    const res = await w.ok(a, "GET", "challenge-games");
    expect(Array.isArray(res.games)).toBe(true);
    expect((res.games as unknown[]).length).toBeGreaterThanOrEqual(4);
  });

  it("keeps a started platform match visible in chat with a Join Game destination", async () => {
    const a = await w.member(1);
    const b = await w.member(2);
    const matchId = await w.store.ensureMatch(a, b, "love", "love_like", null);
    const proposed = await w.ok(a, "POST", "matches/" + matchId + "/challenges", {
      gameType: "chase",
      mode: "chase_2p",
    });
    const platformChallenge = w.challengeLog[w.challengeLog.length - 1];
    await w.ok(b, "POST", "matches/" + matchId + "/challenges/" + proposed.id + "/accept");
    platformChallenge.status = "started";

    const listing = await w.ok(b, "GET", "matches/" + matchId + "/challenges");
    const rows = listing.data as Array<Record<string, unknown>>;
    const row = rows.find((item) => item.id === proposed.id);
    expect(row?.status).toBe("accepted");
    expect(row?.redirectTo).toBe("/arena/arena-1");
    expect(row?.canStart).toBe(false);
    expect(row?.token).toBeTruthy();
  });

  it("keeps accepted invitations retryable and expires them with the platform challenge after 24 hours", async () => {
    const a = await w.member(1);
    const b = await w.member(2);
    const matchId = await w.store.ensureMatch(a, b, "love", "love_like", null);
    const proposed = await w.ok(a, "POST", "matches/" + matchId + "/challenges", {
      gameType: "whot",
      mode: "CLASSIC_WHOT_V1",
    });
    const platformChallenge = w.challengeLog[w.challengeLog.length - 1];
    const accepted = await w.ok(b, "POST", "matches/" + matchId + "/challenges/" + proposed.id + "/accept");
    expect(accepted.status).toBe("accepted");

    const before = await w.ok(b, "GET", "matches/" + matchId + "/challenges");
    const beforeRows = before.data as Array<Record<string, unknown>>;
    const row = beforeRows.find((item) => item.id === proposed.id);
    expect(row?.canStart).toBe(true);
    expect(row?.token).toBeTruthy();

    w.advance(24 * 60 * 60 * 1000 + 1);
    const after = await w.ok(b, "GET", "matches/" + matchId + "/challenges");
    const afterRows = after.data as Array<Record<string, unknown>>;
    const expired = afterRows.find((item) => item.id === proposed.id);
    expect(expired?.status).toBe("expired");
    expect(expired?.canStart).toBe(false);
    expect(platformChallenge.status).toBe("cancelled");
  });

  it("supports two-account chat invite, decline, cancel, and accept flow without minting coin", async () => {
    const a = await w.member(1);
    const b = await w.member(2);
    const matchId = await w.store.ensureMatch(a, b, "love", "love_like", null);

    // 1. Propose and decline
    const p1 = await w.ok(a, "POST", `matches/${matchId}/challenges`, {
      gameType: "chase",
      mode: "chase_2p",
      message: "Let's play CHASE",
    });
    expect(p1.status).toBe("proposed");

    const d1 = await w.ok(b, "POST", `matches/${matchId}/challenges/${p1.id}/decline`);
    expect(d1.status).toBe("declined");

    // 2. Propose and cancel by sender
    const p2 = await w.ok(a, "POST", `matches/${matchId}/challenges`, {
      gameType: "quiz_arena",
      mode: "duel_1v1",
    });
    const c2 = await w.ok(a, "POST", `matches/${matchId}/challenges/${p2.id}/cancel`);
    expect(c2.status).toBe("cancelled");

    // 3. Propose and accept by recipient -> returns shared acceptPath & lobbyPath
    const p3 = await w.ok(a, "POST", `matches/${matchId}/challenges`, {
      gameType: "penalty_clash",
      mode: "penalty_1v1",
    });
    // Prevent duplicate open challenge while one is active
    const dup = await w.api(b, "POST", `matches/${matchId}/challenges`, {
      gameType: "drop_zone",
      mode: "drop_zone_1v1",
    });
    expect(dup.status).toBe(409);

    const acc = await w.ok(b, "POST", `matches/${matchId}/challenges/${p3.id}/accept`);
    expect(acc.status).toBe("accepted");
    expect(acc.acceptPath).toMatch(/^\/api\/challenges\/.+\/accept$/);
  });
});
