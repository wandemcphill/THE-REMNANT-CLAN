import { describe, expect, it } from "vitest";
import { allowArenaRead } from "@/lib/arena/read-rate-limit";

describe("allowArenaRead", () => {
  it("rejects reads after the window limit", () => {
    const key = `limit-${Date.now()}`;
    for (let i = 0; i < 3; i += 1) {
      expect(allowArenaRead(key, 1_000, 3, 60_000)).toBe(true);
    }
    expect(allowArenaRead(key, 1_000, 3, 60_000)).toBe(false);
    expect(allowArenaRead(key, 61_000, 3, 60_000)).toBe(true);
  });
});
