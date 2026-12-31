import { describe, expect, it } from "vitest";
import {
  chooseCpuAttack,
  chooseCpuDefense,
  chooseCpuFootworkIntent,
  getCpuPreferredDistance,
  chooseCpuTargetZone,
} from "./CpuBoxingTactics";

const styles = ["out_boxer", "slugger", "swarmer", "counter_puncher", "boxer_puncher"] as const;

describe("TRC Boxing deterministic CPU tactics", () => {
  it("produces the same attack and exposed target for identical state", () => {
    for (const style of styles) {
      const targetA = chooseCpuTargetZone(["face_left"], false, 4);
      const targetB = chooseCpuTargetZone(["face_left"], false, 4);
      expect(targetA).toBe(targetB);
      expect(chooseCpuAttack(style, 7, targetA, 82)).toBe(
        chooseCpuAttack(style, 7, targetB, 82),
      );
    }
  });

  it("balances lead and rear hand usage across every fighting style", () => {
    const leadMoves = new Set(["jab", "hook_left", "uppercut_left"]);
    for (const style of styles) {
      const sequence = Array.from({ length: 12 }, (_, i) =>
        chooseCpuAttack(style, i, "face_left", 90),
      );
      const leadCount = sequence.filter((move) => leadMoves.has(move)).length;
      const rearCount = sequence.length - leadCount;
      expect(leadCount, style).toBeGreaterThanOrEqual(5);
      expect(leadCount, style).toBeLessThanOrEqual(7);
      expect(rearCount, style).toBeGreaterThanOrEqual(5);
      expect(rearCount, style).toBeLessThanOrEqual(7);
    }
  });

  it("switches to uncovered body targets against a held high guard", () => {
    expect(chooseCpuTargetZone([], true, 0)).toBe("ribs_left");
    expect(chooseCpuTargetZone([], true, 1)).toBe("solar_plexus");
    expect(chooseCpuTargetZone([], true, 2)).toBe("ribs_right");
  });

  it("switches to exposed head targets against a full body guard", () => {
    expect(chooseCpuTargetZone(["ribs_left", "ribs_right", "solar_plexus"], false, 0))
      .toBe("face_left");
    expect(chooseCpuTargetZone(["ribs_left", "ribs_right", "solar_plexus"], false, 1))
      .toBe("face_right");
  });

  it("uses the appropriate lead or rear hand for body attacks", () => {
    expect(chooseCpuAttack("boxer_puncher", 0, "solar_plexus", 90)).toBe("body_hook_left");
    expect(chooseCpuAttack("boxer_puncher", 1, "solar_plexus", 90)).toBe("body_hook_right");
  });

  it("keeps the CPU away from the ropes and controls its preferred range", () => {
    expect(chooseCpuFootworkIntent({ x: 2.1, z: 0 }, 1.3, 1.3)).toBe("escape_rope");
    expect(chooseCpuFootworkIntent({ x: 0, z: -2.2 }, 1.3, 1.3)).toBe("escape_rope");
    expect(chooseCpuFootworkIntent({ x: 0, z: 0 }, 2.1, 1.3)).toBe("advance");
    expect(chooseCpuFootworkIntent({ x: 0, z: 0 }, 0.7, 1.3)).toBe("retreat");
    expect(chooseCpuFootworkIntent({ x: 0, z: 0 }, 1.3, 1.3)).toBe("circle");
  });

  it("makes a fighter retreat and angle out immediately after taking a heavy shot", () => {
    expect(
      chooseCpuFootworkIntent(
        { x: 0, z: 0 },
        1.1,
        1.1,
        1.92,
        { selfHeavyHitAgeSec: 0.18, opponentHeavyHitAgeSec: Number.POSITIVE_INFINITY },
      ),
    ).toBe("retreat");
  });

  it("makes the fighter who landed the heavy shot pursue instead of circling", () => {
    expect(
      chooseCpuFootworkIntent(
        { x: 0, z: 0 },
        1.35,
        1.1,
        1.92,
        { selfHeavyHitAgeSec: Number.POSITIVE_INFINITY, opponentHeavyHitAgeSec: 0.22 },
      ),
    ).toBe("pressure");
  });

  it("prioritises the most recent heavy exchange when both fighters have been rocked", () => {
    expect(
      chooseCpuFootworkIntent(
        { x: 0, z: 0 },
        1.1,
        1.1,
        1.92,
        { selfHeavyHitAgeSec: 0.5, opponentHeavyHitAgeSec: 0.12 },
      ),
    ).toBe("pressure");
    expect(
      chooseCpuFootworkIntent(
        { x: 0, z: 0 },
        1.1,
        1.1,
        1.92,
        { selfHeavyHitAgeSec: 0.12, opponentHeavyHitAgeSec: 0.5 },
      ),
    ).toBe("retreat");
  });

  it("keeps pressure on a badly hurt opponent rather than circling at long range", () => {
    expect(
      chooseCpuFootworkIntent(
        { x: 0, z: 0 },
        1.25,
        1.1,
        1.92,
        { opponentHp: 18 },
      ),
    ).toBe("pressure");
  });

  it("closes into real glove range before pressure-style hooks and body punches", () => {
    expect(getCpuPreferredDistance("slugger")).toBe(0.84);
    expect(getCpuPreferredDistance("swarmer")).toBe(0.84);
    expect(getCpuPreferredDistance("boxer_puncher")).toBe(0.96);
    expect(getCpuPreferredDistance("counter_puncher")).toBe(1.02);
    expect(getCpuPreferredDistance("out_boxer")).toBe(1.18);

    // The previous slugger setting let it circle/attack at 1.08–1.12m,
    // where the imported body-hook glove could not physically reach.
    expect(
      chooseCpuFootworkIntent({ x: 0, z: 0 }, 1.11, getCpuPreferredDistance("slugger")),
    ).toBe("advance");
    expect(
      chooseCpuFootworkIntent({ x: 0, z: 0 }, 0.86, getCpuPreferredDistance("slugger")),
    ).toBe("circle");
  });

  it("guards instead of attempting costly evasions when stamina is low", () => {
    expect(chooseCpuDefense("counter_puncher", "attack_cross", 12, 99, 0)).toBe("guard");
  });

  it("evades rather than relying on an exhausted guard", () => {
    expect(chooseCpuDefense("slugger", "attack_cross", 50, 20, 4, 8))
      .toBe("slip_right");
  });

  it("selects predictable defensive responses from the incoming punch type", () => {
    expect(chooseCpuDefense("counter_puncher", "attack_cross", 90, 90, 0)).toBe("slip_right");
    expect(chooseCpuDefense("counter_puncher", "attack_hook_left", 90, 90, 0)).toBe("bob_weave");
  });
});
