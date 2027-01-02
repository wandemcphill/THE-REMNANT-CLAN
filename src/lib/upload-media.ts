export type UploadMediaPurpose =
  | "feed"
  | "avatar"
  | "dm"
  | "battle"
  | "affiliate"
  | "ad"
  | "tutorial"
  | "trailer"
  | "receipt"
  | "birthday_spotlight";

export interface UploadedMediaResult {
  url: string;
  fallbackUrl?: string | null;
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
  /** When uploading an avatar, automatically persist `profiles.avatar_url` on the server (default: true). */
  persistProfile?: boolean;
}

interface ServerUploadResponse {
  provider: "cloudinary" | "r2" | "supabase";
  url: string;
  fallbackUrl?: string | null;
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

/**
 * Downscales and compresses large mobile camera photos on-device before upload
 * so 12MP–48MP phone shots never hit the 8 MB upload ceiling and upload rapidly
 * on low-bandwidth mobile connections. Skips GIFs (preserves animation) and videos.
 */
export async function compressImageBeforeUpload(
  file: File,
  purpose: UploadMediaPurpose,
): Promise<File> {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    !file.type.startsWith("image/") ||
    file.type === "image/gif"
  ) {
    return file;
  }

  const maxDim = purpose === "avatar" ? 1024 : 2048;
  // Already compact WebP/JPEG/PNG under 700 KB (and not raw camera oversized) skips extra pass unless avatar
  if (file.size <= 700 * 1024 && file.type === "image/webp") {
    return file;
  }

  return new Promise<File>((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (srcW <= 0 || srcH <= 0) {
          resolve(file);
          return;
        }
        if (srcW <= maxDim && srcH <= maxDim && file.size <= 1_400_000) {
          resolve(file);
          return;
        }
        const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));
        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const quality = purpose === "avatar" ? 0.9 : 0.86;
        canvas.toBlob(
          (blob) => {
            if (!blob || blob.size <= 0) {
              resolve(file);
              return;
            }
            // Only replace if compressed output is smaller or source exceeded the 7.5 MB safe threshold
            if (blob.size >= file.size && file.size <= 7_500_000) {
              resolve(file);
              return;
            }
            const baseName = file.name.replace(/\.[^.]+$/, "") || "photo";
            resolve(
              new File([blob], `${baseName}.webp`, {
                type: blob.type || "image/webp",
              }),
            );
          },
          "image/webp",
          quality,
        );
      } catch {
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

function normalizeCloudinaryUrls(
  rawSecureUrl: string,
  isVideo: boolean,
): { deliveryUrl: string; thumbnailUrl: string | null } {
  if (!isVideo) {
    // Keep the exact signed upload URL untouched: /api/upload already normalized
    // the image to metadata-free WebP with sharp, and rewriting to unsigned
    // `/image/upload/f_auto,q_auto/` causes 401/404 broken images on clouds
    // with Strict Transformations enabled.
    return { deliveryUrl: rawSecureUrl, thumbnailUrl: null };
  }

  let deliveryUrl = rawSecureUrl;
  if (deliveryUrl.includes("/video/upload/")) {
    deliveryUrl = deliveryUrl.replace("/video/upload/", "/video/upload/q_auto/");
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
  persistProfile: boolean,
  onProgress?: (percent: number) => void,
): Promise<ServerUploadResponse> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file, file.name);
    formData.append("purpose", purpose);
    if (purpose === "avatar" && persistProfile) {
      formData.append("persistProfile", "1");
    }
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
              : `Media upload failed (HTTP ${xhr.status}).`,
          ),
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
        fallbackUrl: typeof body.fallbackUrl === "string" ? body.fallbackUrl : null,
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
        "Battle video failed server verification",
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
  rawFile: File,
  purpose: UploadMediaPurpose = "feed",
  options?: UploadMediaOptions,
): Promise<UploadedMediaResult> {
  const isVideo = rawFile.type.startsWith("video/");
  const isImage =
    rawFile.type.startsWith("image/") ||
    /\.(jpe?g|png|webp|gif|avif|heic|heif)$/i.test(rawFile.name);

  if (!isVideo && !isImage) {
    throw new Error(
      "Please select an actual supported image or video file from your device.",
    );
  }

  const file = isImage ? await compressImageBeforeUpload(rawFile, purpose) : rawFile;

  let durationSeconds: number | null = null;
  if (isVideo) {
    durationSeconds = await getVideoDuration(file);
    if (
      purpose !== "tutorial" &&
      purpose !== "trailer" &&
      durationSeconds > (purpose === "birthday_spotlight" ? 120 : 121)
    ) {
      throw new Error(
        `Video is ${Math.round(durationSeconds)}s long. Maximum allowed on feed is 2 minutes (120 seconds).`,
      );
    }
    if (
      (purpose === "trailer" || purpose === "tutorial") &&
      durationSeconds > 605
    ) {
      throw new Error(
        `Video is ${Math.round(durationSeconds)}s long. Trailers and tutorials must be 10 minutes or shorter.`,
      );
    }
  }

  options?.onProgress?.(5);
  const persistProfile = options?.persistProfile !== false;

  let uploaded: ServerUploadResponse;
  try {
    uploaded = await uploadToApplicationServer(
      file,
      purpose,
      durationSeconds,
      persistProfile,
      options?.onProgress,
    );
  } catch (firstErr) {
    const msg = firstErr instanceof Error ? firstErr.message : "";
    if (/network error|timed out/i.test(msg)) {
      uploaded = await uploadToApplicationServer(
        file,
        purpose,
        durationSeconds,
        persistProfile,
        options?.onProgress,
      );
    } else {
      throw firstErr;
    }
  }

  if (uploaded.mediaType !== (isVideo ? "video" : "image")) {
    throw new Error("The server detected a different media type than the selected file.");
  }

  if (uploaded.provider === "cloudinary") {
    const { deliveryUrl, thumbnailUrl } = normalizeCloudinaryUrls(
      uploaded.url,
      isVideo,
    );
    options?.onProgress?.(98);

    if (purpose === "battle" && isVideo) {
      if (!uploaded.intentId || !uploaded.publicId) {
        throw new Error(
          "Battle video upload intent missing. Re-upload and try again.",
        );
      }
      const verified = await verifyBattleVideo({
        publicId: uploaded.publicId,
        intentId: uploaded.intentId,
      });
      options?.onProgress?.(100);
      return {
        url: verified.assetUrl,
        fallbackUrl: null,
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
      fallbackUrl: null,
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
    fallbackUrl: uploaded.fallbackUrl ?? null,
    thumbnailUrl: null,
    mediaType: uploaded.mediaType,
    durationSeconds: uploaded.durationSeconds,
    provider: uploaded.provider,
  };
}

/**
 * Multi-picture batch uploader with aggregate progress reporting.
 */
export async function uploadClanMediaBatch(
  files: readonly File[],
  purpose: UploadMediaPurpose = "feed",
  options?: {
    maxFiles?: number;
    onProgress?: (percent: number, completedCount: number, totalCount: number) => void;
  },
): Promise<UploadedMediaResult[]> {
  const maxFiles = options?.maxFiles ?? 6;
  const list = Array.from(files).slice(0, maxFiles);
  if (list.length === 0) return [];

  const results: UploadedMediaResult[] = [];
  for (let i = 0; i < list.length; i += 1) {
    const item = await uploadClanMedia(list[i], purpose, {
      onProgress: (itemPct) => {
        const overall = Math.round(((i * 100 + itemPct) / (list.length * 100)) * 100);
        options?.onProgress?.(overall, i, list.length);
      },
    });
    results.push(item);
    options?.onProgress?.(
      Math.round(((i + 1) / list.length) * 100),
      i + 1,
      list.length,
    );
  }
  return results;
}
