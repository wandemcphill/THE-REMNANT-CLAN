import { NextRequest, NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { resendSignatureValid } from "@/lib/communications/meta-signature";

export async function POST(req: NextRequest) {
  const raw = await req.text();
  const valid = resendSignatureValid(
    raw,
    {
      id: req.headers.get("svix-id"),
      timestamp: req.headers.get("svix-timestamp"),
      signature: req.headers.get("svix-signature"),
    },
    process.env.RESEND_WEBHOOK_SECRET || ""
  );
  if (!valid) return NextResponse.json({ ok: false }, { status: 401 });
  const service = createServiceRoleClient();
  if (!service) return NextResponse.json({ ok: false, error: "service role is not configured" }, { status: 503 });
  const payload = JSON.parse(raw) as {
    type?: string;
    data?: { email_id?: string };
  };
  const emailId = payload.data?.email_id;
  if (!emailId || !payload.type) return NextResponse.json({ ok: true });
  const { data: row } = await service
    .from("trc_comm_messages")
    .select("id, recipient_user_id")
    .eq("provider_message_id", emailId)
    .maybeSingle();
  if (!row?.id) return NextResponse.json({ ok: true });
  if (payload.type === "email.delivered") {
    await service.rpc("trc_comm_mark_result", {
      p_id: row.id,
      p_status: "delivered",
      p_provider_message_id: emailId,
    });
  } else if (payload.type === "email.bounced" || payload.type === "email.complained") {
    await service.rpc("trc_comm_mark_result", {
      p_id: row.id,
      p_status: "failed",
      p_provider_message_id: emailId,
      p_permanent: true,
      p_error: payload.type,
    });
    if (payload.type === "email.complained" && row.recipient_user_id) {
      await service.rpc("trc_comm_apply_channel_opt_out", {
        p_user_id: row.recipient_user_id,
        p_channel: "email",
        p_source: "email_complaint",
      });
    }
  }
  return NextResponse.json({ ok: true });
}
