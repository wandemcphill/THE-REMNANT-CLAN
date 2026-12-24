import { describe, expect, it } from "vitest";
import {
  EXPLORE_MORE_GROUPS,
  PRIMARY_SHELL_NAV,
  isPrimaryShellNavActive,
} from "@/lib/layout/primary-navigation";

describe("primary TRC navigation", () => {
  it("exposes six predictable starting destinations", () => {
    expect(PRIMARY_SHELL_NAV.map((item) => item.label)).toEqual([
      "Home",
      "Play",
      "LIVE",
      "Connections",
      "Community",
      "Wallet",
    ]);
  });

  it("maps deep routes to the right primary destination without false positives", () => {
    expect(isPrimaryShellNavActive("/", "home")).toBe(true);
    expect(isPrimaryShellNavActive("/community", "home")).toBe(false);
    expect(isPrimaryShellNavActive("/games/whot-arena", "play")).toBe(true);
    expect(isPrimaryShellNavActive("/arena/drop-zone", "play")).toBe(true);
    expect(isPrimaryShellNavActive("/live/stage", "live")).toBe(true);
    expect(isPrimaryShellNavActive("/battles/contestant/one", "live")).toBe(true);
    expect(isPrimaryShellNavActive("/connections/love", "connections")).toBe(true);
    expect(isPrimaryShellNavActive("/connections/love", "community")).toBe(false);
    expect(isPrimaryShellNavActive("/directory", "community")).toBe(true);
    expect(isPrimaryShellNavActive("/marketplace/buy", "wallet")).toBe(true);
    expect(isPrimaryShellNavActive("/ajo/room/one", "wallet")).toBe(true);
    expect(isPrimaryShellNavActive("/walletish", "wallet")).toBe(false);
    expect(isPrimaryShellNavActive("/live-nowhere", "live")).toBe(false);
  });

  it("groups secondary features into a small number of discoverable categories", () => {
    expect(EXPLORE_MORE_GROUPS.map((group) => group.title)).toEqual([
      "Rewards & prizes",
      "Wallet & savings",
      "Creator & business",
      "Shop & gifts",
      "Community & account",
    ]);
    const exploreLinks: Array<{ href: string; label: string }> = [];
    for (const group of EXPLORE_MORE_GROUPS) {
      for (const link of group.links) {
        exploreLinks.push({ href: link.href, label: link.label });
      }
    }

    expect(exploreLinks.some((link) => link.href === "/connections")).toBe(true);
    expect(exploreLinks.some((link) => link.href === "/raffle")).toBe(true);
    expect(exploreLinks.some((link) => link.href === "/sponsors")).toBe(false);
  });
});
