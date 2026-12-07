import { createHmac, timingSafeEqual } from "node:crypto";
import { UPLOAD_PURPOSES, type UploadPurpose } from "@/lib/upload-policy";

export type MediaStorageProvider = "cloudinary" | "r2" | "supabase";
export type MediaResourceType = "image" | "video";

export interface MediaVerificationClaims {
  version: 1;
  userId: string;
  provider: MediaStorageProvider;
  assetKey: string;
  purpose: UploadPurpose;
  resourceType: MediaResourceType;
  contentType: string;
  byteSize: number;
  expiresAt: number;
  bucket?: string;
}

export type MediaSignatureResult =
  | { ok: true; detectedMime: string; resourceType: MediaResourceType }
  | { ok: false; error: string };

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/heic",
  "image/heif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);

function signatureFor(payload: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(payload).digest();
}

export function createMediaVerificationToken(
  claims: MediaVerificationClaims,
  secret: string
): string {
  if (!secret) throw new Error("Media verification secret is required.");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = signatureFor(payload, secret).toString("base64url");
  return `${payload}.${signature}`;
}

export function verifyMediaVerificationToken(
  token: string,
  secret: string,
  expectedUserId: string,
  now = Date.now()
): MediaVerificationClaims | null {
  if (!secret || !expectedUserId || typeof token !== "string" || token.length > 4096) {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;

  let presented: Buffer;
  try {
    presented = Buffer.from(parts[1], "base64url");
  } catch {
    return null;
  }
  const expected = signatureFor(parts[0], secret);
  if (presented.length !== expected.length || !timingSafeEqual(presented, expected)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;

  const value = parsed as Partial<MediaVerificationClaims>;
  if (
    value.version !== 1 ||
    value.userId !== expectedUserId ||
    (value.provider !== "cloudinary" &&
      value.provider !== "r2" &&
      value.provider !== "supabase") ||
    typeof value.assetKey !== "string" ||
    !value.assetKey ||
    typeof value.purpose !== "string" ||
    !UPLOAD_PURPOSES.includes(value.purpose as UploadPurpose) ||
    (value.resourceType !== "image" && value.resourceType !== "video") ||
    typeof value.contentType !== "string" ||
    !ALLOWED_MIME_TYPES.has(value.contentType) ||
    typeof value.byteSize !== "number" ||
    !Number.isSafeInteger(value.byteSize) ||
    value.byteSize <= 0 ||
    typeof value.expiresAt !== "number" ||
    !Number.isSafeInteger(value.expiresAt) ||
    value.expiresAt <= now
  ) {
    return null;
  }

  if (
    value.resourceType === "image" !== value.contentType.startsWith("image/")
  ) {
    return null;
  }
  if (value.provider === "supabase" && value.bucket !== "trc-media") {
    return null;
  }

  return value as MediaVerificationClaims;
}

function ascii(bytes: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...bytes.slice(start, end));
}

function sniffIsoBmff(bytes: Uint8Array): string | null {
  if (bytes.length < 16 || ascii(bytes, 4, 8) !== "ftyp") return null;

  const brands: string[] = [];
  brands.push(ascii(bytes, 8, 12));
  for (let offset = 16; offset + 4 <= Math.min(bytes.length, 64); offset += 4) {
    brands.push(ascii(bytes, offset, offset + 4));
  }

  if (brands.some((brand) => brand === "avif" || brand === "avis")) {
    return "image/avif";
  }
  if (
    brands.some((brand) =>
      ["heic", "heix", "hevc", "hevx"].includes(brand)
    )
  ) {
    return "image/heic";
  }
  if (brands.some((brand) => ["mif1", "msf1"].includes(brand))) {
    return "image/heif";
  }
  if (brands.includes("qt  ")) return "video/quicktime";

  const mp4Brands = new Set([
    "isom", "iso2", "iso3", "iso4", "iso5", "iso6",
    "mp41", "mp42", "avc1", "dash", "M4V ", "M4VH", "M4VP",
  ]);
  return brands.some((brand) => mp4Brands.has(brand)) ? "video/mp4" : null;
}

/** Identify the real container from its leading bytes, not its filename or MIME header. */
export function sniffMediaMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    ascii(bytes, 1, 4) === "PNG" &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (bytes.length >= 6 && ["GIF87a", "GIF89a"].includes(ascii(bytes, 0, 6))) {
    return "image/gif";
  }
  if (
    bytes.length >= 12 &&
    ascii(bytes, 0, 4) === "RIFF" &&
    ascii(bytes, 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return "video/webm";
  }
  return sniffIsoBmff(bytes);
}

export function verifyMediaSignature(
  bytes: Uint8Array,
  expectedMime: string
): MediaSignatureResult {
  const detectedMime = sniffMediaMime(bytes);
  if (!detectedMime) {
    return {
      ok: false,
      error: "The uploaded file does not contain a recognised supported media signature.",
    };
  }
  if (detectedMime !== expectedMime) {
    return {
      ok: false,
      error: `The uploaded bytes are ${detectedMime}, not the declared ${expectedMime} format.`,
    };
  }

  return {
    ok: true,
    detectedMime,
    resourceType: detectedMime.startsWith("video/") ? "video" : "image",
  };
}
