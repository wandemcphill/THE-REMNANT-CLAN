"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search } from "lucide-react";
import {
  OPS_GROUP_META,
  filterOpsItems,
  isOpsItemActive,
} from "@/components/admin/ops-nav-config";
import { ThemeSwitcher } from "@/components/theme/ThemeProvider";
import type { ClanRole } from "@/types/database";

/**
 * 4-Group Collapsible Ops Console Sidebar for World 4 (Ops / Admin).
 * Replaces the 19-tab horizontal scroll strip on desktop.
 */
export function OpsSidebar({
  viewerRole = null,
  hasTreasuryAccess = null,
  onOpenSearch,
}: {
  viewerRole?: ClanRole | null;
  hasTreasuryAccess?: boolean | null;
  onOpenSearch: () => void;
}) {
  const pathname = usePathname() || "/admin";
  const [hash, setHash] = useState("");

  useEffect(() => {
    const syncHash = () => setHash(window.location.hash.replace(/^#/, ""));
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, [pathname]);

  const items = filterOpsItems({ viewerRole, hasTreasuryAccess });

  return (
    <aside
      aria-label="Executive Suite Sidebar"
      className="hidden lg:flex self-start w-64 shrink-0 flex-col justify-start gap-4 border-r border-b border-[var(--trc-border)] bg-[var(--trc-surface)] px-3 py-3 sticky top-[6.25rem] max-h-[calc(100vh-6.25rem)] overflow-y-auto rounded-br-2xl"
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)]/75 px-3 py-2">
          <p className="text-[10px] font-black uppercase tracking-wider text-[var(--trc-blue)]">
            Admin Controls
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--trc-ink-muted)]">
            Staff tools &amp; treasury controls
          </p>
        </div>

        {OPS_GROUP_META.map((group) => {
          const groupItems = items.filter((item) => item.group === group.id);
          if (groupItems.length === 0) return null;
          return (
            <div key={group.id} className="space-y-1">
              <p className="px-3 text-[10px] font-black uppercase tracking-wider text-[var(--trc-ink-muted)]">
                {group.title}
              </p>
              <nav className="space-y-0.5">
                {groupItems.map((item) => {
                  const Icon = item.icon;
                  const active = isOpsItemActive(item, items, pathname, hash);
                  return (
                    <Link
                      key={`${item.href}:${item.label}`}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-9 items-center gap-2.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                        active
                          ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)] shadow-sm"
                          : "text-[var(--trc-ink-muted)] hover:bg-[var(--trc-surface-2)] hover:text-[var(--trc-ink)]"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>
          );
        })}

        <button
          type="button"
          onClick={onOpenSearch}
          className="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-[var(--trc-ink-muted)] hover:bg-[var(--trc-surface-2)] hover:text-[var(--trc-ink)] cursor-pointer"
        >
          <Search className="h-4 w-4 text-[var(--trc-blue)]" />
          <span>Command Search (⌘K)</span>
        </button>
      </div>

      <div className="pt-3 border-t border-[var(--trc-border)]">
        <ThemeSwitcher placement="top" align="left" />
      </div>
    </aside>
  );
}
