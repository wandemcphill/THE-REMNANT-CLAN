import { describe, expect, it } from "vitest";
import { formatRegisteredCount } from "./registered-count";

describe("formatRegisteredCount", () => {
  it("formats a whole count with thousands separators", () => {
    expect(formatRegisteredCount(20)).toBe("20 registered");
    expect(formatRegisteredCount(64200)).toBe("64,200 registered");
  });

  it("hides the badge when the count is unknown", () => {
    expect(formatRegisteredCount(null)).toBeNull();
    expect(formatRegisteredCount(undefined)).toBeNull();
    expect(formatRegisteredCount(Number.NaN)).toBeNull();
  });

  it("never shows a negative count", () => {
    expect(formatRegisteredCount(-1)).toBeNull();
  });

  it("truncates fractional counts instead of showing decimals", () => {
    expect(formatRegisteredCount(12.9)).toBe("12 registered");
  });
});
