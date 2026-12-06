import { describe, expect, it } from "vitest";
import {
  canUnfollowTarget,
  followTargetForProfileRole,
  isOfficialPlatformDisplayName,
  assertFollowTargetType,
} from "@/lib/follows/rules";
import {
  OFFICIAL_PLATFORM_DISPLAY_NAME,
  followActionLabel,
  unfollowActionLabel,
} from "@/lib/follows/types";

describe("Phase 1 follow identity rules", () => {
  it("requires exact official display name MUMCY IMISI", () => {
    expect(isOfficialPlatformDisplayName("MUMCY IMISI")).toBe(true);
    expect(isOfficialPlatformDisplayName("Mumcy Imisi")).toBe(false);
    expect(isOfficialPlatformDisplayName("mumcy imisi")).toBe(false);
    expect(OFFICIAL_PLATFORM_DISPLAY_NAME).toBe("MUMCY IMISI");
  });

  it("blocks unfollow of platform / mandatory follows", () => {
    expect(canUnfollowTarget("platform", true)).toBe(false);
    expect(canUnfollowTarget("platform", false)).toBe(false);
    expect(canUnfollowTarget("affiliate", false)).toBe(true);
    expect(canUnfollowTarget("sponsor", false)).toBe(true);
    expect(canUnfollowTarget("gifter", true)).toBe(false);
  });

  it("maps roles to follow targets without Athlete", () => {
    expect(followTargetForProfileRole("mumcy_imisi", "p1")).toEqual({
      targetType: "platform",
      targetId: "p1",
    });
    expect(followTargetForProfileRole("gifter", "g1")).toEqual({
      targetType: "gifter",
      targetId: "g1",
    });
    expect(followTargetForProfileRole("partner", "s1")).toEqual({
      targetType: "sponsor",
      targetId: "s1",
    });
    expect(followTargetForProfileRole("athlete" as never, "a1")).toBeNull();
  });

  it("uses Subscribe copy for sponsors and Follow elsewhere", () => {
    expect(followActionLabel("sponsor")).toBe("Subscribe");
    expect(unfollowActionLabel("sponsor")).toBe("Unsubscribe");
    expect(followActionLabel("affiliate")).toBe("Follow");
    expect(followActionLabel("gifter")).toBe("Follow");
  });

  it("rejects unknown target types", () => {
    expect(() => assertFollowTargetType("athlete")).toThrow();
    expect(assertFollowTargetType("affiliate")).toBe("affiliate");
  });
});
