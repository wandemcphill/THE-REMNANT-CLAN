import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import {
  BOX_INTRO_VIDEO_MAX_SECONDS,
  BOX_INTRO_VIDEO_MIN_SECONDS,
} from "@/lib/box-games/rules";

function getCloudinaryCredentials() {
  const rawUrl = process.env.CLOUDINARY_URL?.trim();
  if (rawUrl && rawUrl.startsWith("cloudinary://")) {
    try {
      const parsed = new URL(rawUrl);
      const cloudName = parsed.hostname;
      const apiKey = decodeURIComponent(parsed.username);
      const apiSecret = decodeURIComponent(parsed.password);
      if (cloudName && apiKey && apiSecret) {
        return { cloudName, apiKey, apiSecret };
      }
    } catch {
      // Fall through to split env variables if malformed
    }
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
}

/**
 * Authoritative battle video verification via Cloudinary Admin API.
 * Client-supplied duration/size/URL are ignored as authority.
 * Verification rows are written only via service_role RPC.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const publicId = typeof body?.publicId === "string" ? body.publicId.trim() : "";
  const intentId = typeof body?.intentId === "string" ? body.intentId.trim() : "";

  if (!publicId) {
    return NextResponse.json({ error: "publicId required" }, { status: 400 });
  }
  if (!/^trc\/battle\/[^/]+$/.test(publicId)) {
    return NextResponse.json(
      {
        error: "publicId must be exactly trc/battle/{basename}",
        code: "MEDIA_PUBLIC_ID_FOLDER",
      },
      { status: 400 }
    );
  }
  if (!intentId) {
    return NextResponse.json({ error: "intentId required" }, { status: 400 });
  }

  const { data: intent, error: intentErr } = await supabase
    .from("trc_media_upload_intents")
    .select(
      "id, uploader_user_id, purpose, expected_resource_type, asset_public_id, expires_at"
    )
    .eq("id", intentId)
    .maybeSingle();

  if (intentErr || !intent) {
    return NextResponse.json(
      { error: "Upload intent not found.", code: "MEDIA_INTENT_MISSING" },
      { status: 400 }
    );
  }
  if (intent.uploader_user_id !== user.id) {
    return NextResponse.json(
      {
        error: "Upload intent belongs to another user.",
        code: "MEDIA_INTENT_OWNERSHIP",
      },
      { status: 403 }
    );
  }
  if (intent.purpose !== "battle") {
    return NextResponse.json(
      { error: "Upload intent purpose mismatch.", code: "MEDIA_INTENT_PURPOSE" },
      { status: 400 }
    );
  }
  if (intent.expected_resource_type !== "video") {
    return NextResponse.json(
      {
        error: "Upload intent expected resource type is not video.",
        code: "MEDIA_INTENT_RESOURCE",
      },
      { status: 400 }
    );
  }
  if (intent.asset_public_id !== publicId) {
    return NextResponse.json(
      {
        error: "publicId does not match upload intent.",
        code: "MEDIA_INTENT_ASSET",
      },
      { status: 400 }
    );
  }
  if (new Date(intent.expires_at).getTime() < Date.now()) {
    return NextResponse.json(
      { error: "Upload intent expired.", code: "MEDIA_INTENT_EXPIRED" },
      { status: 400 }
    );
  }

  const cloudinary = getCloudinaryCredentials();
  if (!cloudinary) {
    return NextResponse.json(
      {
        error:
          "Server cannot validate video metadata (Cloudinary Admin credentials missing). Battle video not accepted.",
        code: "MEDIA_METADATA_UNAVAILABLE",
      },
      { status: 503 }
    );
  }

  const auth = Buffer.from(
    `${cloudinary.apiKey}:${cloudinary.apiSecret}`
  ).toString("base64");
  const encodedId = encodeURIComponent(publicId);
  const adminUrl = `https://api.cloudinary.com/v1_1/${cloudinary.cloudName}/resources/video/upload/${encodedId}`;

  const res = await fetch(adminUrl, {
    headers: { Authorization: `Basic ${auth}` },
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    return NextResponse.json(
      {
        error: "Uploaded video asset could not be verified on the server.",
        detail: text.slice(0, 200),
        code: "MEDIA_ASSET_MISSING",
      },
      { status: 400 }
    );
  }

  const asset = (await res.json()) as {
    public_id?: string;
    resource_type?: string;
    bytes?: number;
    duration?: number;
    format?: string;
    secure_url?: string;
  };

  if (!asset.public_id || asset.public_id !== publicId) {
    return NextResponse.json(
      {
        error: "Cloudinary public_id does not match reserved asset.",
        code: "MEDIA_PUBLIC_ID_MISMATCH",
      },
      { status: 400 }
    );
  }

  if (asset.resource_type !== "video") {
    return NextResponse.json(
      { error: "Asset is not a video.", code: "MEDIA_TYPE_INVALID" },
      { status: 400 }
    );
  }

  const duration = Number(asset.duration);
  if (!Number.isFinite(duration) || duration <= 0) {
    return NextResponse.json(
      {
        error: "Authoritative video duration unavailable.",
        code: "MEDIA_DURATION_MISSING",
      },
      { status: 400 }
    );
  }

  if (
    duration < BOX_INTRO_VIDEO_MIN_SECONDS ||
    duration > BOX_INTRO_VIDEO_MAX_SECONDS
  ) {
    return NextResponse.json(
      {
        error: `Box Game intro videos must be between ${BOX_INTRO_VIDEO_MIN_SECONDS} and ${BOX_INTRO_VIDEO_MAX_SECONDS} seconds (server-measured ${duration.toFixed(2)}s).`,
        code: "MEDIA_DURATION_OUT_OF_RANGE",
        durationSeconds: duration,
      },
      { status: 400 }
    );
  }

  const bytes = Number(asset.bytes) || 0;
  if (bytes <= 0 || bytes > 80 * 1024 * 1024) {
    return NextResponse.json(
      {
        error: "Video exceeds 80 MB limit or has invalid size.",
        code: "MEDIA_SIZE_EXCEEDED",
      },
      { status: 400 }
    );
  }

  const canonicalUrl =
    typeof asset.secure_url === "string" ? asset.secure_url.trim() : "";
  if (!canonicalUrl) {
    return NextResponse.json(
      {
        error: "Canonical Cloudinary secure_url missing.",
        code: "MEDIA_URL_MISSING",
      },
      { status: 400 }
    );
  }
  const expectedHostPrefix = `https://res.cloudinary.com/${cloudinary.cloudName}/video/upload/`;
  if (!canonicalUrl.startsWith(expectedHostPrefix)) {
    return NextResponse.json(
      {
        error: "Canonical URL must be a Cloudinary video delivery URL for this cloud.",
        code: "MEDIA_URL_HOST",
      },
      { status: 400 }
    );
  }
  const pathHasPublicId =
    canonicalUrl.includes(`/${publicId}.`) ||
    canonicalUrl.includes(`/${publicId}/`) ||
    canonicalUrl.includes(`/${publicId}?`) ||
    canonicalUrl.endsWith(`/${publicId}`);
  if (!pathHasPublicId) {
    return NextResponse.json(
      {
        error: "Canonical URL does not contain the reserved public_id path segment.",
        code: "MEDIA_URL_PUBLIC_ID",
      },
      { status: 400 }
    );
  }

  const service = createServiceRoleClient();
  if (!service) {
    return NextResponse.json(
      {
        error: "Server verification persistence unavailable.",
        code: "MEDIA_SERVICE_ROLE_MISSING",
      },
      { status: 503 }
    );
  }

  const { data: recorded, error: recordErr } = await service.rpc(
    "trc_media_record_verification",
    {
      p_payload: {
        intent_id: intentId,
        uploader_user_id: user.id,
        asset_public_id: asset.public_id,
        asset_url: canonicalUrl,
        resource_type: "video",
        duration_seconds: duration,
        byte_size: bytes,
      },
    }
  );

  if (recordErr) {
    return NextResponse.json(
      {
        error: recordErr.message || "Failed to record media verification",
        code: "MEDIA_VERIFICATION_RECORD_FAILED",
      },
      { status: 400 }
    );
  }

  const verificationId =
    recorded && typeof recorded === "object" && "verification_id" in recorded
      ? String((recorded as { verification_id: string }).verification_id)
      : null;

  if (!verificationId) {
    return NextResponse.json(
      {
        error: "Verification record missing id",
        code: "MEDIA_VERIFICATION_RECORD_FAILED",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    verificationId,
    publicId: asset.public_id,
    durationSeconds: duration,
    byteSize: bytes,
    format: asset.format ?? null,
    assetUrl: canonicalUrl,
    source: "cloudinary_admin_api",
  });
}
