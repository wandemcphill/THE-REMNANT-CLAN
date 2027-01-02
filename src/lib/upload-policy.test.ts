import { describe, expect, it } from "vitest";
import { UPLOAD_PURPOSES, validateUploadPolicy } from "@/lib/upload-policy";

describe("upload purpose and MIME policy", () => {
  it("accepts every explicitly supported upload purpose", () => {
    for (const purpose of UPLOAD_PURPOSES) {
      const result = validateUploadPolicy({
        purpose,
        contentType: "image/jpeg",
      });
      expect(result).toMatchObject({ ok: true, purpose, isVideo: false });
    }
  });

  it("accepts birthday spotlight images and videos through the media pipeline", () => {
    expect(
      validateUploadPolicy({
        purpose: "birthday_spotlight",
        contentType: "image/webp",
      })
    ).toMatchObject({ ok: true, purpose: "birthday_spotlight", isVideo: false });

    expect(
      validateUploadPolicy({
        purpose: "birthday_spotlight",
        contentType: "video/mp4",
      })
    ).toMatchObject({ ok: true, purpose: "birthday_spotlight", isVideo: true });
  });

  it("defaults an omitted purpose to feed", () => {
    expect(
      validateUploadPolicy({
        purpose: undefined,
        contentType: "image/jpeg",
      })
    ).toEqual({
      ok: true,
      purpose: "feed",
      contentType: "image/jpeg",
      isVideo: false,
    });
  });

  it.each(["../../admin", "custom", "", null, 42])(
    "rejects unrecognised purpose %s",
    (purpose) => {
      expect(
        validateUploadPolicy({ purpose, contentType: "image/jpeg" })
      ).toEqual({ ok: false, error: "Invalid upload purpose." });
    }
  );

  it.each([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/avif",
    "image/heic",
    "image/heif",
  ])("accepts the supported raster image type %s", (contentType) => {
    expect(
      validateUploadPolicy({ purpose: "feed", contentType })
    ).toMatchObject({ ok: true, contentType, isVideo: false });
  });

  it.each(["video/mp4", "video/webm", "video/quicktime"])(
    "accepts the supported video type %s",
    (contentType) => {
      expect(
        validateUploadPolicy({ purpose: "feed", contentType })
      ).toMatchObject({ ok: true, contentType, isVideo: true });
    }
  );

  it.each([
    "image/svg+xml",
    "image/x-malicious",
    "video/x-msvideo",
    "application/pdf",
    "text/html",
    "image/png; charset=binary",
    "",
  ])("rejects unsupported or active content type %s", (contentType) => {
    expect(
      validateUploadPolicy({ purpose: "feed", contentType })
    ).toMatchObject({ ok: false });
  });

  it("normalizes harmless case and surrounding whitespace", () => {
    expect(
      validateUploadPolicy({
        purpose: "feed",
        contentType: " IMAGE/PNG ",
      })
    ).toEqual({
      ok: true,
      purpose: "feed",
      contentType: "image/png",
      isVideo: false,
    });
  });

  it("prevents videos from being submitted as receipts or KYC images", () => {
    expect(
      validateUploadPolicy({
        purpose: "receipt",
        contentType: "video/mp4",
      })
    ).toEqual({
      ok: false,
      error: "Payment receipts must be image files.",
    });

    expect(
      validateUploadPolicy({
        purpose: "trader_kyc",
        contentType: "video/webm",
      })
    ).toEqual({
      ok: false,
      error: "KYC documents must be image files.",
    });

    expect(
      validateUploadPolicy({
        purpose: "avatar",
        contentType: "video/mp4",
      })
    ).toEqual({
      ok: false,
      error: "Profile photos must be image files.",
    });

    expect(
      validateUploadPolicy({
        purpose: "dm",
        contentType: "video/mp4",
      })
    ).toEqual({
      ok: false,
      error: "Direct message attachments must be image files.",
    });
  });
});
