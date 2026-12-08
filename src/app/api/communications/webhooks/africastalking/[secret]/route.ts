import { NextRequest, NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { sharedSecretValid, stopKeyword } from "@/lib/communications/meta-signature";
import { normalizePhone } from "@/lib/communications/phone";
import { providerCostMinor } from "@/lib/communications/sms";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ secret: string }> }
) {
  const { secret } = await context.params;
  if (!sharedSecretValid(secret, process.env.TRC_AT_WEBHOOK_SECRET)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const service = createServiceRoleClient();
  if (!service) return NextResponse.json({ ok: false, error: "service role is not configured" }, { status: 503 });
  const raw = await req.text();
  const params = new URLSearchParams(raw);
  const from = params.get("from") || params.get("phoneNumber") || "";
  const text = params.get("text") || "";
  const messageId = params.get("id") || params.get("messageId");
  const status = (params.get("status") || "").toLowerCase();
  const cost = params.get("cost");

  if (stopKeyword(text) || params.get("optOut") === "1") {
    const phone = normalizePhone(from.startsWith("+") ? from : `+${from}`);
    if (phone) {
      const { data: owners } = await service
        .from("member_audience_crm")
        .select("user_id")
        .eq("phone_e164", phone)
        .not("phone_verified_at", "is", null);
      for (const owner of owners || []) {
        await service.rpc("trc_comm_apply_channel_opt_out", {
          p_user_id: owner.user_id,
          p_channel: "sms",
          p_source: "sms_stop",
        });
      }
    }
  }

  if (messageId && (status.includes("success") || status.includes("fail") || status.includes("reject"))) {
    const mapped = status.includes("fail") || status.includes("reject") ? "failed" : "delivered";
    const { data: row } = await service
      .from("trc_comm_messages")
      .select("id")
      .eq("provider_message_id", messageId)
      .maybeSingle();
    if (row?.id) {
      await service.rpc("trc_comm_mark_result", {
        p_id: row.id,
        p_status: mapped,
        p_provider_message_id: messageId,
        p_permanent: mapped === "failed",
        p_error: mapped === "failed" ? status : null,
        p_cost_minor: providerCostMinor(cost) ?? null,
      });
    }
  }
  return NextResponse.json({ ok: true });
}
