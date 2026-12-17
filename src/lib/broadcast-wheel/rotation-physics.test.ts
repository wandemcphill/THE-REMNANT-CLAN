import { describe, expect, it } from "vitest";
import { RotationPhysics } from "@/lib/broadcast-wheel/physics/RotationPhysics";
import { NUM_SLICES } from "@/lib/broadcast-wheel/config";

function spinTo(target: number, offset = 0): number {
  const rot = new RotationPhysics(0);
  rot.startSpin(target, 7, 6.4, offset);
  for (let i = 0; i < 20_000; i += 1) {
    const step = rot.step(1 / 60);
    if (step.completed) return rot.getSliceIndexAtPointer();
  }
  throw new Error("spin never completed");
}

describe("broadcast wheel rotation physics", () => {
  it("lands exactly on every supplied slice index (no randomness)", () => {
    for (let i = 0; i < NUM_SLICES; i += 1) {
      expect(spinTo(i)).toBe(i);
      expect(spinTo(i, 0.3)).toBe(i);
      expect(spinTo(i, -0.3)).toBe(i);
    }
  });

  it("rejects invalid indices instead of substituting a random result", () => {
    for (const bad of [-1, NUM_SLICES, 1.5, Number.NaN, undefined, null]) {
      expect(() => RotationPhysics.validateTargetIndex(bad as number)).toThrow(RangeError);
    }
  });
});
