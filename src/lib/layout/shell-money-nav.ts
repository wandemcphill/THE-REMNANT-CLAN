/**
 * Primary-shell money tab: guests browse the P2P book; signed-in members land
 * on the TRC wallet hub (balances, claim, convert, journey CTAs to marketplace).
 */
export type ShellMoneyNavItem = {
  href: "/wallet" | "/marketplace/buy";
  label: "Wallet" | "Coins";
};

export function shellMoneyNavItem(
  currentUser: { id: string } | null | undefined
): ShellMoneyNavItem {
  if (currentUser?.id) {
    return { href: "/wallet", label: "Wallet" };
  }
  return { href: "/marketplace/buy", label: "Coins" };
}
