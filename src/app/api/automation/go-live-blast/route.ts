import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isClanAdmin } from "@/lib/clan-config";
import type { MemberAudienceCrm, Profile } from "@/types/database";

/**
 * Low-API Automated LIVE Stream Alert Engine (Email + WhatsApp + Web Push — ZERO SMS).
 * Sends the clickable TikTok LIVE URL directly to opted-in followers, with 1-click opt-out links.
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

  // 1. Trigger instant Web Push + Realtime Show Bell Alert
  await Promise.all([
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

  // 2. Fetch all opted-in Email & WhatsApp subscribers
  const { data: crmRows } = await supabase
    .from("member_audience_crm")
    .select("*");

  const list = (crmRows || []) as MemberAudienceCrm[];
  const emailTargets = list.filter((r) => r.opt_in_email && r.email);
  const whatsappTargets = list.filter((r) => r.opt_in_whatsapp && r.whatsapp_phone);

  // 3. Low-API Email Dispatch (Zero SDK — native fetch if RESEND_API_KEY is set)
  let emailsDispatched = 0;
  const resendKey = process.env.RESEND_API_KEY;
  const fromEmail =
    process.env.TRC_FROM_EMAIL || "Mumcy Imisi TRC <live@theremnantclan.com>";

  if (resendKey && emailTargets.length > 0) {
    await Promise.all(
      emailTargets.map(async (target) => {
        const optOutUrl = `${appOrigin}/alerts?token=${target.unsubscribe_token}&channel=email`;
        const html = `
          <div style="font-family:system-ui,sans-serif;max-width:540px;margin:0 auto;padding:24px;background:#09090d;color:#f6f3ec;border-radius:16px;border:1px solid #f5c542;">
            <p style="color:#f5c542;font-weight:800;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;">The Remnant Clan (TRC) · Official LIVE Alert</p>
            <h2 style="color:#ffffff;margin:8px 0 12px;">${headline}</h2>
            <p style="color:#d4d4d8;line-height:1.6;">${message}</p>
            <p style="margin:24px 0;">
              <a href="${liveUrl}" style="display:inline-block;background:#f5c542;color:#09090b;font-weight:900;padding:14px 24px;border-radius:12px;text-decoration:none;">
                Join Mumcy Imisi LIVE Stream Now →
              </a>
            </p>
            <p style="font-size:11px;color:#71717a;margin-top:28px;">
              You opted in to TRC LIVE alerts. <a href="${optOutUrl}" style="color:#f5c542;">Unsubscribe in 1 click</a>.
            </p>
          </div>
        `;
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [target.email],
            subject: headline,
            html,
          }),
        }).catch(() => null);
        if (r?.ok) emailsDispatched += 1;
      })
    );
  }

  // 4. Optional Self-Hosted WhatsApp Webhook + Direct Zero-API wa.me Queue Links
  const waWebhook = process.env.WHATSAPP_WEBHOOK_URL;
  let whatsappWebhookSent = 0;
  const whatsappDirectLinks = whatsappTargets.map((t) => {
    const digits = (t.whatsapp_phone || "").replace(/[^0-9]/g, "");
    const optOutUrl = `${appOrigin}/alerts?token=${t.unsubscribe_token}&channel=whatsapp`;
    const text = `🔴 *${headline}*\n\n${message}\n\n👉 *Click to Join LIVE:* ${liveUrl}\n\n_(Opt out anytime: ${optOutUrl})_`;
    return {
      phone: t.whatsapp_phone,
      waUrl: `https://wa.me/${digits}?text=${encodeURIComponent(text)}`,
    };
  });

  if (waWebhook && whatsappTargets.length > 0) {
    const resp = await fetch(waWebhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        headline,
        message,
        liveUrl,
        recipients: whatsappDirectLinks,
      }),
    }).catch(() => null);
    if (resp?.ok) whatsappWebhookSent = whatsappTargets.length;
  }

  return NextResponse.json({
    ok: true,
    pushBroadcasted: true,
    emailEligibleCount: emailTargets.length,
    emailsDispatched,
    emailMode: resendKey ? "live_resend_api" : "ready_queue_mode",
    whatsappEligibleCount: whatsappTargets.length,
    whatsappWebhookSent,
    whatsappDirectLinks: whatsappDirectLinks.slice(0, 50),
  });
}
