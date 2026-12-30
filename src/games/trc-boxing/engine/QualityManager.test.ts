import { describe, expect, it } from "vitest";
import {
  capQualityTierForDevice,
  QUALITY_PRESETS,
  type QualityTier,
} from "./QualityManager";

describe("TRC Boxing device quality caps", () => {
  it("forces phone-sized viewports to the low preset", () => {
    expect(capQualityTierForDevice("high", { viewportWidth: 412 })).toBe("low");
    expect(capQualityTierForDevice("medium", { viewportWidth: 640 })).toBe("low");
  });

  it("forces touch devices onto the mobile-safe tier, including landscape phones", () => {
    expect(capQualityTierForDevice("high", { viewportWidth: 900, isTouchDevice: true })).toBe("low");
  });

  it("forces software renderers and low-memory devices to low quality", () => {
    expect(capQualityTierForDevice("high", { viewportWidth: 1280, isSoftware: true })).toBe("low");
    expect(capQualityTierForDevice("high", { viewportWidth: 1280, deviceMemoryGb: 4 })).toBe("low");
    expect(capQualityTierForDevice("high", { viewportWidth: 1280, hardwareConcurrency: 4 })).toBe("medium");
    expect(capQualityTierForDevice("medium", { viewportWidth: 1280, hardwareConcurrency: 4 })).toBe("medium");
  });

  it("caps high quality on smaller tablets but preserves desktop requests", () => {
    expect(capQualityTierForDevice("high", { viewportWidth: 800, hardwareConcurrency: 8 })).toBe("medium");
    expect(capQualityTierForDevice("medium", { viewportWidth: 800, hardwareConcurrency: 8 })).toBe("medium");
    expect(capQualityTierForDevice("high", { viewportWidth: 1440, hardwareConcurrency: 8 })).toBe("high");
  });

  it("keeps the low preset materially lighter than medium", () => {
    const low = QUALITY_PRESETS.low;
    const medium = QUALITY_PRESETS.medium;
    expect(low.maxDpr).toBeLessThan(medium.maxDpr);
    expect(low.crowdCount).toBeLessThan(medium.crowdCount);
    expect(low.vfxBudget).toBeLessThan(medium.vfxBudget);
    expect(low.shadows).toBe(false);
    expect(low.usePbrEnv).toBe(false);
    expect(low.antialias).toBe(false);
  });

  it("returns a valid quality tier for each cap path", () => {
    const tiers: QualityTier[] = ["low", "medium", "high"];
    for (const tier of tiers) {
      expect(["low", "medium", "high"]).toContain(
        capQualityTierForDevice(tier, { viewportWidth: 1440, hardwareConcurrency: 8 }),
      );
    }
  });
});
