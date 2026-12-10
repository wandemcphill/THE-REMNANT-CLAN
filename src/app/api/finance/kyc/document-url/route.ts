import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";

const BUCKET = "trc-trader-kyc";
const TTL_SECONDS = 120;
const OWNER_PATH =
  /^trader\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\//i;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { data: me } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  const role = (me as Profile | null)?.role;
  const isFinanceReviewer =
    isPlatformOwnerRole(role) || role === "chief_moderator" || role === "moderator";
  if (!me || !isFinanceReviewer) {
    return NextResponse.json(
      { error: "KYC review restricted to finance reviewers" },
      { status: 403 }
    );
  }

  const body = (await request.json()) as { documentId?: string };
  if (!body.documentId) {
    return NextResponse.json({ error: "documentId required" }, { status: 400 });
  }

  const service = createServiceRoleClient();
  if (!service) {
    return NextResponse.json({ error: "Service role unavailable" }, { status: 500 });
  }

  const { data: doc, error } = await service
    .from("trc_trader_documents")
    .select("id, storage_path, mime_type, trader_profile_id")
    .eq("id", body.documentId)
    .maybeSingle();
  if (error || !doc) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  if (
    typeof doc.storage_path !== "string" ||
    doc.storage_path.includes("..") ||
    /^https?:\/\//i.test(doc.storage_path) ||
    !OWNER_PATH.test(doc.storage_path)
  ) {
    return NextResponse.json({ error: "Invalid document storage path" }, { status: 400 });
  }

  // Fail closed: never return a signed URL unless the access audit row is recorded.
  const { error: auditErr } = await service.from("trc_coin_audit_events").insert({
    event_type: "kyc_document_viewed",
    actor_user_id: user.id,
    entity_type: "trc_trader_documents",
    entity_id: doc.id,
    detail: { trader_profile_id: doc.trader_profile_id, ttl_seconds: TTL_SECONDS },
  });
  if (auditErr) {
    return NextResponse.json(
      { error: "Could not record KYC access audit; document view denied" },
      { status: 500 }
    );
  }

  const { data: signed, error: signErr } = await service.storage
    .from(BUCKET)
    .createSignedUrl(doc.storage_path, TTL_SECONDS);
  if (signErr || !signed?.signedUrl) {
    return NextResponse.json(
      { error: signErr?.message || "Could not create signed URL" },
      { status: 400 }
    );
  }

  return NextResponse.json({
    url: signed.signedUrl,
    expiresInSeconds: TTL_SECONDS,
    mimeType: doc.mime_type,
  });
}
