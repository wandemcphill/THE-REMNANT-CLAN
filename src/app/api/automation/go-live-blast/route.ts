import { NextRequest, NextResponse } from "next/server";
import { forbiddenStatusForApi } from "@/lib/auth/api-role-gates";
import { createClient } from "@/lib/supabase/server";
import { liveBlastTarget } from "@/lib/communications/live-blast-target";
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

  const { data: me } = user
    ? await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle()
    : { data: null };

  const gate = forbiddenStatusForApi(
    { userId: user?.id ?? null, role: (me as Profile | null)?.role },
    "clan_admin"
  );
  if (gate === 401 || !user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  if (gate === 403) {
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

  const affiliateId =
    typeof body.affiliateId === "string" && body.affiliateId.trim() ? body.affiliateId.trim() : null;
  const explicitHostId =
    typeof body.hostId === "string" && body.hostId.trim() ? body.hostId.trim() : null;
  let platformProfileId: string | null = null;
  if (!affiliateId && !explicitHostId) {
    const { data: platformId, error: platformError } = await supabase.rpc(
      "trc_official_platform_profile_id"
    );
    if (platformError) {
      return NextResponse.json({ ok: false, queued: false, error: platformError.message }, { status: 500 });
    }
    platformProfileId = platformId ? String(platformId) : null;
  }
  const target = liveBlastTarget({
    affiliateId,
    hostId: explicitHostId,
    platformProfileId,
  });
  if ("error" in target) {
    return NextResponse.json(
      { ok: false, queued: false, error: target.error },
      { status: 409 }
    );
  }

  const rawSlot = typeof body.showSlot === "string" ? body.showSlot.trim() : "live_now";
  const showSlot = ["live_now", "2pm", "8pm", "special"].includes(rawSlot)
    ? rawSlot
    : "live_now";

  const [{ error: alertError }, { error: settingsError }] = await Promise.all([
    supabase.from("live_alerts").insert({
      sent_by: user.id,
      show_slot: showSlot,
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

  const { data: fanout, error: fanoutError } = await supabase.rpc("trc_comm_fanout", {
    p_event_type: target.eventType,
    p_context_id: target.contextId,
    p_title: headline,
    p_url: target.url,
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
      eventType: target.eventType,
      fanout: fanout || null,
      reason: queued.blocked ? queued.reason : null,
      error: writeError || queued.reason,
      appOrigin,
    },
    { status }
  );
}
