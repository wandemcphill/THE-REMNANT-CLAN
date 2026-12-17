"use client";

import { useCallback, useEffect, useState } from "react";
import { LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";

interface Settings {
  enabled: boolean;
  rankedEnabled: boolean;
  pricesEnabled: boolean;
  roomFeeTrc: number;
  tournamentFeeTrc: number;
  careerFeeTrc: number;
  careerModel: "session" | "challenge" | "season_pass";
  seasonPassDays: number;
  careerSessionAttempts: number;
  tournamentSizes: number[];
  tournamentFormats: ("single_elimination" | "round_robin")[];
  penaltiesPerTeamDefault: number;
  maxSubstitutions: number;
  lockTimeoutSeconds: number;
  roomTtlMinutes: number;
  rulesVersion: string;
  pricingVersion: number;
}

interface AuditRow {
  id: number;
  changed_by: string | null;
  changed_at: string;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
}

const SIZES = [4, 8, 16, 32];
const FORMATS = [
  ["single_elimination", "Single elimination"],
  ["round_robin", "Round robin"],
] as const;

const FEES: [keyof Settings, string][] = [
  ["roomFeeTrc", "Private room fee (TRC)"],
  ["tournamentFeeTrc", "Tournament creation fee (TRC)"],
  ["careerFeeTrc", "Career access fee (TRC)"],
];

const INTS: [keyof Settings, string][] = [
  ["seasonPassDays", "Season pass days"],
  ["careerSessionAttempts", "Career attempts per session"],
  ["penaltiesPerTeamDefault", "Default penalties each"],
  ["maxSubstitutions", "Max substitutions per match"],
  ["lockTimeoutSeconds", "Pick timeout (seconds)"],
  ["roomTtlMinutes", "Room expiry (minutes)"],
];

export function AdminPenaltyClashDeskClient() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/penalty-clash", { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as { settings?: Settings; audit?: AuditRow[]; error?: string };
      if (res.ok && json.settings) {
        setSettings(json.settings);
        setDraft(json.settings);
        setAudit(json.audit ?? []);
      } else setFeedback({ tone: "error", text: json.error ?? "Could not load Penalty Clash controls." });
    } catch {
      setFeedback({ tone: "error", text: "Network error while loading controls." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!draft || busy) return;
    setBusy(true);
    setFeedback(null);
    const payload = {
      enabled: draft.enabled,
      rankedEnabled: draft.rankedEnabled,
      pricesEnabled: draft.pricesEnabled,
      roomFeeTrc: draft.roomFeeTrc,
      tournamentFeeTrc: draft.tournamentFeeTrc,
      careerFeeTrc: draft.careerFeeTrc,
      careerModel: draft.careerModel,
      seasonPassDays: draft.seasonPassDays,
      careerSessionAttempts: draft.careerSessionAttempts,
      tournamentSizes: draft.tournamentSizes,
      tournamentFormats: draft.tournamentFormats,
      penaltiesPerTeamDefault: draft.penaltiesPerTeamDefault,
      maxSubstitutions: draft.maxSubstitutions,
      lockTimeoutSeconds: draft.lockTimeoutSeconds,
      roomTtlMinutes: draft.roomTtlMinutes,
    };
    try {
      const res = await fetch("/api/admin/penalty-clash", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) {
        setFeedback({ tone: "success", text: "Settings saved. Pricing changes take effect immediately and bump the pricing version." });
        await load();
      } else setFeedback({ tone: "error", text: json.error ?? "Save failed." });
    } catch {
      setFeedback({ tone: "error", text: "Network error while saving." });
    } finally {
      setBusy(false);
    }
  };

  if (loading && !draft) return <LoadingSkeleton rows={6} className="rounded-2xl" />;
  if (!draft || !settings) return <StatusBanner tone="error" title="Unavailable" message={feedback?.text ?? "Could not load settings."} />;

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft({ ...draft, [k]: v });
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const changed = JSON.stringify(draft) !== JSON.stringify(settings);

  return (
    <div className="space-y-5">
      {feedback ? <StatusBanner tone={feedback.tone} message={feedback.text} /> : null}

      <section className="trc-sheet space-y-4 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-[var(--trc-ink)]">Switches</h2>
          <span className="text-xs text-[var(--trc-ink-muted)]">Rules {settings.rulesVersion} - pricing version {settings.pricingVersion}</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {(
            [
              ["enabled", "Penalty Clash enabled"],
              ["rankedEnabled", "Ranked human matches"],
              ["pricesEnabled", "Charge fees (off = everything free)"],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm text-[var(--trc-ink)]">
              <input type="checkbox" checked={draft[k]} onChange={(e) => set(k, e.target.checked)} /> {label}
            </label>
          ))}
        </div>
      </section>

      <section className="trc-sheet space-y-4 rounded-2xl p-4 sm:p-5">
        <h2 className="font-display text-base font-bold text-[var(--trc-ink)]">Fees (ordinary TRC Coin)</h2>
        <p className="text-xs text-[var(--trc-ink-muted)]">Fees are read by the database RPCs, never trusted from the browser. There are no entry fees and no prize pools.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {FEES.map(([k, label]) => (
            <label key={k} className="space-y-1 text-xs font-semibold text-[var(--trc-ink-muted)]">
              {label}
              <input type="number" min={0} step="0.0001" className="trc-field min-h-11 w-full px-3 text-sm" value={String(draft[k] as number)} onChange={(e) => set(k, Number(e.target.value) as never)} />
            </label>
          ))}
          <label className="space-y-1 text-xs font-semibold text-[var(--trc-ink-muted)]">
            Career charging model
            <select className="trc-field min-h-11 w-full px-3 text-sm" value={draft.careerModel} onChange={(e) => set("careerModel", e.target.value as Settings["careerModel"])}>
              <option value="session">Per session</option>
              <option value="challenge">Per challenge</option>
              <option value="season_pass">Season pass</option>
            </select>
          </label>
        </div>
      </section>

      <section className="trc-sheet space-y-4 rounded-2xl p-4 sm:p-5">
        <h2 className="font-display text-base font-bold text-[var(--trc-ink)]">Rules and tournaments</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {INTS.map(([k, label]) => (
            <label key={k} className="space-y-1 text-xs font-semibold text-[var(--trc-ink-muted)]">
              {label}
              <input type="number" step={1} className="trc-field min-h-11 w-full px-3 text-sm" value={String(draft[k] as number)} onChange={(e) => set(k, Number(e.target.value) as never)} />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-4 text-sm text-[var(--trc-ink)]">
          <div className="space-x-3">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">Sizes</span>
            {SIZES.map((n) => (
              <label key={n} className="inline-flex items-center gap-1">
                <input type="checkbox" checked={draft.tournamentSizes.includes(n)} onChange={() => set("tournamentSizes", toggle(draft.tournamentSizes, n).sort((a, b) => a - b))} /> {n}
              </label>
            ))}
          </div>
          <div className="space-x-3">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">Formats</span>
            {FORMATS.map(([id, label]) => (
              <label key={id} className="inline-flex items-center gap-1">
                <input type="checkbox" checked={draft.tournamentFormats.includes(id)} onChange={() => set("tournamentFormats", toggle(draft.tournamentFormats, id))} /> {label}
              </label>
            ))}
          </div>
        </div>
        <button type="button" disabled={busy || !changed} onClick={() => void save()} className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-5 text-xs disabled:opacity-50">
          {busy ? "Saving..." : "Save settings"}
        </button>
      </section>

      <section className="trc-sheet space-y-3 rounded-2xl p-4 sm:p-5">
        <h2 className="font-display text-base font-bold text-[var(--trc-ink)]">Settings audit trail</h2>
        {audit.length === 0 ? (
          <p className="text-xs text-[var(--trc-ink-muted)]">No changes recorded yet.</p>
        ) : (
          <ul className="trc-hairline-list text-xs">
            {audit.map((a) => {
              const keys = Object.keys(a.after_state ?? {}).filter((k) => JSON.stringify(a.after_state?.[k]) !== JSON.stringify(a.before_state?.[k]));
              return (
                <li key={a.id} className="trc-hairline-item px-2 py-2">
                  <span className="font-mono text-[var(--trc-flame)]">#{a.id}</span> {new Date(a.changed_at).toLocaleString()} by {a.changed_by?.slice(0, 8) ?? "system"}: {keys.join(", ") || "no field changes"}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
