import sharp from "sharp";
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


export type RasterImageVerificationResult =
  | {
      ok: true;
      detectedMime: string;
      width: number;
      height: number;
      pages: number;
    }
  | { ok: false; error: string };

export const MAX_DECODE_PIXELS = 40_000_000;
const MAX_ANIMATED_PAGES = 120;

const SHARP_FORMATS_BY_MIME: Record<string, readonly string[]> = {
  "image/jpeg": ["jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "image/gif": ["gif"],
  "image/avif": ["heif"],
  "image/heic": ["heif"],
  "image/heif": ["heif"],
};

/**
 * Decode untrusted raster bytes before storage. Metadata is only a cheap
 * preflight; stats() forces pixel decoding and fails on corrupt/truncated data.
 */
export async function verifyRasterImage(
  bytes: Uint8Array,
  expectedMime: string
): Promise<RasterImageVerificationResult> {
  const allowedFormats = SHARP_FORMATS_BY_MIME[expectedMime];
  if (!allowedFormats) {
    return {
      ok: false,
      error: "This image format cannot be decoded by the server.",
    };
  }

  if (bytes.byteLength === 0) {
    return { ok: false, error: "The image file is empty." };
  }

  const input = Buffer.from(bytes);
  try {
    const metadata = await sharp(input, {
      failOn: "warning",
      limitInputPixels: MAX_DECODE_PIXELS,
      sequentialRead: true,
    }).metadata();

    const width = metadata.width ?? 0;
    const pageHeight = metadata.pageHeight ?? metadata.height ?? 0;
    const pages = metadata.pages ?? 1;
    const decodedPixels = width * pageHeight * pages;

    if (
      !Number.isInteger(width) ||
      !Number.isInteger(pageHeight) ||
      width <= 0 ||
      pageHeight <= 0 ||
      !Number.isInteger(pages) ||
      pages < 1 ||
      pages > MAX_ANIMATED_PAGES ||
      !Number.isSafeInteger(decodedPixels) ||
      decodedPixels > MAX_DECODE_PIXELS
    ) {
      return {
        ok: false,
        error: "The image dimensions or animation frame count exceed the server's safe decoding limits.",
      };
    }

    if (!metadata.format || !allowedFormats.includes(metadata.format)) {
      return {
        ok: false,
        error: "The decoded image format does not match its verified file signature.",
      };
    }

    // animated:true asks libvips to decode all frames/pages, not just the
    // first preview frame. failOn:'warning' rejects truncated/corrupt pixels.
    await sharp(input, {
      animated: true,
      failOn: "warning",
      limitInputPixels: MAX_DECODE_PIXELS,
      sequentialRead: true,
    }).stats();

    return {
      ok: true,
      detectedMime: expectedMime,
      width,
      height: pageHeight,
      pages,
    };
  } catch {
    return {
      ok: false,
      error: "The image is corrupt, truncated, unsupported by the server decoder, or exceeds safe decoding limits.",
    };
  }
}


export type RasterImageNormalizationResult =
  | {
      ok: true;
      detectedMime: "image/webp";
      bytes: Buffer;
      width: number;
      height: number;
      pages: number;
    }
  | { ok: false; error: string };

/**
 * Re-encode verified raster input as metadata-free WebP before it is stored.
 * Orientation is applied to pixels; EXIF, XMP, IPTC and source container
 * metadata are intentionally not copied to the output.
 */
export async function normalizeRasterImage(
  bytes: Uint8Array,
  expectedMime: string
): Promise<RasterImageNormalizationResult> {
  const source = await verifyRasterImage(bytes, expectedMime);
  if (!source.ok) return source;

  try {
    const normalizedBytes = await sharp(Buffer.from(bytes), {
      animated: true,
      failOn: "warning",
      limitInputPixels: MAX_DECODE_PIXELS,
      sequentialRead: true,
    })
      .rotate()
      .webp({
        quality: 88,
        effort: 4,
        smartSubsample: true,
      })
      .toBuffer();

    const normalized = await verifyRasterImage(normalizedBytes, "image/webp");
    if (!normalized.ok) {
      return {
        ok: false,
        error: "The normalized image could not be decoded and verified.",
      };
    }

    return {
      ok: true,
      detectedMime: "image/webp",
      bytes: normalizedBytes,
      width: normalized.width,
      height: normalized.height,
      pages: normalized.pages,
    };
  } catch {
    return {
      ok: false,
      error: "The image could not be safely re-encoded for storage.",
    };
  }
}


export const MAX_KYC_PDF_PAGES = 20;
const KYC_PDF_PARSE_TIMEOUT_MS = 10_000;

function hasEntries(value: unknown): boolean {
  if (value instanceof Map) return value.size > 0;
  if (value && typeof value === "object") {
    return Object.keys(value).length > 0;
  }
  return false;
}

export type KycPdfVerificationResult =
  | { ok: true; pageCount: number }
  | { ok: false; error: string };

/**
 * Parse private KYC PDFs with PDF.js without rendering or executing document
 * scripts. Reject document/page JavaScript, open actions, attachments, form
 * fields, page-level actions and non-web external link schemes.
 *
 * This is active-content screening, not a complete PDF sanitizer or malware
 * scan. Original PDF bytes are retained after successful parsing.
 */
export async function verifyKycPdfDocument(
  bytes: Uint8Array
): Promise<KycPdfVerificationResult> {
  if (bytes.byteLength < 32 || bytes.byteLength > 10 * 1024 * 1024) {
    return {
      ok: false,
      error: "The PDF is empty, incomplete, or exceeds the 10 MB limit.",
    };
  }

  let loadingTask:
    | ReturnType<
        (typeof import("pdfjs-dist/legacy/build/pdf.mjs"))["getDocument"]
      >
    | null = null;
  let timedOut = false;
  let timeout: ReturnType<typeof setTimeout> | null = null;

  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    loadingTask = pdfjs.getDocument({
      data: Uint8Array.from(bytes),
      isEvalSupported: false,
      enableXfa: false,
      disableFontFace: true,
      useSystemFonts: false,
      verbosity: 0,
    });

    timeout = setTimeout(() => {
      timedOut = true;
      if (loadingTask) void loadingTask.destroy();
    }, KYC_PDF_PARSE_TIMEOUT_MS);

    const document = await loadingTask.promise;
    if (
      !Number.isInteger(document.numPages) ||
      document.numPages < 1 ||
      document.numPages > MAX_KYC_PDF_PAGES
    ) {
      return {
        ok: false,
        error: `KYC PDFs must contain between 1 and ${MAX_KYC_PDF_PAGES} pages.`,
      };
    }

    const [javascriptActions, attachments, openAction, fields] =
      await Promise.all([
        document.getJSActions(),
        document.getAttachments(),
        document.getOpenAction(),
        document.getFieldObjects(),
      ]);

    if (
      hasEntries(javascriptActions) ||
      hasEntries(attachments) ||
      (openAction !== null && openAction !== undefined) ||
      hasEntries(fields)
    ) {
      return {
        ok: false,
        error: "This KYC PDF contains JavaScript, an automatic action, an attachment, or interactive form fields.",
      };
    }

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const [pageActions, annotations] = await Promise.all([
        page.getJSActions(),
        page.getAnnotations({ intent: "any" }),
      ]);

      if (hasEntries(pageActions)) {
        return {
          ok: false,
          error: "This KYC PDF contains page-level JavaScript actions.",
        };
      }

      for (const annotation of annotations) {
        const data = annotation as Record<string, unknown>;
        const link = data.unsafeUrl ?? data.url;
        const unsafeLink =
          typeof link === "string" &&
          !/^https?:\/\//i.test(link);

        if (
          data.annotationType === 20 ||
          Boolean(data.action) ||
          hasEntries(data.actions) ||
          Boolean(data.fieldType) ||
          unsafeLink
        ) {
          return {
            ok: false,
            error: "This KYC PDF contains an interactive or unsafe annotation.",
          };
        }
      }
    }

    if (timedOut) {
      return {
        ok: false,
        error: "PDF validation exceeded the server processing time limit.",
      };
    }

    return { ok: true, pageCount: document.numPages };
  } catch (error) {
    // Keep the client response generic; the server log gives operators the
    // parser failure class without exposing document bytes or user content.
    console.error(
      "[KYC PDF validation] parser rejected document:",
      error instanceof Error ? error.message : String(error)
    );
    return {
      ok: false,
      error: timedOut
        ? "PDF validation exceeded the server processing time limit."
        : "The KYC PDF could not be parsed safely. Upload a valid, non-encrypted PDF.",
    };
  } finally {
    if (timeout) clearTimeout(timeout);
    if (loadingTask) {
      await loadingTask.destroy().catch(() => undefined);
    }
  }
}
