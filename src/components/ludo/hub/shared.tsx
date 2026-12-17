"use client";

import type { ReactNode } from "react";
import type { Difficulty, RulesetId } from "@/lib/games/ludo/types";
import type { PublicConfig } from "@/lib/ludo/client/api";
import { LudoApi } from "@/lib/ludo/client/api";

export const api = new LudoApi();

export const RULESETS: Array<{ id: RulesetId; label: string; blurb: string }> = [
  { id: "classic", label: "Classic Ludo", blurb: "One die. Six to leave base, extra roll on six, safe squares and blocks, exact finish." },
  { id: "naija", label: "Naija Ludo", blurb: "Two dice on one or two tokens. Capturing sends your token home too. No safe squares." },
];
export const PLAYER_COUNTS = [2, 3, 4] as const;
export const DIFFICULTIES: Array<{ id: Difficulty; label: string }> = [
  { id: "easy", label: "Easy" },
  { id: "normal", label: "Normal" },
  { id: "hard", label: "Hard" },
];

export function rulesetLabel(id: string): string {
  return RULESETS.find((r) => r.id === id)?.label ?? id;
}

export function formatDate(ms: number): string {
  return new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-sm text-rose-200">
      {message}
    </p>
  );
}

export function Card({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`trc-sheet space-y-3 rounded-2xl p-4 sm:p-5 ${className}`}>
      {title ? <h2 className="text-base font-bold">{title}</h2> : null}
      {children}
    </section>
  );
}

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ id: T; label: string; disabled?: boolean }>;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-xs text-[var(--trc-ink-muted)]">{label}</legend>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
        {options.map((o) => {
          const active = o.id === value;
          return (
            <button
              key={String(o.id)}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={o.disabled}
              onClick={() => onChange(o.id)}
              className={`min-h-10 rounded-xl border px-3 text-xs font-bold transition disabled:opacity-40 ${
                active ? "border-amber-300/70 bg-amber-300/15 text-amber-200" : "border-white/10 bg-black/20 text-[var(--trc-ink-muted)] hover:border-white/30"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function RulesetPicker({ value, onChange, config }: { value: RulesetId; onChange: (v: RulesetId) => void; config: PublicConfig | null }) {
  const options = RULESETS.map((r) => ({ id: r.id, label: r.label, disabled: config?.rulesets ? !config.rulesets[r.id].enabled : false }));
  return (
    <div className="space-y-1">
      <Segmented label="Ruleset" value={value} options={options} onChange={onChange} />
      <p className="text-xs text-[var(--trc-ink-muted)]">{RULESETS.find((r) => r.id === value)?.blurb}</p>
      <p className="text-[11px] text-[var(--trc-ink-muted)]">Classic and Naija players are never matched together.</p>
    </div>
  );
}

/** Fee line that is honest about whether TRC Coin will actually move. */
export function feeLine(config: PublicConfig | null, table: Record<string, number> | undefined, key: string | number, what: string): string {
  if (!config) return "";
  if (!config.realValueEnabled) return `${what} fee: waived while paid features are off. No TRC Coin moves.`;
  const fee = table?.[String(key)] ?? 0;
  return fee > 0 ? `${what} fee: ${fee} TRC, paid once by the host. Invited players enter free.` : `${what} fee: free.`;
}
