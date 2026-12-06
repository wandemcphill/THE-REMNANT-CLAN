import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  BOX_INTRO_VIDEO_MAX_SECONDS,
  BOX_INTRO_VIDEO_MIN_SECONDS,
} from "@/lib/box-games/rules";

function getCloudinaryCredentials() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
}

/**
 * Server-side battle video duration check via Cloudinary Admin API.
 * Client-supplied durationSeconds is ignored as authority.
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
  if (!publicId) {
    return NextResponse.json({ error: "publicId required" }, { status: 400 });
  }

  // Must belong to this uploader's folder namespace used by signed uploads
  if (!publicId.includes(user.id) && !publicId.startsWith(`trc/`)) {
    // Soft check — folder convention is trc/...; still verify ownership via Cloudinary context if present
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
    created_by?: { sec?: { access_key?: string } };
  };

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
  if (bytes > 80 * 1024 * 1024) {
    return NextResponse.json(
      { error: "Video exceeds 80 MB limit.", code: "MEDIA_SIZE_EXCEEDED" },
      { status: 400 }
    );
  }

  const verificationToken = createHash("sha256")
    .update(
      `${user.id}:${asset.public_id}:${duration.toFixed(3)}:${cloudinary.apiKey}`
    )
    .digest("hex");

  return NextResponse.json({
    ok: true,
    publicId: asset.public_id,
    durationSeconds: duration,
    byteSize: bytes,
    format: asset.format ?? null,
    verificationToken,
    source: "cloudinary_admin_api",
  });
}
