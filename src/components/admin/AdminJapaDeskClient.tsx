"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EmptyState, LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import { feedbackTone } from "@/lib/ui/feedback-tone";

type Report = {
  id: string;
  category: string;
  summary: string;
  city_id: string | null;
  status: string;
  staff_note: string | null;
  created_at: string;
};
type Suspension = {
  id: string;
  username: string | null;
  suspended_until: string;
  suspension_reason: string | null;
};
type TelemetryRow = { event_name: string; events: number; players: number };

const STATUS_OPTIONS = ["new", "triaged", "resolved", "dismissed"] as const;
const FIELD =
  "min-h-11 w-full rounded-xl border border-white/20 bg-white/5 px-3 text-sm text-[var(--trc-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--trc-mint)]";
const BUTTON =
  "min-h-11 rounded-xl bg-[var(--trc-mint)] px-4 text-sm font-bold text-black disabled:cursor-not-allowed disabled:opacity-50";

async function api<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; data: T & { error?: string } }> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  return { ok: res.ok, data };
}

export function AdminJapaDeskClient() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("new");
  const [reports, setReports] = useState<Report[]>([]);
  const [suspensions, setSuspensions] = useState<Suspension[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetryRow[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [username, setUsername] = useState("");
  const [days, setDays] = useState("7");
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [fb, sn, tm] = await Promise.all([
        api<{ reports: Report[] }>(`/api/admin/japa/feedback?status=${statusFilter}`),
        api<{ suspensions: Suspension[] }>("/api/admin/japa/sanctions"),
        api<{ summary: TelemetryRow[] }>("/api/admin/japa/telemetry?days=7"),
      ]);
      if (!fb.ok) setMessage(fb.data.error ?? "Could not load feedback.");
      setReports(fb.data.reports ?? []);
      setSuspensions(sn.data.suspensions ?? []);
      setTelemetry(tm.data.summary ?? []);
    } catch {
      setMessage("Network error while loading the JAPA desk.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(task: () => Promise<{ ok: boolean; data: { error?: string } }>, success: string): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    try {
      const result = await task();
      setMessage(result.ok ? success : result.data.error ?? "That did not work.");
      if (result.ok) await load();
      return result.ok;
    } catch {
      setMessage("Network error. Nothing was changed.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function handleReport(id: string, status: string) {
    void run(
      () =>
        api(`/api/admin/japa/feedback/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status, staffNote: notes[id] ?? "" }),
        }),
      `Marked ${status}.`,
    );
  }

  function handleSuspend(event: FormEvent) {
    event.preventDefault();
    void run(
      () =>
        api("/api/admin/japa/sanctions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, days: Number(days), reason }),
        }),
      "JAPA access paused. The action is in the audit log.",
    ).then((ok) => {
      if (!ok) return;
      setUsername("");
      setReason("");
    });
  }

  function handleLift(id: string) {
    void run(() => api(`/api/admin/japa/sanctions?playerId=${id}`, { method: "DELETE" }), "Suspension lifted.");
  }

  if (loading && reports.length === 0 && suspensions.length === 0) return <LoadingSkeleton rows={6} />;

  return (
    <div className="space-y-8">
      {message ? <StatusBanner tone={feedbackTone(message)} message={message} /> : null}

      <section aria-labelledby="japa-feedback" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="japa-feedback" className="text-lg font-extrabold">
            Player feedback
          </h2>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-[var(--trc-ink-muted)]">Show</span>
            <select className={`${FIELD} w-auto`} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>
        {reports.length === 0 ? (
          <EmptyState title="Nothing here" description={`No feedback marked ${statusFilter}.`} />
        ) : (
          <ul className="space-y-3">
            {reports.map((report) => (
              <li key={report.id} className="trc-sheet space-y-3 rounded-2xl p-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--trc-ink-muted)]">
                  <span className="rounded-full bg-white/10 px-2 py-0.5 font-semibold uppercase">{report.category.replace("_", " ")}</span>
                  {report.city_id ? <span>{report.city_id}</span> : null}
                  <span>{new Date(report.created_at).toLocaleString("en-GB")}</span>
                </div>
                <p className="text-sm">{report.summary}</p>
                <label className="block text-xs text-[var(--trc-ink-muted)]">
                  Staff note
                  <input
                    className={`${FIELD} mt-1`}
                    maxLength={1000}
                    value={notes[report.id] ?? report.staff_note ?? ""}
                    onChange={(e) => setNotes((n) => ({ ...n, [report.id]: e.target.value }))}
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  {STATUS_OPTIONS.filter((s) => s !== report.status).map((s) => (
                    <button key={s} type="button" disabled={busy} onClick={() => handleReport(report.id, s)} className="min-h-11 rounded-xl border border-white/25 px-3 text-sm font-semibold disabled:opacity-50">
                      Mark {s}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="japa-sanctions" className="space-y-3">
        <h2 id="japa-sanctions" className="text-lg font-extrabold">
          Pause a member&apos;s JAPA access
        </h2>
        <p className="text-sm text-[var(--trc-ink-muted)]">
          Only JAPA is paused, and only until the date you set. The member sees the end date, not your reason. Every action is audited.
        </p>
        <form onSubmit={handleSuspend} className="trc-sheet grid gap-3 rounded-2xl p-4 sm:grid-cols-[1fr_8rem]">
          <label className="text-xs text-[var(--trc-ink-muted)]">
            TRC username
            <input className={`${FIELD} mt-1`} value={username} onChange={(e) => setUsername(e.target.value)} required />
          </label>
          <label className="text-xs text-[var(--trc-ink-muted)]">
            Days (1–365)
            <input className={`${FIELD} mt-1`} type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} required />
          </label>
          <label className="text-xs text-[var(--trc-ink-muted)] sm:col-span-2">
            Reason (staff only)
            <input className={`${FIELD} mt-1`} minLength={4} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} required />
          </label>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busy || !username.trim() || reason.trim().length < 4} className={BUTTON}>
              Pause access
            </button>
          </div>
        </form>

        {suspensions.length === 0 ? (
          <EmptyState title="No active pauses" description="Nobody is currently paused from JAPA." />
        ) : (
          <ul className="space-y-2">
            {suspensions.map((s) => (
              <li key={s.id} className="trc-sheet flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-sm">
                <div>
                  <p className="font-semibold">@{s.username ?? "unknown"} until {new Date(s.suspended_until).toLocaleDateString("en-GB")}</p>
                  <p className="text-[var(--trc-ink-muted)]">{s.suspension_reason}</p>
                </div>
                <button type="button" disabled={busy} onClick={() => handleLift(s.id)} className="min-h-11 rounded-xl border border-white/25 px-3 font-semibold disabled:opacity-50">
                  Lift pause
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="japa-telemetry" className="space-y-3">
        <h2 id="japa-telemetry" className="text-lg font-extrabold">
          Opt-in performance events, last 7 days
        </h2>
        {telemetry.length === 0 ? (
          <EmptyState title="No events yet" description="Only members who switch telemetry on in JAPA settings appear here." />
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-[var(--trc-ink-muted)]">
              <tr>
                <th scope="col" className="py-2">Event</th>
                <th scope="col" className="py-2 text-right">Events</th>
                <th scope="col" className="py-2 text-right">Members</th>
              </tr>
            </thead>
            <tbody>
              {telemetry.map((row) => (
                <tr key={row.event_name} className="border-t border-white/10">
                  <td className="py-2 font-mono text-xs">{row.event_name}</td>
                  <td className="py-2 text-right tabular-nums">{row.events}</td>
                  <td className="py-2 text-right tabular-nums">{row.players}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}