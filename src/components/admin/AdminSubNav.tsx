"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  OPS_GROUP_META,
  filterOpsItems,
  isOpsItemActive,
} from "@/components/admin/ops-nav-config";
import type { ClanRole } from "@/types/database";

/**
 * Grouped Ops navigation bar for mobile & tablet viewports (desktop lg+ renders
 * the full 4-group collapsible OpsSidebar in AppShell). Single source of truth
 * comes from ops-nav-config.ts so role gates stay identical across layouts.
 */
export function AdminSubNav({
  viewerRole = null,
  hasTreasuryAccess = null,
}: {
  /** When provided, owner-only tabs are hidden for non-owners. */
  viewerRole?: ClanRole | null;
  /**
   * Pass true on `/admin/treasury` after `canViewTreasuryPage` succeeds so
   * delegated grantees still see the Treasury tab. Other admin pages omit this
   * so bare clan admins without a grant do not get a dead link.
   */
  hasTreasuryAccess?: boolean | null;
}) {
  const pathname = usePathname() || "/admin";
  const [hash, setHash] = useState("");
  const visible = filterOpsItems({ viewerRole, hasTreasuryAccess });

  useEffect(() => {
    const syncHash = () => setHash(window.location.hash.replace(/^#/, ""));
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, [pathname]);

  return (
    <nav
      aria-label="Executive Suite Navigation"
      className="lg:hidden trc-card sticky top-2 z-20 mb-6 space-y-3 rounded-2xl p-3 backdrop-blur-sm"
    >
      {OPS_GROUP_META.map((group) => {
        const items = visible.filter((item) => item.group === group.id);
        if (items.length === 0) return null;
        return (
          <div key={group.id} className="space-y-1.5">
            <div className="px-1 text-[10px] font-black uppercase tracking-wider text-[var(--trc-ink-muted)]">
              {group.title}
            </div>
            <div className="trc-chip-row">
              {items.map((item) => {
                const Icon = item.icon;
                const active = isOpsItemActive(item, visible, pathname, hash);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? "bg-[var(--trc-blue)] text-white shadow-sm"
                        : "text-[var(--trc-ink-soft)] hover:bg-[var(--trc-surface-elevated)] hover:text-[var(--trc-ink)]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
