import { NextRequest, NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { metaSignatureValid, stopKeyword } from "@/lib/communications/meta-signature";
import { normalizePhone } from "@/lib/communications/phone";

type StatusItem = { id?: string; status?: string };
type InboundItem = { from?: string; text?: { body?: string }; type?: string };

export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get("hub.mode");
  const token = req.nextUrl.searchParams.get("hub.verify_token");
  const challenge = req.nextUrl.searchParams.get("hub.challenge");
  if (mode === "subscribe" && token && token === process.env.META_WEBHOOK_VERIFY_TOKEN) {
    return new NextResponse(challenge || "", { status: 200 });
  }
  return NextResponse.json({ ok: false }, { status: 403 });
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  const secret = process.env.META_APP_SECRET || "";
  if (!metaSignatureValid(raw, req.headers.get("x-hub-signature-256"), secret)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const service = createServiceRoleClient();
  if (!service) {
    return NextResponse.json({ ok: false, error: "service role is not configured" }, { status: 503 });
  }
  const payload = JSON.parse(raw) as {
    entry?: { changes?: { value?: { statuses?: StatusItem[]; messages?: InboundItem[] } }[] }[];
  };
  const values = payload.entry?.flatMap((entry) => entry.changes?.map((change) => change.value) || []) || [];

  for (const value of values) {
    for (const item of value?.statuses || []) {
      if (!item.id || !item.status) continue;
      const mapped =
        item.status === "read" ? "read" : item.status === "delivered" ? "delivered" : item.status === "failed" ? "failed" : null;
      if (!mapped) continue;
      const { data: row } = await service
        .from("trc_comm_messages")
        .select("id")
        .eq("provider_message_id", item.id)
        .maybeSingle();
      if (!row?.id) continue;
      await service.rpc("trc_comm_mark_result", {
        p_id: row.id,
        p_status: mapped,
        p_provider_message_id: item.id,
        p_permanent: mapped === "failed",
        p_error: mapped === "failed" ? "provider reported failure" : null,
      });
    }
    for (const message of value?.messages || []) {
      const text = message.text?.body || "";
      if (!stopKeyword(text)) continue;
      const phone = normalizePhone(message.from?.startsWith("+") ? message.from : `+${message.from || ""}`);
      if (!phone) continue;
      const { data: owners } = await service
        .from("member_audience_crm")
        .select("user_id")
        .eq("phone_e164", phone)
        .not("phone_verified_at", "is", null);
      for (const owner of owners || []) {
        await service.rpc("trc_comm_apply_channel_opt_out", {
          p_user_id: owner.user_id,
          p_channel: "whatsapp",
          p_source: "whatsapp_stop",
        });
      }
    }
  }
  return NextResponse.json({ ok: true });
}
