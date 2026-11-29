import { NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const body = await request.json();
    const { filename, contentType, purpose = "feed", durationSeconds } = body as {
      filename: string;
      contentType: string;
      purpose?: "feed" | "avatar" | "battle" | "affiliate" | "ad" | "tutorial";
      durationSeconds?: number;
    };

    if (!filename || !contentType) {
      return NextResponse.json({ error: "Missing filename or contentType" }, { status: 400 });
    }

    if (
      contentType.startsWith("video/") &&
      purpose !== "tutorial" &&
      durationSeconds &&
      durationSeconds > 125
    ) {
      return NextResponse.json(
        { error: "Feed videos on The Remnant Clan must be 2 minutes (120 seconds) or shorter." },
        { status: 400 }
      );
    }

    // Verify controlled posting permission when uploading feed media
    if (purpose === "feed") {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      const allowed = [
        "mumcy_imisi",
        "chief_moderator",
        "moderator",
        "gifter",
        "partner",
      ];
      if (!profile || !allowed.includes(profile.role)) {
        return NextResponse.json(
          { error: "Controlled posting: only Leadership, Gifters, and Partners can upload feed media." },
          { status: 403 }
        );
      }
    }

    const safeExt = (filename.split(".").pop() || "bin").replace(/[^a-zA-Z0-9]/g, "");
    const objectKey = `${user.id}/${purpose}-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}.${safeExt}`;

    const r2AccountId = process.env.R2_ACCOUNT_ID;
    const r2AccessKey = process.env.R2_ACCESS_KEY_ID;
    const r2SecretKey = process.env.R2_SECRET_ACCESS_KEY;
    const r2Bucket = process.env.R2_BUCKET_NAME;
    const r2PublicUrl = process.env.R2_PUBLIC_URL;

    // Primary PRD Media Layer: Cloudflare R2 (S3-compatible presigned PUT)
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
      });

      const signedUploadUrl = await getSignedUrl(s3, command, { expiresIn: 600 });
      const publicUrl = `${r2PublicUrl.replace(/\/$/, "")}/${objectKey}`;

      return NextResponse.json({
        provider: "r2",
        signedUploadUrl,
        objectKey,
        publicUrl,
      });
    }

    // Automatic Fallback when Cloudflare R2 env credentials are not yet configured
    return NextResponse.json({
      provider: "supabase",
      bucket: "trc-media",
      objectKey,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload preparation failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
