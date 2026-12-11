import {
  isAdPlacementAllowed,
  type AllowedAdPlacement,
} from "@/lib/monetization/prize-funding";

export interface AdCampaignInventorySpec {
  campaignId: string;
  sponsorId: string;
  approvedByAdmin: boolean;
  isActive: boolean;
  startsAtMs: number;
  endsAtMs: number;
  allowedPlacements: readonly AllowedAdPlacement[];
  dailyImpressionCap?: number;
}

export interface AdInteractionSignal {
  interactionId: string;
  campaignId: string;
  kind: "impression" | "click";
  surface: string;
  /** Non-PII hashed device/session fingerprint. */
  actorFingerprint: string;
  userAgent: string;
  occurredAtMs: number;
  renderedAtMs?: number;
  tabVisible: boolean;
}

export type AdSignalClassification =
  | { status: "valid" }
  | { status: "rejected_policy"; reason: string }
  | { status: "flagged_ivt"; reason: string };

export interface CampaignDeliveryReport {
  campaignId: string;
  validImpressions: number;
  ivtImpressions: number;
  validClicks: number;
  ivtClicks: number;
  rejectedSignals: number;
  /** Click-through rate in basis points (`validClicks / validImpressions * 10_000`). */
  ctrBps: number;
  /**
   * Explicit Section 6.G invariant: raw or valid ad telemetry NEVER guarantees a prize pool
   * until actual cash receipt is verified & reconciled via `prize-funding.ts`.
   */
  eligibleForPrizePoolGuarantee: false;
}

const BOT_UA_PATTERN =
  /bot|crawl|spider|headless|puppeteer|playwright|selenium|phantomjs|curl|wget|python-requests|go-http-client/i;
const IMPRESSION_DEDUPE_WINDOW_MS = 10_000;
const MIN_HUMAN_CLICK_LATENCY_MS = 400;
const CLICK_FLOOD_WINDOW_MS = 60_000;
const MAX_CLICKS_PER_MINUTE_PER_ACTOR = 5;

export interface AdTrafficHistory {
  interactionSeen: boolean;
  lastImpressionAtMs: number | null;
  recentClickAtMs: readonly number[];
}

/** IVT rules shared by the in-memory engine and the database-backed Arena route. */
export function classifyAdTraffic(
  signal: AdInteractionSignal,
  history: AdTrafficHistory
): AdSignalClassification {
  if (!signal.interactionId.trim() || history.interactionSeen) {
    return { status: "flagged_ivt", reason: "duplicate_interaction_id" };
  }
  if (!signal.tabVisible) {
    return { status: "flagged_ivt", reason: "hidden_tab" };
  }
  const ua = signal.userAgent.trim();
  if (ua.length < 12 || BOT_UA_PATTERN.test(ua)) {
    return { status: "flagged_ivt", reason: "suspected_bot_ua" };
  }
  if (!signal.actorFingerprint.trim()) {
    return { status: "flagged_ivt", reason: "missing_actor_fingerprint" };
  }
  if (signal.kind === "impression") {
    if (
      history.lastImpressionAtMs !== null &&
      signal.occurredAtMs - history.lastImpressionAtMs < IMPRESSION_DEDUPE_WINDOW_MS
    ) {
      return { status: "flagged_ivt", reason: "rapid_duplicate_impression" };
    }
    return { status: "valid" };
  }
  if (
    signal.renderedAtMs !== undefined &&
    signal.occurredAtMs - signal.renderedAtMs < MIN_HUMAN_CLICK_LATENCY_MS
  ) {
    return { status: "flagged_ivt", reason: "subhuman_click_speed" };
  }
  const recent = history.recentClickAtMs.filter(
    (ts) => signal.occurredAtMs - ts <= CLICK_FLOOD_WINDOW_MS
  );
  if (recent.length >= MAX_CLICKS_PER_MINUTE_PER_ACTOR) {
    return { status: "flagged_ivt", reason: "click_flood" };
  }
  return { status: "valid" };
}

export function evaluateArenaAdRequest(input: {
  surface: string;
  campaignActive: boolean;
  entitlementAllowsSurface: boolean;
  signal: AdInteractionSignal;
  history: AdTrafficHistory;
}): AdSignalClassification {
  if (!isAdPlacementAllowed(input.surface)) {
    return { status: "rejected_policy", reason: "forbidden_gameplay_surface" };
  }
  if (!input.campaignActive || !input.entitlementAllowsSurface) {
    return { status: "rejected_policy", reason: "campaign_not_approved_or_inactive" };
  }
  return classifyAdTraffic(input.signal, input.history);
}

/**
 * Central advertising inventory delivery & invalid-traffic (IVT) safeguard engine (Section 6.G).
 */
export class AdTelemetryEngine {
  private readonly campaigns = new Map<string, AdCampaignInventorySpec>();
  private readonly seenInteractionIds = new Set<string>();
  private readonly lastImpressionByActorCampaign = new Map<string, number>();
  private readonly recentClicksByActor = new Map<string, number[]>();
  private readonly counters = new Map<
    string,
    {
      validImpressions: number;
      ivtImpressions: number;
      validClicks: number;
      ivtClicks: number;
      rejectedSignals: number;
    }
  >();

  registerCampaign(spec: AdCampaignInventorySpec): void {
    this.campaigns.set(spec.campaignId, spec);
    if (!this.counters.has(spec.campaignId)) {
      this.counters.set(spec.campaignId, {
        validImpressions: 0,
        ivtImpressions: 0,
        validClicks: 0,
        ivtClicks: 0,
        rejectedSignals: 0,
      });
    }
  }

  recordSignal(signal: AdInteractionSignal): AdSignalClassification {
    const campaign = this.campaigns.get(signal.campaignId);
    if (!campaign) {
      return { status: "rejected_policy", reason: "unknown_campaign" };
    }
    const bucket = this.counters.get(signal.campaignId)!;

    // 1. Policy & Competitive Gameplay Surface Protection
    if (!isAdPlacementAllowed(signal.surface)) {
      bucket.rejectedSignals += 1;
      return { status: "rejected_policy", reason: "forbidden_gameplay_surface" };
    }
    if (!campaign.allowedPlacements.includes(signal.surface)) {
      bucket.rejectedSignals += 1;
      return { status: "rejected_policy", reason: "surface_not_entitled" };
    }
    if (!campaign.approvedByAdmin || !campaign.isActive) {
      bucket.rejectedSignals += 1;
      return { status: "rejected_policy", reason: "campaign_not_approved_or_inactive" };
    }
    if (signal.occurredAtMs < campaign.startsAtMs || signal.occurredAtMs >= campaign.endsAtMs) {
      bucket.rejectedSignals += 1;
      return { status: "rejected_policy", reason: "outside_campaign_flight" };
    }
    if (
      signal.kind === "impression" &&
      campaign.dailyImpressionCap !== undefined &&
      bucket.validImpressions >= campaign.dailyImpressionCap
    ) {
      bucket.rejectedSignals += 1;
      return { status: "rejected_policy", reason: "daily_impression_cap_reached" };
    }

    const actorKey = `${signal.campaignId}::${signal.actorFingerprint}`;
    const verdict = classifyAdTraffic(signal, {
      interactionSeen:
        !signal.interactionId.trim() || this.seenInteractionIds.has(signal.interactionId),
      lastImpressionAtMs: this.lastImpressionByActorCampaign.get(actorKey) ?? null,
      recentClickAtMs: this.recentClicksByActor.get(signal.actorFingerprint) ?? [],
    });
    if (verdict.status === "flagged_ivt" && verdict.reason === "duplicate_interaction_id") {
      if (signal.kind === "impression") bucket.ivtImpressions += 1;
      else bucket.ivtClicks += 1;
      return verdict;
    }
    this.seenInteractionIds.add(signal.interactionId);
    if (verdict.status === "flagged_ivt") {
      if (signal.kind === "impression") bucket.ivtImpressions += 1;
      else bucket.ivtClicks += 1;
      return verdict;
    }
    if (signal.kind === "impression") {
      this.lastImpressionByActorCampaign.set(actorKey, signal.occurredAtMs);
      bucket.validImpressions += 1;
      return verdict;
    }
    const recent = (this.recentClicksByActor.get(signal.actorFingerprint) ?? []).filter(
      (ts) => signal.occurredAtMs - ts <= CLICK_FLOOD_WINDOW_MS
    );
    recent.push(signal.occurredAtMs);
    this.recentClicksByActor.set(signal.actorFingerprint, recent);
    bucket.validClicks += 1;
    return verdict;
  }

  getCampaignDeliveryReport(campaignId: string): CampaignDeliveryReport {
    const b = this.counters.get(campaignId) ?? {
      validImpressions: 0,
      ivtImpressions: 0,
      validClicks: 0,
      ivtClicks: 0,
      rejectedSignals: 0,
    };
    const ctrBps =
      b.validImpressions > 0
        ? Math.round((b.validClicks / b.validImpressions) * 10_000)
        : 0;
    return {
      campaignId,
      ...b,
      ctrBps,
      eligibleForPrizePoolGuarantee: false,
    };
  }
}
