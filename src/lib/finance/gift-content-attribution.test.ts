import { describe, expect, it } from "vitest";

/**
 * Mirrors private.trc_gift_assert_content_attribution rules for unit coverage.
 * Database RPC remains authoritative; these helpers catch client/API regressions.
 */
export function assertGiftContentAttribution(input: {
  contentType: string | null;
  contentId: string | null;
  beneficiaryId: string;
  resolveOwner: (contentType: string, contentId: string) => string | null;
}): void {
  const { contentType, contentId, beneficiaryId, resolveOwner } = input;
  if (contentType == null && contentId == null) return;
  if (contentType == null || contentId == null) {
    throw new Error("content_type and content_id must both be provided");
  }
  if (contentType === "profile" || contentType === "gifter") {
    if (contentId !== beneficiaryId) {
      throw new Error(`${contentType} content_id must equal beneficiary`);
    }
    const owner = resolveOwner(contentType, contentId);
    if (!owner) throw new Error(`${contentType} content not found`);
    return;
  }
  if (contentType === "post" || contentType === "box_application" || contentType === "boxer") {
    const owner = resolveOwner(contentType, contentId);
    if (!owner) throw new Error(`${contentType} content not found`);
    if (owner !== beneficiaryId) {
      throw new Error(`${contentType} does not belong to beneficiary`);
    }
    return;
  }
  if (contentType === "sponsor") {
    const owner = resolveOwner(contentType, contentId);
    if (!owner) throw new Error("sponsor content not found");
    if (owner !== beneficiaryId) {
      throw new Error("beneficiary is not an authorised operator of sponsor content");
    }
    return;
  }
  throw new Error("unsupported gift content_type");
}

describe("gift content attribution", () => {
  const beneficiary = "ben-1";
  const other = "other-1";

  it("allows direct profile gift with no content refs", () => {
    expect(() =>
      assertGiftContentAttribution({
        contentType: null,
        contentId: null,
        beneficiaryId: beneficiary,
        resolveOwner: () => null,
      })
    ).not.toThrow();
  });

  it("rejects mismatched post ownership", () => {
    expect(() =>
      assertGiftContentAttribution({
        contentType: "post",
        contentId: "post-1",
        beneficiaryId: beneficiary,
        resolveOwner: () => other,
      })
    ).toThrow(/does not belong/);
  });

  it("accepts post owned by beneficiary", () => {
    expect(() =>
      assertGiftContentAttribution({
        contentType: "post",
        contentId: "post-1",
        beneficiaryId: beneficiary,
        resolveOwner: () => beneficiary,
      })
    ).not.toThrow();
  });

  it("rejects unsupported content type", () => {
    expect(() =>
      assertGiftContentAttribution({
        contentType: "unknown",
        contentId: "x",
        beneficiaryId: beneficiary,
        resolveOwner: () => beneficiary,
      })
    ).toThrow(/unsupported/);
  });

  it("requires both content fields together", () => {
    expect(() =>
      assertGiftContentAttribution({
        contentType: "post",
        contentId: null,
        beneficiaryId: beneficiary,
        resolveOwner: () => null,
      })
    ).toThrow(/both/);
  });

  it("enforces owner beneficiary attribution on boxer gifts", () => {
    expect(() =>
      assertGiftContentAttribution({
        contentType: "boxer",
        contentId: "boxer-uuid-1",
        beneficiaryId: beneficiary,
        resolveOwner: (contentType, contentId) =>
          contentType === "boxer" && contentId === "boxer-uuid-1" ? beneficiary : null,
      })
    ).not.toThrow();

    expect(() =>
      assertGiftContentAttribution({
        contentType: "boxer",
        contentId: "boxer-uuid-1",
        beneficiaryId: other,
        resolveOwner: () => beneficiary,
      })
    ).toThrow(/does not belong/);
  });
});
