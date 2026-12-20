import { describe, expect, it } from "vitest";
import {
  ALL_CLAN_ROLES,
  denyUnlessPrivilege,
  forbiddenStatusForApi,
  roleMeetsPrivilege,
  SENSITIVE_API_ROLE_MATRIX,
  type ApiPrivilege,
} from "@/lib/auth/api-role-gates";
import { canApproveUsernameReset } from "@/lib/auth/profile-privilege";
import { isClanAdmin } from "@/lib/clan-config";
import type { ClanRole } from "@/types/database";

const ALLOWED_BY_PRIVILEGE: Record<ApiPrivilege, readonly ClanRole[]> = {
  platform_owner: ["mumcy_imisi"],
  clan_admin: ["mumcy_imisi", "chief_moderator"],
  clan_staff: ["mumcy_imisi", "chief_moderator", "moderator"],
  finance_reviewer: ["mumcy_imisi", "chief_moderator", "moderator"],
};

describe("forbidden-role API privilege matrix", () => {
  it("documents every sensitive route privilege", () => {
    const ids = SENSITIVE_API_ROLE_MATRIX.map((row) => row.id);
    expect(ids).toEqual([
      "finance.raffle.draw",
      "finance.raffle.cancel",
      "finance.raffle.generate",
      "finance.raffle.process-due",
      "finance.opening-inventory",
      "finance.p2p.expire",
      "finance.arena.prize-payouts.list",
      "finance.arena.prize-payouts.post",
      "finance.arena.prize-reserves.list",
      "finance.arena.prize-reserves.write",
      "finance.wholesale.recover",
      "finance.kyc.document-url",
      "arena.matches.create",
      "arena.matches.start",
      "arena.sweep",
      "communications.worker.status",
      "communications.worker.run",
      "communications.reminders.enqueue",
      "quizzes.create-pack",
      "automation.go-live-blast",
      "ajo.worker.process-due",
      "ajo.ops.read",
      "ajo.ops.intervene",
      "quiz-arena.admin.read",
      "quiz-arena.admin.write",
      "boxing.admin.read",
      "boxing.admin.settings",
      "boxing.admin.catalog",
      "boxing.admin.actions",
      "boxing.championship.admin",
      "admin.asset-health.read",
      "admin.age-attestation.read",
      "admin.age-attestation.resolve",
    ]);
  });

  it.each(SENSITIVE_API_ROLE_MATRIX)(
    "$method $path ($privilege) allows only the expected roles",
    (route) => {
      const allowed = new Set(ALLOWED_BY_PRIVILEGE[route.privilege]);

      expect(forbiddenStatusForApi({ userId: null, role: null }, route.privilege)).toBe(
        401
      );

      for (const role of ALL_CLAN_ROLES) {
        const status = forbiddenStatusForApi({ userId: `user-${role}`, role }, route.privilege);
        if (allowed.has(role)) {
          expect(status, `${route.id} should allow ${role}`).toBeNull();
          expect(roleMeetsPrivilege(role, route.privilege)).toBe(true);
        } else {
          expect(status, `${route.id} must deny ${role}`).toBe(403);
          expect(roleMeetsPrivilege(role, route.privilege)).toBe(false);
        }
      }
    }
  );

  it("denyUnlessPrivilege returns 401/403 Responses without leaking allow-path side effects", async () => {
    const unauth = denyUnlessPrivilege(
      { userId: null, role: "member" },
      "platform_owner",
      { unauth: "Sign in required" }
    );
    expect(unauth?.status).toBe(401);
    expect(await unauth!.json()).toEqual({ error: "Sign in required" });

    const forbid = denyUnlessPrivilege(
      { userId: "u-chief", role: "chief_moderator" },
      "platform_owner",
      { forbid: "Owner only" }
    );
    expect(forbid?.status).toBe(403);
    expect(await forbid!.json()).toEqual({ error: "Owner only" });

    expect(
      denyUnlessPrivilege({ userId: "u-owner", role: "mumcy_imisi" }, "platform_owner")
    ).toBeNull();
  });

  it("Arena staff create privilege matches isClanAdmin (not ordinary moderators)", () => {
    const arena = SENSITIVE_API_ROLE_MATRIX.find((r) => r.id === "arena.matches.create");
    expect(arena?.privilege).toBe("clan_admin");
    for (const role of ALL_CLAN_ROLES) {
      expect(roleMeetsPrivilege(role, "clan_admin")).toBe(isClanAdmin(role));
    }
  });
});

describe("admin username-reset approval matrix (staff desk)", () => {
  const targets: ClanRole[] = [
    "mumcy_imisi",
    "chief_moderator",
    "moderator",
    "gifter",
    "partner",
    "affiliate",
    "member",
  ];

  it("forbids non-staff actors for every target", () => {
    for (const actorRole of ["gifter", "partner", "affiliate", "member"] as ClanRole[]) {
      for (const targetRole of targets) {
        expect(
          canApproveUsernameReset({ actorRole, targetRole }),
          `${actorRole} must not reset ${targetRole}`
        ).toBe(false);
      }
    }
  });

  it("keeps owner/staff reset tiers (not UI-only)", () => {
    expect(
      canApproveUsernameReset({
        actorRole: "moderator",
        targetRole: "mumcy_imisi",
      })
    ).toBe(false);
    expect(
      canApproveUsernameReset({
        actorRole: "chief_moderator",
        targetRole: "mumcy_imisi",
      })
    ).toBe(false);
    expect(
      canApproveUsernameReset({
        actorRole: "moderator",
        targetRole: "chief_moderator",
      })
    ).toBe(false);
    expect(
      canApproveUsernameReset({
        actorRole: "moderator",
        targetRole: "member",
      })
    ).toBe(true);
    expect(
      canApproveUsernameReset({
        actorRole: "mumcy_imisi",
        targetRole: "mumcy_imisi",
      })
    ).toBe(true);
  });
});
