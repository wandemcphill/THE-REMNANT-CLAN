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

interface CloudinaryPrepPayload {
  provider: "cloudinary";
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  publicId: string;
  signature: string;
  resourceType: "image" | "video";
  uploadUrl: string;
  intentId?: string | null;
  overwrite?: boolean;
  verificationToken?: string;
}

interface CloudinaryUploadResponse {
  secure_url: string;
  public_id: string;
  version?: number;
  duration?: number;
  format?: string;
  error?: { message?: string };
}

const CLOUDINARY_CHUNK_BYTES = 20 * 1024 * 1024; // 20 MB per chunk for large HD trailers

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

function sendCloudinaryFormData(
  uploadUrl: string,
  formData: FormData,
  headers: Record<string, string>,
  onBytesUploaded?: (loaded: number) => void
): Promise<CloudinaryUploadResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", uploadUrl, true);

    for (const [k, v] of Object.entries(headers)) {
      xhr.setRequestHeader(k, v);
    }

    if (onBytesUploaded) {
      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable) {
          onBytesUploaded(evt.loaded);
        }
      };
    }

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText) as CloudinaryUploadResponse;
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(parsed);
        } else {
          reject(
            new Error(
              parsed.error?.message ||
                `Cloudinary upload failed (HTTP ${xhr.status})`
            )
          );
        }
      } catch {
        reject(new Error(`Invalid upload response (HTTP ${xhr.status})`));
      }
    };

    xhr.onerror = () => {
      reject(
        new Error(
          "Network error while uploading file to Cloudinary CDN. Please check your connection."
        )
      );
    };

    xhr.send(formData);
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

  // Ensure universal H.264 MP4 playback across iOS Safari, Android, Windows & Mac (even for .mov uploads)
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

  // Derive an automatic HD JPEG poster frame from 1s into the video
  let thumbnailUrl: string | null = null;
  if (rawSecureUrl.includes("/video/upload/")) {
    thumbnailUrl = rawSecureUrl
      .replace("/video/upload/", "/video/upload/so_1,f_jpg,q_auto/")
      .replace(/\.[a-zA-Z0-9]+$/, ".jpg");
  }

  return { deliveryUrl, thumbnailUrl };
}

async function uploadFileToCloudinary(
  file: File,
  prep: CloudinaryPrepPayload,
  isVideo: boolean,
  clientDuration: number | null,
  onProgress?: (percent: number) => void
): Promise<UploadedMediaResult> {
  const buildForm = (blob: Blob) => {
    const fd = new FormData();
    fd.append("file", blob);
    fd.append("api_key", prep.apiKey);
    fd.append("timestamp", String(prep.timestamp));
    fd.append("signature", prep.signature);
    // Battle videos use a full public_id (trc/battle/...) signed without folder.
    if (prep.folder) {
      fd.append("folder", prep.folder);
    }
    fd.append("public_id", prep.publicId);
    if (prep.overwrite === false) {
      fd.append("overwrite", "false");
    }
    return fd;
  };

  let finalResp: CloudinaryUploadResponse | null = null;

  if (file.size <= CLOUDINARY_CHUNK_BYTES) {
    finalResp = await sendCloudinaryFormData(
      prep.uploadUrl,
      buildForm(file),
      {},
      (loaded) => {
        if (onProgress && file.size > 0) {
          onProgress(Math.min(99, Math.round((loaded / file.size) * 100)));
        }
      }
    );
  } else {
    // Chunked upload for large HD Movie Trailers & Tutorials (> 20MB)
    const uniqueUploadId = `trc-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 10)}`;
    let offset = 0;

    while (offset < file.size) {
      const end = Math.min(offset + CLOUDINARY_CHUNK_BYTES, file.size);
      const chunk = file.slice(offset, end);
      const currentOffset = offset;

      finalResp = await sendCloudinaryFormData(
        prep.uploadUrl,
        buildForm(chunk),
        {
          "X-Unique-Upload-Id": uniqueUploadId,
          "Content-Range": `bytes ${currentOffset}-${end - 1}/${file.size}`,
        },
        (chunkLoaded) => {
          if (onProgress && file.size > 0) {
            const pct = Math.round(
              ((currentOffset + chunkLoaded) / file.size) * 100
            );
            onProgress(Math.min(99, pct));
          }
        }
      );

      offset = end;
    }
  }

  if (!finalResp || !finalResp.secure_url) {
    throw new Error("Cloudinary did not return a media URL.");
  }

  onProgress?.(98);

  const { deliveryUrl, thumbnailUrl } = normalizeCloudinaryUrls(
    finalResp.secure_url,
    isVideo
  );

  const resolvedDuration =
    typeof finalResp.duration === "number"
      ? Math.round(finalResp.duration)
      : clientDuration
      ? Math.round(clientDuration)
      : null;

  return {
    url: deliveryUrl,
    thumbnailUrl,
    mediaType: isVideo ? "video" : "image",
    durationSeconds: resolvedDuration,
    provider: "cloudinary",
    publicId: prep.publicId,
    intentId: prep.intentId ?? null,
    verificationId: null,
  };
}

async function verifyStoredMedia(verificationToken: string | null | undefined) {
  if (!verificationToken) {
    throw new Error("Server media verification token missing. Re-upload and try again.");
  }

  const response = await fetch("/api/upload/verify-content", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ verificationToken }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body?.ok !== true) {
    throw new Error(
      typeof body?.error === "string"
        ? body.error
        : "The uploaded media failed server-side content verification."
    );
  }
  return {
    detectedMime: String(body.detectedMime || ""),
    byteSize: Number(body.byteSize),
  };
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
      "Please select an actual image or video file from your device."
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

  const prepRes = await fetch("/api/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename: file.name,
      contentType: file.type,
      purpose,
      durationSeconds,
      byteSize: file.size,
    }),
  });

  const prep = await prepRes.json();
  if (!prepRes.ok) {
    throw new Error(prep.error || "Failed to initialize file upload");
  }

  if (prep.provider === "cloudinary") {
    const uploaded = await uploadFileToCloudinary(
      file,
      prep as CloudinaryPrepPayload,
      isVideo,
      durationSeconds,
      options?.onProgress
    );

    await verifyStoredMedia((prep as CloudinaryPrepPayload).verificationToken);
    options?.onProgress?.(100);

    if (purpose === "battle" && isVideo) {
      const intentId =
        (prep as CloudinaryPrepPayload).intentId ||
        uploaded.intentId ||
        null;
      const publicId =
        (prep as CloudinaryPrepPayload).publicId || uploaded.publicId || null;
      if (!intentId || !publicId) {
        throw new Error(
          "Battle video upload intent missing. Re-upload and try again."
        );
      }
      const verified = await verifyBattleVideo({
        publicId,
        intentId,
      });
      return {
        ...uploaded,
        // Prefer Cloudinary Admin canonical URL stored on the verification row
        url: verified.assetUrl,
        intentId,
        publicId,
        verificationId: verified.verificationId,
        durationSeconds: Math.round(verified.durationSeconds),
      };
    }

    return uploaded;
  }

  if (prep.provider === "r2" && prep.signedUploadUrl) {
    const putRes = await fetch(prep.signedUploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": file.type,
        ...(prep.uploadHeaders && typeof prep.uploadHeaders === "object"
          ? prep.uploadHeaders
          : {}),
      },
      body: file,
    });
    if (!putRes.ok) {
      throw new Error(
        putRes.status === 412
          ? "This upload key has already been used. Start a new upload."
          : "Cloudflare R2 file upload failed"
      );
    }
    await verifyStoredMedia(prep.verificationToken);
    options?.onProgress?.(100);
    return {
      url: prep.publicUrl,
      thumbnailUrl: null,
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
      upsert: false,
      contentType: file.type,
    });

  if (uploadErr) {
    throw new Error(uploadErr.message);
  }

  const { data: pub } = supabase.storage
    .from(prep.bucket || "trc-media")
    .getPublicUrl(prep.objectKey);

  try {
    await verifyStoredMedia(prep.verificationToken);
  } catch (verificationError) {
    await supabase.storage.from(prep.bucket || "trc-media").remove([prep.objectKey]);
    throw verificationError;
  }
  options?.onProgress?.(100);

  return {
    url: pub.publicUrl,
    thumbnailUrl: null,
    mediaType: isVideo ? "video" : "image",
    durationSeconds: durationSeconds ? Math.round(durationSeconds) : null,
    provider: "supabase",
  };
}
