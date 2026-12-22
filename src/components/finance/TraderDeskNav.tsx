"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/trader/dashboard", "Dashboard"],
  ["/trader/offers", "Buy / Sell"],
  ["/trader/orders", "Orders"],
  ["/trader/wholesale", "Wholesale funding"],
  ["/trader/buyback", "Buyback history"],
  ["/trader/payments", "Payments"],
  ["/trader/history", "History"],
] as const;

export function TraderDeskNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Trader desk"
      className="trc-card trc-chip-row mb-8 rounded-2xl p-1.5 text-sm"
    >
      {LINKS.map(([href, label]) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={
              active
                ? "inline-flex min-h-11 shrink-0 items-center rounded-xl bg-[var(--trc-blue)] px-3.5 py-2 text-xs font-extrabold text-[var(--trc-blue-ink)] shadow-sm"
                : "inline-flex min-h-11 shrink-0 items-center rounded-xl px-3.5 py-2 text-xs font-extrabold text-[var(--trc-ink-soft)] hover:bg-[var(--trc-surface-elevated)] hover:text-[var(--trc-ink)]"
            }
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
