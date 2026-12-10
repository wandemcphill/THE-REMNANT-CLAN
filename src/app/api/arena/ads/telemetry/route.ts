import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { isAdPlacementAllowed } from "@/lib/monetization/prize-funding";
import { AdTelemetryEngine } from "@/lib/monetization/ad-telemetry";

export const runtime = "nodejs";

const arenaAdEngine = new AdTelemetryEngine();

export async function POST(request: Request) {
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

  if (!body.campaignId?.trim() || !body.surface?.trim()) {
    return NextResponse.json(
      { error: "campaignId and surface are required" },
      { status: 400 }
    );
  }

  if (body.kind !== "impression" && body.kind !== "click") {
    return NextResponse.json(
      { error: "kind must be 'impression' or 'click'" },
      { status: 400 }
    );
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

  const ua = request.headers.get("user-agent") || "";
  const forwarded = request.headers.get("x-forwarded-for") || "local";
  const actorFingerprint = createHash("sha256")
    .update(`${forwarded}:${ua}`)
    .digest("hex")
    .slice(0, 16);

  const nowMs = Date.now();
  const interactionId =
    body.interactionId?.trim() || `ad-${nowMs}-${Math.random().toString(36).slice(2, 8)}`;

  const classification = arenaAdEngine.recordSignal({
    interactionId,
    campaignId: body.campaignId.trim(),
    kind: body.kind,
    surface: body.surface,
    actorFingerprint,
    userAgent: ua,
    occurredAtMs: nowMs,
    renderedAtMs: typeof body.renderedAtMs === "number" ? body.renderedAtMs : undefined,
    tabVisible: body.tabVisible !== false,
  });

  return NextResponse.json({
    ok: true,
    classification,
    eligibleForPrizePoolGuarantee: false,
  });
}
