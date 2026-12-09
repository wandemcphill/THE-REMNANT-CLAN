import { NextRequest, NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { metaSignatureValid, stopKeyword } from "@/lib/communications/meta-signature";
import { normalizePhone } from "@/lib/communications/phone";
import { noteWriteError } from "@/lib/communications/write-result";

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
  let writeError: string | null = null;

  for (const value of values) {
    for (const item of value?.statuses || []) {
      if (!item.id || !item.status) continue;
      const mapped =
        item.status === "read" ? "read" : item.status === "delivered" ? "delivered" : item.status === "failed" ? "failed" : null;
      if (!mapped) continue;
      const { data: row, error: lookupError } = await service
        .from("trc_comm_messages")
        .select("id")
        .eq("provider_message_id", item.id)
        .maybeSingle();
      writeError = noteWriteError(writeError, lookupError);
      if (!row?.id) continue;
      const { error } = await service.rpc("trc_comm_mark_result", {
        p_id: row.id,
        p_status: mapped,
        p_provider_message_id: item.id,
        p_permanent: mapped === "failed",
        p_error: mapped === "failed" ? "provider reported failure" : null,
      });
      writeError = noteWriteError(writeError, error);
    }
    for (const message of value?.messages || []) {
      const text = message.text?.body || "";
      if (!stopKeyword(text)) continue;
      const phone = normalizePhone(message.from?.startsWith("+") ? message.from : `+${message.from || ""}`);
      if (!phone) continue;
      const { data: owners, error: ownersError } = await service
        .from("member_audience_crm")
        .select("user_id")
        .eq("phone_e164", phone)
        .not("phone_verified_at", "is", null);
      writeError = noteWriteError(writeError, ownersError);
      for (const owner of owners || []) {
        const { error } = await service.rpc("trc_comm_apply_channel_opt_out", {
          p_user_id: owner.user_id,
          p_channel: "whatsapp",
          p_source: "whatsapp_stop",
        });
        writeError = noteWriteError(writeError, error);
      }
    }
  }
  if (writeError) return NextResponse.json({ ok: false, error: writeError }, { status: 500 });
  return NextResponse.json({ ok: true });
}
