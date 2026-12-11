import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { isAdPlacementAllowed } from "@/lib/monetization/prize-funding";
import { evaluateArenaAdRequest } from "@/lib/monetization/ad-telemetry";
import { arenaReadLimitResponse } from "@/lib/arena/read-rate-limit";

export const runtime = "nodejs";

const CLICK_FLOOD_WINDOW_MS = 60_000;

function fingerprintFor(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const ua = request.headers.get("user-agent") || "";
  return createHash("sha256").update(`${forwarded}:${ua}`).digest("hex").slice(0, 32);
}

export async function POST(request: Request) {
  const limited = arenaReadLimitResponse(request);
  if (limited) return limited;

  let body: {
    interactionId?: string;
    campaignId?: string;
    kind?: "impression" | "click";
    surface?: string;
    renderedAtMs?: number;
    tabVisible?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body.campaignId?.trim() || !body.surface?.trim() || !body.interactionId?.trim()) {
    return NextResponse.json(
      { error: "interactionId, campaignId, and surface are required" },
      { status: 400 }
    );
  }
  if (body.kind !== "impression" && body.kind !== "click") {
    return NextResponse.json({ error: "kind must be impression or click" }, { status: 400 });
  }
  if (!isAdPlacementAllowed(body.surface)) {
    return NextResponse.json(
      {
        ok: false,
        status: "rejected_policy",
        reason: "forbidden_gameplay_surface",
        eligibleForPrizePoolGuarantee: false,
      },
      { status: 400 }
    );
  }

  const db = createServiceRoleClient();
  if (!db) {
    return NextResponse.json(
      {
        ok: false,
        error: "Arena ad telemetry storage is not configured.",
        eligibleForPrizePoolGuarantee: false,
      },
      { status: 503 }
    );
  }

  const nowMs = Date.now();
  const userAgent = request.headers.get("user-agent") || "";
  const actorFingerprint = fingerprintFor(request);
  const signal = {
    interactionId: body.interactionId.trim(),
    campaignId: body.campaignId.trim(),
    kind: body.kind,
    surface: body.surface,
    actorFingerprint,
    userAgent,
    occurredAtMs: nowMs,
    renderedAtMs: typeof body.renderedAtMs === "number" ? body.renderedAtMs : undefined,
    tabVisible: body.tabVisible !== false,
  };

  const campaign = await db
    .from("ad_campaigns")
    .select("id, is_active")
    .eq("id", signal.campaignId)
    .maybeSingle();
  if (campaign.error) {
    return NextResponse.json(
      { ok: false, error: campaign.error.message, eligibleForPrizePoolGuarantee: false },
      { status: 500 }
    );
  }
  const entitlements = await db
    .from("trc_sponsorship_entitlements")
    .select("approved_at, starts_at, ends_at, allowed_surfaces")
    .eq("ad_campaign_id", signal.campaignId);
  if (entitlements.error) {
    return NextResponse.json(
      { ok: false, error: entitlements.error.message, eligibleForPrizePoolGuarantee: false },
      { status: 500 }
    );
  }
  const entitlementAllowsSurface = (entitlements.data ?? []).some((row) => {
    if (!row.approved_at) return false;
    const starts = Date.parse(String(row.starts_at));
    const ends = Date.parse(String(row.ends_at));
    if (!Number.isFinite(starts) || !Number.isFinite(ends) || nowMs < starts || nowMs >= ends) {
      return false;
    }
    const surfaces = Array.isArray(row.allowed_surfaces) ? row.allowed_surfaces : [];
    return surfaces.includes(signal.surface);
  });

  const seen = await db
    .from("trc_arena_ad_signals")
    .select("interaction_id")
    .eq("interaction_id", signal.interactionId)
    .maybeSingle();
  const lastImpression = await db
    .from("trc_arena_ad_signals")
    .select("occurred_at")
    .eq("campaign_id", signal.campaignId)
    .eq("actor_fingerprint", actorFingerprint)
    .eq("kind", "impression")
    .eq("classification", "valid")
    .order("occurred_at", { ascending: false })
    .limit(1);
  const recentClicks = await db
    .from("trc_arena_ad_signals")
    .select("occurred_at")
    .eq("actor_fingerprint", actorFingerprint)
    .eq("kind", "click")
    .eq("classification", "valid")
    .gte("occurred_at", new Date(nowMs - CLICK_FLOOD_WINDOW_MS).toISOString());

  const classification = evaluateArenaAdRequest({
    surface: signal.surface,
    campaignActive: Boolean(campaign.data?.is_active),
    entitlementAllowsSurface,
    signal,
    history: {
      interactionSeen: Boolean(seen.data),
      lastImpressionAtMs: lastImpression.data?.[0]?.occurred_at
        ? Date.parse(String(lastImpression.data[0].occurred_at))
        : null,
      recentClickAtMs: (recentClicks.data ?? [])
        .map((row) => Date.parse(String(row.occurred_at)))
        .filter((ts) => Number.isFinite(ts)),
    },
  });

  if (classification.status === "rejected_policy") {
    return NextResponse.json({
      ok: false,
      classification,
      eligibleForPrizePoolGuarantee: false,
    });
  }

  const inserted = await db.from("trc_arena_ad_signals").insert({
    interaction_id: signal.interactionId,
    campaign_id: signal.campaignId,
    kind: signal.kind,
    surface: signal.surface,
    actor_fingerprint: actorFingerprint,
    classification: classification.status,
    reason: classification.status === "flagged_ivt" ? classification.reason : null,
    occurred_at: new Date(nowMs).toISOString(),
  });
  if (inserted.error) {
    if (inserted.error.code === "23505") {
      return NextResponse.json({
        ok: true,
        classification: { status: "flagged_ivt", reason: "duplicate_interaction_id" },
        eligibleForPrizePoolGuarantee: false,
      });
    }
    return NextResponse.json(
      { ok: false, error: inserted.error.message, eligibleForPrizePoolGuarantee: false },
      { status: 500 }
    );
  }

  let counterWarning: string | null = null;
  if (classification.status === "valid") {
    const tracked = await db.rpc("track_ad_interaction", {
      p_campaign_id: signal.campaignId,
      p_event_type: signal.kind,
    });
    if (tracked.error) {
      counterWarning = tracked.error.message;
    }
  } else {
    const ivtInsert = await db.from("trc_ad_invalid_traffic_events").insert({
      campaign_id: signal.campaignId,
      viewer_key: actorFingerprint,
      event_type: signal.kind,
      rejection_reason: classification.reason,
    });
    if (ivtInsert.error) {
      counterWarning = ivtInsert.error.message;
    }
  }

  return NextResponse.json({
    ok: true,
    classification,
    ...(counterWarning ? { counterWarning } : {}),
    eligibleForPrizePoolGuarantee: false,
  });
}
