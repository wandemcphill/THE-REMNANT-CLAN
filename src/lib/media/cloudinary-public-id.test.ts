import { describe, expect, it } from "vitest";
import { cloudinaryExpectedPublicId } from "@/lib/media/cloudinary-public-id";

describe("cloudinaryExpectedPublicId", () => {
  it("prefixes folder for ordinary image uploads", () => {
    expect(
      cloudinaryExpectedPublicId("trc/feed", "user-feed-1", "user-feed-1")
    ).toBe("trc/feed/user-feed-1");
  });

  it("keeps explicit public_id when folder is empty (battle path)", () => {
    expect(
      cloudinaryExpectedPublicId("", "clip-1", "trc/battle/clip-1")
    ).toBe("trc/battle/clip-1");
  });
});
