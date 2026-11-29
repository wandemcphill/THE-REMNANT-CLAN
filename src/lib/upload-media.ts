import { createClient } from "@/lib/supabase/client";

export interface UploadedMediaResult {
  url: string;
  mediaType: "image" | "video";
  durationSeconds: number | null;
  provider: "r2" | "supabase";
}

export function getVideoDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    const objectUrl = URL.createObjectURL(file);
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(video.duration);
    };
    video.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not read video metadata"));
    };
    video.src = objectUrl;
  });
}

export async function uploadClanMedia(
  file: File,
  purpose: "feed" | "avatar" | "battle" | "affiliate" | "ad" | "tutorial" = "feed"
): Promise<UploadedMediaResult> {
  const isVideo = file.type.startsWith("video/");
  const isImage = file.type.startsWith("image/");

  if (!isVideo && !isImage) {
    throw new Error("Please select an image or a video file.");
  }

  let durationSeconds: number | null = null;
  if (isVideo) {
    durationSeconds = await getVideoDuration(file);
    if (purpose !== "tutorial" && durationSeconds > 121) {
      throw new Error(
        `Video is ${Math.round(durationSeconds)}s long. Maximum allowed on feed is 2 minutes (120 seconds).`
      );
    }
  }

  const prepRes = await fetch("/api/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename: file.name,
      contentType: file.type,
      purpose,
      durationSeconds,
    }),
  });

  const prep = await prepRes.json();
  if (!prepRes.ok) {
    throw new Error(prep.error || "Failed to initialize media upload");
  }

  if (prep.provider === "r2" && prep.signedUploadUrl) {
    const putRes = await fetch(prep.signedUploadUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
    });
    if (!putRes.ok) {
      throw new Error("Cloudflare R2 upload failed");
    }
    return {
      url: prep.publicUrl,
      mediaType: isVideo ? "video" : "image",
      durationSeconds,
      provider: "r2",
    };
  }

  // Fallback to Supabase Storage
  const supabase = createClient();
  const { error: uploadErr } = await supabase.storage
    .from(prep.bucket || "trc-media")
    .upload(prep.objectKey, file, {
      cacheControl: "3600",
      upsert: true,
      contentType: file.type,
    });

  if (uploadErr) {
    throw new Error(uploadErr.message);
  }

  const { data: pub } = supabase.storage
    .from(prep.bucket || "trc-media")
    .getPublicUrl(prep.objectKey);

  return {
    url: pub.publicUrl,
    mediaType: isVideo ? "video" : "image",
    durationSeconds,
    provider: "supabase",
  };
}
