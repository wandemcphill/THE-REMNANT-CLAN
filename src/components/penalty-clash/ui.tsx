"use client";

import type { ReactNode } from "react";
import type { PcConfigView, PcQuoteView } from "./api";
import type { usePaidFlow } from "./PaidFlow";

export type PaidFlow = ReturnType<typeof usePaidFlow>;

export interface ScreenProps {
  config: PcConfigView;
  paid: PaidFlow;
  refreshConfig: () => void;
  go: (href: string) => void;
}

export function Panel({ title, subtitle, children, aside }: { title: string; subtitle?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="trc-sheet space-y-3 rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-bold text-[var(--trc-ink)]">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-xs text-[var(--trc-ink-muted)]">{subtitle}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">{label}</span>
      {children}
      {hint ? <span className="block text-[11px] text-[var(--trc-ink-muted)]">{hint}</span> : null}
    </label>
  );
}

export function PriceTag({ quote }: { quote: PcQuoteView }) {
  if (quote.seasonPassActive) return <span className="text-xs font-semibold text-emerald-300">Included in your active pass</span>;
  if (quote.amount <= 0) return <span className="text-xs font-semibold text-emerald-300">Free</span>;
  return <span className="text-xs font-semibold text-amber-200">{formatCoin(quote.amount)} TRC Coin</span>;
}

export function formatCoin(n: number): string {
  return Number.isInteger(n) ? n.toLocaleString() : n.toLocaleString(undefined, { maximumFractionDigits: 4 });
}

export const SELECT_CLASS = "trc-field min-h-11 w-full px-3 text-sm";
export const INPUT_CLASS = "trc-field min-h-11 w-full px-3 text-sm";

export const ENVIRONMENT_OPTIONS = {
  timeOfDay: ["morning", "day", "night"] as const,
  season: ["summer", "winter"] as const,
};
