import { describe, expect, it } from "vitest";
import { AdTelemetryEngine } from "@/lib/monetization/ad-telemetry";

const HUMAN_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36";

describe("AdTelemetryEngine", () => {
  it("blocks forbidden gameplay surfaces, flags bot/rapid-click IVT, and reports delivery separate from prize guarantees", () => {
    const engine = new AdTelemetryEngine();
    engine.registerCampaign({
      campaignId: "camp-1",
      sponsorId: "sp-1",
      approvedByAdmin: true,
      isActive: true,
      startsAtMs: 1_000,
      endsAtMs: 100_000,
      allowedPlacements: ["round_break", "leaderboard"],
    });

    // 1. Forbidden surface during active question -> rejected
    expect(
      engine.recordSignal({
        interactionId: "i-bad-surface",
        campaignId: "camp-1",
        kind: "impression",
        surface: "active_question",
        actorFingerprint: "fp-1",
        userAgent: HUMAN_UA,
        occurredAtMs: 5_000,
        tabVisible: true,
      })
    ).toEqual({ status: "rejected_policy", reason: "forbidden_gameplay_surface" });

    // 2. Valid impression on round_break
    expect(
      engine.recordSignal({
        interactionId: "i-ok-1",
        campaignId: "camp-1",
        kind: "impression",
        surface: "round_break",
        actorFingerprint: "fp-1",
        userAgent: HUMAN_UA,
        occurredAtMs: 10_000,
        tabVisible: true,
      })
    ).toEqual({ status: "valid" });

    // 3. Rapid duplicate impression within 10s -> flagged IVT
    expect(
      engine.recordSignal({
        interactionId: "i-dup-window",
        campaignId: "camp-1",
        kind: "impression",
        surface: "round_break",
        actorFingerprint: "fp-1",
        userAgent: HUMAN_UA,
        occurredAtMs: 12_000,
        tabVisible: true,
      })
    ).toEqual({ status: "flagged_ivt", reason: "rapid_duplicate_impression" });

    // 4. Headless bot UA -> flagged IVT
    expect(
      engine.recordSignal({
        interactionId: "i-bot",
        campaignId: "camp-1",
        kind: "impression",
        surface: "round_break",
        actorFingerprint: "fp-bot",
        userAgent: "HeadlessChrome/125.0 Puppeteer",
        occurredAtMs: 15_000,
        tabVisible: true,
      })
    ).toEqual({ status: "flagged_ivt", reason: "suspected_bot_ua" });

    // 5. Sub-human click latency (<400ms after render) -> flagged IVT
    expect(
      engine.recordSignal({
        interactionId: "c-fast",
        campaignId: "camp-1",
        kind: "click",
        surface: "round_break",
        actorFingerprint: "fp-1",
        userAgent: HUMAN_UA,
        renderedAtMs: 20_000,
        occurredAtMs: 20_120,
        tabVisible: true,
      })
    ).toEqual({ status: "flagged_ivt", reason: "subhuman_click_speed" });

    // 6. Legitimate human click
    expect(
      engine.recordSignal({
        interactionId: "c-ok-1",
        campaignId: "camp-1",
        kind: "click",
        surface: "round_break",
        actorFingerprint: "fp-1",
        userAgent: HUMAN_UA,
        renderedAtMs: 20_000,
        occurredAtMs: 21_500,
        tabVisible: true,
      })
    ).toEqual({ status: "valid" });

    const report = engine.getCampaignDeliveryReport("camp-1");
    expect(report).toEqual({
      campaignId: "camp-1",
      validImpressions: 1,
      ivtImpressions: 2,
      validClicks: 1,
      ivtClicks: 1,
      rejectedSignals: 1,
      ctrBps: 10_000,
      eligibleForPrizePoolGuarantee: false,
    });
  });
});
