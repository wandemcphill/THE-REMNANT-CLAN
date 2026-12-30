import { describe, expect, it } from "vitest";
import {
  canResolveStrikeOnAnimatedContact,
  getStrikeContactWindupSec,
  resolveGloveContact,
  resolveContactWithBestSample,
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


  it("uses a real sampled overlap when the final tick has passed the glove through the target", () => {
    const finalTick = resolveGloveContact(
      [{ x: 0.58, y: 1.6, z: 0 }],
      { x: 0, y: 1.6, z: 0 },
      0.2,
      0.12,
    );
    const result = resolveContactWithBestSample(
      finalTick,
      { x: 0.24, y: 1.6, z: 0 },
      { x: 0, y: 1.6, z: 0 },
      0.2,
      0.12,
    );
    expect(finalTick.hit).toBe(false);
    expect(result.hit).toBe(true);
    expect(result.distance).toBeCloseTo(0.24);
  });

  it("does not turn a historical near miss into a hit or override a current miss without overlap", () => {
    const current = resolveGloveContact(
      [{ x: 0.7, y: 1.6, z: 0 }],
      { x: 0, y: 1.6, z: 0 },
      0.2,
      0.12,
    );
    const result = resolveContactWithBestSample(
      current,
      { x: 0.36, y: 1.6, z: 0 },
      { x: 0, y: 1.6, z: 0 },
      0.2,
      0.12,
    );
    expect(result.hit).toBe(false);
    expect(result.distance).toBeCloseTo(0.7);
  });

  it("uses a shorter sampling gate for fast imported punches without removing the wind-up", () => {
    expect(getStrikeContactWindupSec(0.12)).toBeCloseTo(0.055);
    expect(getStrikeContactWindupSec(0.3)).toBeCloseTo(0.09);
    expect(getStrikeContactWindupSec(1.2)).toBeCloseTo(0.18);
    expect(getStrikeContactWindupSec(Number.NaN)).toBeCloseTo(0.055);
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
