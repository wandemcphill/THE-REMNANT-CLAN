import { describe, expect, it } from "vitest";
import { DEFAULT_AI_ROSTER, DEFAULT_USER_ROSTER } from "@/games/trc-penalty-clash/fixtures/demoFixtures";
import type { PenaltyZone, TeamRoster } from "./game-types";
import { buildAiRoster, chooseAiZone } from "./ai";
import { projectShootoutForViewer } from "./projection";
import {
  createShootoutState,
  evaluateCompletion,
  forceTimeout,
  forfeit,
  isRatedMatch,
  PC_AFK_FORFEIT_TIMEOUTS,
  lockChoice,
  substituteShooter,
  ShootoutError,
  type SeatId,
  type ShootoutState,
} from "./shootout";
import { normalizeRules } from "./rules";

const NOW = 1_700_000_000_000;

function roster(count: number, mode: TeamRoster["orderMode"] = "fixed_rotation", name = "HOME"): TeamRoster {
  return {
    ...DEFAULT_USER_ROSTER,
    teamName: name,
    shooters: DEFAULT_USER_ROSTER.shooters.slice(0, count).map((s) => ({ ...s })),
    orderMode: mode,
    designatedShooterId: DEFAULT_USER_ROSTER.shooters[0].id,
  };
}

function humanVsHuman(opts: Partial<{ rules: Parameters<typeof createShootoutState>[0]["rules"]; seed: number; first: SeatId; homeShooters: number; awayShooters: number; ranked: boolean; mode: "friend_room" | "tournament" }> = {}): ShootoutState {
  return createShootoutState({
    matchId: "m1",
    mode: opts.mode ?? "friend_room",
    ranked: opts.ranked ?? false,
    seed: opts.seed ?? 42,
    home: { userId: "u-home", ai: null, displayName: "Home", roster: roster(opts.homeShooters ?? 5) },
    away: {
      userId: "u-away",
      ai: null,
      displayName: "Away",
      roster: { ...roster(opts.awayShooters ?? 5, "fixed_rotation", "AWAY"), teamId: "away" },
    },
    environment: { timeOfDay: "day", season: "summer" },
    ballSkin: "black_white",
    rules: opts.rules,
    firstSeat: opts.first ?? "home",
    nowMs: NOW,
  });
}

/** Plays one attempt: shooter picks `shot`, keeper picks `dive`. */
function play(state: ShootoutState, shot: PenaltyZone, dive: PenaltyZone, t = NOW + 1): ShootoutState {
  const shooterSeat = state.turn;
  const keeperSeat: SeatId = shooterSeat === "home" ? "away" : "home";
  const s1 = lockChoice(state, { userId: state.seats[shooterSeat].userId!, zone: shot }, t);
  expect(s1.resolved).toBeUndefined();
  const s2 = lockChoice(s1.state, { userId: state.seats[keeperSeat].userId!, zone: dive }, t);
  expect(s2.resolved).toBeDefined();
  return s2.state;
}

const GOAL = (s: ShootoutState) => play(s, 0, 8);
const SAVE = (s: ShootoutState) => play(s, 3, 3);

describe("shootout engine — rules", () => {
  it("goal when zones differ, save when equal (nine-zone default rules)", () => {
    let s = humanVsHuman();
    s = GOAL(s);
    expect(s.attempts[0].outcome).toBe("GOAL");
    expect(s.score).toEqual({ home: 1, away: 0 });
    s = SAVE(s);
    expect(s.attempts[1].outcome).toBe("SAVE");
    expect(s.score).toEqual({ home: 1, away: 0 });
    expect(s.rulesVersion).toBe("pc-rules-1.0");
  });

  it("alternates teams, starting from firstSeat", () => {
    let s = humanVsHuman({ first: "away" });
    expect(s.turn).toBe("away");
    s = GOAL(s);
    expect(s.turn).toBe("home");
    s = GOAL(s);
    expect(s.turn).toBe("away");
    expect(s.attempts.map((a) => a.seat)).toEqual(["away", "home"]);
  });

  it("does not reveal or resolve until BOTH hidden choices are locked", () => {
    const s0 = humanVsHuman();
    const s1 = lockChoice(s0, { userId: "u-home", zone: 4 }, NOW + 1);
    expect(s1.state.attempts).toHaveLength(0);
    expect(s1.state.pending.shooterZone).toBe(4);
    expect(() => lockChoice(s1.state, { userId: "u-home", zone: 5 }, NOW + 2)).toThrow(/already locked/i);
  });

  it("rejects non-participants, invalid zones and actions after completion", () => {
    const s = humanVsHuman({ rules: { penaltiesPerTeam: 1 } });
    expect(() => lockChoice(s, { userId: "stranger", zone: 1 }, NOW)).toThrow(ShootoutError);
    expect(() => lockChoice(s, { userId: "u-home", zone: 9 }, NOW)).toThrow(/0-8/);
    expect(() => lockChoice(s, { userId: "u-home", zone: -1 }, NOW)).toThrow();
    expect(() => lockChoice(s, { userId: "u-home", zone: "3" as unknown as number }, NOW)).toThrow();
    let done = GOAL(s); // home scores
    done = SAVE(done); // away saved => home 1-0, completes (1 penalty each)
    expect(done.status).toBe("completed");
    expect(() => lockChoice(done, { userId: "u-home", zone: 1 }, NOW)).toThrow(/completed/);
  });

  it("completes a full five-kick shootout and picks the correct winner", () => {
    let s = humanVsHuman({ rules: { earlyClinch: false } });
    // home scores 4 of 5, away scores 3 of 5
    const homePlan = [GOAL, GOAL, GOAL, GOAL, SAVE];
    const awayPlan = [GOAL, SAVE, GOAL, SAVE, GOAL];
    for (let i = 0; i < 5; i += 1) {
      s = homePlan[i](s);
      s = awayPlan[i](s);
    }
    expect(s.status).toBe("completed");
    expect(s.score).toEqual({ home: 4, away: 3 });
    expect(s.winner).toBe("home");
    expect(s.attempts).toHaveLength(10);
    expect(s.completedReason).toBe("decided");
  });

  it("applies the early clinch only when the trailing team cannot catch up", () => {
    // home 3 goals, away 0 after 3 each: away has 2 left => 3 > 0 + 2 clinches
    let s = humanVsHuman();
    for (let i = 0; i < 3; i += 1) {
      s = GOAL(s);
      s = SAVE(s);
    }
    expect(s.status).toBe("completed");
    expect(s.winner).toBe("home");
    expect(s.attempts).toHaveLength(6);

    // not clinched: 2-0 after 3 each (away has 2 left, 2 > 0+2 is false)
    let t = humanVsHuman();
    t = GOAL(t);
    t = SAVE(t);
    t = GOAL(t);
    t = SAVE(t);
    t = SAVE(t);
    t = SAVE(t);
    expect(t.status).toBe("live");
  });

  it("enters sudden death when tied and only decides after equal attempts", () => {
    let s = humanVsHuman({ rules: { penaltiesPerTeam: 2, earlyClinch: false } });
    s = GOAL(s);
    s = GOAL(s);
    s = GOAL(s);
    s = GOAL(s); // 2-2 after regulation
    expect(s.status).toBe("live");
    expect(s.suddenDeath).toBe(true);

    // sudden-death pair 1: home scores, away has NOT yet shot => still live
    s = GOAL(s);
    expect(s.status).toBe("live");
    expect(s.attempts[s.attempts.length - 1].phase).toBe("sudden_death");
    // away equalises => still live
    s = GOAL(s);
    expect(s.status).toBe("live");
    // pair 2: home scores, away misses => home wins after equal attempts
    s = GOAL(s);
    expect(s.status).toBe("live");
    s = SAVE(s);
    expect(s.status).toBe("completed");
    expect(s.winner).toBe("home");
    expect(s.taken.home).toBe(s.taken.away);
  });

  it("evaluateCompletion supports away-first shootouts", () => {
    const v = evaluateCompletion({
      rules: normalizeRules({ penaltiesPerTeam: 5 }),
      firstSeat: "away",
      score: { home: 0, away: 3 },
      taken: { home: 3, away: 3 },
    });
    expect(v).toEqual({ completed: true, winner: "away", suddenDeath: false });
  });
});

describe("shootout engine — rosters and substitutions", () => {
  it("rotates one to five shooters in fixed rotation", () => {
    let s = humanVsHuman({ homeShooters: 3, rules: { penaltiesPerTeam: 6, earlyClinch: false } });
    const order: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      if (s.turn === "home") order.push(projectShootoutForViewer(s, "u-home").current!.shooterId);
      s = SAVE(s);
    }
    expect(order).toEqual(["shooter-1", "shooter-2", "shooter-3"]);
  });

  it("a single shooter takes every penalty", () => {
    let s = humanVsHuman({ homeShooters: 1, rules: { earlyClinch: false } });
    const ids = new Set<string>();
    for (let i = 0; i < 4; i += 1) {
      if (s.turn === "home") ids.add(projectShootoutForViewer(s, "u-home").current!.shooterId);
      s = SAVE(s);
    }
    expect([...ids]).toEqual(["shooter-1"]);
  });

  it("validates and records substitutions without resetting score or history", () => {
    let s = humanVsHuman();
    s = GOAL(s); // home scores
    s = GOAL(s); // away scores
    expect(s.turn).toBe("home");
    const before = { score: { ...s.score }, attempts: s.attempts.length };

    expect(() => substituteShooter(s, { userId: "u-away", shooterId: "shooter-3" }, NOW)).toThrow(/own attempt/);
    expect(() => substituteShooter(s, { userId: "u-home", shooterId: "not-on-roster" }, NOW)).toThrow(/roster/);
    expect(() => substituteShooter(s, { userId: "u-home", shooterId: "shooter-2" }, NOW)).toThrow(/already taking/);

    const step = substituteShooter(s, { userId: "u-home", shooterId: "shooter-4" }, NOW + 10);
    s = step.state;
    expect(step.events[0].kind).toBe("substitution");
    expect(s.substitutions).toHaveLength(1);
    expect(s.substitutions[0]).toMatchObject({ previousShooterId: "shooter-2", newShooterId: "shooter-4", attemptNo: 3 });
    expect(s.score).toEqual(before.score);
    expect(s.attempts).toHaveLength(before.attempts);

    s = GOAL(s);
    expect(s.attempts[2].shooterId).toBe("shooter-4");
    // the override covers a single attempt; rotation continues from the taken-count
    s = GOAL(s);
    expect(projectShootoutForViewer(s, "u-home").current!.shooterId).toBe("shooter-3");
  });

  it("blocks substitution once the attempt is locked, after completion, or when disabled", () => {
    const s = humanVsHuman();
    const locked = lockChoice(s, { userId: "u-home", zone: 1 }, NOW).state;
    expect(() => substituteShooter(locked, { userId: "u-home", shooterId: "shooter-3" }, NOW)).toThrow(/locked/);
    const off = humanVsHuman({ rules: { allowSubstitutions: false } });
    expect(() => substituteShooter(off, { userId: "u-home", shooterId: "shooter-3" }, NOW)).toThrow(/disabled/);
  });

  it("designated mode substitutions change the designated taker permanently", () => {
    const s0 = humanVsHuman({ homeShooters: 3 });
    s0.seats.home.roster.orderMode = "designated";
    const s1 = substituteShooter(s0, { userId: "u-home", shooterId: "shooter-3" }, NOW).state;
    expect(s1.designated.home).toBe("shooter-3");
    const s2 = SAVE(s1);
    const s3 = SAVE(s2);
    expect(projectShootoutForViewer(s3, "u-home").current!.shooterId).toBe("shooter-3");
  });
});

describe("shootout engine — AI, privacy, timeouts, forfeits", () => {
  function vsComputer(difficulty: "easy" | "normal" | "hard" | "elite" = "hard", seed = 7): ShootoutState {
    return createShootoutState({
      matchId: "m-ai",
      mode: "computer",
      ranked: false,
      seed,
      home: { userId: "u-home", ai: null, displayName: "Home", roster: roster(5) },
      away: {
        userId: null,
        ai: difficulty,
        displayName: "AI",
        roster: buildAiRoster({ difficulty, shooterCount: 3, seed }),
      },
      environment: { timeOfDay: "night", season: "winter" },
      ballSkin: "neon_pulse",
      firstSeat: "home",
      nowMs: NOW,
    });
  }

  it("AI chooses through the same rules and is deterministic for a seed", () => {
    const run = (): string => {
      let s = vsComputer("hard", 99);
      let guard = 0;
      while (s.status === "live" && guard++ < 40) {
        const me = s.turn === "home" ? "shooter" : "goalkeeper";
        s = lockChoice(s, { userId: "u-home", zone: (guard % 9) as PenaltyZone }, NOW + guard).state;
        void me;
      }
      return JSON.stringify(s.attempts.map((a) => [a.seat, a.shooterZone, a.keeperZone, a.outcome]));
    };
    expect(run()).toBe(run());
    expect(JSON.parse(run()).length).toBeGreaterThan(0);
  });

  it("the AI pick never depends on the human's unrevealed pick", () => {
    const base = vsComputer("elite", 5);
    const outcomes = new Set<string>();
    for (let zone = 0 as PenaltyZone; zone <= 8; zone = (zone + 1) as PenaltyZone) {
      const step = lockChoice(base, { userId: "u-home", zone }, NOW + 1);
      outcomes.add(String(step.state.attempts[0].keeperZone));
      if (zone === 8) break;
    }
    // Same seed + same history => identical AI keeper zone regardless of what the human picked.
    expect(outcomes.size).toBe(1);
  });

  it("AI goalkeeper difficulty uses only revealed history", () => {
    const a = chooseAiZone({
      seed: 3,
      attemptIndex: 4,
      difficulty: "elite",
      aiRole: "goalkeeper",
      revealedHumanShooterZones: [2, 2, 2],
    });
    const b = chooseAiZone({
      seed: 3,
      attemptIndex: 4,
      difficulty: "elite",
      aiRole: "goalkeeper",
      revealedHumanShooterZones: [2, 2, 2],
    });
    expect(a).toBe(b);
  });

  it("supports configured computer teams of one to five shooters", () => {
    for (const n of [1, 2, 3, 4, 5]) {
      const r = buildAiRoster({ difficulty: "normal", shooterCount: n, seed: 1 });
      expect(r.shooters).toHaveLength(n);
      expect(r.goalkeeper).toBeTruthy();
    }
    expect(buildAiRoster({ difficulty: "easy", shooterCount: 99, seed: 1 }).shooters).toHaveLength(5);
    expect(DEFAULT_AI_ROSTER.shooters).toHaveLength(5);
  });

  it("projection never leaks the opponent's pending choice or the seed", () => {
    let s = humanVsHuman();
    s = lockChoice(s, { userId: "u-home", zone: 6, technique: "panenka" }, NOW).state;
    const own = projectShootoutForViewer(s, "u-home");
    const opp = projectShootoutForViewer(s, "u-away");
    const spec = projectShootoutForViewer(s, "someone-else");
    expect(own.current).toMatchObject({ shooterLocked: true, keeperLocked: false, myZone: 6, myTechnique: "panenka" });
    expect(opp.current).toMatchObject({ shooterLocked: true, keeperLocked: false, myZone: null, myTechnique: null });
    expect(spec.current).toMatchObject({ shooterLocked: true, myZone: null });
    for (const view of [own, opp, spec]) {
      const json = JSON.stringify(view);
      expect(json).not.toContain('"seed"');
      expect(json).not.toContain('"pending"');
    }
    expect(JSON.stringify(opp)).not.toMatch(/"myZone":6/);
    expect(own.myRole).toBe("shooter");
    expect(opp.myRole).toBe("goalkeeper");
    expect(spec.myRole).toBe("spectator");
  });

  it("applies spectator broadcast delay to attempts and score but not to participants", () => {
    let s = humanVsHuman();
    s = play(s, 0, 8, NOW + 1_000);
    const delayedSpec = projectShootoutForViewer(s, undefined, { spectatorDelayMs: 30_000, nowMs: NOW + 2_000 });
    expect(delayedSpec.attempts).toHaveLength(0);
    expect(delayedSpec.score).toEqual({ home: 0, away: 0 });
    const player = projectShootoutForViewer(s, "u-home", { spectatorDelayMs: 30_000, nowMs: NOW + 2_000 });
    expect(player.attempts).toHaveLength(1);
    expect(player.score).toEqual({ home: 1, away: 0 });
  });

  it("forces a timeout only after the deadline and auto-selects missing choices server-side", () => {
    const s = humanVsHuman();
    expect(() => forceTimeout(s, NOW + 1)).toThrow(/not passed/);
    const step = forceTimeout(s, NOW + s.rules.lockTimeoutMs + 1);
    expect(step.resolved?.autoSelected).toBe(true);
    expect(step.state.attempts).toHaveLength(1);
    // a seat that already locked keeps its pick
    const locked = lockChoice(s, { userId: "u-home", zone: 2 }, NOW + 5).state;
    const step2 = forceTimeout(locked, NOW + s.rules.lockTimeoutMs + 1);
    expect(step2.resolved?.shooterZone).toBe(2);
  });

  it("forfeit awards the match to the opponent", () => {
    const s = humanVsHuman();
    const f = forfeit(s, "u-home");
    expect(f.state.status).toBe("completed");
    expect(f.state.winner).toBe("away");
    expect(f.state.completedReason).toBe("forfeit");
    expect(() => forfeit(f.state, "u-away")).toThrow(/completed/);
  });

  it("rejects configurations where one member plays both sides or nobody is human", () => {
    const base = humanVsHuman();
    expect(() =>
      createShootoutState({
        matchId: "x",
        mode: "friend_room",
        ranked: false,
        seed: 1,
        home: { userId: "same", ai: null, displayName: "A", roster: base.seats.home.roster },
        away: { userId: "same", ai: null, displayName: "B", roster: base.seats.away.roster },
        environment: base.environment,
        ballSkin: base.ballSkin,
        nowMs: NOW,
      }),
    ).toThrow(/both sides/);
    expect(() =>
      createShootoutState({
        matchId: "x",
        mode: "computer",
        ranked: false,
        seed: 1,
        home: { userId: null, ai: "easy", displayName: "A", roster: base.seats.home.roster },
        away: { userId: null, ai: "easy", displayName: "B", roster: base.seats.away.roster },
        environment: base.environment,
        ballSkin: base.ballSkin,
        nowMs: NOW,
      }),
    ).toThrow(/human/);
  });
});

describe("shootout engine — drills and rating eligibility", () => {
  function drill(role: "shooter" | "goalkeeper" | "complete", target: number | null): ShootoutState {
    return createShootoutState({
      matchId: "d1",
      mode: role === "complete" ? "career" : "practice",
      ranked: true, // even if mistakenly flagged, drills must never be rated
      seed: 11,
      home: { userId: "u-home", ai: null, displayName: "Home", roster: roster(1) },
      away: { userId: null, ai: "normal", displayName: "AI", roster: buildAiRoster({ difficulty: "normal", shooterCount: 2, seed: 11 }) },
      environment: { timeOfDay: "day", season: "summer" },
      ballSkin: "classic_white",
      drill: { role, targetAttempts: target },
      nowMs: NOW,
    });
  }

  it("shooter drill keeps the human shooting and finishes after the target", () => {
    let s = drill("shooter", 3);
    for (let i = 0; i < 3; i += 1) {
      expect(s.turn).toBe("home");
      s = lockChoice(s, { userId: "u-home", zone: (i * 3) as PenaltyZone }, NOW + i).state;
    }
    expect(s.status).toBe("completed");
    expect(s.completedReason).toBe("drill_finished");
    expect(s.winner).toBeNull();
    expect(isRatedMatch(s)).toBe(false);
  });

  it("goalkeeper drill keeps the human diving; practice never completes on its own", () => {
    let s = drill("goalkeeper", null);
    for (let i = 0; i < 6; i += 1) {
      expect(s.turn).toBe("away");
      s = lockChoice(s, { userId: "u-home", zone: 4 }, NOW + i).state;
    }
    expect(s.status).toBe("live");
    expect(s.attempts.every((a) => a.seat === "away")).toBe(true);
  });

  it("only decided human-versus-human ranked matches are rated", () => {
    const finish = (s: ShootoutState) => {
      let t = s;
      for (let i = 0; i < 3; i += 1) {
        t = GOAL(t);
        t = SAVE(t);
      }
      return t;
    };
    expect(isRatedMatch(finish(humanVsHuman({ ranked: true })))).toBe(true);
    expect(isRatedMatch(finish(humanVsHuman({ ranked: false })))).toBe(false);
    const forfeited = forfeit(humanVsHuman({ ranked: true }), "u-away").state;
    expect(isRatedMatch(forfeited)).toBe(false);
    const aiState = (() => {
      let s = createShootoutState({
        matchId: "ai-rated",
        mode: "computer",
        ranked: true,
        seed: 2,
        home: { userId: "u-home", ai: null, displayName: "Home", roster: roster(5) },
        away: { userId: null, ai: "easy", displayName: "AI", roster: buildAiRoster({ difficulty: "easy", shooterCount: 5, seed: 2 }) },
        environment: { timeOfDay: "day", season: "summer" },
        ballSkin: "classic_white",
        nowMs: NOW,
      });
      let guard = 0;
      while (s.status === "live" && guard++ < 60) {
        s = lockChoice(s, { userId: "u-home", zone: (guard % 9) as PenaltyZone }, NOW + guard).state;
      }
      return s;
    })();
    expect(aiState.status).toBe("completed");
    expect(isRatedMatch(aiState)).toBe(false);
  });
});

describe("shootout engine — AFK forfeit", () => {
  it("forfeits a human seat after repeated consecutive timeouts, never rating the match", () => {
    let s = humanVsHuman();
    for (let i = 0; i < PC_AFK_FORFEIT_TIMEOUTS; i += 1) {
      expect(s.status).toBe("live");
      s = forceTimeout(s, s.deadlineMs!).state;
    }
    expect(s.status).toBe("completed");
    expect(s.completedReason).toBe("forfeit");
    expect(s.winner).toBe("away"); // both were absent; the shooter seat of the last attempt forfeits
    expect(isRatedMatch(s)).toBe(false);
  });

  it("only the absent seat forfeits, and locking in resets the streak", () => {
    let s = humanVsHuman();
    // Attempt 1: the home shooter is absent, the away keeper locks.
    s = lockChoice(s, { userId: "u-away", zone: 4 }, NOW + 1).state;
    s = forceTimeout(s, s.deadlineMs!).state;
    expect(s.idleStreak).toEqual({ home: 1, away: 0 });
    // Attempt 2: both lock, so the home streak resets.
    s = play(s, 1, 2, s.deadlineMs! - 1000);
    expect(s.idleStreak).toEqual({ home: 0, away: 0 });
    // The home seat then misses the limit again and forfeits while the away seat keeps playing.
    let guard = 0;
    while (s.status === "live" && guard++ < 40) {
      s = lockChoice(s, { userId: "u-away", zone: 5 }, NOW + 100 + guard).state;
      s = forceTimeout(s, s.deadlineMs!).state;
    }
    expect(s.status).toBe("completed");
    expect(s.completedReason).toBe("forfeit");
    expect(s.winner).toBe("away");
  });

  it("never forfeits the human in a computer match for a single miss", () => {
    const s = createShootoutState({
      matchId: "afk-ai",
      mode: "computer",
      ranked: false,
      seed: 3,
      home: { userId: "u-home", ai: null, displayName: "Home", roster: roster(5) },
      away: { userId: null, ai: "normal", displayName: "CPU", roster: buildAiRoster({ difficulty: "normal", shooterCount: 5, seed: 3 }) },
      environment: { timeOfDay: "day", season: "summer" },
      ballSkin: "black_white",
      nowMs: NOW,
    });
    const after = forceTimeout(s, s.deadlineMs!).state;
    expect(after.status).toBe("live");
    expect(after.idleStreak?.home).toBe(1);
    expect(after.idleStreak?.away).toBe(0);
  });
});
