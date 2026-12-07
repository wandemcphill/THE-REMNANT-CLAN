"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/trader/dashboard", "Dashboard"],
  ["/trader/offers", "Offers"],
  ["/trader/orders", "Orders"],
  ["/trader/wholesale", "Wholesale"],
  ["/trader/buyback", "Buyback"],
  ["/trader/payments", "Payments"],
  ["/trader/history", "History"],
] as const;

export function TraderDeskNav() {
  const pathname = usePathname();

  return (
    <nav className="trc-card mb-8 flex flex-wrap gap-1 rounded-2xl p-1.5 text-sm">
      {LINKS.map(([href, label]) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={
              active
                ? "min-h-11 rounded-xl bg-amber-500/15 px-3 py-2 text-amber-200"
                : "min-h-11 rounded-xl px-3 py-2 text-zinc-400 hover:text-amber-200"
            }
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
