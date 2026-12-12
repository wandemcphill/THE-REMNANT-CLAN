import { NextResponse } from "next/server";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { createServiceRoleClient } from "@/lib/automation-auth";

export const runtime = "nodejs";

const SAFE_MEDIA_KEY_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[a-zA-Z0-9._-]{3,160}$/i;

function guessContentType(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".avif")) return "image/avif";
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".mov")) return "video/quicktime";
  return "application/octet-stream";
}

function buildMediaHeaders(contentType: string, etag?: string | null): HeadersInit {
  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "X-Content-Type-Options": "nosniff",
  };
  if (etag) {
    headers.ETag = etag;
  }
  return headers;
}

/**
 * Public first-party delivery proxy for uploaded TRC images & media stored in
 * Cloudflare R2 or the public `trc-media` Supabase bucket.
 *
 * Guarantees every viewer across mobile/desktop networks sees uploaded pictures
 * even when raw `*.r2.dev` domains are ISP-throttled or R2 public domains are unset.
 * Strictly isolated from private `trc-trader-kyc` paths.
 */
export async function GET(
  request: Request,
  ctx: { params: Promise<{ provider: string; key: string[] }> },
) {
  const { provider, key } = await ctx.params;
  if ((provider !== "r2" && provider !== "supabase") || !Array.isArray(key) || key.length !== 2) {
    return NextResponse.json({ error: "Media asset not found" }, { status: 404 });
  }

  const objectKey = `${key[0]}/${key[1]}`;
  if (
    !SAFE_MEDIA_KEY_RE.test(objectKey) ||
    objectKey.includes("..") ||
    objectKey.toLowerCase().includes("kyc")
  ) {
    return NextResponse.json({ error: "Invalid media key" }, { status: 400 });
  }

  if (provider === "r2") {
    const r2AccountId = process.env.R2_ACCOUNT_ID?.trim();
    const r2AccessKey = process.env.R2_ACCESS_KEY_ID?.trim();
    const r2SecretKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
    const r2Bucket = process.env.R2_BUCKET_NAME?.trim();

    if (!r2AccountId || !r2AccessKey || !r2SecretKey || !r2Bucket) {
      return NextResponse.json({ error: "R2 storage not configured" }, { status: 404 });
    }

    try {
      const s3 = new S3Client({
        region: "auto",
        endpoint: `https://${r2AccountId}.r2.cloudflarestorage.com`,
        credentials: {
          accessKeyId: r2AccessKey,
          secretAccessKey: r2SecretKey,
        },
      });
      const out = await s3.send(
        new GetObjectCommand({
          Bucket: r2Bucket,
          Key: objectKey,
        }),
      );
      if (!out.Body) {
        return NextResponse.json({ error: "Asset not found" }, { status: 404 });
      }
      const ifNoneMatch = request.headers.get("if-none-match");
      if (ifNoneMatch && out.ETag && ifNoneMatch === out.ETag) {
        return new Response(null, {
          status: 304,
          headers: buildMediaHeaders(out.ContentType || guessContentType(objectKey), out.ETag),
        });
      }
      const bytes = await out.Body.transformToByteArray();
      return new Response(Buffer.from(bytes), {
        status: 200,
        headers: buildMediaHeaders(out.ContentType || guessContentType(objectKey), out.ETag),
      });
    } catch {
      return NextResponse.json({ error: "Asset not found" }, { status: 404 });
    }
  }

  // Supabase public `trc-media` bucket
  const service = createServiceRoleClient();
  if (service) {
    const { data, error } = await service.storage.from("trc-media").download(objectKey);
    if (!error && data) {
      const buf = Buffer.from(await data.arrayBuffer());
      return new Response(buf, {
        status: 200,
        headers: buildMediaHeaders(data.type || guessContentType(objectKey)),
      });
    }
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()?.replace(/\/$/, "");
  if (!supabaseUrl) {
    return NextResponse.json({ error: "Storage unavailable" }, { status: 404 });
  }

  const upstreamUrl = `${supabaseUrl}/storage/v1/object/public/trc-media/${encodeURIComponent(
    key[0],
  )}/${encodeURIComponent(key[1])}`;
  const upstream = await fetch(upstreamUrl, {
    next: { revalidate: 3600 },
  }).catch(() => null);

  if (!upstream || !upstream.ok) {
    return NextResponse.json({ error: "Media asset not found" }, { status: 404 });
  }

  const bytes = Buffer.from(await upstream.arrayBuffer());
  const contentType = upstream.headers.get("content-type") || guessContentType(objectKey);
  const etag = upstream.headers.get("etag");
  return new Response(bytes, {
    status: 200,
    headers: buildMediaHeaders(contentType, etag),
  });
}
