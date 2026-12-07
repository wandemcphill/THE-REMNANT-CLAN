import { describe, expect, it } from "vitest";
import {
  sniffMediaMime,
  verifyMediaSignature,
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
