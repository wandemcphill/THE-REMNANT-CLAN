"use client";

import { useMemo, useState } from "react";
import { BookOpen, Gamepad2, Search, Sparkles, X } from "lucide-react";
import { btnPrimary, btnQuiet, Chip, Select } from "./ui";

export interface LauncherActivity {
  gameType: string;
  category?: "games" | "quizzes";
  groupLabel?: string;
  label: string;
  description?: string;
  mainHubRoute?: string;
  accent?: string;
  assetImage?: string;
  entryType?: "free";
  modes: Array<{ id: string; label: string }>;
}

interface PlayLauncherModalProps {
  open: boolean;
  otherName: string;
  activities: LauncherActivity[];
  busy: boolean;
  onClose: () => void;
  onInvite: (input: { gameType: string; mode: string; message?: string }) => Promise<void>;
}

export function PlayLauncherModal({
  open,
  otherName,
  activities,
  busy,
  onClose,
  onInvite,
}: PlayLauncherModalProps) {
  const [tab, setTab] = useState<"games" | "quizzes">("games");
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState<string>("all");
  const [selectedModes, setSelectedModes] = useState<Record<string, string>>({});

  const tabItems = useMemo(() => {
    return activities.filter((a) => {
      const cat = a.category ?? (a.gameType.includes("quiz") || a.gameType === "chase" ? "quizzes" : "games");
      return cat === tab;
    });
  }, [activities, tab]);

  const groups = useMemo(() => {
    const set = new Set<string>();
    for (const a of tabItems) {
      if (a.groupLabel) set.add(a.groupLabel);
    }
    return ["all", ...Array.from(set)];
  }, [tabItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tabItems.filter((a) => {
      if (groupFilter !== "all" && a.groupLabel !== groupFilter) return false;
      if (!q) return true;
      return (
        a.label.toLowerCase().includes(q) ||
        (a.description ?? "").toLowerCase().includes(q) ||
        (a.groupLabel ?? "").toLowerCase().includes(q) ||
        a.modes.some((m) => m.label.toLowerCase().includes(q))
      );
    });
  }, [tabItems, groupFilter, search]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Play with ${otherName}`}
    >
      <div className="trc-card flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-[var(--trc-border-strong)] bg-[var(--trc-surface)] sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--trc-border)] px-4 py-3 sm:px-5">
          <div>
            <h3 className="font-display text-base font-bold sm:text-lg">
              Play together with {otherName}
            </h3>
            <p className="text-xs text-[var(--trc-ink-muted)]">
              Free 1v1 shared sessions on TRC. Both of you enter the exact same room or quiz challenge.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={btnQuiet}
            aria-label="Close Play launcher"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Category Tabs + Search */}
        <div className="space-y-3 border-b border-[var(--trc-border)] px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2" role="tablist" aria-label="Activity categories">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "games"}
                onClick={() => { setTab("games"); setGroupFilter("all"); }}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  tab === "games"
                    ? "bg-[var(--trc-cta-bg)] text-[var(--trc-cta-ink)]"
                    : "border border-[var(--trc-border)] text-[var(--trc-ink-soft)] hover:text-white"
                }`}
              >
                <Gamepad2 className="h-3.5 w-3.5" />
                <span>Games</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "quizzes"}
                onClick={() => { setTab("quizzes"); setGroupFilter("all"); }}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  tab === "quizzes"
                    ? "bg-[var(--trc-cta-bg)] text-[var(--trc-cta-ink)]"
                    : "border border-[var(--trc-border)] text-[var(--trc-ink-soft)] hover:text-white"
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Quizzes</span>
              </button>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--trc-ink-muted)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${tab}…`}
                aria-label={`Search ${tab}`}
                className="trc-field min-h-9 w-full rounded-xl pl-9 pr-3 text-xs"
              />
            </div>
          </div>

          {groups.length > 2 ? (
            <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {groups.map((g) => (
                <Chip
                  key={g}
                  active={groupFilter === g}
                  onClick={() => setGroupFilter(g)}
                >
                  {g === "all" ? "All" : g}
                </Chip>
              ))}
            </div>
          ) : null}
        </div>

        {/* Activity List */}
        <div className="flex-1 space-y-2.5 overflow-y-auto p-4 sm:p-5">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--trc-ink-muted)]">
              No matching {tab} found. Try another search term.
            </p>
          ) : (
            filtered.map((a) => {
              const mode = selectedModes[a.gameType] ?? a.modes[0]?.id ?? "";
              return (
                <div
                  key={a.gameType}
                  className="flex flex-col gap-2.5 rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)]/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-display text-sm font-bold text-white">{a.label}</span>
                      {a.groupLabel ? <Chip tone="info">{a.groupLabel}</Chip> : null}
                      <Chip tone="ok">Free Play</Chip>
                    </div>
                    {a.description ? (
                      <p className="line-clamp-2 text-xs text-[var(--trc-ink-muted)]">{a.description}</p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {a.modes.length > 1 ? (
                      <Select
                        value={mode}
                        onChange={(v) => setSelectedModes((prev) => ({ ...prev, [a.gameType]: v }))}
                        options={a.modes.map((m) => ({ value: m.id, label: m.label }))}
                      />
                    ) : (
                      <span className="rounded-lg border border-[var(--trc-border)] px-2.5 py-1.5 text-xs text-[var(--trc-ink-soft)]">
                        {a.modes[0]?.label}
                      </span>
                    )}
                    <button
                      type="button"
                      className={btnPrimary}
                      disabled={busy || !mode}
                      onClick={() => void onInvite({ gameType: a.gameType, mode })}
                    >
                      <Sparkles className="mr-1 inline h-3.5 w-3.5" />
                      Invite
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
