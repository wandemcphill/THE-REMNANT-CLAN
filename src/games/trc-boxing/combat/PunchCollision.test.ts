import { describe, expect, it } from "vitest";
import {
  canResolveStrikeOnAnimatedContact,
  resolveGloveContact,
} from "./PunchCollision";

describe("glove-to-target collision", () => {
  it("registers a clean glove contact inside the anatomy radius", () => {
    const result = resolveGloveContact(
      [{ x: 0.22, y: 1.6, z: 0 }],
      { x: 0, y: 1.6, z: 0 },
      0.18,
      0.1,
    );
    expect(result.hit).toBe(true);
    expect(result.distance).toBeCloseTo(0.22);
  });

  it("rejects a punch that is close to the fighter but misses the target", () => {
    const result = resolveGloveContact(
      [{ x: 0.7, y: 2.1, z: 0 }],
      { x: 0, y: 1.5, z: 0 },
      0.2,
      0.12,
    );
    expect(result.hit).toBe(false);
  });

  it("uses the closest active glove for a two-hand combination", () => {
    const result = resolveGloveContact(
      [
        { x: -0.8, y: 1.6, z: 0 },
        { x: 0.1, y: 1.6, z: 0 },
      ],
      { x: 0, y: 1.6, z: 0 },
      0.2,
      0.12,
    );
    expect(result.hit).toBe(true);
    expect(result.distance).toBeCloseTo(0.1);
    expect(result.contactPoint.x).toBeCloseTo(0.1);
  });

  it("resolves an actual animated contact once the punch has cleared its initial wind-up", () => {
    expect(canResolveStrikeOnAnimatedContact(true, 0.24)).toBe(true);
    expect(canResolveStrikeOnAnimatedContact(true, 0.17)).toBe(false);
  });

  it("does not convert a near miss or non-finite timing into a hit", () => {
    expect(canResolveStrikeOnAnimatedContact(false, 0.8)).toBe(false);
    expect(canResolveStrikeOnAnimatedContact(true, Number.NaN)).toBe(false);
  });

  it("safely rejects an empty glove set", () => {
    expect(resolveGloveContact([], { x: 0, y: 1, z: 0 }, 0.2).hit).toBe(false);
  });
});
