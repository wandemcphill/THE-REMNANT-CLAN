import { describe, expect, it } from "vitest";
import {
  buildChallengeAuthUrl,
  buildChallengeShareUrl,
  CHALLENGE_GAME_CONFIG,
  generateChallengeToken,
} from "@/lib/challenges/challenge-service";
import { safeNextPath } from "@/lib/presentation";

describe("TRC Challenge Link & Deep-Link Auth Return", () => {
  it("generates opaque high-entropy tokens containing zero user IDs or secrets", () => {
    const t1 = generateChallengeToken();
    const t2 = generateChallengeToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(24);
    expect(t1).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("includes Drop Zone 1v1 challenge configuration", () => {
    expect(CHALLENGE_GAME_CONFIG.drop_zone).toEqual({
      label: "Drop Zone",
      modes: [{ id: "drop_zone_1v1", label: "1v1 Shared Coin Pusher", maxPlayers: 2 }],
    });
  });

  it("uses configured canonical domain and preserves exact challenge destination across register/login", () => {
    const token = "abc_123_XYZ_challenge";
    const url = buildChallengeShareUrl(token, "https://theremnantclan.com");
    expect(url).toBe("https://theremnantclan.com/challenge/abc_123_XYZ_challenge");

    const regUrl = buildChallengeAuthUrl(token, "register");
    const loginUrl = buildChallengeAuthUrl(token, "login");
    expect(regUrl).toBe("/auth?mode=register&next=%2Fchallenge%2Fabc_123_XYZ_challenge");
    expect(loginUrl).toBe("/auth?mode=login&next=%2Fchallenge%2Fabc_123_XYZ_challenge");
  });

  it("blocks open-redirect targets via safeNextPath", () => {
    expect(safeNextPath("https://evil.example/phish")).toBeNull();
    expect(safeNextPath("//evil.example")).toBeNull();
    expect(safeNextPath("/challenge/valid_token")).toBe("/challenge/valid_token");
  });
});
