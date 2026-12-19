"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Wallet,
  Gift,
  Coins,
  Ticket,
  Target,
  UserPlus,
  Briefcase,
  Search,
  Landmark,
} from "lucide-react";
import {
  VAULT_RAIL_LINKS,
  TRADER_RAIL_LINKS,
  isNavLinkActive,
} from "@/lib/layout/world-config";
import { ThemeSwitcher } from "@/components/theme/ThemeProvider";

const VAULT_ICONS: Record<string, typeof Wallet> = {
  "/wallet": Wallet,
  "/wallet/claim": Gift,
  "/marketplace/buy": Coins,
  "/raffle": Ticket,
  "/ajo": Landmark,
  "/wallet/campaigns": Target,
  "/referrals": UserPlus,
};

/**
 * Contextual Left Fintech Sub-Rail for World 3 (Vault).
 * Exposes Trader Desk links cleanly only when the viewer is an approved trader.
 */
export function VaultSubRail({
  isApprovedTrader,
  onOpenSearch,
}: {
  isApprovedTrader: boolean;
  onOpenSearch: () => void;
}) {
  const pathname = usePathname() || "/";

  return (
    <aside
      aria-label="Wallet Navigation"
      className="hidden lg:flex self-start w-60 shrink-0 flex-col justify-start gap-4 border-r border-b border-[var(--trc-border)] bg-[var(--trc-surface)] px-3 py-3 sticky top-[6.25rem] max-h-[calc(100vh-6.25rem)] overflow-y-auto rounded-br-2xl"
    >
      <div className="space-y-3.5">
        <div>
          <p className="px-3 pb-1 text-[11px] font-extrabold uppercase tracking-wider text-[var(--trc-ink-muted)]">
            TRC Coin Wallet
          </p>
          <nav className="space-y-0.5">
            {VAULT_RAIL_LINKS.map((item) => {
              const Icon = VAULT_ICONS[item.href] || Wallet;
              const active = isNavLinkActive(pathname, item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-9 items-center gap-2.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)] shadow-sm"
                      : "text-[var(--trc-ink-muted)] hover:bg-[var(--trc-surface-2)] hover:text-[var(--trc-ink)]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {isApprovedTrader ? (
          <div>
            <p className="px-3 pb-1 text-[11px] font-extrabold uppercase tracking-wider text-[var(--trc-mint)] flex items-center gap-1.5">
              <Briefcase className="h-3.5 w-3.5" />
              <span>Trader Console</span>
            </p>
            <nav className="space-y-0.5">
              {TRADER_RAIL_LINKS.map((item) => {
                const active = isNavLinkActive(pathname, item);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-9 items-center justify-between rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)] shadow-sm"
                        : "text-[var(--trc-ink-muted)] hover:bg-[var(--trc-surface-2)] hover:text-[var(--trc-ink)]"
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        ) : (
          <Link
            href="/traders/apply"
            className="block rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)]/75 p-3 text-xs hover:border-[var(--trc-blue)] transition"
          >
            <p className="font-extrabold text-[var(--trc-ink)]">
              Become a Verified Trader
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--trc-ink-muted)]">
              Apply via KYC to buy wholesale TRC and publish P2P offers.
            </p>
          </Link>
        )}

        <button
          type="button"
          onClick={onOpenSearch}
          className="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-[var(--trc-ink-muted)] hover:bg-[var(--trc-surface-2)] hover:text-[var(--trc-ink)] cursor-pointer"
        >
          <Search className="h-4 w-4 text-[var(--trc-blue)]" />
          <span>Everything else</span>
        </button>
      </div>

      <div className="pt-3 border-t border-[var(--trc-border)]">
        <ThemeSwitcher placement="top" align="left" />
      </div>
    </aside>
  );
}
