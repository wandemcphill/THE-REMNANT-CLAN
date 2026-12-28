"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Gamepad2, Radio, Wallet, HeartHandshake, PiggyBank, Ticket } from "lucide-react";
import { shellMoneyNavItem } from "@/lib/layout/shell-money-nav";
import { formatTrcCoin } from "@/lib/finance/money";
import {
  isPrimaryShellNavActive,
  type PrimaryShellNavId,
} from "@/lib/layout/primary-navigation";
import type { ShellProfile } from "@/types/shell-profile";

/**
 * Seven first-class destinations: Home, Play, LIVE, Connections, Ajo, Raffle and Wallet.
 * Account actions remain in the always-visible profile control in the header.
 */
function formatCompactWalletBalance(value: number): string {
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value) < 1000) return formatTrcCoin(value);
  return new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function MobilePillDock({
  currentUser,
  isLiveNow,
  walletTotal = null,
}: {
  currentUser: ShellProfile;
  isLiveNow: boolean;
  walletTotal?: number | null;
}) {
  const pathname = usePathname() || "/";
  const moneyHref = shellMoneyNavItem(currentUser).href;
  const slots: ReadonlyArray<{
    id: PrimaryShellNavId;
    href: string;
    label: string;
    icon: typeof Home;
    center?: boolean;
  }> = [
    { id: "home", href: "/", label: "Home", icon: Home },
    { id: "play", href: "/games", label: "Play", icon: Gamepad2 },
    { id: "live", href: "/live", label: "LIVE", icon: Radio, center: true },
    { id: "connections", href: "/connections", label: "Connections", icon: HeartHandshake },
    { id: "ajo", href: "/ajo", label: "Ajo", icon: PiggyBank },
    { id: "raffle", href: "/raffle", label: "Raffle", icon: Ticket },
    { id: "wallet", href: moneyHref, label: "Wallet", icon: Wallet },
  ];

  return (
    <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 pointer-events-none px-3 pb-[max(0.6rem,env(safe-area-inset-bottom))]">
      <nav
        aria-label="Mobile Primary Navigation"
        className="pointer-events-auto mx-auto flex max-w-md items-end justify-between rounded-full border border-[var(--trc-border-strong)] bg-[var(--trc-surface)]/95 px-2 sm:px-3 py-1.5 shadow-[0_20px_44px_-12px_rgba(0,4,18,0.85)] backdrop-blur-xl"
      >
        {slots.map((slot) => {
          const Icon = slot.icon;
          const active = isPrimaryShellNavActive(pathname, slot.id);
          if (slot.center) {
            return (
              <Link
                key={slot.id}
                href={slot.href}
                aria-current={active ? "page" : undefined}
                className="flex flex-col items-center -mt-5 px-1"
              >
                <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[#FF5A36] to-[#FF3B5C] text-white shadow-[0_8px_22px_rgba(255,90,54,0.5)] transition active:scale-95">
                  <Icon className="h-5 w-5" />
                  {isLiveNow ? (
                    <span
                      className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--trc-surface)] bg-[#2CEAA3] animate-pulse"
                      aria-hidden
                    />
                  ) : null}
                </span>
                <span className="mt-0.5 text-[11px] font-black text-[#FF8568]">
                  {slot.label}
                </span>
              </Link>
            );
          }

          return (
            <Link
              key={slot.id}
              href={slot.href}
              aria-current={active ? "page" : undefined}
              aria-label={
                slot.id === "wallet" && walletTotal !== null
                  ? `Wallet: ${formatTrcCoin(walletTotal)} TRC`
                  : slot.label
              }
              title={
                slot.id === "wallet" && walletTotal !== null
                  ? `Your TRC Coin balance: ${formatTrcCoin(walletTotal)} TRC`
                  : slot.label
              }
              className={`flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 sm:px-2 py-1 text-[10px] sm:text-[11px] font-bold transition ${
                active
                  ? "text-[#5C8EFF]"
                  : "text-[var(--trc-ink-muted)] hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate max-w-full text-[9px] sm:text-[11px]">{slot.label}</span>
              {slot.id === "wallet" && walletTotal !== null ? (
                <span className="max-w-full truncate whitespace-nowrap font-mono text-[8px] leading-none tabular-nums text-[#F5C542]">
                  {formatCompactWalletBalance(walletTotal)} TRC
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
