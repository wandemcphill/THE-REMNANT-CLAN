"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/marketplace/buy", "Buy"],
  ["/marketplace/sell", "Sell"],
  ["/marketplace/orders", "Orders"],
] as const;

export function MarketplaceSubNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Marketplace"
      className="trc-card trc-chip-row mb-6 rounded-2xl p-1.5 text-sm"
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
                ? "inline-flex min-h-11 shrink-0 items-center rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-black shadow"
                : "inline-flex min-h-11 shrink-0 items-center rounded-xl px-3.5 py-2 text-xs font-extrabold text-zinc-300 hover:bg-white/5 hover:text-white"
            }
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
