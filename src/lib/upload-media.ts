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
  thumbnailUrl?: string | null;
  mediaType: "image" | "video";
  durationSeconds: number | null;
  provider: "cloudinary" | "r2" | "supabase";
  publicId?: string | null;
  intentId?: string | null;
  verificationId?: string | null;
}

export interface UploadMediaOptions {
  onProgress?: (percent: number) => void;
}

interface ServerUploadResponse {
  provider: "cloudinary" | "r2" | "supabase";
  url: string;
  mediaType: "image" | "video";
  durationSeconds: number | null;
  publicId?: string | null;
  intentId?: string | null;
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

function normalizeCloudinaryUrls(
  rawSecureUrl: string,
  isVideo: boolean
): { deliveryUrl: string; thumbnailUrl: string | null } {
  if (!isVideo) {
    const optimizedImage = rawSecureUrl.includes("/image/upload/")
      ? rawSecureUrl.replace("/image/upload/", "/image/upload/f_auto,q_auto/")
      : rawSecureUrl;
    return { deliveryUrl: optimizedImage, thumbnailUrl: null };
  }

  let deliveryUrl = rawSecureUrl;
  if (deliveryUrl.includes("/video/upload/")) {
    deliveryUrl = deliveryUrl.replace(
      "/video/upload/",
      "/video/upload/q_auto/"
    );
  }
  if (/\.(mov|qt|mkv|avi)$/i.test(deliveryUrl)) {
    deliveryUrl = deliveryUrl.replace(/\.(mov|qt|mkv|avi)$/i, ".mp4");
  }

  let thumbnailUrl: string | null = null;
  if (rawSecureUrl.includes("/video/upload/")) {
    thumbnailUrl = rawSecureUrl
      .replace("/video/upload/", "/video/upload/so_1,f_jpg,q_auto/")
      .replace(/\.[a-zA-Z0-9]+$/, ".jpg");
  }

  return { deliveryUrl, thumbnailUrl };
}

function uploadToApplicationServer(
  file: File,
  purpose: UploadMediaPurpose,
  durationSeconds: number | null,
  onProgress?: (percent: number) => void
): Promise<ServerUploadResponse> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file, file.name);
    formData.append("purpose", purpose);
    if (durationSeconds !== null) {
      formData.append("durationSeconds", String(durationSeconds));
    }

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/upload", true);
    xhr.responseType = "text";

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.min(95, Math.round((event.loaded / event.total) * 95)));
      }
    };

    xhr.onload = () => {
      let body: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(xhr.responseText);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("Invalid upload response.");
        }
        body = parsed as Record<string, unknown>;
      } catch {
        reject(new Error(`Invalid upload response (HTTP ${xhr.status}).`));
        return;
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        reject(
          new Error(
            typeof body.error === "string"
              ? body.error
              : `Media upload failed (HTTP ${xhr.status}).`
          )
        );
        return;
      }

      if (
        (body.provider !== "cloudinary" &&
          body.provider !== "r2" &&
          body.provider !== "supabase") ||
        typeof body.url !== "string" ||
        (body.mediaType !== "image" && body.mediaType !== "video")
      ) {
        reject(new Error("The server returned an incomplete media upload result."));
        return;
      }

      resolve({
        provider: body.provider,
        url: body.url,
        mediaType: body.mediaType,
        durationSeconds:
          typeof body.durationSeconds === "number" ? body.durationSeconds : null,
        publicId: typeof body.publicId === "string" ? body.publicId : null,
        intentId: typeof body.intentId === "string" ? body.intentId : null,
      });
    };

    xhr.onerror = () => reject(new Error("Network error while uploading media."));
    xhr.ontimeout = () => reject(new Error("Media upload timed out. Please retry."));
    xhr.timeout = 180_000;
    xhr.send(formData);
  });
}

async function verifyBattleVideo(input: {
  publicId: string;
  intentId: string;
}): Promise<{
  verificationId: string;
  durationSeconds: number;
  assetUrl: string;
}> {
  const res = await fetch("/api/upload/verify-battle-video", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      publicId: input.publicId,
      intentId: input.intentId,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (body && typeof body.error === "string" && body.error) ||
        "Battle video failed server verification"
    );
  }
  const verificationId =
    body && typeof body.verificationId === "string" ? body.verificationId : "";
  const durationSeconds = Number(body?.durationSeconds);
  const assetUrl =
    body && typeof body.assetUrl === "string" ? body.assetUrl.trim() : "";
  if (!verificationId || !Number.isFinite(durationSeconds) || !assetUrl) {
    throw new Error("Battle video verification response incomplete");
  }
  return { verificationId, durationSeconds, assetUrl };
}

export async function uploadClanMedia(
  file: File,
  purpose: UploadMediaPurpose = "feed",
  options?: UploadMediaOptions
): Promise<UploadedMediaResult> {
  const isVideo = file.type.startsWith("video/");
  const isImage = file.type.startsWith("image/");

  if (!isVideo && !isImage) {
    throw new Error(
      "Please select an actual supported image or video file from your device."
    );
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

  options?.onProgress?.(2);
  const uploaded = await uploadToApplicationServer(
    file,
    purpose,
    durationSeconds,
    options?.onProgress
  );

  if (uploaded.mediaType !== (isVideo ? "video" : "image")) {
    throw new Error("The server detected a different media type than the selected file.");
  }

  if (uploaded.provider === "cloudinary") {
    const { deliveryUrl, thumbnailUrl } = normalizeCloudinaryUrls(
      uploaded.url,
      isVideo
    );
    options?.onProgress?.(98);

    if (purpose === "battle" && isVideo) {
      if (!uploaded.intentId || !uploaded.publicId) {
        throw new Error(
          "Battle video upload intent missing. Re-upload and try again."
        );
      }
      const verified = await verifyBattleVideo({
        publicId: uploaded.publicId,
        intentId: uploaded.intentId,
      });
      options?.onProgress?.(100);
      return {
        url: verified.assetUrl,
        thumbnailUrl,
        mediaType: "video",
        durationSeconds: Math.round(verified.durationSeconds),
        provider: "cloudinary",
        publicId: uploaded.publicId,
        intentId: uploaded.intentId,
        verificationId: verified.verificationId,
      };
    }

    options?.onProgress?.(100);
    return {
      url: deliveryUrl,
      thumbnailUrl,
      mediaType: uploaded.mediaType,
      durationSeconds: uploaded.durationSeconds,
      provider: "cloudinary",
      publicId: uploaded.publicId,
      intentId: uploaded.intentId,
    };
  }

  options?.onProgress?.(100);
  return {
    url: uploaded.url,
    thumbnailUrl: null,
    mediaType: uploaded.mediaType,
    durationSeconds: uploaded.durationSeconds,
    provider: uploaded.provider,
  };
}
