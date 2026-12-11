import { describe, expect, it } from "vitest";
import {
  canApproveUsernameReset,
  canAssignClanRoles,
  CHIEF_MODERATOR_PROFILE_BADGE_FIELDS,
} from "@/lib/auth/profile-privilege";
import type { ClanRole } from "@/types/database";

const ALL_ROLES: ClanRole[] = [
  "mumcy_imisi",
  "chief_moderator",
  "moderator",
  "gifter",
  "partner",
  "affiliate",
  "member",
];

describe("canAssignClanRoles", () => {
  it("allows only the platform owner", () => {
    expect(canAssignClanRoles("mumcy_imisi")).toBe(true);
    expect(canAssignClanRoles("chief_moderator")).toBe(false);
    expect(canAssignClanRoles("moderator")).toBe(false);
    expect(canAssignClanRoles("member")).toBe(false);
    expect(canAssignClanRoles(null)).toBe(false);
  });
});

describe("canApproveUsernameReset", () => {
  it("blocks non-staff entirely", () => {
    for (const target of ALL_ROLES) {
      expect(
        canApproveUsernameReset({ actorRole: "member", targetRole: target })
      ).toBe(false);
      expect(
        canApproveUsernameReset({ actorRole: "gifter", targetRole: target })
      ).toBe(false);
    }
  });

  it("restricts owner-account resets to Mumcy Imisi", () => {
    expect(
      canApproveUsernameReset({
        actorRole: "mumcy_imisi",
        targetRole: "mumcy_imisi",
      })
    ).toBe(true);
    expect(
      canApproveUsernameReset({
        actorRole: "chief_moderator",
        targetRole: "mumcy_imisi",
      })
    ).toBe(false);
    expect(
      canApproveUsernameReset({
        actorRole: "moderator",
        targetRole: "mumcy_imisi",
      })
    ).toBe(false);
  });

  it("restricts staff-account resets to clan admins", () => {
    expect(
      canApproveUsernameReset({
        actorRole: "moderator",
        targetRole: "chief_moderator",
      })
    ).toBe(false);
    expect(
      canApproveUsernameReset({
        actorRole: "moderator",
        targetRole: "moderator",
      })
    ).toBe(false);
    expect(
      canApproveUsernameReset({
        actorRole: "chief_moderator",
        targetRole: "moderator",
      })
    ).toBe(true);
    expect(
      canApproveUsernameReset({
        actorRole: "mumcy_imisi",
        targetRole: "chief_moderator",
      })
    ).toBe(true);
  });

  it("lets ordinary moderators help member and trader resets", () => {
    for (const target of ["member", "gifter", "partner", "affiliate"] as ClanRole[]) {
      expect(
        canApproveUsernameReset({ actorRole: "moderator", targetRole: target })
      ).toBe(true);
    }
  });

  it("requires a target role", () => {
    expect(
      canApproveUsernameReset({ actorRole: "mumcy_imisi", targetRole: null })
    ).toBe(false);
  });
});

describe("chief moderator badge allow-list", () => {
  it("does not include role or username", () => {
    expect(CHIEF_MODERATOR_PROFILE_BADGE_FIELDS).not.toContain("role");
    expect(CHIEF_MODERATOR_PROFILE_BADGE_FIELDS).not.toContain("username");
  });
});
