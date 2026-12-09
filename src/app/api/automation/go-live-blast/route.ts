import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isClanAdmin } from "@/lib/clan-config";
import { fanoutQueueResult, noteWriteError } from "@/lib/communications/write-result";
import type { Profile } from "@/types/database";

/**
 * Queues LIVE alerts for members who follow this host or affiliate and opted into live_alerts.
 * Does not send WhatsApp, SMS, or email directly and does not use wa.me.
 */
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { data: me } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!me || !isClanAdmin((me as Profile).role)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const headline = String(
    body.headline || "🔴 MUMCY IMISI IS LIVE NOW — CLICK TO JOIN!"
  ).trim();
  const message = String(
    body.message ||
      "We are LIVE right now on TikTok (@mumcyimisiioluwa) for Box Battles, Quiz Arena & Giveaways! Tap the link below to join immediately:"
  ).trim();
  const liveUrl = String(
    body.liveUrl || "https://www.tiktok.com/@mumcyimisiioluwa/live"
  ).trim();

  const appOrigin =
    process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin || "http://localhost:3000";

  const [{ error: alertError }, { error: settingsError }] = await Promise.all([
    supabase.from("live_alerts").insert({
      sent_by: user.id,
      show_slot: "live_now",
      headline,
      body: message,
      target_url: liveUrl,
    }),
    supabase
      .from("clan_settings")
      .update({
        is_live_now: true,
        live_title: headline,
        live_stream_url: liveUrl,
      })
      .eq("id", "trc"),
  ]);

  const hostId = String(body.hostId || user.id);
  const eventType = body.affiliateId ? "affiliate_live" : "host_live";
  const contextId = String(body.affiliateId || hostId);
  const { data: fanout, error: fanoutError } = await supabase.rpc("trc_comm_fanout", {
    p_event_type: eventType,
    p_context_id: contextId,
    p_title: headline,
    p_url: eventType === "affiliate_live" ? "/affiliates" : "/live",
  });
  const queued = fanoutQueueResult(fanout, fanoutError);
  const writeError = noteWriteError(noteWriteError(null, alertError), settingsError);
  const ok = !writeError && queued.ok;
  const status = queued.blocked ? 409 : ok ? 200 : 500;

  return NextResponse.json(
    {
      ok,
      queued: ok,
      sent: false,
      eventType,
      fanout: fanout || null,
      reason: queued.blocked ? queued.reason : null,
      error: writeError || queued.reason,
      appOrigin,
    },
    { status }
  );
}
