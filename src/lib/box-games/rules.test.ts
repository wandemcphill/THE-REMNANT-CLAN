import { describe, expect, it } from "vitest";
import {
  eligibleSupportTotal,
  isValidIntroVideoDuration,
  supportProgressPercent,
  validateContestantIntro,
  assertHostPageType,
} from "@/lib/box-games/rules";

describe("Phase 2 Box Games rules", () => {
  it("accepts intro videos only within 30–60 seconds", () => {
    expect(isValidIntroVideoDuration(29.9)).toBe(false);
    expect(isValidIntroVideoDuration(30)).toBe(true);
    expect(isValidIntroVideoDuration(60)).toBe(true);
    expect(isValidIntroVideoDuration(60.1)).toBe(false);
  });

  it("allows photo+text without video", () => {
    expect(
      validateContestantIntro({
        introMode: "photo_text",
        introPhotoUrl: "https://cdn.example/p.jpg",
        introText: "Help me represent my state",
      }).ok
    ).toBe(true);
    expect(
      validateContestantIntro({
        introMode: "photo_text",
        introText: "Written only",
      }).ok
    ).toBe(true);
  });

  it("rejects compulsory-video assumptions", () => {
    const r = validateContestantIntro({
      introMode: "video",
      introText: "no clip",
    });
    expect(r.ok).toBe(false);
  });

  it("keeps TRC and TikTok support additive without exchange rate", () => {
    expect(eligibleSupportTotal(1000, 500)).toBe(1500);
    expect(supportProgressPercent(25000, 25000, 50000)).toBe(100);
  });

  it("supports main/affiliate/gifter/sponsor hosts only", () => {
    expect(assertHostPageType("affiliate")).toBe("affiliate");
    expect(() => assertHostPageType("athlete")).toThrow();
  });
});
