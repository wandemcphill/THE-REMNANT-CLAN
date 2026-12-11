import { describe, expect, it } from "vitest";
import { canManageCommunicationsHub } from "@/lib/communications/admin-auth";
import type { ClanRole } from "@/types/database";

const ALL: ClanRole[] = [
  "mumcy_imisi",
  "chief_moderator",
  "moderator",
  "gifter",
  "partner",
  "affiliate",
  "member",
];

describe("canManageCommunicationsHub", () => {
  it("matches isClanAdmin — Mumcy and Chief only", () => {
    expect(canManageCommunicationsHub("mumcy_imisi")).toBe(true);
    expect(canManageCommunicationsHub("chief_moderator")).toBe(true);
  });

  it("denies ordinary moderators and members (UI-hidden must stay server-denied)", () => {
    for (const role of ALL.filter(
      (r) => r !== "mumcy_imisi" && r !== "chief_moderator"
    )) {
      expect(canManageCommunicationsHub(role)).toBe(false);
    }
    expect(canManageCommunicationsHub(null)).toBe(false);
    expect(canManageCommunicationsHub(undefined)).toBe(false);
  });
});
