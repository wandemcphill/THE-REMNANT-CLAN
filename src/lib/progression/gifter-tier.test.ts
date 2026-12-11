import { describe, expect, it } from "vitest";
import { isEligibleGifterSpend, resolveGifterTier } from "@/lib/progression/gifter-tier";

describe("Gifter Tier progression & eligible spend boundaries", () => {
  it("resolves Tiers 0 through 6 cleanly from cumulative eligible gift spend", () => {
    expect(resolveGifterTier(0).tier).toBe(0);
    expect(resolveGifterTier(249).tier).toBe(0);
    expect(resolveGifterTier(250).tier).toBe(1);
    expect(resolveGifterTier(250).badgeName).toBe("Supporter");
    expect(resolveGifterTier(1000).tier).toBe(2);
    expect(resolveGifterTier(3000).tier).toBe(3);
    expect(resolveGifterTier(10000).tier).toBe(4);
    expect(resolveGifterTier(30000).tier).toBe(5);
    expect(resolveGifterTier(100000).tier).toBe(6);
    expect(resolveGifterTier(100000).badgeName).toBe("Legend Gifter");
  });

  it("excludes personal stickers, DM unlocks, P2P transfers, self-gifts, and refunded gifts", () => {
    expect(
      isEligibleGifterSpend({
        kind: "personal_sticker_purchase",
        senderUserId: "u1",
        recipientUserId: "u1",
        status: "completed",
      }),
    ).toBe(false);
    expect(
      isEligibleGifterSpend({
        kind: "dm_unlock",
        senderUserId: "u1",
        recipientUserId: "u2",
        status: "completed",
      }),
    ).toBe(false);
    expect(
      isEligibleGifterSpend({
        kind: "p2p_transfer",
        senderUserId: "u1",
        recipientUserId: "u2",
        status: "completed",
      }),
    ).toBe(false);
    expect(
      isEligibleGifterSpend({
        kind: "appreciation_item",
        senderUserId: "u1",
        recipientUserId: "u1",
        status: "completed",
      }),
    ).toBe(false);
    expect(
      isEligibleGifterSpend({
        kind: "sticker_pack_gift",
        senderUserId: "u1",
        recipientUserId: "u2",
        status: "refunded",
      }),
    ).toBe(false);
    expect(
      isEligibleGifterSpend({
        kind: "sticker_pack_gift",
        senderUserId: "u1",
        recipientUserId: "u2",
        status: "completed",
      }),
    ).toBe(true);
  });
});
