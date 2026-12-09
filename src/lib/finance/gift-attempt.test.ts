import { describe, expect, it } from "vitest";
import {
  canonicalGiftAmount,
  giftIntentId,
  resolveGiftAttempt,
  type GiftAttemptIntent,
} from "@/lib/finance/gift-attempt";

const base: GiftAttemptIntent = {
  beneficiaryProfileId: "11111111-1111-1111-1111-111111111111",
  amount: "10",
  programmeCode: "standard_member_gift",
  contentType: "profile",
  contentId: "22222222-2222-2222-2222-222222222222",
};

describe("gift attempt idempotency", () => {
  it("reuses one key for the same attempt, including an equivalent amount", () => {
    const first = resolveGiftAttempt(null, base, "rand-1");
    const retry = resolveGiftAttempt(first, { ...base, amount: "10.0000" }, "rand-2");
    expect(retry.idempotencyKey).toBe(first.idempotencyKey);
    expect(retry.idempotencyKey.length).toBeGreaterThanOrEqual(8);
    expect(retry.idempotencyKey).toBe(
      "gift:11111111-1111-1111-1111-111111111111:10:rand-1"
    );
  });

  it("mints a new key after the previous attempt is cleared", () => {
    const first = resolveGiftAttempt(null, base, "rand-1");
    const again = resolveGiftAttempt(null, base, "rand-2");
    expect(again.idempotencyKey).not.toBe(first.idempotencyKey);
  });

  it("treats a changed amount, beneficiary, programme, or content target as a new gift", () => {
    const first = resolveGiftAttempt(null, base, "rand-1");
    const cases: GiftAttemptIntent[] = [
      { ...base, amount: "20" },
      { ...base, beneficiaryProfileId: "33333333-3333-3333-3333-333333333333" },
      { ...base, programmeCode: "other_programme" },
      { ...base, contentId: "44444444-4444-4444-4444-444444444444" },
    ];
    for (const intent of cases) {
      const next = resolveGiftAttempt(first, intent, "rand-next");
      expect(next.idempotencyKey).not.toBe(first.idempotencyKey);
    }
  });

  it("ignores programme once a contestant entry identifies the gift", () => {
    const entry: GiftAttemptIntent = {
      ...base,
      boxApplicationId: "55555555-5555-5555-5555-555555555555",
      programmeCode: "standard_member_gift",
    };
    const first = resolveGiftAttempt(null, entry, "rand-1");
    const retry = resolveGiftAttempt(
      first,
      { ...entry, programmeCode: "other_programme" },
      "rand-2"
    );
    expect(retry.idempotencyKey).toBe(first.idempotencyKey);
    expect(giftIntentId(entry)).toBe(
      giftIntentId({ ...entry, programmeCode: "hosted_programme" })
    );
  });

  it("rejects an empty, zero, or non-numeric amount before a key is minted", () => {
    expect(canonicalGiftAmount("0")).toBeNull();
    expect(canonicalGiftAmount("-5")).toBeNull();
    expect(canonicalGiftAmount("abc")).toBeNull();
    expect(giftIntentId({ ...base, amount: "0" })).toBeNull();
    expect(() => resolveGiftAttempt(null, { ...base, amount: "0" }, "rand-1")).toThrow(
      /valid TRC amount/
    );
  });
});
