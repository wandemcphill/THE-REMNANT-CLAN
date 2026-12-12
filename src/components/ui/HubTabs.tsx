"use client";

import Link from "next/link";
import { useTrcWorld } from "@/components/theme/ThemeProvider";

export interface HubTabItem {
  id: string;
  label: string;
  href?: string;
  badge?: string | number;
}

/**
 * Shared accessible segmented tab strip styled to match the active TRC World:
 * - Clan: Adire Indigo underline / pill accent
 * - Stage: Broadcast Vermilion pill highlight
 * - Vault / Ops: Electric Cobalt pill highlight
 */
export function HubTabs({
  tabs,
  activeId,
  onSelect,
  ariaLabel = "Section navigation",
  className = "",
}: {
  tabs: readonly HubTabItem[];
  activeId: string;
  onSelect?: (id: string) => void;
  ariaLabel?: string;
  className?: string;
}) {
  const { world } = useTrcWorld();

  const activeClass =
    world === "stage"
      ? "bg-[var(--trc-flame)] text-white shadow-sm"
      : "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)] shadow-sm";

  return (
    <nav
      aria-label={ariaLabel}
      className={`trc-chip-row rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface)] p-1.5 shadow-sm ${className}`}
    >
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        const itemClass = `inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${
          active
            ? activeClass
            : "text-[var(--trc-ink-muted)] hover:bg-[var(--trc-surface-2)] hover:text-[var(--trc-ink)]"
        }`;

        const content = (
          <>
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge !== "" ? (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                  active
                    ? world === "stage"
                      ? "bg-white/20 text-white"
                      : "bg-black/15 text-[var(--trc-blue-ink)]"
                    : "bg-[var(--trc-surface-2)] text-[var(--trc-ink)]"
                }`}
              >
                {tab.badge}
              </span>
            ) : null}
          </>
        );

        if (tab.href && !onSelect) {
          return (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={itemClass}
            >
              {content}
            </Link>
          );
        }

        return (
          <button
            key={tab.id}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect?.(tab.id)}
            className={itemClass}
          >
            {content}
          </button>
        );
      })}
    </nav>
  );
}
