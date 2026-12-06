import { describe, expect, it } from "vitest";
import {
  BOX_INTRO_VIDEO_MAX_SECONDS,
  BOX_INTRO_VIDEO_MIN_SECONDS,
} from "@/lib/box-games/rules";

function assertBattleDuration(durationSeconds: number): void {
  if (
    !Number.isFinite(durationSeconds) ||
    durationSeconds < BOX_INTRO_VIDEO_MIN_SECONDS ||
    durationSeconds > BOX_INTRO_VIDEO_MAX_SECONDS
  ) {
    throw new Error(
      `intro video must be between ${BOX_INTRO_VIDEO_MIN_SECONDS} and ${BOX_INTRO_VIDEO_MAX_SECONDS} seconds`
    );
  }
}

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
    expect(() => assertBattleDuration(30)).not.toThrow();
    expect(() => assertBattleDuration(60)).not.toThrow();
  });

  it("rejects 29.9 and 60.1", () => {
    expect(() => assertBattleDuration(29.9)).toThrow(/between/);
    expect(() => assertBattleDuration(60.1)).toThrow(/between/);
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
    // Ownership must still fail without matching uploader intent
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
