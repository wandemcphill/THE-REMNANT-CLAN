import { describe, expect, it } from "vitest";
import {
  activeSponsorPermission,
  intermediaryPermissionForChiefMod,
  validateSponsorPermissionGrant,
} from "@/lib/finance/raffle-sponsor-permissions";

describe("raffle sponsor intermediary permissions", () => {
  it("defaults chief moderators to post_for_sponsor", () => {
    expect(intermediaryPermissionForChiefMod()).toBe("post_for_sponsor");
  });

  it("requires actor, valid permission, and matching scope/draw pairing", () => {
    expect(
      validateSponsorPermissionGrant({
        actorUserId: "",
        permission: "post_for_sponsor",
        scope: "global",
      })
    ).toMatchObject({ ok: false });

    expect(
      validateSponsorPermissionGrant({
        actorUserId: "user-1",
        permission: "post_for_sponsor",
        scope: "draw",
        raffleDrawId: null,
      })
    ).toMatchObject({ ok: false });

    expect(
      validateSponsorPermissionGrant({
        actorUserId: "user-1",
        permission: "post_for_sponsor",
        scope: "global",
        raffleDrawId: "draw-1",
      })
    ).toMatchObject({ ok: false });

    expect(
      validateSponsorPermissionGrant({
        actorUserId: "user-1",
        permission: "post_for_sponsor",
        scope: "global",
      })
    ).toEqual({ ok: true });

    expect(
      validateSponsorPermissionGrant({
        actorUserId: "user-1",
        permission: "post_for_sponsor",
        scope: "draw",
        raffleDrawId: "draw-1",
      })
    ).toEqual({ ok: true });
  });

  it("treats revoked_at as inactive", () => {
    expect(activeSponsorPermission({ revoked_at: null })).toBe(true);
    expect(activeSponsorPermission({ revoked_at: "2026-12-11T00:00:00Z" })).toBe(false);
    expect(activeSponsorPermission(null)).toBe(false);
  });
});
