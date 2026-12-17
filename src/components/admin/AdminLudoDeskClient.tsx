"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import { feedbackTone } from "@/lib/ui/feedback-tone";

type Row = Record<string, unknown>;

interface Settings {
  enabled: boolean;
  classicEnabled: boolean;
  naijaEnabled: boolean;
  roomFeeTrc: Record<string, number>;
  tournamentFeeTrc: Record<string, number>;
  tournamentSizes: number[];
  revenueBps: number;
  treasuryBps: number;
  burnBps: number;
  cancelRefundBps: number;
  expiryRefundBps: number;
  abandonedRefundBps: number;
  rentalDurationsDays: number[];
  roomTtlMinutes: number;
  queueTtlSeconds: number;
  turnTimerSeconds: number;
  reconnectGraceSeconds: number;
  tournamentReadyGraceSeconds: number;
}

interface Overview {
  settings: Settings;
  audit: Row[];
  themes: Row[];
  matches: Row[];
  rooms: Row[];
  tournaments: Row[];
  ledgerRefs: Row[];
  queue: Row[];
  suspensions: Row[];
  adminEvents: Row[];
  realValueFlag: boolean;
  featureFlag: boolean;
}

const NUMBER_FIELDS: Array<[keyof Settings, string]> = [
  ["revenueBps", "Revenue (bps)"],
  ["treasuryBps", "Treasury (bps)"],
  ["burnBps", "Burn (bps)"],
  ["cancelRefundBps", "Cancel refund (bps)"],
  ["expiryRefundBps", "Expiry refund (bps)"],
  ["abandonedRefundBps", "Abandoned refund (bps)"],
  ["roomTtlMinutes", "Room TTL (min)"],
  ["queueTtlSeconds", "Queue TTL (s)"],
  ["turnTimerSeconds", "Turn timer (s)"],
  ["reconnectGraceSeconds", "Reconnect grace (s)"],
  ["tournamentReadyGraceSeconds", "Tournament ready grace (s)"],
];

const EDITABLE = [
  "enabled", "classicEnabled", "naijaEnabled", "roomFeeTrc", "tournamentFeeTrc", "tournamentSizes", "revenueBps", "treasuryBps", "burnBps",
  "cancelRefundBps", "expiryRefundBps", "abandonedRefundBps", "rentalDurationsDays", "roomTtlMinutes", "queueTtlSeconds", "turnTimerSeconds",
  "reconnectGraceSeconds", "tournamentReadyGraceSeconds",
];

const when = (v: unknown) => (typeof v === "number" ? new Date(v).toLocaleString() : v ? String(v) : "-");

export function AdminLudoDeskClient() {
  const [data, setData] = useState<Overview | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [roomFees, setRoomFees] = useState("");
  const [tourFees, setTourFees] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [suspendUser, setSuspendUser] = useState("");
  const [suspendReason, setSuspendReason] = useState("");
  const [suspendHours, setSuspendHours] = useState("");
  const [themeJson, setThemeJson] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/ludo", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setData(json as Overview);
        setDraft((json as Overview).settings);
        setRoomFees(JSON.stringify((json as Overview).settings.roomFeeTrc));
        setTourFees(JSON.stringify((json as Overview).settings.tournamentFeeTrc));
      } else setFeedback(json?.error ?? "Could not load Ludo controls.");
    } catch {
      setFeedback("Network error while loading Ludo controls.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(payload: Record<string, unknown>, ok: string): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/ludo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const json = await res.json().catch(() => ({}));
      setFeedback(res.ok ? ok : json?.error ?? "Action failed");
      if (res.ok) await load();
      return res.ok;
    } catch {
      setFeedback("Network error performing Ludo desk action.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const bpsTotal = useMemo(() => (draft ? draft.revenueBps + draft.treasuryBps + draft.burnBps : 0), [draft]);

  async function saveSettings() {
    if (!draft) return;
    let rf: Record<string, number>;
    let tf: Record<string, number>;
    try {
      rf = JSON.parse(roomFees);
      tf = JSON.parse(tourFees);
    } catch {
      setFeedback("Fee tables must be valid JSON, e.g. {\"2\":5,\"3\":5,\"4\":5}.");
      return;
    }
    const next = { ...draft, roomFeeTrc: rf, tournamentFeeTrc: tf } as unknown as Record<string, unknown>;
    const base = data?.settings as unknown as Record<string, unknown>;
    // Send only what changed, so a non-financial edit never needs the platform owner.
    const patch: Record<string, unknown> = {};
    for (const key of EDITABLE) if (JSON.stringify(next[key]) !== JSON.stringify(base[key])) patch[key] = next[key];
    if (Object.keys(patch).length === 0) {
      setFeedback("No changes to save.");
      return;
    }
    await act({ action: "update_settings", patch }, "Settings saved and audited.");
  }

  if (loading && !data) return <LoadingSkeleton rows={6} />;
  if (!data || !draft) return feedback ? <StatusBanner tone={feedbackTone(feedback)} message={feedback} /> : null;

  const card = "trc-sheet space-y-3 rounded-2xl p-5";
  const btn = "rounded-lg border border-[var(--trc-border)] px-3 py-1.5 text-xs font-semibold text-[var(--trc-ink)] disabled:opacity-50";

  return (
    <div className="space-y-6">
      {feedback ? <StatusBanner tone={feedbackTone(feedback)} message={feedback} /> : null}

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--trc-ink)]">Deployment flags</h2>
          <button className={btn} disabled={busy} onClick={() => act({ action: "run_sweep" }, "Sweep finished.")}>
            Run sweep now
          </button>
        </div>
        <p className="text-xs text-[var(--trc-ink-muted)]">
          Feature (<code>TRC_LUDO_ENABLED</code>): <strong>{data.featureFlag ? "on" : "off"}</strong> · Real value (<code>TRC_LUDO_REAL_VALUE</code>):{" "}
          <strong>{data.realValueFlag ? "on" : "off"}</strong>. Fees below are only charged when real value is on; until then rooms, tournaments and
          themes stay free or unavailable. These flags are environment variables, not editable here.
        </p>
        <div className="flex flex-wrap gap-2 text-xs text-[var(--trc-ink-soft)]">
          {data.queue.length === 0 ? <span>Queue empty</span> : data.queue.map((q, i) => <span key={i} className="rounded-lg border border-[var(--trc-border)] px-2 py-1">{String(q.rulesetId)} · {String(q.playerCount)}p · {String(q.queued)} waiting</span>)}
        </div>
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-[var(--trc-ink)]">Rules, fees &amp; allocation</h2>
        <div className="flex flex-wrap gap-4 text-xs text-[var(--trc-ink)]">
          {(["enabled", "classicEnabled", "naijaEnabled"] as const).map((k) => (
            <label key={k} className="flex items-center gap-2">
              <input type="checkbox" checked={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.checked })} />
              {k}
            </label>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {NUMBER_FIELDS.map(([k, label]) => (
            <label key={k} className="text-xs text-[var(--trc-ink-muted)]">
              {label}
              <input type="number" className="trc-field mt-1" value={draft[k] as number} onChange={(e) => setDraft({ ...draft, [k]: Number(e.target.value) })} />
            </label>
          ))}
          <label className="text-xs text-[var(--trc-ink-muted)]">
            Room fee TRC by player count (JSON)
            <input className="trc-field mt-1" value={roomFees} onChange={(e) => setRoomFees(e.target.value)} />
          </label>
          <label className="text-xs text-[var(--trc-ink-muted)]">
            Tournament fee TRC by size (JSON)
            <input className="trc-field mt-1" value={tourFees} onChange={(e) => setTourFees(e.target.value)} />
          </label>
        </div>
        <p className={`text-xs ${bpsTotal === 10_000 ? "text-[var(--trc-mint)]" : "text-red-400"}`}>
          Allocation total {bpsTotal} / 10000 bps (the fee account also receives any rounding remainder).
        </p>
        <p className="text-[11px] text-[var(--trc-ink-muted)]">Fee, refund and allocation fields need the platform owner; others need clan admin.</p>
        <button className={btn} disabled={busy || bpsTotal !== 10_000} onClick={saveSettings}>
          Save settings
        </button>
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-[var(--trc-ink)]">Themes ({data.themes.length})</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-[var(--trc-ink)]">
            <thead className="text-[var(--trc-ink-muted)]">
              <tr><th className="py-1 pr-3">Id</th><th className="pr-3">Name</th><th className="pr-3">Kind</th><th className="pr-3">Price</th><th className="pr-3">Rental</th><th className="pr-3">Starter</th><th className="pr-3">Active</th><th /></tr>
            </thead>
            <tbody>
              {data.themes.map((t) => (
                <tr key={String(t.id)} className="border-t border-[var(--trc-border)]">
                  <td className="py-1 pr-3 font-mono">{String(t.id)}</td>
                  <td className="pr-3">{String(t.name)}</td>
                  <td className="pr-3">{String(t.kind)}</td>
                  <td className="pr-3">{String(t.priceTrc)}</td>
                  <td className="pr-3">{t.rentalPriceTrc == null ? "-" : String(t.rentalPriceTrc)}</td>
                  <td className="pr-3">{t.isFreeStarter ? "yes" : "no"}</td>
                  <td className="pr-3">{t.isActive ? "yes" : "no"}</td>
                  <td>
                    <button className={btn} onClick={() => setThemeJson(JSON.stringify(t, null, 2))}>Edit</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <textarea className="trc-field h-40 w-full font-mono text-xs" placeholder="Theme JSON (choose Edit to load one)" value={themeJson} onChange={(e) => setThemeJson(e.target.value)} />
        <button
          className={btn}
          disabled={busy || !themeJson.trim()}
          onClick={() => {
            try {
              void act({ action: "upsert_theme", theme: JSON.parse(themeJson) }, "Theme saved.");
            } catch {
              setFeedback("Theme JSON is not valid.");
            }
          }}
        >
          Save theme
        </button>
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-[var(--trc-ink)]">Live activity</h2>
        <Table
          title={`Live matches (${data.matches.length})`}
          rows={data.matches}
          cols={["id", "kind", "rulesetId", "playerCount", "turnNumber", "updatedAtMs"]}
          action={(r) => (
            <button className={btn} disabled={busy} onClick={() => act({ action: "cancel_match", matchId: r.id }, "Match abandoned (fees settled per policy).")}>Abandon</button>
          )}
        />
        <Table
          title={`Open rooms (${data.rooms.length})`}
          rows={data.rooms}
          cols={["id", "name", "status", "rulesetId", "playerCount", "feeTrc", "feeState"]}
          action={(r) => (
            <button className={btn} disabled={busy} onClick={() => act({ action: "cancel_room", roomId: r.id }, "Room cancelled.")}>Cancel</button>
          )}
        />
        <Table
          title={`Open tournaments (${data.tournaments.length})`}
          rows={data.tournaments}
          cols={["id", "name", "status", "rulesetId", "size", "feeTrc", "feeState"]}
          action={(r) =>
            r.status === "registration" ? (
              <button className={btn} disabled={busy} onClick={() => act({ action: "cancel_tournament", tournamentId: r.id }, "Tournament cancelled and refunded per policy.")}>Cancel</button>
            ) : null
          }
        />
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-[var(--trc-ink)]">Recent ledger references (revenue, treasury, burn, refunds)</h2>
        <Table title="" rows={data.ledgerRefs} cols={["scopeType", "scopeId", "kind", "amountTrc", "status", "idempotencyKey"]} />
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-[var(--trc-ink)]">Suspensions</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <input className="trc-field" placeholder="User id (uuid)" value={suspendUser} onChange={(e) => setSuspendUser(e.target.value)} />
          <input className="trc-field" placeholder="Reason" value={suspendReason} onChange={(e) => setSuspendReason(e.target.value)} />
          <input className="trc-field" placeholder="Hours (blank = until lifted)" value={suspendHours} onChange={(e) => setSuspendHours(e.target.value)} />
          <button
            className={btn}
            disabled={busy}
            onClick={() => act({ action: "suspend", userId: suspendUser.trim(), reason: suspendReason, hours: suspendHours ? Number(suspendHours) : undefined }, "User suspended from Ludo.")}
          >
            Suspend
          </button>
        </div>
        <Table
          title=""
          rows={data.suspensions}
          cols={["user_id", "reason", "suspended_at", "until_at"]}
          action={(r) => (
            <button className={btn} disabled={busy} onClick={() => act({ action: "unsuspend", userId: r.user_id }, "Suspension lifted.")}>Lift</button>
          )}
        />
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-[var(--trc-ink)]">Audit trail</h2>
        <Table title="Admin actions" rows={data.adminEvents} cols={["created_at", "event_type", "actor_user_id", "entity_id"]} />
        <Table title="Settings changes" rows={data.audit.map((a) => ({ ...a, changedAt: when(a.changedAtMs), after: JSON.stringify(a.after).slice(0, 120) }))} cols={["changedAt", "changedBy", "after"]} />
      </section>
    </div>
  );
}

function Table({ title, rows, cols, action }: { title: string; rows: Row[]; cols: string[]; action?: (r: Row & { id?: string }) => React.ReactNode }) {
  return (
    <div className="space-y-1">
      {title ? <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--trc-ink-muted)]">{title}</h3> : null}
      {rows.length === 0 ? (
        <p className="text-xs text-[var(--trc-ink-muted)]">Nothing here.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-[var(--trc-ink)]">
            <thead className="text-[var(--trc-ink-muted)]">
              <tr>
                {cols.map((c) => <th key={c} className="py-1 pr-3">{c}</th>)}
                {action ? <th /> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-[var(--trc-border)]">
                  {cols.map((c) => (
                    <td key={c} className="max-w-[16rem] truncate py-1 pr-3 font-mono">
                      {c.endsWith("Ms") || c.endsWith("_at") ? when(r[c]) : String(r[c] ?? "-")}
                    </td>
                  ))}
                  {action ? <td>{action(r)}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
