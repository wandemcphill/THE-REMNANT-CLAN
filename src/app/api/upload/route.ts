import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { validateUploadPolicy, type UploadPurpose } from "@/lib/upload-policy";
import { createMediaVerificationToken } from "@/lib/media/upload-verification";

interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

function getCloudinaryCredentials(): CloudinaryCredentials | null {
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
  if (cloudName && apiKey && apiSecret) {
    return { cloudName, apiKey, apiSecret };
  }

  return null;
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Invalid upload request body." },
        { status: 400 }
      );
    }

    const payload = body as Record<string, unknown>;
    const filename =
      typeof payload.filename === "string" ? payload.filename.trim() : "";
    if (!filename || typeof payload.contentType !== "string") {
      return NextResponse.json(
        { error: "Missing filename or contentType" },
        { status: 400 }
      );
    }

    const policy = validateUploadPolicy({
      purpose: payload.purpose,
      contentType: payload.contentType,
    });
    if (!policy.ok) {
      return NextResponse.json({ error: policy.error }, { status: 400 });
    }

    const purpose: UploadPurpose = policy.purpose;
    const contentType = policy.contentType;
    const isVideo = policy.isVideo;
    const durationSeconds = payload.durationSeconds;
    const byteSize = payload.byteSize;

    const maxBytes = isVideo ? 80 * 1024 * 1024 : 8 * 1024 * 1024;
    if (
      typeof byteSize !== "number" ||
      !Number.isFinite(byteSize) ||
      byteSize <= 0
    ) {
      return NextResponse.json(
        { error: "File size is required." },
        { status: 400 }
      );
    }
    if (byteSize > maxBytes) {
      return NextResponse.json(
        {
          error: isVideo
            ? "Videos must be 80 MB or smaller."
            : "Images must be 8 MB or smaller.",
        },
        { status: 400 }
      );
    }

    if (isVideo) {
      if (
        typeof durationSeconds !== "number" ||
        !Number.isFinite(durationSeconds) ||
        durationSeconds <= 0
      ) {
        return NextResponse.json(
          { error: "Video duration is required before upload." },
          { status: 400 }
        );
      }

      if (purpose === "battle") {
        if (durationSeconds < 30 || durationSeconds > 60) {
          return NextResponse.json(
            {
              error:
                "Box Game intro videos must be between 30 and 60 seconds.",
            },
            { status: 400 }
          );
        }
      } else {
        const cap = purpose === "tutorial" || purpose === "trailer" ? 610 : 125;
        if (durationSeconds > cap) {
          return NextResponse.json(
            {
              error:
                cap === 610
                  ? "Movie trailers and tutorial videos must be 10 minutes or shorter."
                  : "Feed videos on The Remnant Clan must be 2 minutes (120 seconds) or shorter.",
            },
            { status: 400 }
          );
        }
      }
    }

    if (purpose === "trailer") {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      if (
        !profile ||
        !["mumcy_imisi", "chief_moderator", "moderator"].includes(profile.role)
      ) {
        return NextResponse.json(
          {
            error:
              "Only TRC Leadership & Moderators can upload Official Movie Trailers.",
          },
          { status: 403 }
        );
      }
    }

    if (purpose === "ad") {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      if (
        !profile ||
        !["mumcy_imisi", "chief_moderator"].includes(profile.role)
      ) {
        return NextResponse.json(
          {
            error:
              "Commercial advertising uploads are exclusive to TRC Headquarters Leadership.",
          },
          { status: 403 }
        );
      }
    }

    if (purpose === "tutorial") {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      if (
        !profile ||
        !["mumcy_imisi", "chief_moderator", "moderator"].includes(profile.role)
      ) {
        return NextResponse.json(
          { error: "Only TRC leadership and moderators can upload tutorials." },
          { status: 403 }
        );
      }
    }

    if (purpose === "affiliate") {
      const [{ data: profile }, { data: affMod }, { data: ownedHub }] =
        await Promise.all([
          supabase.from("profiles").select("role").eq("id", user.id).single(),
          supabase
            .from("affiliate_moderators")
            .select("id")
            .eq("user_id", user.id)
            .limit(1)
            .maybeSingle(),
          supabase
            .from("affiliate_communities")
            .select("id")
            .eq("owner_id", user.id)
            .limit(1)
            .maybeSingle(),
        ]);

      const allowed = [
        "mumcy_imisi",
        "chief_moderator",
        "moderator",
        "affiliate",
        "partner",
      ];
      if (
        (!profile || !allowed.includes(profile.role)) &&
        !affMod &&
        !ownedHub
      ) {
        return NextResponse.json(
          {
            error:
              "Only affiliate hosts, their moderators, and TRC leadership can upload hub media.",
          },
          { status: 403 }
        );
      }
    }

    if (purpose === "feed") {
      const [{ data: profile }, { data: affMod }] = await Promise.all([
        supabase.from("profiles").select("role").eq("id", user.id).single(),
        supabase
          .from("affiliate_moderators")
          .select("id")
          .eq("user_id", user.id)
          .limit(1)
          .maybeSingle(),
      ]);

      const allowed = [
        "mumcy_imisi",
        "chief_moderator",
        "moderator",
        "gifter",
        "partner",
        "affiliate",
      ];
      if ((!profile || !allowed.includes(profile.role)) && !affMod) {
        return NextResponse.json(
          {
            error:
              "Controlled posting: only Leadership, Gifters, Partners, and Affiliate Hosts/Mods can upload feed media.",
          },
          { status: 403 }
        );
      }
    }

    const randSuffix = Math.random().toString(36).slice(2, 8);
    const cloudinary = getCloudinaryCredentials();

    // 1. Primary Global Video & Media CDN: Cloudinary Signed Direct/Chunked Upload
    if (cloudinary) {
      const resourceType = contentType.startsWith("video/") ? "video" : "image";
      const timestamp = Math.floor(Date.now() / 1000);
      const basename = `${user.id.slice(0, 8)}-${purpose}-${Date.now()}-${randSuffix}`;
      // Battle videos bind the full Cloudinary public id (folder + basename)
      // so Admin API verification matches the reserved intent exactly.
      const isBattleVideo = purpose === "battle" && resourceType === "video";
      const folder = isBattleVideo ? "" : `trc/${purpose}`;
      const publicId = isBattleVideo ? `trc/battle/${basename}` : basename;

      // Official Cloudinary SHA-1 parameter signing (alphabetical keys + api_secret)
      const paramsToSign = isBattleVideo
        ? `overwrite=false&public_id=${publicId}&timestamp=${timestamp}${cloudinary.apiSecret}`
        : `folder=${folder}&overwrite=false&public_id=${publicId}&timestamp=${timestamp}${cloudinary.apiSecret}`;
      const signature = createHash("sha1").update(paramsToSign).digest("hex");
      const verificationToken = createMediaVerificationToken(
        {
          version: 1,
          userId: user.id,
          provider: "cloudinary",
          assetKey: publicId,
          purpose,
          resourceType,
          contentType,
          byteSize,
          expiresAt: Date.now() + 15 * 60 * 1000,
        },
        cloudinary.apiSecret
      );

      let intentId: string | null = null;
      if (isBattleVideo) {
        const service = createServiceRoleClient();
        if (!service) {
          return NextResponse.json(
            {
              error:
                "Server cannot reserve battle upload intent (service role missing).",
              code: "MEDIA_INTENT_CREATE_FAILED",
            },
            { status: 503 }
          );
        }
        const { data: intent, error: intentErr } = await service.rpc(
          "trc_media_create_upload_intent",
          {
            p_payload: {
              purpose: "battle",
              expected_resource_type: "video",
              asset_public_id: publicId,
              uploader_user_id: user.id,
              provider: "cloudinary",
              ttl_seconds: 3600,
            },
          }
        );
        if (intentErr || !intent || typeof intent !== "object") {
          return NextResponse.json(
            {
              error:
                intentErr?.message ||
                "Failed to create battle upload intent. Video upload not authorised.",
              code: "MEDIA_INTENT_CREATE_FAILED",
            },
            { status: 500 }
          );
        }
        intentId = String((intent as { intent_id?: string }).intent_id || "");
        if (!intentId) {
          return NextResponse.json(
            {
              error: "Upload intent missing id",
              code: "MEDIA_INTENT_CREATE_FAILED",
            },
            { status: 500 }
          );
        }
      }

      return NextResponse.json({
        provider: "cloudinary",
        cloudName: cloudinary.cloudName,
        apiKey: cloudinary.apiKey,
        timestamp,
        folder,
        publicId,
        signature,
        resourceType,
        intentId,
        overwrite: false,
        verificationToken,
        uploadUrl: `https://api.cloudinary.com/v1_1/${cloudinary.cloudName}/${resourceType}/upload`,
      });
    }

    const safeExt = (filename.split(".").pop() || "bin").replace(
      /[^a-zA-Z0-9]/g,
      ""
    );
    const objectKey = `${user.id}/${purpose}-${Date.now()}-${randSuffix}.${safeExt}`;

    // 2. Secondary Object Storage: Cloudflare R2 Presigned Upload
    const r2AccountId = process.env.R2_ACCOUNT_ID;
    const r2AccessKey = process.env.R2_ACCESS_KEY_ID;
    const r2SecretKey = process.env.R2_SECRET_ACCESS_KEY;
    const r2Bucket = process.env.R2_BUCKET_NAME;
    const r2PublicUrl = process.env.R2_PUBLIC_URL;

    if (r2AccountId && r2AccessKey && r2SecretKey && r2Bucket && r2PublicUrl) {
      const s3 = new S3Client({
        region: "auto",
        endpoint: `https://${r2AccountId}.r2.cloudflarestorage.com`,
        credentials: {
          accessKeyId: r2AccessKey,
          secretAccessKey: r2SecretKey,
        },
      });

      const command = new PutObjectCommand({
        Bucket: r2Bucket,
        Key: objectKey,
        ContentType: contentType,
        IfNoneMatch: "*",
      });

      const signedUploadUrl = await getSignedUrl(s3, command, {
        expiresIn: 900,
      });
      const publicUrl = `${r2PublicUrl.replace(/\/$/, "")}/${objectKey}`;
      const verificationToken = createMediaVerificationToken(
        {
          version: 1,
          userId: user.id,
          provider: "r2",
          assetKey: objectKey,
          purpose,
          resourceType: isVideo ? "video" : "image",
          contentType,
          byteSize,
          expiresAt: Date.now() + 15 * 60 * 1000,
        },
        r2SecretKey
      );

      return NextResponse.json({
        provider: "r2",
        signedUploadUrl,
        objectKey,
        publicUrl,
        verificationToken,
        uploadHeaders: { "If-None-Match": "*" },
      });
    }

    // 3. Fallback Storage: Supabase Storage Bucket. Fail closed if the
    // server cannot later download and inspect the uploaded object.
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!serviceRoleKey) {
      return NextResponse.json(
        {
          error: "Server-side media verification is unavailable.",
          code: "MEDIA_VERIFY_SECRET_MISSING",
        },
        { status: 503 }
      );
    }
    const verificationToken = createMediaVerificationToken(
      {
        version: 1,
        userId: user.id,
        provider: "supabase",
        assetKey: objectKey,
        purpose,
        resourceType: isVideo ? "video" : "image",
        contentType,
        byteSize,
        expiresAt: Date.now() + 15 * 60 * 1000,
        bucket: "trc-media",
      },
      serviceRoleKey
    );

    return NextResponse.json({
      provider: "supabase",
      bucket: "trc-media",
      objectKey,
      verificationToken,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Upload preparation failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
