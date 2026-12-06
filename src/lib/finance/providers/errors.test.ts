import { describe, expect, it } from "vitest";
import { ProviderInitError, isDefinitiveProviderFailure } from "./errors";

describe("ProviderInitError", () => {
  it("marks 4xx-style failures as definitive", () => {
    const err = new ProviderInitError("bad request", { definitive: true, statusCode: 400 });
    expect(isDefinitiveProviderFailure(err)).toBe(true);
  });

  it("marks network/timeout style failures as ambiguous", () => {
    const err = new ProviderInitError("fetch failed", { definitive: false });
    expect(isDefinitiveProviderFailure(err)).toBe(false);
  });

  it("treats plain errors as non-definitive", () => {
    expect(isDefinitiveProviderFailure(new Error("boom"))).toBe(false);
  });
});
