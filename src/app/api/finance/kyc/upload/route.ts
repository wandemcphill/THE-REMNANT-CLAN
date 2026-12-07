import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { verifyKycDocumentSignature, verifyRasterImage } from "@/lib/media/upload-verification";

export const runtime = "nodejs";

const BUCKET = "trc-trader-kyc";
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const form = await request.formData();
  const file = form.get("file");
  const docType = String(form.get("docType") || "identity").trim();
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file required" }, { status: 400 });
  }
  if (!ALLOWED.has(file.type)) {
    return NextResponse.json(
      { error: "Only jpeg, png, webp, or pdf documents are allowed" },
      { status: 400 }
    );
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File must be 10 MB or smaller" }, { status: 400 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const signature = verifyKycDocumentSignature(
    bytes.subarray(0, 64),
    file.type
  );
  if (!signature.ok) {
    return NextResponse.json(
      {
        error: signature.error,
        code: "KYC_CONTENT_SIGNATURE_INVALID",
      },
      { status: 415 }
    );
  }

  if (file.type !== "application/pdf") {
    const decoded = await verifyRasterImage(bytes, file.type);
    if (!decoded.ok) {
      return NextResponse.json(
        {
          error: decoded.error,
          code: "KYC_IMAGE_DECODE_FAILED",
        },
        { status: 415 }
      );
    }
  }

  const { data: trader } = await supabase
    .from("trc_trader_profiles")
    .select("id, user_id, status")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!trader) {
    return NextResponse.json({ error: "Trader profile required before KYC upload" }, { status: 400 });
  }

  const service = createServiceRoleClient();
  if (!service) {
    return NextResponse.json({ error: "Service role unavailable" }, { status: 500 });
  }

  const ext =
    file.type === "application/pdf"
      ? "pdf"
      : file.type === "image/png"
        ? "png"
        : file.type === "image/webp"
          ? "webp"
          : "jpg";
  const objectPath = `trader/${user.id}/${randomUUID()}.${ext}`;
  const { error: upErr } = await service.storage.from(BUCKET).upload(objectPath, bytes, {
    contentType: file.type,
    upsert: false,
  });
  if (upErr) {
    return NextResponse.json({ error: upErr.message }, { status: 400 });
  }

  // Attach as the authenticated applicant (path ownership enforced by RPC via auth.uid()).
  const { data: docId, error: attachErr } = await supabase.rpc("trc_trader_attach_document", {
    p_doc_type: docType,
    p_storage_path: objectPath,
    p_mime_type: file.type,
  });
  if (attachErr) {
    await service.storage.from(BUCKET).remove([objectPath]);
    return NextResponse.json({ error: attachErr.message }, { status: 400 });
  }

  return NextResponse.json({
    documentId: docId,
    storagePath: objectPath,
    mimeType: file.type,
  });
}
