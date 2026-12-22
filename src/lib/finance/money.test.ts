import { describe, expect, it } from "vitest";
import {
  compareAmount,
  isKorapayCompatibleQty,
  korapayWholeNairaQty,
  koboToNgn,
  multiplyRate,
  ngnToKobo,
  ngnToKorapayMajorUnits,
  normalizeCoinAmount,
  normalizeNgnAmount,
} from "@/lib/finance/money";

describe("TRC Coin money helpers", () => {
  it("normalizes coin amounts without float drift", () => {
    expect(normalizeCoinAmount("100.5")).toBe("100.5");
    expect(normalizeCoinAmount("0.8000")).toBe("0.8");
  });

  it("computes wholesale fiat at 0.80 exactly", () => {
    expect(multiplyRate(5, "0.80")).toBe("4");
    expect(multiplyRate(100, "0.80")).toBe("80");
    expect(multiplyRate(1, "0.80")).toBe("0.8");
  });

  it("converts Paystack kobo separately from Korapay majors", () => {
    expect(ngnToKobo("80")).toBe(8000);
    expect(koboToNgn(8000)).toBe("80");
    expect(ngnToKorapayMajorUnits("80")).toBe(80);
    expect(() => ngnToKorapayMajorUnits("0.8")).toThrow(/whole number/i);
  });

  it("requires Korapay-compatible quantities at 0.80", () => {
    expect(korapayWholeNairaQty(5, "0.80")).toBe(true);
    expect(korapayWholeNairaQty(1, "0.80")).toBe(false);
    expect(isKorapayCompatibleQty(5, "0.80")).toBe(true);
    expect(isKorapayCompatibleQty(1, "0.80")).toBe(false);
    expect(isKorapayCompatibleQty(10, "0.80")).toBe(true);
    // Matches PostgreSQL round(qty * rate, 2): 45.4545 × 1.10 = ₦50.00.
    expect(isKorapayCompatibleQty("45.4545", "1.10")).toBe(true);
    // 45.4540 × 1.10 = ₦49.9994, which PostgreSQL rounds to ₦50.00.
    expect(isKorapayCompatibleQty("45.4540", "1.10")).toBe(true);
  });

  it("supports the separate ₦1.10 direct purchase rate for both providers", () => {
    expect(multiplyRate(100, "1.10")).toBe("110");
    expect(isKorapayCompatibleQty(100, "1.10")).toBe(true);
    expect(isKorapayCompatibleQty(101, "1.10")).toBe(false);
    expect(isKorapayCompatibleQty("45.4545", "1.10")).toBe(true);
  });

  it("compares amounts in fixed point", () => {
    expect(compareAmount("1.0000", "1")).toBe(0);
    expect(compareAmount("2", "1.5")).toBe(1);
  });

  it("keeps NGN to two decimals", () => {
    expect(normalizeNgnAmount("80.1")).toBe("80.1");
  });
});
