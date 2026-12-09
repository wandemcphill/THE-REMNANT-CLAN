import { NextRequest, NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { termiiSignatureValid, stopKeyword } from "@/lib/communications/meta-signature";
import { normalizePhone } from "@/lib/communications/phone";
import { providerCostMinor } from "@/lib/communications/sms";
import { noteWriteError } from "@/lib/communications/write-result";

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!termiiSignatureValid(raw, req.headers.get("x-termii-signature"), process.env.TRC_TERMII_WEBHOOK_SECRET || "")) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const service = createServiceRoleClient();
  if (!service) return NextResponse.json({ ok: false, error: "service role is not configured" }, { status: 503 });
  let writeError: string | null = null;
  const payload = JSON.parse(raw) as {
    type?: string;
    message_id?: string;
    sender?: string;
    message?: string;
    status?: string;
    cost?: string | null;
  };
  if (payload.type === "inbound" && stopKeyword(payload.message || "")) {
    const phone = normalizePhone(payload.sender?.startsWith("+") ? payload.sender : `+${payload.sender || ""}`);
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
  if (payload.message_id && payload.status) {
    const status = payload.status.toLowerCase();
    const mapped = status.includes("deliver") ? "delivered" : status.includes("fail") || status.includes("reject") || status.includes("dnd") ? "failed" : null;
    if (mapped) {
      const { data: row, error: lookupError } = await service
        .from("trc_comm_messages")
        .select("id")
        .eq("provider_message_id", payload.message_id)
        .maybeSingle();
      writeError = noteWriteError(writeError, lookupError);
      if (row?.id) {
        const { error } = await service.rpc("trc_comm_mark_result", {
          p_id: row.id,
          p_status: mapped,
          p_provider_message_id: payload.message_id,
          p_permanent: mapped === "failed",
          p_error: mapped === "failed" ? payload.status : null,
          p_cost_minor: providerCostMinor(payload.cost) ?? null,
        });
        writeError = noteWriteError(writeError, error);
      }
    }
  }
  if (writeError) return NextResponse.json({ ok: false, error: writeError }, { status: 500 });
  return NextResponse.json({ ok: true });
}
