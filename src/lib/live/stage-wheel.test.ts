import { describe, expect, it } from "vitest";
import {
  canOfferOfficialServerDraw,
  canSpinEntertainmentWheel,
  classifyWheelSource,
  isPrizeWheelJourney,
  resolveStageWheelSlices,
  stageWheelProductDisclaimer,
} from "@/lib/live/stage-wheel";

describe("stage wheel prize isolation", () => {
  it("classifies giveaway vs entertainment pools", () => {
    expect(classifyWheelSource("abc-uuid")).toBe("giveaway");
    expect(classifyWheelSource("__subscribers__")).toBe("subscribers");
    expect(classifyWheelSource("__custom__")).toBe("custom");
    expect(isPrizeWheelJourney("giveaway")).toBe(true);
    expect(isPrizeWheelJourney("custom")).toBe(false);
  });

  it("never fabricates fallback entrants on a real giveaway pool", () => {
    const empty = resolveStageWheelSlices({
      wheelSource: "ga-1",
      entrants: [],
      subscriberWheels: [{ label: "Someone", handle: "@someone" }],
      customEntries: [],
    });
    expect(empty.slices).toEqual([]);
    expect(empty.emptyReason).toMatch(/no remaining real entrants/i);
    expect(empty.emptyReason).not.toMatch(/eniola|segun|amaka|kola/i);
  });

  it("keeps only non-winner giveaway entrants with user ids", () => {
    const resolved = resolveStageWheelSlices({
      wheelSource: "ga-1",
      entrants: [
        {
          giveawayId: "ga-1",
          userId: "u1",
          label: "A",
          handle: "@a",
          isWinner: false,
        },
        {
          giveawayId: "ga-1",
          userId: "u2",
          label: "B",
          handle: "@b",
          isWinner: true,
        },
        {
          giveawayId: "ga-2",
          userId: "u3",
          label: "C",
          handle: "@c",
          isWinner: false,
        },
      ],
      subscriberWheels: [],
      customEntries: [],
    });
    expect(resolved.slices).toEqual([{ userId: "u1", label: "A", handle: "@a" }]);
    expect(resolved.emptyReason).toBeNull();
  });

  it("gates official server draw to admin giveaway pools with real entrants", () => {
    expect(
      canOfferOfficialServerDraw({
        kind: "giveaway",
        isAdmin: true,
        remainingEntrantCount: 2,
      })
    ).toBe(true);
    expect(
      canOfferOfficialServerDraw({
        kind: "giveaway",
        isAdmin: true,
        remainingEntrantCount: 0,
      })
    ).toBe(false);
    expect(
      canOfferOfficialServerDraw({
        kind: "custom",
        isAdmin: true,
        remainingEntrantCount: 3,
      })
    ).toBe(false);
    expect(canSpinEntertainmentWheel(0)).toBe(false);
    expect(canSpinEntertainmentWheel(3)).toBe(true);
  });

  it("states the three-product separation in the disclaimer", () => {
    const text = stageWheelProductDisclaimer();
    expect(text).toMatch(/Live Stage wheel/i);
    expect(text).toMatch(/\/raffle/);
    expect(text).toMatch(/Math\.random/);
  });
});
