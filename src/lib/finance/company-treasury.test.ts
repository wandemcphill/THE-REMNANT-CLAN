import { describe, expect, it } from "vitest";

/** Mirrors company treasury account code convention. */
export function companyTreasuryCode(sponsorId: string): string {
  if (!sponsorId) throw new Error("sponsor_id required");
  return `company:${sponsorId}:trc_coin`;
}

describe("company treasury conventions", () => {
  it("builds company account code from sponsor id", () => {
    expect(companyTreasuryCode("abc-123")).toBe("company:abc-123:trc_coin");
  });

  it("never uses personal user wallet codes for company funding", () => {
    const sponsorId = "sponsor-1";
    const company = companyTreasuryCode(sponsorId);
    const personal = `user:operator-9:trc_coin`;
    expect(company).not.toBe(personal);
    expect(company.startsWith("company:")).toBe(true);
  });
});
