"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  Gamepad2,
  Radio,
  Wallet,
  Coins,
  LayoutDashboard,
  LogIn,
} from "lucide-react";
import { shellMoneyNavItem } from "@/lib/layout/shell-money-nav";
import type { ShellProfile } from "@/types/shell-profile";

/**
 * Symmetric 5-Slot Floating Translucent Mobile Pill Dock:
 * [ Home | Games | (Centered Coral LIVE Orb) | Coins/Wallet | Me/Sign in ]
 */
export function MobilePillDock({
  currentUser,
  isLiveNow,
}: {
  currentUser: ShellProfile;
  isLiveNow: boolean;
}) {
  const pathname = usePathname() || "/";
  const moneyNav = shellMoneyNavItem(currentUser);
  const MoneyIcon = moneyNav.href === "/wallet" ? Wallet : Coins;

  function activeFor(href: string) {
    const clean = href.split("?")[0];
    if (clean === "/") return pathname === "/";
    if (clean === "/games") {
      return [
        "/games",
        "/danfo",
        "/japa",
        "/ludo",
        "/property-tycoon",
        "/penalty-clash",
        "/arena/drop-zone",
      ].some((p) => pathname === p || pathname.startsWith(`${p}/`));
    }
    if (clean === "/live") {
      return (
        pathname.startsWith("/live") ||
        pathname.startsWith("/host") ||
        pathname.startsWith("/battles")
      );
    }
    if (clean === "/wallet" || clean === "/marketplace/buy") {
      return (
        pathname.startsWith("/wallet") ||
        pathname.startsWith("/marketplace") ||
        pathname.startsWith("/raffle") ||
        pathname.startsWith("/ajo") ||
        pathname.startsWith("/rooms") ||
        pathname.startsWith("/trader")
      );
    }
    return pathname.startsWith(clean);
  }

  const slots = [
    { href: "/", label: "Home", icon: Home },
    { href: "/games", label: "Games", icon: Gamepad2 },
    { href: "/live", label: "LIVE", icon: Radio, center: true },
    {
      href: moneyNav.href,
      label: moneyNav.label === "Wallet" ? "Wallet" : "Coins",
      icon: MoneyIcon,
    },
    {
      href: currentUser ? "/dashboard" : "/auth?mode=login",
      label: currentUser ? "Me" : "Sign in",
      icon: currentUser ? LayoutDashboard : LogIn,
    },
  ] as const;

  return (
    <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 pointer-events-none px-3 pb-[max(0.6rem,env(safe-area-inset-bottom))]">
      <nav
        aria-label="Mobile Primary Navigation"
        className="pointer-events-auto mx-auto flex max-w-md items-end justify-between rounded-full border border-[var(--trc-border-strong)] bg-[var(--trc-surface)]/95 px-3 py-1.5 shadow-[0_20px_44px_-12px_rgba(0,4,18,0.85)] backdrop-blur-xl"
      >
        {slots.map((slot) => {
          const Icon = slot.icon;
          const active = activeFor(slot.href);
          if ("center" in slot && slot.center) {
            return (
              <Link
                key={slot.label}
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
              key={slot.label}
              href={slot.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-full px-2 py-1 text-[11px] font-bold transition ${
                active
                  ? "text-[#5C8EFF]"
                  : "text-[var(--trc-ink-muted)] hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{slot.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
