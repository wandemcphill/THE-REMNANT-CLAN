import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { createClient } from "@/lib/supabase/server";
import {
  verifyMediaSignature,
  verifyMediaVerificationToken,
  type MediaStorageProvider,
  type MediaVerificationClaims,
} from "@/lib/media/upload-verification";

export const runtime = "nodejs";

function cloudinaryCredentials() {
  const rawUrl = process.env.CLOUDINARY_URL?.trim();
  if (rawUrl?.startsWith("cloudinary://")) {
    try {
      const parsed = new URL(rawUrl);
      const values = {
        cloudName: parsed.hostname,
        apiKey: decodeURIComponent(parsed.username),
        apiSecret: decodeURIComponent(parsed.password),
      };
      if (values.cloudName && values.apiKey && values.apiSecret) return values;
    } catch {
      // Try the explicit environment variables below.
    }
  }
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  return cloudName && apiKey && apiSecret
    ? { cloudName, apiKey, apiSecret }
    : null;
}

function untrustedProviderFromToken(token: string): MediaStorageProvider | null {
  try {
    const encoded = token.split(".")[0];
    if (!encoded) return null;
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    const provider = payload?.provider;
    return provider === "cloudinary" || provider === "r2" || provider === "supabase"
      ? provider
      : null;
  } catch {
    return null;
  }
}

function verificationSecret(provider: MediaStorageProvider): string | null {
  if (provider === "cloudinary") return cloudinaryCredentials()?.apiSecret ?? null;
  if (provider === "r2") return process.env.R2_SECRET_ACCESS_KEY?.trim() || null;
  return process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;
}

async function readResponsePrefix(response: Response, maxBytes = 64): Promise<Uint8Array> {
  if (!response.body) throw new Error("Media provider returned an empty response body.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value?.length) {
        const part = value.slice(0, maxBytes - total);
        chunks.push(part);
        total += part.length;
      }
      if (total >= maxBytes) {
        await reader.cancel().catch(() => undefined);
        break;
      }
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

function r2Client() {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey) return null;
  return new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });
}

async function deleteUnverifiedAsset(
  claims: MediaVerificationClaims,
  cloud: ReturnType<typeof cloudinaryCredentials>
) {
  try {
    if (claims.provider === "r2") {
      const client = r2Client();
      const bucket = process.env.R2_BUCKET_NAME?.trim();
      if (client && bucket) {
        await client.send(
          new DeleteObjectCommand({ Bucket: bucket, Key: claims.assetKey })
        );
      }
      return;
    }

    if (claims.provider === "supabase") {
      const service = createServiceRoleClient();
      if (service) {
        await service.storage.from("trc-media").remove([claims.assetKey]);
      }
      return;
    }

    if (!cloud) return;
    const timestamp = Math.floor(Date.now() / 1000);
    const params = `public_id=${claims.assetKey}&timestamp=${timestamp}${cloud.apiSecret}`;
    const { createHash } = await import("node:crypto");
    const signature = createHash("sha1").update(params).digest("hex");
    const form = new FormData();
    form.set("public_id", claims.assetKey);
    form.set("timestamp", String(timestamp));
    form.set("api_key", cloud.apiKey);
    form.set("signature", signature);
    await fetch(
      `https://api.cloudinary.com/v1_1/${cloud.cloudName}/${claims.resourceType}/destroy`,
      { method: "POST", body: form, cache: "no-store" }
    );
  } catch {
    // Verification still fails closed when provider cleanup is unavailable.
  }
}

async function inspectCloudinaryAsset(claims: MediaVerificationClaims) {
  const cloud = cloudinaryCredentials();
  if (!cloud) throw new Error("Cloudinary verification credentials are unavailable.");

  const auth = Buffer.from(`${cloud.apiKey}:${cloud.apiSecret}`).toString("base64");
  const encodedId = encodeURIComponent(claims.assetKey);
  const adminUrl =
    `https://api.cloudinary.com/v1_1/${cloud.cloudName}/resources/${claims.resourceType}/upload/${encodedId}`;
  const admin = await fetch(adminUrl, {
    headers: { Authorization: `Basic ${auth}` },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!admin.ok) {
    throw new Error("Uploaded Cloudinary asset could not be found for verification.");
  }

  const asset = (await admin.json()) as {
    public_id?: string;
    resource_type?: string;
    bytes?: number;
    secure_url?: string;
  };
  if (
    asset.public_id !== claims.assetKey ||
    asset.resource_type !== claims.resourceType ||
    asset.bytes !== claims.byteSize ||
    typeof asset.secure_url !== "string"
  ) {
    await deleteUnverifiedAsset(
      { ...claims, resourceType: asset.resource_type === "video" ? "video" : "image" },
      cloud
    );
    throw new Error("Cloudinary asset metadata does not match the authorised upload.");
  }

  const assetUrl = new URL(asset.secure_url);
  if (
    assetUrl.protocol !== "https:" ||
    assetUrl.hostname !== "res.cloudinary.com" ||
    !assetUrl.pathname.startsWith(`/${cloud.cloudName}/${claims.resourceType}/upload/`)
  ) {
    await deleteUnverifiedAsset(claims, cloud);
    throw new Error("Cloudinary returned an unexpected media delivery URL.");
  }

  const mediaResponse = await fetch(assetUrl, {
    headers: { Range: "bytes=0-63" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!mediaResponse.ok) {
    await deleteUnverifiedAsset(claims, cloud);
    throw new Error("Cloudinary media bytes could not be inspected.");
  }
  return readResponsePrefix(mediaResponse);
}

async function inspectR2Asset(claims: MediaVerificationClaims) {
  const client = r2Client();
  const bucket = process.env.R2_BUCKET_NAME?.trim();
  if (!client || !bucket) throw new Error("R2 verification credentials are unavailable.");
  if (!claims.assetKey.startsWith(`${claims.userId}/`)) {
    throw new Error("R2 asset key is outside the authenticated user's upload prefix.");
  }

  const head = await client.send(
    new HeadObjectCommand({ Bucket: bucket, Key: claims.assetKey })
  );
  if (head.ContentLength !== claims.byteSize) {
    await deleteUnverifiedAsset(claims, null);
    throw new Error("R2 object size does not match the authorised upload.");
  }
  const result = await client.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: claims.assetKey,
      Range: "bytes=0-63",
    })
  );
  if (!result.Body) {
    throw new Error("R2 object returned no bytes for inspection.");
  }
  return result.Body.transformToByteArray();
}

async function inspectSupabaseAsset(claims: MediaVerificationClaims) {
  if (!claims.assetKey.startsWith(`${claims.userId}/`)) {
    throw new Error("Supabase asset key is outside the authenticated user's upload prefix.");
  }
  const service = createServiceRoleClient();
  if (!service) throw new Error("Supabase server-side media verification is unavailable.");

  const { data, error } = await service.storage
    .from("trc-media")
    .download(claims.assetKey);
  if (error || !data) throw new Error("Supabase media object could not be inspected.");
  if (data.size !== claims.byteSize) {
    await service.storage.from("trc-media").remove([claims.assetKey]);
    throw new Error("Supabase object size does not match the authorised upload.");
  }
  return new Uint8Array(await data.slice(0, 64).arrayBuffer());
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const token = typeof body?.verificationToken === "string"
    ? body.verificationToken
    : "";
  const provider = untrustedProviderFromToken(token);
  if (!provider) {
    return NextResponse.json(
      { error: "A valid upload verification token is required." },
      { status: 400 }
    );
  }

  const secret = verificationSecret(provider);
  if (!secret) {
    return NextResponse.json(
      { error: "Server-side media verification is unavailable.", code: "MEDIA_VERIFY_UNAVAILABLE" },
      { status: 503 }
    );
  }

  const claims = verifyMediaVerificationToken(token, secret, user.id);
  if (!claims) {
    return NextResponse.json(
      { error: "Upload verification token is invalid, expired, or belongs to another user." },
      { status: 403 }
    );
  }

  try {
    let prefix: Uint8Array;
    if (claims.provider === "cloudinary") {
      prefix = await inspectCloudinaryAsset(claims);
    } else if (claims.provider === "r2") {
      prefix = await inspectR2Asset(claims);
    } else {
      prefix = await inspectSupabaseAsset(claims);
    }

    const result = verifyMediaSignature(prefix, claims.contentType);
    if (!result.ok || result.resourceType !== claims.resourceType) {
      await deleteUnverifiedAsset(
        claims,
        claims.provider === "cloudinary" ? cloudinaryCredentials() : null
      );
      return NextResponse.json(
        {
          error: result.ok
            ? "Uploaded media resource type does not match the authorised upload."
            : result.error,
          code: "MEDIA_CONTENT_SIGNATURE_INVALID",
        },
        { status: 415 }
      );
    }

    return NextResponse.json({
      ok: true,
      provider: claims.provider,
      detectedMime: result.detectedMime,
      resourceType: result.resourceType,
      byteSize: claims.byteSize,
    });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Uploaded media could not be verified.";
    return NextResponse.json(
      { error: message, code: "MEDIA_CONTENT_VERIFICATION_FAILED" },
      { status: 422 }
    );
  }
}
