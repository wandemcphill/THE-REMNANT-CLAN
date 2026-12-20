import { describe, expect, it } from "vitest";
import { DEFAULT_USER_ROSTER } from "@/games/trc-penalty-clash/fixtures/demoFixtures";
import type { PenaltyZone, TeamRoster } from "./game-types";
import { projectShootoutForViewer } from "./projection";
import { createShootoutState, lockChoice, type ShootoutState } from "./shootout";
import { buildVisualData, nextUnplayed, revealDurationMs, revealForAttempt } from "./visual-adapter";

const NOW = 1_700_000_000_000;

function roster(name: string, teamId: string): TeamRoster {
  return {
    ...DEFAULT_USER_ROSTER,
    teamId,
    teamName: name,
    shooters: DEFAULT_USER_ROSTER.shooters.slice(0, 3).map((s) => ({ ...s })),
    orderMode: "fixed_rotation",
    designatedShooterId: DEFAULT_USER_ROSTER.shooters[0].id,
  };
}

function fresh(): ShootoutState {
  return createShootoutState({
    matchId: "va1",
    mode: "friend_room",
    ranked: false,
    seed: 11,
    home: { userId: "u-home", ai: null, displayName: "Home", roster: roster("HOME", "home") },
    away: { userId: "u-away", ai: null, displayName: "Away", roster: roster("AWAY", "away") },
    environment: { timeOfDay: "day", season: "summer" },
    ballSkin: "black_white",
    firstSeat: "home",
    nowMs: NOW,
  });
}

function playKick(state: ShootoutState, shot: PenaltyZone, dive: PenaltyZone, t: number): ShootoutState {
  const shooter = state.turn;
  const keeper = shooter === "home" ? "away" : "home";
  const a = lockChoice(state, { userId: state.seats[shooter].userId!, zone: shot }, t).state;
  return lockChoice(a, { userId: state.seats[keeper].userId!, zone: dive }, t).state;
}

describe("visual adapter", () => {
  it("never exposes pending zones: the live selection screen carries only the viewer's own pick", () => {
    let s = fresh();
    s = lockChoice(s, { userId: "u-home", zone: 4 }, NOW + 1).state; // shooter locked, keeper not yet
    const keeperView = buildVisualData({
      view: projectShootoutForViewer(s, "u-away"),
      playedCount: 0,
      playing: null,
      nowMs: NOW + 2,
    });
    expect(keeperView.revealAuthorised).toBe(false);
    expect(keeperView.reveal).toBeNull();
    expect(keeperView.localSelectedZone).toBeNull(); // the keeper never learns the shooter's zone
    expect(keeperView.shooterLocked).toBe(true);
    expect(keeperView.goalkeeperLocked).toBe(false);

    const shooterView = buildVisualData({
      view: projectShootoutForViewer(s, "u-home"),
      playedCount: 0,
      playing: null,
      nowMs: NOW + 2,
    });
    expect(shooterView.localSelectedZone).toBe(4);
    expect(shooterView.participantRole).toBe("shooter");

    const spectator = buildVisualData({
      view: projectShootoutForViewer(s, "stranger"),
      playedCount: 0,
      playing: null,
      nowMs: NOW + 2,
    });
    expect(spectator.participantRole).toBe("spectator");
    expect(spectator.localSelectedZone).toBeNull();
    expect(JSON.stringify(spectator)).not.toContain('"shooterZone":4');
  });

  it("builds a reveal only from a resolved attempt and counts only watched kicks on the scoreboard", () => {
    let s = fresh();
    s = playKick(s, 0, 8, NOW + 1); // GOAL
    s = playKick(s, 3, 3, NOW + 2); // SAVE
    const view = projectShootoutForViewer(s, "u-home");
    expect(view.attempts).toHaveLength(2);

    const before = buildVisualData({ view, playedCount: 0, playing: null, nowMs: NOW + 3 });
    expect(before.scoreSummary?.homeGoals).toBe(0);
    expect(before.scoreSummary?.homeKicks).toEqual([]);

    const mid = buildVisualData({ view, playedCount: 1, playing: null, nowMs: NOW + 3 });
    expect(mid.scoreSummary?.homeGoals).toBe(1);
    expect(mid.scoreSummary?.homeKicks).toEqual(["G"]);
    expect(mid.scoreSummary?.awayKicks).toEqual([]);

    const playing = nextUnplayed(view, 1)!;
    const reveal = buildVisualData({ view, playedCount: 1, playing, nowMs: NOW + 3 });
    expect(reveal.revealAuthorised).toBe(true);
    expect(reveal.reveal?.officialOutcome).toBe("SAVE");
    expect(reveal.statusBannerText).toBe("SAVED");
    expect(reveal.cameraVariant).toBe(1);
    // the scoreboard does not include the kick that is still playing
    expect(reveal.scoreSummary?.awayKicks).toEqual([]);

    expect(nextUnplayed(view, 2)).toBeNull();
    const firstReveal = revealForAttempt(view.attempts[0]);
    const expectedTimelineMs = Math.round((
      firstReveal.timing.approachDurationSec +
      firstReveal.timing.kickSwingDurationSec * 0.55 +
      firstReveal.ballTrajectory.flightDurationSec +
      firstReveal.ballTrajectory.postImpactDurationSec +
      firstReveal.timing.postImpactHoldSec +
      0.25
    ) * 1000);
    expect(revealDurationMs(firstReveal)).toBe(expectedTimelineMs);
  });
});
