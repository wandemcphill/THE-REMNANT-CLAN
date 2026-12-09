import { NextRequest, NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { sharedSecretValid, stopKeyword } from "@/lib/communications/meta-signature";
import { normalizePhone } from "@/lib/communications/phone";
import { providerCostMinor } from "@/lib/communications/sms";
import { noteWriteError } from "@/lib/communications/write-result";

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
  let writeError: string | null = null;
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
      const { data: owners, error: ownersError } = await service
        .from("member_audience_crm")
        .select("user_id")
        .eq("phone_e164", phone)
        .not("phone_verified_at", "is", null);
      writeError = noteWriteError(writeError, ownersError);
      for (const owner of owners || []) {
        const { error } = await service.rpc("trc_comm_apply_channel_opt_out", {
          p_user_id: owner.user_id,
          p_channel: "sms",
          p_source: "sms_stop",
        });
        writeError = noteWriteError(writeError, error);
      }
    }
  }

  if (messageId && (status.includes("success") || status.includes("fail") || status.includes("reject"))) {
    const mapped = status.includes("fail") || status.includes("reject") ? "failed" : "delivered";
    const { data: row, error: lookupError } = await service
      .from("trc_comm_messages")
      .select("id")
      .eq("provider_message_id", messageId)
      .maybeSingle();
    writeError = noteWriteError(writeError, lookupError);
    if (row?.id) {
      const { error } = await service.rpc("trc_comm_mark_result", {
        p_id: row.id,
        p_status: mapped,
        p_provider_message_id: messageId,
        p_permanent: mapped === "failed",
        p_error: mapped === "failed" ? status : null,
        p_cost_minor: providerCostMinor(cost) ?? null,
      });
      writeError = noteWriteError(writeError, error);
    }
  }
  if (writeError) return NextResponse.json({ ok: false, error: writeError }, { status: 500 });
  return NextResponse.json({ ok: true });
}
