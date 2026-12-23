import { describe, expect, it } from "vitest";
import { resolveImpactVisualProfile } from "./BoxingImpactEffects";

describe("boxing impact visual profiles", () => {
  it("gives blocks a distinct cool contact flash", () => {
    const profile = resolveImpactVisualProfile("blocked");
    expect(profile.color).toBe(0x7dd3fc);
    expect(profile.durationSec).toBeLessThan(0.25);
  });

  it("makes heavy punches more forceful than light contacts", () => {
    const light = resolveImpactVisualProfile("light");
    const heavy = resolveImpactVisualProfile("heavy");
    expect(heavy.durationSec).toBeGreaterThan(light.durationSec);
    expect(heavy.ringScale).toBeGreaterThan(light.ringScale);
    expect(heavy.sparkSpeed).toBeGreaterThan(light.sparkSpeed);
  });

  it("gives knockdowns the strongest and longest contact burst", () => {
    const heavy = resolveImpactVisualProfile("heavy");
    const knockdown = resolveImpactVisualProfile("knockdown");
    expect(knockdown.durationSec).toBeGreaterThan(heavy.durationSec);
    expect(knockdown.ringScale).toBeGreaterThan(heavy.ringScale);
  });
});
