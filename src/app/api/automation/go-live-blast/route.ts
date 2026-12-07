import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isClanAdmin } from "@/lib/clan-config";
import type { Profile } from "@/types/database";
import { describeBlast, resolveLiveRoute, type FanoutCounts } from "@/lib/communications/go-live";

/**
 * Queues a LIVE alert for the resolved audience.
 * Platform alerts use the official platform profile, not the signed-in admin.
 * A queued row is not a sent message.
 */
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ ok: false, queued: false, sent: false, error: "Unauthorized" }, { status: 401 });
  }

  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!me || !isClanAdmin((me as Profile).role)) {
    return NextResponse.json({ ok: false, queued: false, sent: false, error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, queued: false, sent: false, error: "invalid request" }, { status: 400 });
  }

  const headline = String(body.headline || "MUMCY IMISI IS LIVE NOW").trim();
  const message = String(body.message || "").trim();
  if (!headline) {
    return NextResponse.json({ ok: false, queued: false, sent: false, error: "headline is required" }, { status: 400 });
  }

  const { data: officialId, error: officialError } = await supabase.rpc("trc_official_platform_profile_id");
  if (officialError) {
    return NextResponse.json(
      { ok: false, queued: false, sent: false, error: "official platform profile could not be resolved" },
      { status: 503 }
    );
  }

  const route = resolveLiveRoute({
    scope: body.scope,
    affiliateId: body.affiliateId,
    hostId: body.hostId,
    officialPlatformId: typeof officialId === "string" ? officialId : null,
  });
  if (!route.ok) {
    return NextResponse.json(
      { ok: false, queued: false, sent: false, eventType: null, contextId: null, fanout: null, error: route.error },
      { status: route.status }
    );
  }

  if (route.eventType === "platform_live") {
    const liveUrl = String(body.liveUrl || "").trim();
    await Promise.all([
      supabase.from("live_alerts").insert({
        sent_by: user.id,
        show_slot: "live_now",
        headline,
        body: message,
        target_url: liveUrl || null,
      }),
      supabase
        .from("clan_settings")
        .update({
          is_live_now: true,
          live_title: headline,
          live_stream_url: liveUrl || null,
        })
        .eq("id", "trc"),
    ]);
  }

  const { data: fanout, error: fanoutError } = await supabase.rpc("trc_comm_fanout", {
    p_event_type: route.eventType,
    p_context_id: route.contextId,
    p_title: headline,
    p_url: route.eventType === "affiliate_live" ? "/affiliates" : "/live",
  });
  const counts = (fanout || null) as FanoutCounts | null;
  const queued = Boolean(counts && counts.blocked !== true && !fanoutError);
  const view = describeBlast({
    ok: !fanoutError,
    queued,
    sent: false,
    error: fanoutError?.message || null,
    fanout: counts,
  });

  return NextResponse.json({
    ok: !fanoutError,
    queued,
    sent: false,
    eventType: route.eventType,
    contextId: route.contextId,
    fanout: counts
      ? {
          considered: Number(counts.considered ?? 0),
          pending: Number(counts.pending ?? 0),
          suppressed: Math.max(0, Number(counts.considered ?? 0) - Number(counts.pending ?? 0)),
          blocked: Boolean(counts.blocked),
          templateKey: counts.template_key || null,
        }
      : null,
    error: fanoutError?.message || null,
    summary: view.title,
  });
}
