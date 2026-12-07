import { createHmac, timingSafeEqual } from "node:crypto";
import { UPLOAD_PURPOSES, type UploadPurpose } from "@/lib/upload-policy";

export type MediaSignatureResult =
  | { ok: true; detectedMime: string; resourceType: "image" | "video" }
  | { ok: false; error: string };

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


/** PDF is intentionally limited to the private trader-KYC upload route. */
export function sniffPdfMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 5 && ascii(bytes, 0, 5) === "%PDF-") {
    return "application/pdf";
  }
  return null;
}

export function verifyKycDocumentSignature(
  bytes: Uint8Array,
  declaredMime: string
): { ok: true; detectedMime: string } | { ok: false; error: string } {
  const detectedMime =
    sniffPdfMime(bytes) ?? sniffMediaMime(bytes);

  if (!detectedMime || !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(detectedMime)) {
    return {
      ok: false,
      error: "KYC document bytes are not a supported PDF, JPEG, PNG, or WebP file.",
    };
  }
  if (detectedMime !== declaredMime) {
    return {
      ok: false,
      error: `KYC file bytes are ${detectedMime}, not the declared ${declaredMime} format.`,
    };
  }
  return { ok: true, detectedMime };
}
