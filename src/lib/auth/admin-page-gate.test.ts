import { describe, expect, it } from "vitest";
import {
  adminPrivilegeLabel,
  adminSignInHref,
  resolveAdminPageGate,
} from "@/lib/auth/admin-page-gate";

describe("admin page gate", () => {
  it("sends guests to sign-in with the next path preserved", () => {
    const gate = resolveAdminPageGate({
      userId: null,
      role: null,
      required: "clan_admin",
      nextPath: "/admin",
    });
    expect(gate).toEqual({
      status: "unauthenticated",
      signInHref: adminSignInHref("/admin"),
    });
    expect(gate.status === "unauthenticated" && gate.signInHref).toContain(
      encodeURIComponent("/admin")
    );
  });

  it("forbids members from the command center", () => {
    expect(
      resolveAdminPageGate({
        userId: "u-member",
        role: "member",
        required: "clan_admin",
        nextPath: "/admin",
      })
    ).toEqual({ status: "forbidden", required: "clan_admin" });
  });

  it("allows chief moderators on clan_admin desks and not platform_owner desks", () => {
    expect(
      resolveAdminPageGate({
        userId: "u-chief",
        role: "chief_moderator",
        required: "clan_admin",
        nextPath: "/admin",
      }).status
    ).toBe("allowed");
    expect(
      resolveAdminPageGate({
        userId: "u-chief",
        role: "chief_moderator",
        required: "platform_owner",
        nextPath: "/admin/finance",
      })
    ).toEqual({ status: "forbidden", required: "platform_owner" });
  });

  it("allows staff on clan_staff desks and owner on treasury without a grant", () => {
    expect(
      resolveAdminPageGate({
        userId: "u-mod",
        role: "moderator",
        required: "clan_staff",
        nextPath: "/admin/traders",
      }).status
    ).toBe("allowed");
    expect(
      resolveAdminPageGate({
        userId: "u-owner",
        role: "mumcy_imisi",
        required: "treasury",
        nextPath: "/admin/treasury",
      }).status
    ).toBe("allowed");
    expect(
      resolveAdminPageGate({
        userId: "u-chief",
        role: "chief_moderator",
        required: "treasury",
        nextPath: "/admin/treasury",
        treasuryPermission: null,
      }).status
    ).toBe("forbidden");
  });

  it("labels privileges for AccessDenied copy", () => {
    expect(adminPrivilegeLabel("clan_admin")).toBe("clan admin");
    expect(adminPrivilegeLabel("platform_owner")).toBe("platform owner");
  });
});
