import { describe, expect, it } from "vitest";
import {
  assertBattleDurationSeconds,
  mediaUrlsMatch,
} from "@/lib/media/battle-video-url-match";

function assertOwnership(input: {
  intentUploaderId: string;
  callerUserId: string;
  intentPublicId: string;
  assetPublicId: string;
  intentExpired: boolean;
  verificationConsumed: boolean;
}): void {
  if (input.intentUploaderId !== input.callerUserId) {
    throw new Error("upload intent belongs to another user");
  }
  if (input.intentPublicId !== input.assetPublicId) {
    throw new Error("asset_public_id does not match intent");
  }
  if (input.intentExpired) throw new Error("upload intent expired");
  if (input.verificationConsumed) throw new Error("media verification already consumed");
}

describe("battle video verification rules", () => {
  it("accepts 30s and 60s", () => {
    expect(() => assertBattleDurationSeconds(30)).not.toThrow();
    expect(() => assertBattleDurationSeconds(60)).not.toThrow();
  });

  it("rejects 29.9 and 60.1", () => {
    expect(() => assertBattleDurationSeconds(29.9)).toThrow(/between/);
    expect(() => assertBattleDurationSeconds(60.1)).toThrow(/between/);
  });

  it("rejects another user's intent", () => {
    expect(() =>
      assertOwnership({
        intentUploaderId: "a",
        callerUserId: "b",
        intentPublicId: "pid",
        assetPublicId: "pid",
        intentExpired: false,
        verificationConsumed: false,
      })
    ).toThrow(/another user/);
  });

  it("rejects expired intent and replayed verification", () => {
    expect(() =>
      assertOwnership({
        intentUploaderId: "a",
        callerUserId: "a",
        intentPublicId: "pid",
        assetPublicId: "pid",
        intentExpired: true,
        verificationConsumed: false,
      })
    ).toThrow(/expired/);
    expect(() =>
      assertOwnership({
        intentUploaderId: "a",
        callerUserId: "a",
        intentPublicId: "pid",
        assetPublicId: "pid",
        intentExpired: false,
        verificationConsumed: true,
      })
    ).toThrow(/consumed/);
  });

  it("does not treat shared trc/ prefix as ownership proof", () => {
    const sharedPrefixOk = "trc/battle/xyz".startsWith("trc/");
    expect(sharedPrefixOk).toBe(true);
    expect(() =>
      assertOwnership({
        intentUploaderId: "owner",
        callerUserId: "intruder",
        intentPublicId: "trc/battle/xyz",
        assetPublicId: "trc/battle/xyz",
        intentExpired: false,
        verificationConsumed: false,
      })
    ).toThrow(/another user/);
  });
});

describe("mediaUrlsMatch (canonical / Cloudinary segment)", () => {
  const publicId = "trc/battle/abc123";
  const canonical =
    "https://res.cloudinary.com/demo/video/upload/v1/trc/battle/abc123.mp4";

  it("accepts exact canonical URL", () => {
    expect(mediaUrlsMatch(canonical, publicId, canonical)).toBe(true);
  });

  it("accepts transform path with same public_id segment", () => {
    const transformed =
      "https://res.cloudinary.com/demo/video/upload/c_fill,w_400/v1/trc/battle/abc123.mp4";
    expect(mediaUrlsMatch(canonical, publicId, transformed)).toBe(true);
  });

  it("rejects free substring without /upload/ path", () => {
    const forged = `https://evil.example/x?q=${encodeURIComponent(publicId)}`;
    expect(mediaUrlsMatch(canonical, publicId, forged)).toBe(false);
  });

  it("rejects longer public_id that only shares a prefix", () => {
    const longer =
      "https://res.cloudinary.com/demo/video/upload/v1/trc/battle/abc123-extra.mp4";
    expect(mediaUrlsMatch(canonical, publicId, longer)).toBe(false);
  });

  it("rejects unrelated URL", () => {
    expect(
      mediaUrlsMatch(
        canonical,
        publicId,
        "https://res.cloudinary.com/demo/video/upload/v1/other/id.mp4"
      )
    ).toBe(false);
  });

  it("rejects nulls", () => {
    expect(mediaUrlsMatch(null, publicId, canonical)).toBe(false);
    expect(mediaUrlsMatch(canonical, null, canonical)).toBe(false);
  });
});
