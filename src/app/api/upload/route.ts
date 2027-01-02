import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { validateUploadPolicy, type UploadPurpose } from "@/lib/upload-policy";
import { parseMultipartFormDataBounded } from "@/lib/media/request-size";
import { verifyMediaSignature, sniffMediaMime, normalizeRasterImage, MAX_DECODE_PIXELS } from "@/lib/media/upload-verification";
import { cloudinaryExpectedPublicId } from "@/lib/media/cloudinary-public-id";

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

async function destroyCloudinaryAsset(
  cloud: CloudinaryCredentials,
  publicId: string,
  resourceType: "image" | "video"
) {
  try {
    const timestamp = Math.floor(Date.now() / 1000);
    const params = `public_id=${publicId}&timestamp=${timestamp}${cloud.apiSecret}`;
    const signature = createHash("sha1").update(params).digest("hex");
    const form = new FormData();
    form.set("public_id", publicId);
    form.set("timestamp", String(timestamp));
    form.set("api_key", cloud.apiKey);
    form.set("signature", signature);
    await fetch(
      `https://api.cloudinary.com/v1_1/${cloud.cloudName}/${resourceType}/destroy`,
      {
        method: "POST",
        body: form,
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }
    );
  } catch {
    // The upload remains rejected even if provider cleanup needs later reconciliation.
  }
}

export const runtime = "nodejs";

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

    const parsedMultipart = await parseMultipartFormDataBounded(
      request,
      80 * 1024 * 1024
    );
    if (!parsedMultipart.ok) {
      return NextResponse.json(
        {
          error:
            parsedMultipart.reason === "too_large"
              ? "The multipart upload request exceeds the 80 MB limit."
              : "A valid multipart upload body is required.",
        },
        { status: parsedMultipart.reason === "too_large" ? 413 : 400 }
      );
    }
    const formData = parsedMultipart.formData;

    const fileEntry = formData.get("file");
    if (!fileEntry || typeof fileEntry === "string") {
      return NextResponse.json(
        { error: "A media file is required." },
        { status: 400 }
      );
    }
    const file = fileEntry as File;
    const filename = file.name.trim();
    if (!filename || file.size <= 0) {
      return NextResponse.json(
        { error: "The selected file is empty or has no filename." },
        { status: 400 }
      );
    }
    if (file.size > 80 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Videos must be 80 MB or smaller. Images must be 8 MB or smaller." },
        { status: 413 }
      );
    }

    const rawPurpose = formData.get("purpose");
    const persistProfileAvatar = formData.get("persistProfile") === "1";
    const rawDuration = formData.get("durationSeconds");
    const durationSeconds =
      typeof rawDuration === "string" && rawDuration.trim()
        ? Number(rawDuration)
        : undefined;

    const filePrefix = new Uint8Array(
      await file.slice(0, 64).arrayBuffer()
    );
    const sniffedMime = sniffMediaMime(filePrefix);
    if (!sniffedMime) {
      return NextResponse.json(
        {
          error: "The uploaded file does not contain a supported image or video signature.",
          code: "MEDIA_CONTENT_SIGNATURE_INVALID",
        },
        { status: 415 }
      );
    }

    const declaredMime = file.type?.trim() || sniffedMime;
    const policy = validateUploadPolicy({
      purpose: rawPurpose === null ? undefined : rawPurpose,
      contentType: declaredMime,
    });
    if (!policy.ok) {
      return NextResponse.json({ error: policy.error }, { status: 400 });
    }

    const signatureCheck = verifyMediaSignature(
      filePrefix,
      policy.contentType
    );
    if (!signatureCheck.ok || signatureCheck.resourceType !== (policy.isVideo ? "video" : "image")) {
      return NextResponse.json(
        {
          error: signatureCheck.ok
            ? "The file's actual media type does not match its upload purpose."
            : signatureCheck.error,
          code: "MEDIA_CONTENT_SIGNATURE_INVALID",
        },
        { status: 415 }
      );
    }

    const purpose: UploadPurpose = policy.purpose;
    if (purpose === "trader_kyc") {
      return NextResponse.json(
        {
          error:
            "Trader KYC documents must use the private /api/finance/kyc/upload endpoint.",
        },
        { status: 400 }
      );
    }
    let contentType = signatureCheck.detectedMime;
    const isVideo = signatureCheck.resourceType === "video";
    const byteSize = file.size;
    const maxBytes = isVideo ? 80 * 1024 * 1024 : 8 * 1024 * 1024;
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
        const cap = purpose === "tutorial" || purpose === "trailer" ? 610 : purpose === "birthday_spotlight" ? 120 : 125;
        if (durationSeconds > cap) {
          return NextResponse.json(
            {
              error:
                cap === 610
                  ? "Movie trailers and tutorial videos must be 10 minutes or shorter."
                  : cap === 120
                    ? "Birthday spotlight videos must be 2 minutes or shorter."
                    : "Feed videos on The Remnant Clan must be 2 minutes (120 seconds) or shorter.",
            },
            { status: 400 }
          );
        }
      }
    }

    if (purpose === "birthday_spotlight") {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      if (!profile || !["mumcy_imisi", "chief_moderator", "moderator"].includes(profile.role)) {
        return NextResponse.json(
          { error: "Only TRC leadership and moderators can upload birthday spotlight media." },
          { status: 403 }
        );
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

    // Videos require Cloudinary's server-side container parsing and measured
    // duration. Never fall back to R2/Supabase with client-reported duration.
    if (isVideo && !cloudinary) {
      return NextResponse.json(
        {
          error: "Server-side video validation is unavailable. Configure Cloudinary before accepting video uploads.",
          code: "VIDEO_VALIDATION_UNAVAILABLE",
        },
        { status: 503 }
      );
    }

    let normalizedImageBytes: Buffer | null = null;
    if (!isVideo) {
      const imageBytes = Buffer.from(await file.arrayBuffer());
      const normalized = await normalizeRasterImage(imageBytes, contentType);
      if (!normalized.ok) {
        return NextResponse.json(
          {
            error: normalized.error,
            code: "MEDIA_IMAGE_NORMALIZATION_FAILED",
          },
          { status: 415 }
        );
      }
      if (normalized.bytes.byteLength > maxBytes) {
        return NextResponse.json(
          {
            error: "The normalized image exceeds the 8 MB storage limit.",
            code: "MEDIA_NORMALIZED_SIZE_LIMIT",
          },
          { status: 413 }
        );
      }
      normalizedImageBytes = normalized.bytes;
      contentType = normalized.detectedMime;
    }

    const expectedStoredByteSize = normalizedImageBytes?.byteLength ?? byteSize;

    if (cloudinary) {
      const resourceType = isVideo ? "video" : "image";
      const timestamp = Math.floor(Date.now() / 1000);
      const basename = `${user.id.slice(0, 8)}-${purpose}-${Date.now()}-${randSuffix}`;
      const isBattleVideo = purpose === "battle" && isVideo;
      const folder = isBattleVideo ? "" : `trc/${purpose}`;
      const publicId = isBattleVideo ? `trc/battle/${basename}` : basename;
      const paramsToSign = isBattleVideo
        ? `overwrite=false&public_id=${publicId}&timestamp=${timestamp}${cloudinary.apiSecret}`
        : `folder=${folder}&overwrite=false&public_id=${publicId}&timestamp=${timestamp}${cloudinary.apiSecret}`;
      const signature = createHash("sha1").update(paramsToSign).digest("hex");

      let intentId: string | null = null;
      if (isBattleVideo) {
        const { data: intent, error: intentErr } = await supabase.rpc(
          "trc_media_create_upload_intent",
          {
            p_payload: {
              purpose: "battle",
              expected_resource_type: "video",
              asset_public_id: publicId,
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
            { error: "Upload intent missing id", code: "MEDIA_INTENT_CREATE_FAILED" },
            { status: 500 }
          );
        }
      }

      const cloudForm = new FormData();
      const uploadBlob = normalizedImageBytes
        ? new Blob([new Uint8Array(normalizedImageBytes)], { type: contentType })
        : file;
      cloudForm.set(
        "file",
        uploadBlob,
        normalizedImageBytes ? `${basename}.webp` : filename
      );
      cloudForm.set("api_key", cloudinary.apiKey);
      cloudForm.set("timestamp", String(timestamp));
      cloudForm.set("signature", signature);
      cloudForm.set("public_id", publicId);
      cloudForm.set("overwrite", "false");
      if (folder) cloudForm.set("folder", folder);

      const cloudResponse = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudinary.cloudName}/${resourceType}/upload`,
        {
          method: "POST",
          body: cloudForm,
          cache: "no-store",
          signal: AbortSignal.timeout(120_000),
        }
      );
      const cloudAsset = await cloudResponse.json().catch(() => null) as
        | {
            public_id?: string;
            resource_type?: string;
            bytes?: number;
            duration?: number;
            format?: string;
            width?: number;
            height?: number;
            secure_url?: string;
            error?: { message?: string };
          }
        | null;
      if (!cloudResponse.ok || !cloudAsset) {
        return NextResponse.json(
          {
            error: cloudAsset?.error?.message || "Cloudinary media upload failed.",
            code: "MEDIA_PROVIDER_UPLOAD_FAILED",
          },
          { status: 502 }
        );
      }

      const secureUrl =
        typeof cloudAsset.secure_url === "string" ? cloudAsset.secure_url : "";
      let validSecureUrl = false;
      try {
        const parsed = new URL(secureUrl);
        validSecureUrl =
          parsed.protocol === "https:" &&
          parsed.hostname === "res.cloudinary.com" &&
          parsed.pathname.startsWith(`/${cloudinary.cloudName}/${resourceType}/upload/`);
      } catch {
        validSecureUrl = false;
      }

      const expectedVideoFormats: Record<string, string[]> = {
        "video/mp4": ["mp4"],
        "video/webm": ["webm"],
        "video/quicktime": ["mov", "qt"],
      };
      const cloudFormat = typeof cloudAsset.format === "string"
        ? cloudAsset.format.toLowerCase()
        : "";
      const videoMetadataValid =
        !isVideo ||
        (
          (expectedVideoFormats[contentType] || []).includes(cloudFormat) &&
          typeof cloudAsset.width === "number" &&
          Number.isFinite(cloudAsset.width) &&
          cloudAsset.width > 0 &&
          cloudAsset.width <= 8192 &&
          typeof cloudAsset.height === "number" &&
          Number.isFinite(cloudAsset.height) &&
          cloudAsset.height > 0 &&
          cloudAsset.height <= 8192 &&
          cloudAsset.width * cloudAsset.height <= MAX_DECODE_PIXELS
        );

      // Cloudinary returns folder-prefixed public_ids when `folder` is set.
      // Images are re-encoded before upload, so compare against normalized size.
      const expectedPublicId = cloudinaryExpectedPublicId(folder, basename, publicId);
      const storedPublicId =
        typeof cloudAsset.public_id === "string" ? cloudAsset.public_id : "";
      const storedBytesValid = isVideo
        ? cloudAsset.bytes === expectedStoredByteSize
        : typeof cloudAsset.bytes === "number" &&
          Number.isFinite(cloudAsset.bytes) &&
          cloudAsset.bytes > 0 &&
          cloudAsset.bytes <= maxBytes;

      if (
        storedPublicId !== expectedPublicId ||
        cloudAsset.resource_type !== resourceType ||
        !storedBytesValid ||
        !validSecureUrl ||
        !videoMetadataValid
      ) {
        if (storedPublicId) {
          await destroyCloudinaryAsset(cloudinary, storedPublicId, resourceType);
        }
        return NextResponse.json(
          {
            error: "Cloudinary's stored asset format or metadata does not match the authorised upload.",
            code: "MEDIA_PROVIDER_METADATA_MISMATCH",
          },
          { status: 502 }
        );
      }

      let authoritativeDuration: number | null = null;
      if (isVideo) {
        authoritativeDuration =
          typeof cloudAsset.duration === "number" ? cloudAsset.duration : null;
        if (
          authoritativeDuration === null ||
          !Number.isFinite(authoritativeDuration) ||
          authoritativeDuration <= 0
        ) {
          await destroyCloudinaryAsset(cloudinary, storedPublicId, resourceType);
          return NextResponse.json(
            { error: "Cloudinary did not return an authoritative video duration." },
            { status: 502 }
          );
        }

        const lowerLimit = isBattleVideo ? 30 : 0;
        const upperLimit =
          purpose === "battle"
            ? 60
            : purpose === "tutorial" || purpose === "trailer"
              ? 610
              : purpose === "birthday_spotlight"
                ? 120
                : 125;
        if (authoritativeDuration < lowerLimit || authoritativeDuration > upperLimit) {
          await destroyCloudinaryAsset(cloudinary, storedPublicId, resourceType);
          return NextResponse.json(
            {
              error: isBattleVideo
                ? "Box Game intro videos must be between 30 and 60 seconds."
                : upperLimit === 610
                  ? "Movie trailers and tutorial videos must be 10 minutes or shorter."
                  : upperLimit === 120
                    ? "Birthday spotlight videos must be 2 minutes or shorter."
                    : "Feed videos on The Remnant Clan must be 2 minutes (120 seconds) or shorter.",
              code: "MEDIA_DURATION_OUT_OF_RANGE",
            },
            { status: 400 }
          );
        }
      }

      if (purpose === "avatar" && persistProfileAvatar) {
        await supabase
          .from("profiles")
          .update({ avatar_url: secureUrl })
          .eq("id", user.id);
      }

      return NextResponse.json({
        provider: "cloudinary",
        url: secureUrl,
        fallbackUrl: null,
        mediaType: resourceType,
        durationSeconds: authoritativeDuration,
        publicId: storedPublicId,
        intentId,
        format: null,
      });
    }

    const safeExt = normalizedImageBytes ? "webp" : (filename.split(".").pop() || "bin").replace(
      /[^a-zA-Z0-9]/g,
      ""
    );
    const objectKey = `${user.id}/${purpose}-${Date.now()}-${randSuffix}.${safeExt}`;

    const r2AccountId = process.env.R2_ACCOUNT_ID?.trim();
    const r2AccessKey = process.env.R2_ACCESS_KEY_ID?.trim();
    const r2SecretKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
    const r2Bucket = process.env.R2_BUCKET_NAME?.trim();
    const r2PublicUrl = process.env.R2_PUBLIC_URL?.trim();

    if (r2AccountId && r2AccessKey && r2SecretKey && r2Bucket) {
      const s3 = new S3Client({
        region: "auto",
        endpoint: `https://${r2AccountId}.r2.cloudflarestorage.com`,
        credentials: {
          accessKeyId: r2AccessKey,
          secretAccessKey: r2SecretKey,
        },
      });
      try {
        await s3.send(
          new PutObjectCommand({
            Bucket: r2Bucket,
            Key: objectKey,
            Body: normalizedImageBytes ?? file,
            ContentType: contentType,
            CacheControl: "public, max-age=31536000, immutable",
            IfNoneMatch: "*",
          })
        );
      } catch {
        return NextResponse.json(
          { error: "Cloudflare R2 media upload failed.", code: "MEDIA_PROVIDER_UPLOAD_FAILED" },
          { status: 502 }
        );
      }

      const proxyUrl = `/api/media/r2/${objectKey}`;
      const hasValidPublicCdn =
        Boolean(r2PublicUrl) &&
        r2PublicUrl!.startsWith("https://") &&
        !r2PublicUrl!.includes("r2.cloudflarestorage.com");
      const deliveryUrl = hasValidPublicCdn
        ? `${r2PublicUrl!.replace(/\/$/, "")}/${objectKey}`
        : proxyUrl;

      if (purpose === "avatar" && persistProfileAvatar) {
        await supabase
          .from("profiles")
          .update({ avatar_url: deliveryUrl })
          .eq("id", user.id);
      }

      return NextResponse.json({
        provider: "r2",
        url: deliveryUrl,
        fallbackUrl: proxyUrl,
        mediaType: isVideo ? "video" : "image",
        durationSeconds: isVideo ? durationSeconds : null,
      });
    }

    const service = createServiceRoleClient();
    if (!service) {
      return NextResponse.json(
        {
          error: "Server-side media storage is unavailable.",
          code: "MEDIA_STORAGE_UNAVAILABLE",
        },
        { status: 503 }
      );
    }
    const { error: storageError } = await service.storage
      .from("trc-media")
      .upload(objectKey, normalizedImageBytes ?? file, {
        cacheControl: "31536000",
        upsert: false,
        contentType,
      });
    if (storageError) {
      return NextResponse.json(
        { error: storageError.message, code: "MEDIA_PROVIDER_UPLOAD_FAILED" },
        { status: 502 }
      );
    }
    const { data: publicData } = service.storage
      .from("trc-media")
      .getPublicUrl(objectKey);

    if (purpose === "avatar" && persistProfileAvatar) {
      await supabase
        .from("profiles")
        .update({ avatar_url: publicData.publicUrl })
        .eq("id", user.id);
    }

    return NextResponse.json({
      provider: "supabase",
      url: publicData.publicUrl,
      fallbackUrl: `/api/media/supabase/${objectKey}`,
      mediaType: isVideo ? "video" : "image",
      durationSeconds: isVideo ? durationSeconds : null,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Upload preparation failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
