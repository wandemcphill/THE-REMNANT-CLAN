import { describe, expect, it } from "vitest";
import {
  chooseCpuAttack,
  chooseCpuDefense,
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

  it("uses both lead and rear hands across every fighting style", () => {
    for (const style of styles) {
      const sequence = Array.from({ length: 12 }, (_, i) =>
        chooseCpuAttack(style, i, "face_left", 90),
      );
      expect(sequence.some((move) =>
        move === "jab" || move === "hook_left" || move === "uppercut_left",
      ), style).toBe(true);
      expect(sequence.some((move) =>
        move === "cross" || move === "hook_right" || move === "uppercut_right",
      ), style).toBe(true);
    }
  });

  it("switches to uncovered body targets against a held high guard", () => {
    expect(chooseCpuTargetZone([], true, 0)).toBe("ribs_left");
    expect(chooseCpuTargetZone([], true, 1)).toBe("ribs_right");
    expect(chooseCpuTargetZone([], true, 2)).toBe("solar_plexus");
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

  it("guards instead of attempting costly evasions when stamina is low", () => {
    expect(chooseCpuDefense("counter_puncher", "attack_cross", 12, 99, 0)).toBe("guard");
  });

  it("selects predictable defensive responses from the incoming punch type", () => {
    expect(chooseCpuDefense("counter_puncher", "attack_cross", 90, 90, 0)).toBe("slip_right");
    expect(chooseCpuDefense("counter_puncher", "attack_hook_left", 90, 90, 0)).toBe("bob_weave");
  });
});
