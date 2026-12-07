import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { isClanAdmin } from "@/lib/clan-config";
import type { Profile } from "@/types/database";
import { sendWhatsAppTemplate } from "@/lib/communications/whatsapp-cloud";
import { sendSms, smsStopRequested } from "@/lib/communications/sms";
import { sendEmail } from "@/lib/communications/email";
import { isQuietHour } from "@/lib/communications/quiet-hours";
import { sendWebPush } from "@/lib/communications/push";

type MessageRow = {
  id: string;
  recipient_user_id: string;
  channel: string;
  category: string;
  template_key: string;
  template_variables: Record<string, string> | null;
  destination: string | null;
  link_url: string | null;
  event_type: string;
  status: string;
  scheduled_at: string;
};

export async function POST(req: NextRequest) {
  const secret = req.headers.get("x-trc-comm-secret");
  const secretOk =
    Boolean(process.env.TRC_COMM_DISPATCH_SECRET) &&
    secret === process.env.TRC_COMM_DISPATCH_SECRET;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!secretOk) {
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (!me || !isClanAdmin((me as Profile).role)) {
      return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    }
  }

  const db = createServiceRoleClient() || supabase;
  const body = await req.json().catch(() => ({}));
  const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
  if (ids.length === 0) {
    return NextResponse.json({ ok: false, error: "ids required" }, { status: 400 });
  }
  if (ids.length > 25) {
    return NextResponse.json({ ok: false, error: "rate limit" }, { status: 429 });
  }

  const { data: settings } = await db.from("trc_comm_settings").select("*").eq("id", "trc").maybeSingle();
  const quiet = isQuietHour(
    new Date(),
    String(settings?.quiet_start || "22:00").slice(0, 5),
    String(settings?.quiet_end || "07:00").slice(0, 5)
  );

  const { data: rows } = await db.from("trc_comm_messages").select("*").in("id", ids);
  const results: { id: string; status: string }[] = [];

  for (const row of (rows || []) as MessageRow[]) {
    if (row.status === "suppressed" || row.status === "sent" || row.status === "delivered") {
      results.push({ id: row.id, status: row.status });
      continue;
    }
    if (quiet && row.channel !== "in_app") {
      results.push({ id: row.id, status: "deferred_quiet_hours" });
      continue;
    }
    const { data: pref } = await db
      .from("trc_comm_preferences")
      .select("opted_in")
      .eq("user_id", row.recipient_user_id)
      .eq("category", row.category)
      .eq("channel", row.channel)
      .maybeSingle();
    if (!pref?.opted_in) {
      await db.rpc("trc_comm_mark_result", {
        p_id: row.id,
        p_status: "suppressed",
        p_error: "consent withdrawn",
        p_permanent: true,
      });
      results.push({ id: row.id, status: "suppressed" });
      continue;
    }

    let outcome: { ok: boolean; status: string; providerMessageId?: string; error?: string; permanent?: boolean } = {
      ok: false,
      status: "failed",
      error: "unsupported channel",
      permanent: true,
    };
    if (row.channel === "whatsapp" && row.destination) {
      outcome = await sendWhatsAppTemplate({
        to: row.destination,
        templateKey: row.template_key,
        variables: Object.values(row.template_variables || {}),
        marketing: row.category === "sponsor_marketing",
      });
    } else if (row.channel === "sms" && row.destination) {
      if (smsStopRequested(String(body.stopText || ""))) {
        outcome = { ok: false, status: "suppressed", error: "stop", permanent: true };
      } else {
        outcome = await sendSms({
          to: row.destination,
          body: `${row.event_type}. ${row.link_url || ""}`.trim(),
        });
      }
    } else if (row.channel === "email" && row.destination) {
      outcome = await sendEmail({
        to: row.destination,
        subject: row.event_type,
        html: `<p>${row.event_type}</p><p><a href="${row.link_url || "/notifications"}">Open</a></p>`,
      });
    } else if (row.channel === "push") {
      const { data: sub } = await db
        .from("trc_push_subscriptions")
        .select("endpoint, p256dh, auth")
        .eq("user_id", row.recipient_user_id)
        .is("disabled_at", null)
        .limit(1)
        .maybeSingle();
      if (!sub) {
        outcome = { ok: false, status: "failed", error: "no push subscription", permanent: true };
      } else {
        const pushed = await sendWebPush({
          subscription: sub,
          title: row.event_type,
          body: row.link_url || row.event_type,
          url: row.link_url || "/notifications",
        });
        outcome = pushed;
        if (pushed.disableSubscription) {
          await db
            .from("trc_push_subscriptions")
            .update({ disabled_at: new Date().toISOString() })
            .eq("endpoint", sub.endpoint);
        }
      }
    } else if (row.channel === "in_app") {
      outcome = { ok: true, status: "sent" };
    }

    await db.rpc("trc_comm_mark_result", {
      p_id: row.id,
      p_status: outcome.ok ? "sent" : outcome.status === "suppressed" ? "suppressed" : "failed",
      p_provider_message_id: outcome.providerMessageId || null,
      p_error: outcome.error || null,
      p_permanent: Boolean(outcome.permanent),
    });
    results.push({ id: row.id, status: outcome.ok ? "sent" : outcome.status });
  }

  return NextResponse.json({ ok: true, results });
}
