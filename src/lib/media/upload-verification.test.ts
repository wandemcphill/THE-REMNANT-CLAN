import { describe, expect, it } from "vitest";
import {
  createMediaVerificationToken,
  sniffMediaMime,
  verifyMediaSignature,
  verifyMediaVerificationToken,
  type MediaVerificationClaims,
} from "@/lib/media/upload-verification";

const secret = "test-only-media-signing-secret";
const now = 1_800_000_000_000;
const claims: MediaVerificationClaims = {
  version: 1,
  userId: "user-123",
  provider: "cloudinary",
  assetKey: "trc/feed/user-123-asset",
  purpose: "feed",
  resourceType: "image",
  contentType: "image/png",
  byteSize: 128,
  expiresAt: now + 60_000,
};

function pngHeader(): Uint8Array {
  return Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52,
  ]);
}

describe("media byte-signature verification", () => {
  it.each([
    ["JPEG", [0xff, 0xd8, 0xff, 0xe0], "image/jpeg"],
    ["PNG", Array.from(pngHeader()), "image/png"],
    ["GIF87a", Array.from("GIF87a", (x) => x.charCodeAt(0)), "image/gif"],
    ["GIF89a", Array.from("GIF89a", (x) => x.charCodeAt(0)), "image/gif"],
    ["WebP", [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], "image/webp"],
    ["AVIF", [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66], "image/avif"],
    ["HEIC", [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63], "image/heic"],
    ["HEIF", [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x69, 0x66, 0x31], "image/heif"],
    ["MP4", [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d], "video/mp4"],
    ["QuickTime", [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x71, 0x74, 0x20, 0x20], "video/quicktime"],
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

describe("signed upload verification tokens", () => {
  it("round-trips a signed token for the intended user", () => {
    const token = createMediaVerificationToken(claims, secret);
    expect(verifyMediaVerificationToken(token, secret, "user-123", now)).toEqual(
      claims
    );
  });

  it("rejects a token changed after signing", () => {
    const token = createMediaVerificationToken(claims, secret);
    const changed = token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
    expect(verifyMediaVerificationToken(changed, secret, "user-123", now)).toBeNull();
  });

  it("rejects a token presented by another user", () => {
    const token = createMediaVerificationToken(claims, secret);
    expect(verifyMediaVerificationToken(token, secret, "user-456", now)).toBeNull();
  });

  it("rejects expired tokens", () => {
    const token = createMediaVerificationToken(
      { ...claims, expiresAt: now },
      secret
    );
    expect(verifyMediaVerificationToken(token, secret, "user-123", now)).toBeNull();
  });

  it("rejects tokens signed by a different secret", () => {
    const token = createMediaVerificationToken(claims, secret);
    expect(verifyMediaVerificationToken(token, "wrong-secret", "user-123", now)).toBeNull();
  });

  it("rejects Supabase tokens for an unexpected bucket", () => {
    const token = createMediaVerificationToken(
      { ...claims, provider: "supabase", bucket: "private-admin" },
      secret
    );
    expect(verifyMediaVerificationToken(token, secret, "user-123", now)).toBeNull();
  });

  it("rejects mismatched resource and declared MIME claims", () => {
    const token = createMediaVerificationToken(
      { ...claims, resourceType: "video" },
      secret
    );
    expect(verifyMediaVerificationToken(token, secret, "user-123", now)).toBeNull();
  });
});
