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
    <nav className="mb-8 flex flex-wrap gap-x-1 gap-y-2 border-b border-zinc-800 pb-3 text-sm">
      {LINKS.map(([href, label]) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={
              active
                ? "bg-amber-500/15 px-3 py-1.5 text-amber-200"
                : "px-3 py-1.5 text-zinc-400 hover:text-amber-200"
            }
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
