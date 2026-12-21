import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import {
  normalizeRasterImage,
  verifyKycDocumentSignature,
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

  const parsedMultipart = await parseMultipartFormDataBounded(request, MAX_BYTES);
  if (!parsedMultipart.ok) {
    return NextResponse.json(
      {
        error:
          parsedMultipart.reason === "too_large"
            ? "The evidence upload exceeds the 10 MB limit."
            : "A valid multipart receipt file is required.",
      },
      { status: parsedMultipart.reason === "too_large" ? 413 : 400 }
    );
  }

  const form = parsedMultipart.formData;
  const file = form.get("file");
  const orderId = String(form.get("orderId") || "").trim();
  const kind = String(form.get("kind") || "fiat").trim();

  if (!orderId) {
    return NextResponse.json({ error: "orderId required" }, { status: 400 });
  }
  if (!["fiat", "coin", "dispute"].includes(kind)) {
    return NextResponse.json({ error: "Invalid P2P evidence type." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file required" }, { status: 400 });
  }
  if (!ALLOWED.has(file.type)) {
    return NextResponse.json(
      { error: "Only jpeg, png, webp, or pdf screenshots are allowed" },
      { status: 400 }
    );
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "Evidence file must be 10 MB or smaller" },
      { status: 400 }
    );
  }

  const { data: order } = await supabase
    .from("trc_p2p_orders")
    .select("id, trader_user_id, customer_user_id, asset_unit, status, payment_window_expires_at, first_confirmation_at, fiat_sender_confirmed_at, fiat_receiver_confirmed_at")
    .eq("id", orderId)
    .maybeSingle();

  if (
    !order ||
    (order.customer_user_id !== user.id && order.trader_user_id !== user.id)
  ) {
    return NextResponse.json(
      { error: "P2P order not found for your account" },
      { status: 404 }
    );
  }

  if (order.asset_unit === "trc_coin") {
    if (kind !== "dispute") {
      return NextResponse.json(
        { error: "TRC Coin trades do not require receipt uploads. Attach evidence only when opening a dispute." },
        { status: 400 }
      );
    }
    const graceElapsed = Boolean(order.first_confirmation_at)
      && Date.now() >= new Date(order.first_confirmation_at as string).getTime() + 5 * 60 * 1000;
    const paymentWindowElapsed = Boolean(order.payment_window_expires_at)
      && Date.now() >= new Date(order.payment_window_expires_at as string).getTime();
    const exactlyOneConfirmed = Boolean(order.fiat_sender_confirmed_at) !== Boolean(order.fiat_receiver_confirmed_at);
    const disputeAllowed = order.status === "payment_confirming"
      ? graceElapsed && exactlyOneConfirmed
      : order.status === "payment_pending"
        ? paymentWindowElapsed && !order.fiat_sender_confirmed_at && !order.fiat_receiver_confirmed_at
        : false;
    if (!disputeAllowed) {
      return NextResponse.json(
        { error: "Dispute evidence can be uploaded only after the payment window expires or five minutes after one-sided confirmation." },
        { status: 409 }
      );
    }
  } else {
    if (kind === "dispute") {
      if (!["payment_pending", "proof_submitted", "asset_transferred"].includes(order.status)) {
        return NextResponse.json({ error: "This TikTok Coin order cannot accept dispute evidence now." }, { status: 400 });
      }
    } else if (!["payment_pending", "proof_submitted", "asset_transferred"].includes(order.status)) {
      return NextResponse.json(
        { error: "Proofs can only be uploaded while an order is active" },
        { status: 400 }
      );
    }
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const signature = verifyKycDocumentSignature(bytes.subarray(0, 64), file.type);
  if (!signature.ok) {
    return NextResponse.json(
      {
        error: signature.error,
        code: "P2P_PROOF_SIGNATURE_INVALID",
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
        { error: pdf.error, code: "P2P_PROOF_PDF_INVALID" },
        { status: 415 }
      );
    }
  } else {
    const normalized = await normalizeRasterImage(bytes, file.type);
    if (!normalized.ok) {
      return NextResponse.json(
        { error: normalized.error, code: "P2P_PROOF_IMAGE_FAILED" },
        { status: 415 }
      );
    }
    if (normalized.bytes.byteLength > MAX_BYTES) {
      return NextResponse.json(
        { error: "Normalized proof image exceeds 10 MB limit." },
        { status: 413 }
      );
    }
    uploadBytes = Buffer.from(normalized.bytes);
    storedMime = normalized.detectedMime;
  }

  const service = createServiceRoleClient();
  if (!service) {
    return NextResponse.json({ error: "Service role unavailable" }, { status: 500 });
  }

  const ext = storedMime === "application/pdf" ? "pdf" : "webp";
  const safeKind = kind === "coin" ? "coin" : kind === "dispute" ? "dispute" : "fiat";
  const objectPath = `p2p/${orderId}/${user.id}/${safeKind}-${randomUUID()}.${ext}`;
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
