import { describe, expect, it } from "vitest";
import { CASHOUT_PROOF_PURPOSE } from "@/lib/cashout/proof";
import { validateUploadPolicy } from "@/lib/upload-policy";

describe("cash-out proof uploads", () => {
  it("uses the receipt purpose and accepts only images", () => {
    expect(CASHOUT_PROOF_PURPOSE).toBe("receipt");
    expect(
      validateUploadPolicy({
        purpose: CASHOUT_PROOF_PURPOSE,
        contentType: "image/jpeg",
      }).ok
    ).toBe(true);
    const video = validateUploadPolicy({
      purpose: CASHOUT_PROOF_PURPOSE,
      contentType: "video/mp4",
    });
    expect(video.ok).toBe(false);
  });
});
