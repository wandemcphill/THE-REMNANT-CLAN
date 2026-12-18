"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  Users,
  Radio,
  Wallet,
  Coins,
  LayoutDashboard,
  LogIn,
} from "lucide-react";
import { shellMoneyNavItem } from "@/lib/layout/shell-money-nav";
import type { Profile } from "@/types/database";

/**
 * Symmetric 5-Slot Floating Translucent Mobile Pill Dock:
 * [ Home | Clan | (Centered Flame LIVE Orb) | Vault | Me ]
 */
export function MobilePillDock({
  currentUser,
  isLiveNow,
}: {
  currentUser: Profile | null;
  isLiveNow: boolean;
}) {
  const pathname = usePathname() || "/";
  const moneyNav = shellMoneyNavItem(currentUser);
  const MoneyIcon = moneyNav.href === "/wallet" ? Wallet : Coins;

  function activeFor(href: string) {
    const clean = href.split("?")[0];
    if (clean === "/") return pathname === "/";
    if (clean === "/directory") {
      return [
        "/directory",
        "/gifters",
        "/subscribers",
        "/partners",
        "/affiliates",
        "/birthdays",
      ].some((p) => pathname === p || pathname.startsWith(`${p}/`));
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
    { href: "/directory", label: "Members", icon: Users },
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
        className="pointer-events-auto mx-auto flex max-w-md items-end justify-between rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface)]/92 px-3 py-1.5 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.35)] backdrop-blur-xl"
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
                <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-[#FF4D2E] text-white shadow-[0_8px_20px_rgba(255,77,46,0.45)] transition active:scale-95">
                  <Icon className="h-5 w-5" />
                  {isLiveNow ? (
                    <span
                      className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--trc-surface)] bg-[#2CEAA3] animate-pulse"
                      aria-hidden
                    />
                  ) : null}
                </span>
                <span className="mt-0.5 text-[11px] font-black text-[#FF4D2E]">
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
                  ? "text-[var(--trc-blue)]"
                  : "text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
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
