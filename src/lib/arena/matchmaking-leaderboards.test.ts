import { describe, expect, it } from "vitest";
import {
  MatchmakingQueue,
  PrivateRoomRegistry,
  computeArenaLeaderboard,
  type MatchScoreSample,
} from "@/lib/arena/matchmaking-leaderboards";

describe("MatchmakingQueue & PrivateRoomRegistry", () => {
  it("pairs 1v1 and 3-player groups within expanding skill bands and blocks duplicate tickets", () => {
    const queue = new MatchmakingQueue();
    queue.enqueue({
      userId: "u-1",
      rating: 1200,
      mode: "duel_1v1",
      collectionId: "naija_quiz",
      enqueuedAtMs: 1_000,
    });
    expect(() =>
      queue.enqueue({
        userId: "u-1",
        rating: 1200,
        mode: "duel_1v1",
        collectionId: "naija_quiz",
        enqueuedAtMs: 1_100,
      })
    ).toThrow(/already queued/);

    // Far rating gap initially waits
    queue.enqueue({
      userId: "u-2",
      rating: 1650,
      mode: "duel_1v1",
      collectionId: "naija_quiz",
      enqueuedAtMs: 1_500,
    });
    expect(queue.matchReadyGroups(2_000)).toHaveLength(0);

    // After 30s wait window widens to pair u-1 and u-2
    const paired1v1 = queue.matchReadyGroups(32_000);
    expect(paired1v1).toHaveLength(1);
    expect(paired1v1[0].participantIds).toEqual(["u-1", "u-2"]);
    expect(queue.size()).toBe(0);

    // 3-player match pairing
    queue.enqueue({ userId: "p1", rating: 1000, mode: "three_player", collectionId: "global", enqueuedAtMs: 5_000 });
    queue.enqueue({ userId: "p2", rating: 1050, mode: "three_player", collectionId: "global", enqueuedAtMs: 5_100 });
    expect(queue.matchReadyGroups(6_000)).toHaveLength(0);
    queue.enqueue({ userId: "p3", rating: 1080, mode: "three_player", collectionId: "global", enqueuedAtMs: 5_200 });
    const paired3p = queue.matchReadyGroups(6_000);
    expect(paired3p).toHaveLength(1);
    expect(paired3p[0].participantIds).toEqual(["p1", "p2", "p3"]);
  });

  it("pairs closest skill ratings inside allowed spread instead of purely first-in-line", () => {
    const queue = new MatchmakingQueue();
    queue.enqueue({ userId: "anchor", rating: 1500, mode: "duel_1v1", collectionId: "global", enqueuedAtMs: 1_000 });
    queue.enqueue({ userId: "wider", rating: 1620, mode: "duel_1v1", collectionId: "global", enqueuedAtMs: 1_100 });
    queue.enqueue({ userId: "closest", rating: 1510, mode: "duel_1v1", collectionId: "global", enqueuedAtMs: 1_200 });

    const matched = queue.matchReadyGroups(2_000);
    expect(matched).toHaveLength(1);
    expect(matched[0].participantIds).toEqual(["anchor", "closest"]);
    expect(queue.size()).toBe(1);
  });

  it("manages private friend rooms with 6-character invite codes and host-only start lock", () => {
    const rooms = new PrivateRoomRegistry();
    const created = rooms.createRoom({
      roomId: "room-1",
      hostUserId: "host-a",
      collectionId: "naija_quiz",
      maxPlayers: 3,
      inviteSeed: "seed-room-1",
      createdAtMs: 10_000,
    });
    expect(created.code).toMatch(/^[A-Z2-9]{6}$/);

    const joined = rooms.joinByCode(created.code.toLowerCase(), "friend-b");
    expect(joined.participantIds).toEqual(["host-a", "friend-b"]);

    expect(() => rooms.lockRoomForStart(created.code, "friend-b")).toThrow(/Only the room host/);
    const locked = rooms.lockRoomForStart(created.code, "host-a");
    expect(locked.status).toBe("locked");
    expect(() => rooms.joinByCode(created.code, "friend-c")).toThrow(/already locked/);
  });
});

describe("computeArenaLeaderboard", () => {
  const refNow = Date.UTC(2026, 11, 10, 18, 0, 0);
  const SAMPLES: MatchScoreSample[] = [
    {
      userId: "ng-fast",
      countryCode: "NG",
      categories: ["naija_quiz", "history"],
      points: 300,
      correctAnswers: 3,
      totalQuestions: 4,
      totalResponseMs: 8_000,
      completedAtMs: refNow - 3_600_000,
    },
    {
      userId: "ng-accurate",
      countryCode: "NG",
      categories: ["naija_quiz", "nollywood"],
      points: 300,
      correctAnswers: 4,
      totalQuestions: 4,
      totalResponseMs: 12_000,
      completedAtMs: refNow - 1_800_000,
    },
    {
      userId: "gb-top",
      countryCode: "GB",
      categories: ["science"],
      points: 450,
      correctAnswers: 5,
      totalQuestions: 5,
      totalResponseMs: 10_000,
      completedAtMs: refNow - 10 * 86_400_000, // 10 days ago (outside daily/weekly)
    },
  ];

  it("supports global, national, friends, and category filters plus daily challenge windows", () => {
    const globalAll = computeArenaLeaderboard({
      samples: SAMPLES,
      filter: { scope: "global" },
    });
    // gb-top leads all-time (450), then ng-accurate beats ng-fast on accuracy tie-break (100% vs 75%)
    expect(globalAll.map((r) => r.userId)).toEqual(["gb-top", "ng-accurate", "ng-fast"]);

    const nationalNg = computeArenaLeaderboard({
      samples: SAMPLES,
      filter: { scope: "national", countryCode: "ng" },
    });
    expect(nationalNg.map((r) => r.userId)).toEqual(["ng-accurate", "ng-fast"]);

    const friendsOnly = computeArenaLeaderboard({
      samples: SAMPLES,
      filter: { scope: "friends", viewerUserId: "ng-fast", friendUserIds: ["gb-top"] },
    });
    expect(friendsOnly.map((r) => r.userId)).toEqual(["gb-top", "ng-fast"]);

    const nollywoodCat = computeArenaLeaderboard({
      samples: SAMPLES,
      filter: { scope: "category", categoryKey: "nollywood" },
    });
    expect(nollywoodCat.map((r) => r.userId)).toEqual(["ng-accurate"]);

    const dailyChallenge = computeArenaLeaderboard({
      samples: SAMPLES,
      filter: { scope: "global" },
      period: "daily",
      referenceNowMs: refNow,
    });
    expect(dailyChallenge.map((r) => r.userId)).toEqual(["ng-accurate", "ng-fast"]);
  });
});
