import { describe, expect, it } from "vitest";
import {
  defaultOpsHrefForRole,
  filterOpsItems,
} from "@/components/admin/ops-nav-config";

describe("ops-nav-config role gates", () => {
  it("fails closed when viewerRole is null or non-staff", () => {
    expect(filterOpsItems({ viewerRole: null })).toEqual([]);
    expect(filterOpsItems({ viewerRole: "member" })).toEqual([]);
    expect(filterOpsItems({ viewerRole: "partner" })).toEqual([]);
  });

  it("limits moderators to moderator-accessible desks only", () => {
    const items = filterOpsItems({ viewerRole: "moderator" });
    const hrefs = items.map((i) => i.href);
    expect(hrefs).toContain("/admin/resets");
    expect(hrefs).toContain("/admin/traders");
    expect(hrefs).not.toContain("/admin");
    expect(hrefs).not.toContain("/admin/finance");
    expect(hrefs).not.toContain("/admin/treasury");
    expect(hrefs).not.toContain("/admin/cashouts");
  });

  it("gives chief moderators admin desks without owner-only desks unless treasury delegated", () => {
    const base = filterOpsItems({ viewerRole: "chief_moderator" }).map((i) => i.href);
    expect(base).toContain("/admin");
    expect(base).toContain("/admin/chase");
    expect(base).toContain("/admin/messaging");
    expect(base).not.toContain("/admin/finance");
    expect(base).not.toContain("/admin/treasury");

    const delegated = filterOpsItems({
      viewerRole: "chief_moderator",
      hasTreasuryAccess: true,
    }).map((i) => i.href);
    expect(delegated).toContain("/admin/treasury");
    expect(delegated).not.toContain("/admin/finance");
  });

  it("gives platform owner full ops access including finance and treasury", () => {
    const ownerHrefs = filterOpsItems({ viewerRole: "mumcy_imisi" }).map((i) => i.href);
    expect(ownerHrefs).toContain("/admin");
    expect(ownerHrefs).toContain("/admin/finance");
    expect(ownerHrefs).toContain("/admin/treasury");
    expect(ownerHrefs).toContain("/admin/disputes");
  });

  it("routes moderators to /admin/resets and admins to /admin via defaultOpsHrefForRole", () => {
    expect(defaultOpsHrefForRole("moderator")).toBe("/admin/resets");
    expect(defaultOpsHrefForRole("chief_moderator")).toBe("/admin");
    expect(defaultOpsHrefForRole("mumcy_imisi")).toBe("/admin");
  });
});
