import { NextRequest, NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { metaSignatureValid } from "@/lib/communications/meta-signature";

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
    entry?: { changes?: { value?: { statuses?: { id?: string; status?: string }[] } }[] }[];
  };
  const statuses = payload.entry?.flatMap((entry) =>
    entry.changes?.flatMap((change) => change.value?.statuses || []) || []
  ) || [];
  for (const item of statuses) {
    if (!item.id || !item.status) continue;
    const mapped =
      item.status === "read" ? "read" : item.status === "delivered" ? "delivered" : item.status === "failed" ? "failed" : "sent";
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
  return NextResponse.json({ ok: true });
}
