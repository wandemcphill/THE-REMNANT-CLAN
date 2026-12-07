import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { verifyKycDocumentSignature, normalizeRasterImage, verifyKycPdfDocument } from "@/lib/media/upload-verification";
import { validateMultipartContentLength } from "@/lib/media/request-size";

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

  const requestSize = validateMultipartContentLength(
    request.headers.get("content-length"),
    MAX_BYTES
  );
  if (!requestSize.ok) {
    return NextResponse.json(
      {
        error:
          requestSize.reason === "too_large"
            ? "The KYC multipart request exceeds the 10 MB limit."
            : "Invalid Content-Length header.",
      },
      { status: requestSize.reason === "too_large" ? 413 : 400 }
    );
  }

  const form = await request.formData().catch(() => null);
  if (!form) {
    return NextResponse.json({ error: "A multipart KYC document is required." }, { status: 400 });
  }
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

  let uploadBytes = bytes;
  let storedMime = file.type;

  if (file.type === "application/pdf") {
    const pdf = await verifyKycPdfDocument(bytes);
    if (!pdf.ok) {
      return NextResponse.json(
        {
          error: pdf.error,
          code: "KYC_PDF_VALIDATION_FAILED",
        },
        { status: 415 }
      );
    }
  } else {
    const normalized = await normalizeRasterImage(bytes, file.type);
    if (!normalized.ok) {
      return NextResponse.json(
        {
          error: normalized.error,
          code: "KYC_IMAGE_NORMALIZATION_FAILED",
        },
        { status: 415 }
      );
    }
    if (normalized.bytes.byteLength > MAX_BYTES) {
      return NextResponse.json(
        {
          error: "The normalized KYC image exceeds the 10 MB storage limit.",
          code: "KYC_NORMALIZED_SIZE_LIMIT",
        },
        { status: 413 }
      );
    }
    uploadBytes = Buffer.from(normalized.bytes);
    storedMime = normalized.detectedMime;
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

  const ext = storedMime === "application/pdf" ? "pdf" : "webp";
  const objectPath = `trader/${user.id}/${randomUUID()}.${ext}`;
  const { error: upErr } = await service.storage.from(BUCKET).upload(objectPath, uploadBytes, {
    contentType: storedMime,
    upsert: false,
  });
  if (upErr) {
    return NextResponse.json({ error: upErr.message }, { status: 400 });
  }

  // Attach as the authenticated applicant (path ownership enforced by RPC via auth.uid()).
  const { data: docId, error: attachErr } = await supabase.rpc("trc_trader_attach_document", {
    p_doc_type: docType,
    p_storage_path: objectPath,
    p_mime_type: storedMime,
  });
  if (attachErr) {
    await service.storage.from(BUCKET).remove([objectPath]);
    return NextResponse.json({ error: attachErr.message }, { status: 400 });
  }

  return NextResponse.json({
    documentId: docId,
    storagePath: objectPath,
    mimeType: storedMime,
  });
}
