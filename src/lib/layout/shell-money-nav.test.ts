import { describe, expect, it } from "vitest";
import { shellMoneyNavItem } from "@/lib/layout/shell-money-nav";

describe("shellMoneyNavItem", () => {
  it("sends guests to the marketplace buy book", () => {
    expect(shellMoneyNavItem(null)).toEqual({
      href: "/marketplace/buy",
      label: "Coins",
    });
    expect(shellMoneyNavItem(undefined)).toEqual({
      href: "/marketplace/buy",
      label: "Coins",
    });
  });

  it("sends signed-in members to the TRC wallet hub", () => {
    expect(shellMoneyNavItem({ id: "member-1" })).toEqual({
      href: "/wallet",
      label: "Wallet",
    });
  });
});
