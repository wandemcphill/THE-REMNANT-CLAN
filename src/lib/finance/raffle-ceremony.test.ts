import { describe, expect, it } from "vitest";
import {
  buildCeremonyReelLabels,
  formatLagosCountdown,
  resolveFeaturedRaffleDraw,
} from "./raffle-ceremony";

describe("raffle-ceremony helpers", () => {
  it("formats countdown cleanly across hours, days, and expiry", () => {
    const base = Date.parse("2026-12-13T12:00:00.000Z");
    expect(formatLagosCountdown("2026-12-13T13:05:09.000Z", base)).toEqual({
      label: "01h 05m 09s",
      expired: false,
      totalSeconds: 3909,
    });
    expect(formatLagosCountdown("2026-12-15T14:00:00.000Z", base)).toEqual({
      label: "2d 02h 00m",
      expired: false,
      totalSeconds: 180000,
    });
    expect(formatLagosCountdown("2026-12-13T11:59:59.000Z", base)?.expired).toBe(true);
  });

  it("prioritizes upcoming active draw over settled draws in spotlight selection", () => {
    const now = Date.parse("2026-12-13T12:00:00.000Z");
    const draws = [
      {
        id: "settled-1",
        weekday: 6,
        status: "settled",
        sales_close_at: "2026-12-12T19:00:00.000Z",
        draw_at: "2026-12-12T20:00:00.000Z",
      },
      {
        id: "open-2",
        weekday: 1,
        status: "open",
        sales_close_at: "2026-12-14T19:00:00.000Z",
        draw_at: "2026-12-14T20:00:00.000Z",
      },
      {
        id: "open-1",
        weekday: 7,
        status: "open",
        sales_close_at: "2026-12-13T19:00:00.000Z",
        draw_at: "2026-12-13T20:00:00.000Z",
      },
    ];
    expect(resolveFeaturedRaffleDraw(draws, now)?.id).toBe("open-1");
  });

  it("ends ceremony reel frames deterministically on the authoritative winner label", () => {
    const frames = buildCeremonyReelLabels("Adewale", ["Adewale", "Chinedu"]);
    expect(frames[frames.length - 1]).toBe("Adewale");
    expect(frames.length).toBe(15);
  });
});
