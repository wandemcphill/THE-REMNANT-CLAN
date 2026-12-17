"use client";

import { useCallback, useEffect, useState } from "react";

interface Settings {
  enabled: boolean;
  paidEnabled: boolean;
  stakeTiers: number[];
  minStakeTrc: number;
  maxStakeTrc: number;
  turnTimerSeconds: number;
  reconnectGraceSeconds: number;
  maxMissedTurns: number;
  queueTtlSeconds: number;
  roomTtlMinutes: number;
  maxActiveRoomsPerHost: number;
}
interface Dispute {
  id: string;
  matchId: string;
  raisedBy: string;
  reason: string;
  status: string;
  createdAt: number;
}
interface Suspension {
  userId: string;
  reason: string;
  untilAt: number | null;
}
interface Overview {
  settings: Settings;
  suspensions: Suspension[];
  disputes: Dispute[];
  escrow: { entries: number; heldTrc: number };
  pendingSettlements: number;
  liveMatches: number;
}

const INT_FIELDS: { key: keyof Settings; label: string }[] = [
  { key: "minStakeTrc", label: "Min stake (TRC)" },
  { key: "maxStakeTrc", label: "Max stake (TRC)" },
  { key: "turnTimerSeconds", label: "Turn timer (s)" },
  { key: "reconnectGraceSeconds", label: "Reconnect grace (s)" },
  { key: "maxMissedTurns", label: "Missed turns before forfeit" },
  { key: "queueTtlSeconds", label: "Queue ticket TTL (s)" },
  { key: "roomTtlMinutes", label: "Room TTL (min)" },
  { key: "maxActiveRoomsPerHost", label: "Max active rooms / host" },
];

const field = "w-full rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-2)] px-3 py-2 text-sm text-[var(--trc-ink)]";
const btn = "rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-2)] px-3 py-2 text-sm font-semibold text-[var(--trc-ink)] hover:border-[var(--trc-blue)] disabled:opacity-50";

export function AdminWhotDeskClient() {
  const [data, setData] = useState<Overview | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [tiers, setTiers] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [userId, setUserId] = useState("");
  const [reason, setReason] = useState("");
  const [ageVerified, setAgeVerified] = useState(false);
  const [jurisdictionOk, setJurisdictionOk] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/whot/admin", { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return setError(json?.error ?? "Could not load the WHOT ARENA desk (staff access required).");
    setError(null);
    setData(json as Overview);
    setDraft((json as Overview).settings);
    setTiers((json as Overview).settings.stakeTiers.join(", "));
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const post = async (payload: Record<string, unknown>, okMsg: string) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    const res = await fetch("/api/whot/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const json = await res.json().catch(() => ({}));
    setFeedback(res.ok ? okMsg : json?.error ?? "Action failed");
    setBusy(false);
    if (res.ok) await load();
  };

  if (error) return <p role="alert" className="text-sm text-[var(--trc-flame)]">{error}</p>;
  if (!data || !draft) return <p className="text-sm text-[var(--trc-ink-muted)]">Loading…</p>;

  const patch = () => {
    const out: Record<string, unknown> = { enabled: draft.enabled, paidEnabled: draft.paidEnabled };
    for (const f of INT_FIELDS) out[f.key] = Number(draft[f.key]);
    const parsed = tiers.split(/[,\s]+/).filter(Boolean).map(Number);
    out.stakeTiers = parsed;
    return out;
  };

  return (
    <div className="space-y-6" data-testid="admin-whot-desk">
      {feedback && <p role="status" className="rounded-lg border border-[var(--trc-border)] px-3 py-2 text-sm">{feedback}</p>}

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Live matches", String(data.liveMatches)],
          ["Entries in escrow", String(data.escrow.entries)],
          ["TRC held in escrow", data.escrow.heldTrc.toLocaleString()],
          ["Settlements pending/failed", String(data.pendingSettlements)],
        ].map(([k, v]) => (
          <div key={k} className="trc-card rounded-2xl p-4">
            <div className="text-xs text-[var(--trc-ink-muted)]">{k}</div>
            <div className="mt-1 text-2xl font-black tabular-nums">{v}</div>
          </div>
        ))}
      </section>

      <section className="trc-card space-y-3 rounded-2xl p-4">
        <h2 className="text-lg font-black">Settings</h2>
        <p className="text-xs text-[var(--trc-ink-muted)]">
          Paid play also needs the server flag TRC_WHOT_REAL_VALUE=1 and a recorded age + jurisdiction clearance per player. The 10% commission is fixed in code and cannot be edited here.
        </p>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} /> Online play enabled
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={draft.paidEnabled} onChange={(e) => setDraft({ ...draft, paidEnabled: e.target.checked })} /> Paid tables enabled
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {INT_FIELDS.map((f) => (
            <label key={f.key} className="text-xs font-semibold">
              {f.label}
              <input className={`${field} mt-1`} inputMode="numeric" value={String(draft[f.key])} onChange={(e) => setDraft({ ...draft, [f.key]: Number(e.target.value.replace(/\D/g, "")) })} />
            </label>
          ))}
        </div>
        <label className="block text-xs font-semibold">
          Stake tiers (TRC, multiples of 10, comma separated)
          <input className={`${field} mt-1`} value={tiers} onChange={(e) => setTiers(e.target.value)} />
        </label>
        <button type="button" className={btn} disabled={busy} onClick={() => post({ action: "settings", patch: patch() }, "Settings saved (audited).")}>
          Save settings
        </button>
      </section>

      <section className="trc-card space-y-3 rounded-2xl p-4">
        <h2 className="text-lg font-black">Players</h2>
        <input className={field} placeholder="Player user id (UUID)" value={userId} onChange={(e) => setUserId(e.target.value.trim())} />
        <input className={field} placeholder="Reason (for suspension) or notes" value={reason} onChange={(e) => setReason(e.target.value)} />
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={ageVerified} onChange={(e) => setAgeVerified(e.target.checked)} /> Age verified
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={jurisdictionOk} onChange={(e) => setJurisdictionOk(e.target.checked)} /> Jurisdiction cleared
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn} disabled={busy || !userId} onClick={() => post({ action: "eligibility", userId, ageVerified, jurisdictionOk, notes: reason }, "Paid-play eligibility recorded.")}>
            Record paid-play eligibility
          </button>
          <button type="button" className={btn} disabled={busy || !userId || reason.length < 3} onClick={() => post({ action: "suspend", userId, reason }, "Player suspended from WHOT ARENA.")}>
            Suspend
          </button>
          <button type="button" className={btn} disabled={busy || !userId} onClick={() => post({ action: "unsuspend", userId }, "Suspension lifted.")}>
            Lift suspension
          </button>
        </div>
        {data.suspensions.length > 0 && (
          <ul className="space-y-1 text-xs">
            {data.suspensions.map((s) => (
              <li key={s.userId} className="rounded-lg border border-[var(--trc-border)] px-3 py-1.5">
                <span className="font-mono">{s.userId}</span> · {s.reason}
                {s.untilAt ? ` · until ${new Date(s.untilAt).toLocaleString()}` : " · indefinite"}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="trc-card space-y-3 rounded-2xl p-4">
        <h2 className="text-lg font-black">Open disputes &amp; reports</h2>
        {data.disputes.length === 0 ? (
          <p className="text-sm text-[var(--trc-ink-muted)]">Nothing waiting for review.</p>
        ) : (
          <ul className="space-y-2">
            {data.disputes.map((d) => (
              <li key={d.id} className="rounded-xl border border-[var(--trc-border)] p-3 text-sm">
                <div className="font-mono text-xs text-[var(--trc-ink-muted)]">match {d.matchId} · by {d.raisedBy} · {d.status}</div>
                <p className="my-1">{d.reason}</p>
                <div className="flex flex-wrap gap-2">
                  {(["reviewing", "upheld", "refunded", "dismissed"] as const).map((s) => (
                    <button key={s} type="button" className={btn} disabled={busy} onClick={() => post({ action: "dispute", id: d.id, status: s }, `Dispute marked ${s}.`)}>
                      {s}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
