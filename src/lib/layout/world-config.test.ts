import { describe, expect, it } from "vitest";
import {
  PREHYDRATION_WORLD_SCRIPT,
  PRIMARY_PRODUCT_NAV,
  STAGE_RAIL_LINKS,
  VAULT_RAIL_LINKS,
  isNavLinkActive,
  isProductDestinationActive,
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
      "/games/trc-quiz-arena",
      "/games/trc-quiz-arena/tournaments",
      "/games/trc-quiz-arena/tournaments/sample-cup",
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

  it("keeps the compact Stage rail focused on feature hubs", () => {
    expect(STAGE_RAIL_LINKS.length).toBeLessThanOrEqual(7);
    expect(STAGE_RAIL_LINKS.map((item) => item.label)).toEqual([
      "Games Hub",
      "Quiz & Trivia",
      "LIVE Companion",
      "TV Stage",
      "Box Games",
      "Rewards & Tasks",
      "Rankings",
    ]);
    const quizzes = STAGE_RAIL_LINKS.find((item) => item.href === "/quizzes")!;
    const gamesHub = STAGE_RAIL_LINKS.find((item) => item.href === "/games")!;
    expect(isNavLinkActive("/chase", quizzes)).toBe(true);
    expect(isNavLinkActive("/arena", quizzes)).toBe(true);
    expect(isNavLinkActive("/arena/drop-zone", quizzes)).toBe(false);
    expect(isNavLinkActive("/arena/drop-zone", gamesHub)).toBe(true);
  });

  it("keeps both specialist sidebars focused on a small set of feature groups", () => {
    expect(STAGE_RAIL_LINKS).toHaveLength(7);
    expect(VAULT_RAIL_LINKS).toHaveLength(4);

    const liveOverview = STAGE_RAIL_LINKS.find((item) => item.href === "/live")!;
    const liveStage = STAGE_RAIL_LINKS.find((item) => item.href === "/live/stage")!;
    expect(isNavLinkActive("/live", liveOverview)).toBe(true);
    expect(isNavLinkActive("/live/stage", liveOverview)).toBe(false);
    expect(isNavLinkActive("/live/stage", liveStage)).toBe(true);

    const wallet = VAULT_RAIL_LINKS.find((item) => item.href === "/wallet")!;
    const marketplace = VAULT_RAIL_LINKS.find((item) => item.href === "/marketplace/buy")!;
    const rewards = VAULT_RAIL_LINKS.find((item) => item.href === "/raffle")!;
    const ajo = VAULT_RAIL_LINKS.find((item) => item.href === "/ajo")!;
    expect(isNavLinkActive("/wallet/claim", wallet)).toBe(true);
    expect(isNavLinkActive("/wallet/campaigns", wallet)).toBe(true);
    expect(isNavLinkActive("/referrals", wallet)).toBe(true);
    expect(isNavLinkActive("/marketplace/sell", marketplace)).toBe(true);
    expect(isNavLinkActive("/trader/orders", marketplace)).toBe(false);
    expect(isNavLinkActive("/raffle", rewards)).toBe(true);
    expect(isNavLinkActive("/active-giveaways", rewards)).toBe(true);
    expect(isNavLinkActive("/ajo/room/one", ajo)).toBe(true);
  });

  it("keeps the legacy product catalogue matcher working for all 10 TRC products", () => {
    const byId = (id: string) =>
      PRIMARY_PRODUCT_NAV.find((dest) => dest.id === id)!;

    expect(PRIMARY_PRODUCT_NAV).toHaveLength(10);
    expect(
      PRIMARY_PRODUCT_NAV.some((d) => isProductDestinationActive("/", d))
    ).toBe(false);
    expect(isProductDestinationActive("/games", byId("games"))).toBe(true);
    expect(isProductDestinationActive("/games/trc-quiz-arena", byId("games"))).toBe(true);
    expect(isProductDestinationActive("/danfo", byId("games"))).toBe(true);
    expect(isProductDestinationActive("/japa", byId("games"))).toBe(true);
    expect(isProductDestinationActive("/arena/drop-zone", byId("games"))).toBe(true);
    expect(isProductDestinationActive("/arena/drop-zone", byId("quiz"))).toBe(false);
    expect(isProductDestinationActive("/quizzes", byId("quiz"))).toBe(true);
    expect(isProductDestinationActive("/chase", byId("quiz"))).toBe(true);
    expect(isProductDestinationActive("/arena", byId("quiz"))).toBe(true);
    expect(isProductDestinationActive("/connections/love", byId("connections"))).toBe(true);
    expect(isProductDestinationActive("/host", byId("host"))).toBe(true);
    expect(isProductDestinationActive("/clinic", byId("host"))).toBe(true);
    expect(isProductDestinationActive("/marketplace/buy", byId("coin-market"))).toBe(true);
    expect(isProductDestinationActive("/raffle", byId("raffle"))).toBe(true);
    expect(isProductDestinationActive("/ajo", byId("ajo"))).toBe(true);
    expect(isProductDestinationActive("/stickers", byId("shop"))).toBe(true);
    expect(isProductDestinationActive("/advertise", byId("advertise"))).toBe(true);
    expect(isProductDestinationActive("/community", byId("community"))).toBe(true);
  });
});
