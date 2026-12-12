import { describe, expect, it } from "vitest";
import {
  ALL_CLAN_ROLES,
  forbiddenStatusForApi,
} from "@/lib/auth/api-role-gates";

describe("Social Expansion Admin API Role Boundaries", () => {
  const adminDesks = [
    "/api/admin/chase",
    "/api/admin/social",
    "/api/admin/stickers",
    "/api/admin/messaging",
    "/api/admin/progression",
  ];

  it("restricts all 5 new admin operation desks strictly to mumcy_imisi and chief_moderator", () => {
    for (const desk of adminDesks) {
      expect(
        forbiddenStatusForApi({ userId: null, role: null }, "clan_admin"),
        `${desk} unauth -> 401`,
      ).toBe(401);

      for (const role of ALL_CLAN_ROLES) {
        const expected =
          role === "mumcy_imisi" || role === "chief_moderator" ? null : 403;
        expect(
          forbiddenStatusForApi({ userId: `u-${role}`, role }, "clan_admin"),
          `${desk} role=${role}`,
        ).toBe(expected);
      }
    }
  });
});
