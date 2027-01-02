export const UPLOAD_PURPOSES = [
  "feed",
  "avatar",
  "dm",
  "battle",
  "affiliate",
  "ad",
  "tutorial",
  "trailer",
  "receipt",
  "trader_kyc",
  "birthday_spotlight",
] as const;

export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

const IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/heic",
  "image/heif",
]);

const VIDEO_MIME_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);

export type UploadPolicyResult =
  | {
      ok: true;
      purpose: UploadPurpose;
      contentType: string;
      isVideo: boolean;
    }
  | {
      ok: false;
      error: string;
    };

/**
 * Validate caller-controlled upload purpose and declared MIME type at runtime.
 *
 * SVG and arbitrary image/* or video/* subtypes are intentionally excluded.
 * This is a declared-MIME allowlist; it is not a byte-signature inspection.
 */
export function validateUploadPolicy(input: {
  purpose: unknown;
  contentType: unknown;
}): UploadPolicyResult {
  const purpose = input.purpose === undefined ? "feed" : input.purpose;

  if (
    typeof purpose !== "string" ||
    !UPLOAD_PURPOSES.includes(purpose as UploadPurpose)
  ) {
    return {
      ok: false,
      error: "Invalid upload purpose.",
    };
  }

  if (typeof input.contentType !== "string") {
    return {
      ok: false,
      error: "A supported image or video content type is required.",
    };
  }

  const contentType = input.contentType.trim().toLowerCase();
  const isImage = IMAGE_MIME_TYPES.has(contentType);
  const isVideo = VIDEO_MIME_TYPES.has(contentType);

  if (!isImage && !isVideo) {
    return {
      ok: false,
      error:
        "Unsupported media format. Use JPEG, PNG, WebP, GIF, AVIF, HEIC, HEIF, MP4, WebM, or QuickTime.",
    };
  }

  if (
    (purpose === "receipt" ||
      purpose === "trader_kyc" ||
      purpose === "avatar" ||
      purpose === "dm") &&
    isVideo
  ) {
    return {
      ok: false,
      error:
        purpose === "trader_kyc"
          ? "KYC documents must be image files."
          : purpose === "avatar"
            ? "Profile photos must be image files."
            : purpose === "dm"
              ? "Direct message attachments must be image files."
              : "Payment receipts must be image files.",
    };
  }

  return {
    ok: true,
    purpose: purpose as UploadPurpose,
    contentType,
    isVideo,
  };
}
