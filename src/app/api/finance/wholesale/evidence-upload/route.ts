import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import {
  verifyKycDocumentSignature,
  normalizeRasterImage,
  verifyKycPdfDocument,
} from "@/lib/media/upload-verification";
import { parseMultipartFormDataBounded } from "@/lib/media/request-size";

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

  const parsedMultipart = await parseMultipartFormDataBounded(
    request,
    MAX_BYTES
  );
  if (!parsedMultipart.ok) {
    return NextResponse.json(
      {
        error:
          parsedMultipart.reason === "too_large"
            ? "The receipt upload exceeds the 10 MB limit."
            : "A valid multipart receipt file is required.",
      },
      { status: parsedMultipart.reason === "too_large" ? 413 : 400 }
    );
  }

  const form = parsedMultipart.formData;
  const file = form.get("file");
  const orderId = String(form.get("orderId") || "").trim();

  if (!orderId) {
    return NextResponse.json({ error: "orderId required" }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file required" }, { status: 400 });
  }
  if (!ALLOWED.has(file.type)) {
    return NextResponse.json(
      { error: "Only jpeg, png, webp, or pdf receipts are allowed" },
      { status: 400 }
    );
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "Receipt must be 10 MB or smaller" },
      { status: 400 }
    );
  }

  const { data: order } = await supabase
    .from("trc_coin_purchase_orders")
    .select("id, trader_user_id, provider, status")
    .eq("id", orderId)
    .eq("trader_user_id", user.id)
    .eq("provider", "manual")
    .maybeSingle();

  if (!order) {
    return NextResponse.json(
      { error: "Manual wholesale order not found for your account" },
      { status: 404 }
    );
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
        code: "RECEIPT_CONTENT_SIGNATURE_INVALID",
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
        { error: pdf.error, code: "RECEIPT_PDF_VALIDATION_FAILED" },
        { status: 415 }
      );
    }
  } else {
    const normalized = await normalizeRasterImage(bytes, file.type);
    if (!normalized.ok) {
      return NextResponse.json(
        { error: normalized.error, code: "RECEIPT_IMAGE_NORMALIZATION_FAILED" },
        { status: 415 }
      );
    }
    if (normalized.bytes.byteLength > MAX_BYTES) {
      return NextResponse.json(
        { error: "Normalized receipt image exceeds 10 MB limit." },
        { status: 413 }
      );
    }
    uploadBytes = Buffer.from(normalized.bytes);
    storedMime = normalized.detectedMime;
  }

  const service = createServiceRoleClient();
  if (!service) {
    return NextResponse.json(
      { error: "Service role unavailable" },
      { status: 500 }
    );
  }

  const ext = storedMime === "application/pdf" ? "pdf" : "webp";
  const objectPath = `wholesale/${user.id}/${orderId}/${randomUUID()}.${ext}`;
  const { error: upErr } = await service.storage
    .from(BUCKET)
    .upload(objectPath, uploadBytes, {
      contentType: storedMime,
      upsert: false,
    });
  if (upErr) {
    return NextResponse.json({ error: upErr.message }, { status: 400 });
  }

  return NextResponse.json({
    storagePath: objectPath,
    mimeType: storedMime,
  });
}
