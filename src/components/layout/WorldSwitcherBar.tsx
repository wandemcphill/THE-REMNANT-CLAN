"use client";

import Link from "next/link";
import { useTrcWorld } from "@/components/theme/ThemeProvider";
import { WORLD_META, type TrcWorld } from "@/lib/layout/world-config";

export function WorldSwitcherBar({
  showOps,
  opsHref = "/admin",
  isLiveNow,
  variant = "desktop",
}: {
  showOps: boolean;
  opsHref?: string;
  isLiveNow: boolean;
  variant?: "desktop" | "mobile";
}) {
  const { world } = useTrcWorld();

  const baseWorlds: TrcWorld[] = showOps
    ? ["clan", "stage", "vault", "ops"]
    : ["clan", "stage", "vault"];

  function activeStyle(w: TrcWorld) {
    if (w === "stage") return "bg-[var(--trc-flame)] text-white shadow-sm";
    return "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)] shadow-sm";
  }

  if (variant === "mobile") {
    return (
      <div className="flex items-center gap-1.5">
        <nav
          aria-label="TRC World Switcher"
          className="grid flex-1 grid-cols-3 gap-1 rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)] p-1"
        >
          {(["clan", "stage", "vault"] as const).map((w) => {
            const meta = WORLD_META[w];
            const active = world === w;
            return (
              <Link
                key={w}
                href={meta.defaultHref}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-9 items-center justify-center gap-1 rounded-xl px-1.5 py-1 text-[11px] sm:text-xs font-extrabold whitespace-nowrap transition ${
                  active
                    ? activeStyle(w)
                    : "text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
                }`}
              >
                {w === "stage" && isLiveNow ? (
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      active ? "bg-white" : "bg-[var(--trc-flame)]"
                    } animate-pulse`}
                    aria-hidden
                  />
                ) : null}
                <span>{meta.label}</span>
              </Link>
            );
          })}
        </nav>
        {showOps ? (
          <Link
            href={opsHref}
            aria-current={world === "ops" ? "page" : undefined}
            className={`inline-flex min-h-10 shrink-0 items-center rounded-2xl border px-2.5 text-[11px] font-extrabold whitespace-nowrap transition ${
              world === "ops"
                ? "border-transparent bg-[var(--trc-blue)] text-[var(--trc-blue-ink)] shadow-sm"
                : "border-[var(--trc-border)] bg-[var(--trc-surface-2)] text-[var(--trc-ink)]"
            }`}
          >
            {WORLD_META.ops.label}
          </Link>
        ) : null}
      </div>
    );
  }

  return (
    <nav
      aria-label="TRC World Switcher"
      className="inline-flex items-center gap-1 rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-2)] p-1"
    >
      {baseWorlds.map((w) => {
        const meta = WORLD_META[w];
        const active = world === w;
        const href = w === "ops" ? opsHref : meta.defaultHref;
        return (
          <Link
            key={w}
            href={href}
            aria-current={active ? "page" : undefined}
            title={meta.tagline}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-extrabold transition ${
              active
                ? activeStyle(w)
                : "text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
            }`}
          >
            {w === "stage" && isLiveNow ? (
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  active ? "bg-white" : "bg-[var(--trc-flame)]"
                } animate-pulse`}
                aria-hidden
              />
            ) : null}
            <span>{meta.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
