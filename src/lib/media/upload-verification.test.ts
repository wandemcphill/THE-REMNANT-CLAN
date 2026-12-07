import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  sniffMediaMime,
  verifyMediaSignature,
  verifyKycDocumentSignature,
  verifyRasterImage,
  normalizeRasterImage,
  verifyKycPdfDocument,
} from "@/lib/media/upload-verification";

function pngHeader(): Uint8Array {
  return Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52,
  ]);
}

describe("server-side media byte-signature verification", () => {
  it.each([
    ["JPEG", [0xff, 0xd8, 0xff, 0xe0], "image/jpeg"],
    ["PNG", Array.from(pngHeader()), "image/png"],
    ["GIF87a", Array.from("GIF87a", (x) => x.charCodeAt(0)), "image/gif"],
    ["GIF89a", Array.from("GIF89a", (x) => x.charCodeAt(0)), "image/gif"],
    ["WebP", [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], "image/webp"],
    ["AVIF", [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66, 0, 0, 0, 0], "image/avif"],
    ["HEIC", [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0], "image/heic"],
    ["HEIF", [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x69, 0x66, 0x31, 0, 0, 0, 0], "image/heif"],
    ["MP4", [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0], "video/mp4"],
    ["QuickTime", [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x71, 0x74, 0x20, 0x20, 0, 0, 0, 0], "video/quicktime"],
    ["WebM", [0x1a, 0x45, 0xdf, 0xa3, 0x42, 0x86], "video/webm"],
  ])("recognises %s from its leading bytes", (_name, input, expected) => {
    expect(sniffMediaMime(Uint8Array.from(input as number[]))).toBe(expected);
  });

  it("rejects random data and unrecognised containers", () => {
    expect(sniffMediaMime(new Uint8Array(64).fill(0x41))).toBeNull();
  });

  it("rejects a declared MIME type that does not match the file bytes", () => {
    expect(verifyMediaSignature(pngHeader(), "image/jpeg")).toMatchObject({
      ok: false,
    });
  });

  it("accepts a matching signature and returns the detected resource type", () => {
    expect(verifyMediaSignature(pngHeader(), "image/png")).toEqual({
      ok: true,
      detectedMime: "image/png",
      resourceType: "image",
    });
  });
});


describe("private trader KYC file-signature verification", () => {
  it.each([
    ["JPEG", [0xff, 0xd8, 0xff], "image/jpeg"],
    ["PNG", Array.from(pngHeader()), "image/png"],
    ["WebP", [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], "image/webp"],
    ["PDF", Array.from("%PDF-1.7", (x) => x.charCodeAt(0)), "application/pdf"],
  ])("accepts a valid %s signature matching the declared MIME", (_label, bytes, mime) => {
    expect(
      verifyKycDocumentSignature(Uint8Array.from(bytes as number[]), mime as string)
    ).toEqual({ ok: true, detectedMime: mime });
  });

  it("rejects a PDF filename or MIME with non-PDF contents", () => {
    expect(
      verifyKycDocumentSignature(pngHeader(), "application/pdf")
    ).toMatchObject({ ok: false });
  });

  it("rejects a declared image when the bytes are a PDF", () => {
    expect(
      verifyKycDocumentSignature(
        Uint8Array.from(Array.from("%PDF-1.7", (x) => x.charCodeAt(0))),
        "image/jpeg"
      )
    ).toMatchObject({ ok: false });
  });

  it("rejects empty, HTML and unknown bytes", () => {
    expect(verifyKycDocumentSignature(new Uint8Array(), "application/pdf")).toMatchObject({ ok: false });
    expect(
      verifyKycDocumentSignature(
        Uint8Array.from(Array.from("<html>", (x) => x.charCodeAt(0))),
        "image/png"
      )
    ).toMatchObject({ ok: false });
  });
});



describe("server-side KYC PDF parsing", () => {
  function makePdf(options: { openAction?: boolean; annotation?: boolean } = {}): Buffer {
    const catalogAction = options.openAction
      ? " /OpenAction << /S /JavaScript /JS (app.alert) >>"
      : "";
    const pageAnnotations = options.annotation ? " /Annots [4 0 R]" : "";
    const objects = [
      `1 0 obj\n<< /Type /Catalog /Pages 2 0 R${catalogAction} >>\nendobj\n`,
      "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >>${pageAnnotations} >>\nendobj\n`,
      ...(options.annotation
        ? ["4 0 obj\n<< /Type /Annot /Subtype /FileAttachment /Rect [10 10 20 20] /Contents (KYC attachment) >>\nendobj\n"]
        : []),
    ];

    let pdf = "%PDF-1.4\n";
    const offsets = [0];
    for (const object of objects) {
      offsets.push(Buffer.byteLength(pdf, "binary"));
      pdf += object;
    }
    const xrefOffset = Buffer.byteLength(pdf, "binary");
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const offset of offsets.slice(1)) {
      pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    return Buffer.from(pdf, "binary");
  }

  it("parses a benign one-page PDF", async () => {
    await expect(verifyKycPdfDocument(makePdf())).resolves.toEqual({
      ok: true,
      pageCount: 1,
    });
  });

  it("rejects a PDF with a document-open JavaScript action", async () => {
    await expect(verifyKycPdfDocument(makePdf({ openAction: true }))).resolves.toMatchObject({
      ok: false,
      error: expect.stringMatching(/JavaScript|automatic action/i),
    });
  });

  it("rejects an annotated PDF, including file-attachment annotations", async () => {
    await expect(
      verifyKycPdfDocument(makePdf({ annotation: true }))
    ).resolves.toMatchObject({
      ok: false,
      error: expect.stringMatching(/annotation/i),
    });
  });

  it("rejects an incomplete PDF instead of accepting its header alone", async () => {
    await expect(
      verifyKycPdfDocument(Buffer.from("%PDF-1.7\nnot-a-complete-document"))
    ).resolves.toMatchObject({ ok: false });
  });
});

describe("full raster image decoding", () => {
  async function makeImage(format: "png" | "jpeg" | "webp") {
    const base = sharp({
      create: {
        width: 8,
        height: 6,
        channels: 3,
        background: { r: 24, g: 80, b: 160 },
      },
    });
    if (format === "jpeg") return base.jpeg().toBuffer();
    if (format === "webp") return base.webp().toBuffer();
    return base.png().toBuffer();
  }

  it.each([
    ["PNG", "png", "image/png"],
    ["JPEG", "jpeg", "image/jpeg"],
    ["WebP", "webp", "image/webp"],
  ] as const)("fully decodes a valid %s image", async (_label, format, mime) => {
    const bytes = await makeImage(format);
    const result = await verifyRasterImage(bytes, mime);
    expect(result).toMatchObject({
      ok: true,
      detectedMime: mime,
      width: 8,
      height: 6,
      pages: 1,
    });
  });

  it("rejects a file with a valid PNG header but truncated pixel data", async () => {
    const valid = await makeImage("png");
    const truncated = valid.subarray(0, 32);
    expect(sniffMediaMime(truncated)).toBe("image/png");
    expect(await verifyRasterImage(truncated, "image/png")).toMatchObject({
      ok: false,
    });
  });

  it("rejects a mismatched decoded format", async () => {
    const bytes = await makeImage("png");
    expect(await verifyRasterImage(bytes, "image/jpeg")).toMatchObject({
      ok: false,
    });
  });

  it("rejects a MIME type outside the server decoder allowlist", async () => {
    expect(await verifyRasterImage(new Uint8Array([1]), "image/svg+xml")).toMatchObject({
      ok: false,
    });
  });

  it("re-encodes accepted images as WebP and strips source metadata", async () => {
    const source = await sharp({
      create: {
        width: 8,
        height: 6,
        channels: 3,
        background: { r: 24, g: 80, b: 160 },
      },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();

    expect((await sharp(source).metadata()).orientation).toBe(6);

    const result = await normalizeRasterImage(source, "image/jpeg");
    expect(result).toMatchObject({
      ok: true,
      detectedMime: "image/webp",
      width: 6,
      height: 8,
      pages: 1,
    });
    if (!result.ok) throw new Error(result.error);

    const metadata = await sharp(result.bytes).metadata();
    expect(metadata.format).toBe("webp");
    expect(metadata.orientation).toBeUndefined();
    expect(metadata.exif).toBeUndefined();
    expect(metadata.xmp).toBeUndefined();
    expect(metadata.iptc).toBeUndefined();
  });

  it("does not normalize a corrupt or truncated image", async () => {
    const valid = await makeImage("png");
    const truncated = valid.subarray(0, 32);
    expect(await normalizeRasterImage(truncated, "image/png")).toMatchObject({
      ok: false,
    });
  });
});
