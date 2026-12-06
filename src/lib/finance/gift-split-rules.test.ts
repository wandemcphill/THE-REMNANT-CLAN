import { describe, expect, it } from "vitest";

/** Mirrors DB rule: host share only when affiliate + programme.host_share_authorised */
function resolveGiftSplit(input: {
  hostPageType: "main" | "affiliate" | "gifter" | "sponsor";
  hostShareAuthorised: boolean;
  platformBps: number;
  hostBps: number;
  amount: number;
}) {
  const hostShareOk =
    input.hostShareAuthorised && input.hostPageType === "affiliate";
  const platform = Math.round((input.amount * input.platformBps) / 10000 * 10000) / 10000;
  const host = hostShareOk
    ? Math.round((input.amount * input.hostBps) / 10000 * 10000) / 10000
    : 0;
  const beneficiary = Number((input.amount - platform - host).toFixed(4));
  return { platform, host, beneficiary, hostShareOk };
}

describe("gift split host rules", () => {
  it("applies 30/30/40 only for affiliate hosted authorised programmes", () => {
    const r = resolveGiftSplit({
      hostPageType: "affiliate",
      hostShareAuthorised: true,
      platformBps: 3000,
      hostBps: 3000,
      amount: 100,
    });
    expect(r.hostShareOk).toBe(true);
    expect(r.platform).toBe(30);
    expect(r.host).toBe(30);
    expect(r.beneficiary).toBe(40);
  });

  it("forces 30/70 for gifter/sponsor/main even if programme authorises host share", () => {
    for (const hostPageType of ["gifter", "sponsor", "main"] as const) {
      const r = resolveGiftSplit({
        hostPageType,
        hostShareAuthorised: true,
        platformBps: 3000,
        hostBps: 3000,
        amount: 100,
      });
      expect(r.hostShareOk).toBe(false);
      expect(r.host).toBe(0);
      expect(r.platform).toBe(30);
      expect(r.beneficiary).toBe(70);
    }
  });
});
