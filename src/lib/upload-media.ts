import { createClient } from "@/lib/supabase/client";

export type UploadMediaPurpose =
  | "feed"
  | "avatar"
  | "battle"
  | "affiliate"
  | "ad"
  | "tutorial"
  | "trailer"
  | "receipt";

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
      reject(new Error("Could not read video file metadata"));
    };
    video.src = objectUrl;
  });
}

export async function uploadClanMedia(
  file: File,
  purpose: UploadMediaPurpose = "feed"
): Promise<UploadedMediaResult> {
  const isVideo = file.type.startsWith("video/");
  const isImage = file.type.startsWith("image/");

  if (!isVideo && !isImage) {
    throw new Error("Please select an actual image or video file from your device.");
  }

  let durationSeconds: number | null = null;
  if (isVideo) {
    durationSeconds = await getVideoDuration(file);
    if (
      purpose !== "tutorial" &&
      purpose !== "trailer" &&
      durationSeconds > 121
    ) {
      throw new Error(
        `Video is ${Math.round(durationSeconds)}s long. Maximum allowed on feed is 2 minutes (120 seconds).`
      );
    }
    if (
      (purpose === "trailer" || purpose === "tutorial") &&
      durationSeconds > 605
    ) {
      throw new Error(
        `Video is ${Math.round(durationSeconds)}s long. Trailers and tutorials must be 10 minutes or shorter.`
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
    throw new Error(prep.error || "Failed to initialize file upload");
  }

  if (prep.provider === "r2" && prep.signedUploadUrl) {
    const putRes = await fetch(prep.signedUploadUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
    });
    if (!putRes.ok) {
      throw new Error("Cloudflare R2 file upload failed");
    }
    return {
      url: prep.publicUrl,
      mediaType: isVideo ? "video" : "image",
      durationSeconds: durationSeconds ? Math.round(durationSeconds) : null,
      provider: "r2",
    };
  }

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
    durationSeconds: durationSeconds ? Math.round(durationSeconds) : null,
    provider: "supabase",
  };
}
