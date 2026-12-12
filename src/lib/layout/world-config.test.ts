import { describe, expect, it } from "vitest";
import {
  PREHYDRATION_WORLD_SCRIPT,
  STAGE_RAIL_LINKS,
  VAULT_RAIL_LINKS,
  isNavLinkActive,
  resolveWorldForPath,
} from "@/lib/layout/world-config";

describe("resolveWorldForPath", () => {
  it("maps every Cultural HQ, Directory, Media, Support, and Identity route to clan", () => {
    const clanPaths = [
      "/",
      "/directory",
      "/feed",
      "/stickers",
      "/results/sample-win",
      "/gifters",
      "/subscribers",
      "/partners",
      "/sponsors/acme",
      "/affiliates",
      "/affiliates/host-one",
      "/birthdays",
      "/albums",
      "/trailers",
      "/clinic",
      "/tutorials",
      "/help",
      "/passport",
      "/verify/TRC-CM-001",
      "/profile/mumcy",
      "/dashboard",
      "/messages",
      "/notifications",
      "/alerts",
      "/advertise",
      "/download",
      "/auth",
    ];
    for (const path of clanPaths) {
      expect(resolveWorldForPath(path), path).toBe("clan");
    }
  });

  it("maps LIVE, TV Stage, Box Games, Arena, Quizzes, Giveaways, Missions, and Recap to stage", () => {
    const stagePaths = [
      "/live",
      "/live/stage",
      "/chase",
      "/arena",
      "/arena/match-123",
      "/leaderboards",
      "/challenge/token123",
      "/battles",
      "/battles/contestant/abc",
      "/quizzes",
      "/giveaways",
      "/missions",
      "/recap",
    ];
    for (const path of stagePaths) {
      expect(resolveWorldForPath(path), path).toBe("stage");
    }
  });

  it("maps Wallet, Marketplace, Raffle, Trader Desk, Referrals, and redirects to vault", () => {
    const vaultPaths = [
      "/wallet",
      "/wallet/claim",
      "/wallet/campaigns",
      "/marketplace/buy",
      "/marketplace/sell",
      "/marketplace/orders",
      "/raffle",
      "/trader",
      "/trader/dashboard",
      "/trader/offers",
      "/trader/orders",
      "/trader/payments",
      "/trader/history",
      "/trader/wholesale",
      "/trader/buyback",
      "/traders/apply",
      "/referrals",
      "/coins",
      "/cashout",
      "/campaigns",
    ];
    for (const path of vaultPaths) {
      expect(resolveWorldForPath(path), path).toBe("vault");
    }
  });

  it("maps all 12 admin routes to ops", () => {
    const adminPaths = [
      "/admin",
      "/admin/arena-preview",
      "/admin/audience",
      "/admin/campaigns",
      "/admin/cashouts",
      "/admin/communications",
      "/admin/disputes",
      "/admin/finance",
      "/admin/resets",
      "/admin/sponsors",
      "/admin/traders",
      "/admin/treasury",
    ];
    for (const path of adminPaths) {
      expect(resolveWorldForPath(path), path).toBe("ops");
    }
  });

  it("strips query params and hashes without misrouting", () => {
    expect(resolveWorldForPath("/admin/finance#raffle-draws")).toBe("ops");
    expect(resolveWorldForPath("/wallet?purchase=abc")).toBe("vault");
    expect(resolveWorldForPath("/live?slot=8pm")).toBe("stage");
    expect(resolveWorldForPath("/?ref=trc")).toBe("clan");
  });

  it("keeps the prehydration script syntactically valid JS", () => {
    expect(() => new Function(PREHYDRATION_WORLD_SCRIPT)).not.toThrow();
  });

  it("enforces exact matching for /live and /wallet so sibling child routes do not double-highlight", () => {
    const liveOverview = STAGE_RAIL_LINKS.find((l) => l.href === "/live")!;
    const liveStage = STAGE_RAIL_LINKS.find((l) => l.href === "/live/stage")!;
    expect(isNavLinkActive("/live", liveOverview)).toBe(true);
    expect(isNavLinkActive("/live/stage", liveOverview)).toBe(false);
    expect(isNavLinkActive("/live/stage", liveStage)).toBe(true);

    const walletOverview = VAULT_RAIL_LINKS.find((l) => l.href === "/wallet")!;
    const dailyClaim = VAULT_RAIL_LINKS.find((l) => l.href === "/wallet/claim")!;
    expect(isNavLinkActive("/wallet", walletOverview)).toBe(true);
    expect(isNavLinkActive("/wallet/claim", walletOverview)).toBe(false);
    expect(isNavLinkActive("/wallet/claim", dailyClaim)).toBe(true);
  });
});
