"use client";

import { useCallback, useEffect, useState } from "react";

interface AdminSettings {
  tournamentsEnabled: boolean;
  paidEntryEnabled: boolean;
  payoutsEnabled: boolean;
  complianceApproved: boolean;
  allowedJurisdictions: string[];
  platformFeeBps: number;
  defaultResponseDeadlineSeconds: number;
  reconnectGraceSeconds: number;
  spectatorBroadcastDelaySeconds: number;
}

interface AdminMetrics {
  totalTournaments: number;
  activeTournaments: number;
  upcomingTournaments: number;
  completedTournaments: number;
  cancelledTournaments: number;
  freeTournaments: number;
  coinEntryDrafts: number;
  grossConfirmedEntryCoins: number;
  platformFeesCollectedCoins: number;
  settledWinningsCoins: number;
  refundedCoins: number;
  openDisputes: number;
}

interface AdminTournamentRow {
  id: string;
  publicSlug: string;
  title: string;
  organizerDisplayName: string;
  status: string;
  competitiveMode: string;
  matchFormat: number;
  entryType: string;
  entryFeeCoins: number;
  platformFeeBpsSnapshot: number;
  registeredCount: number;
  maxCapacity: number;
  settlementStatus: string;
  auditCount: number;
  createdAtIso: string;
}

interface AdminDisputeRow {
  id: string;
  tournamentId: string;
  matchId: string | null;
  raisedBy: string;
  category: string;
  reason: string;
  status: string;
  resolutionNote: string | null;
  createdAtIso: string;
}

interface AdminOverview {
  settings: AdminSettings;
  metrics: AdminMetrics;
  tournaments: AdminTournamentRow[];
  disputes: AdminDisputeRow[];
  recentLedgerRefs: Array<{
    id: string;
    tournamentId: string;
    kind: string;
    amountTrc: number;
    status: string;
    createdAtIso: string;
  }>;
}

const cardClass =
  "rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-1)] p-4";
const inputClass =
  "w-full rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-2)] px-3 py-2 text-sm text-[var(--trc-ink)]";
const btnClass =
  "rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-2)] px-3 py-2 text-sm font-semibold text-[var(--trc-ink)] hover:border-[var(--trc-blue)] disabled:opacity-50 cursor-pointer";

export function QuizArenaAdminClient() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [feeBpsDraft, setFeeBpsDraft] = useState("1000");
  const [delayDraft, setDelayDraft] = useState("0");
  const [tournamentsEnabledDraft, setTournamentsEnabledDraft] = useState(true);
  const [grantUserId, setGrantUserId] = useState("");
  const [grantOutfitId, setGrantOutfitId] = useState("");
  const [grantNameplateId, setGrantNameplateId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/quiz-arena", { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json?.error ?? "Unable to load Quiz Arena operations desk (staff required).");
      return;
    }
    const overview = json as AdminOverview;
    setError(null);
    setData(overview);
    setFeeBpsDraft(String(overview.settings.platformFeeBps));
    setDelayDraft(String(overview.settings.spectatorBroadcastDelaySeconds));
    setTournamentsEnabledDraft(overview.settings.tournamentsEnabled);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const postAction = async (payload: Record<string, unknown>, okMessage: string) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/quiz-arena", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      setFeedback(res.ok ? okMessage : json?.error ?? "Request failed.");
      if (res.ok) await load();
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <p role="alert" className="text-sm text-[var(--trc-flame)]">
        {error}
      </p>
    );
  }
  if (!data) {
    return <p className="text-sm text-[var(--trc-ink-muted)]">Loading Quiz Arena metrics...</p>;
  }

  return (
    <div data-testid="quiz-arena-admin-desk" className="space-y-6">
      {feedback && (
        <div
          role="status"
          className="rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-2)] px-4 py-2.5 text-sm text-[var(--trc-ink)]"
        >
          {feedback}
        </div>
      )}

      {/* Compliance Gate Notice */}
      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-100">
        <strong className="font-bold">Monetisation &amp; Compliance Gate Status:</strong>{" "}
        Paid Entry: <span className="font-mono">{String(data.settings.paidEntryEnabled)}</span> ·
        Payouts: <span className="font-mono">{String(data.settings.payoutsEnabled)}</span> ·
        Compliance Approved:{" "}
        <span className="font-mono">{String(data.settings.complianceApproved)}</span>.
        Server environment flags (<code className="font-mono">QUIZ_TOURNAMENT_PAID_ENTRY_ENABLED</code>,{" "}
        <code className="font-mono">QUIZ_TOURNAMENT_PAYOUTS_ENABLED</code>,{" "}
        <code className="font-mono">QUIZ_TOURNAMENT_COMPLIANCE_APPROVED</code>) fail closed unless all approvals &amp; LSLGA classification clearances are enabled.
      </div>

      {/* Metrics Overview */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Total Tournaments", value: data.metrics.totalTournaments },
          { label: "Live / Upcoming", value: `${data.metrics.activeTournaments} / ${data.metrics.upcomingTournaments}` },
          { label: "Completed / Cancelled", value: `${data.metrics.completedTournaments} / ${data.metrics.cancelledTournaments}` },
          { label: "Free vs Coin Drafts", value: `${data.metrics.freeTournaments} / ${data.metrics.coinEntryDrafts}` },
          { label: "Confirmed Entry Escrow", value: `${data.metrics.grossConfirmedEntryCoins.toLocaleString()} TRC` },
          { label: "Platform Fees Collected", value: `${data.metrics.platformFeesCollectedCoins.toLocaleString()} TRC` },
          { label: "Settled Winnings / Refunds", value: `${data.metrics.settledWinningsCoins.toLocaleString()} / ${data.metrics.refundedCoins.toLocaleString()}` },
          { label: "Open Disputes", value: data.metrics.openDisputes },
        ].map((item) => (
          <div key={item.label} className={cardClass}>
            <div className="text-xs text-[var(--trc-ink-muted)]">{item.label}</div>
            <div className="mt-1 text-lg font-bold text-[var(--trc-ink)]">{item.value}</div>
          </div>
        ))}
      </section>

      {/* Platform Fee & Feature Configuration */}
      <section className={`${cardClass} space-y-4`}>
        <h2 className="text-base font-bold text-[var(--trc-ink)]">
          Tournament Governance &amp; Commission Configuration
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-[var(--trc-ink-muted)] mb-1">
              Platform Commission (bps, 1000 = 10%, max 5000)
            </label>
            <input
              type="number"
              min={0}
              max={5000}
              value={feeBpsDraft}
              onChange={(e) => setFeeBpsDraft(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--trc-ink-muted)] mb-1">
              Spectator Broadcast Delay (seconds, 0–60)
            </label>
            <input
              type="number"
              min={0}
              max={60}
              value={delayDraft}
              onChange={(e) => setDelayDraft(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex items-end gap-2">
            <label className="flex items-center gap-2 text-sm text-[var(--trc-ink)]">
              <input
                type="checkbox"
                checked={tournamentsEnabledDraft}
                onChange={(e) => setTournamentsEnabledDraft(e.target.checked)}
              />
              Free Multiplayer Tournaments Enabled
            </label>
          </div>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void postAction(
              {
                action: "update_settings",
                platformFeeBps: Number(feeBpsDraft),
                spectatorBroadcastDelaySeconds: Number(delayDraft),
                tournamentsEnabled: tournamentsEnabledDraft,
              },
              "Updated audited Quiz Arena tournament governance settings (existing locked terms unchanged)."
            )
          }
          className={btnClass}
        >
          Save Audited Governance Settings
        </button>
      </section>

      {/* Disputes Queue */}
      <section className={`${cardClass} space-y-3`}>
        <h2 className="text-base font-bold text-[var(--trc-ink)]">
          Disputes &amp; Settlement Holds ({data.disputes.length})
        </h2>
        {data.disputes.length === 0 ? (
          <p className="text-xs text-[var(--trc-ink-muted)]">No open disputes reported.</p>
        ) : (
          <div className="space-y-2">
            {data.disputes.map((d) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-2)] p-3 text-xs"
              >
                <div>
                  <div className="font-bold text-[var(--trc-ink)]">
                    [{d.status.toUpperCase()}] {d.category} — Tournament {d.tournamentId}
                  </div>
                  <div className="text-[var(--trc-ink-muted)] mt-0.5">{d.reason}</div>
                </div>
                {(d.status === "open" || d.status === "investigating") && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void postAction(
                          { action: "resolve_dispute", disputeId: d.id, status: "dismissed" },
                          "Dispute dismissed."
                        )
                      }
                      className={btnClass}
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void postAction(
                          { action: "resolve_dispute", disputeId: d.id, status: "refunded" },
                          "Dispute marked for refund."
                        )
                      }
                      className={btnClass}
                    >
                      Approve Refund
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Cosmetic Entitlement Grant */}
      <section className={`${cardClass} space-y-3`}>
        <h2 className="text-base font-bold text-[var(--trc-ink)]">
          Authorised Cosmetic Entitlement Grant
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            placeholder="Target User UUID"
            value={grantUserId}
            onChange={(e) => setGrantUserId(e.target.value)}
            className={inputClass}
          />
          <input
            type="text"
            placeholder="Outfit ID (e.g. royal-purple-studio)"
            value={grantOutfitId}
            onChange={(e) => setGrantOutfitId(e.target.value)}
            className={inputClass}
          />
          <input
            type="text"
            placeholder="Nameplate ID (e.g. sovereign-prism)"
            value={grantNameplateId}
            onChange={(e) => setGrantNameplateId(e.target.value)}
            className={inputClass}
          />
        </div>
        <button
          type="button"
          disabled={busy || !grantUserId.trim()}
          onClick={() =>
            void postAction(
              {
                action: "grant_cosmetic",
                userId: grantUserId.trim(),
                ...(grantOutfitId.trim() ? { outfitId: grantOutfitId.trim() } : {}),
                ...(grantNameplateId.trim() ? { nameplateId: grantNameplateId.trim() } : {}),
              },
              "Granted official Quiz Arena studio cosmetic entitlement."
            )
          }
          className={btnClass}
        >
          Grant Server Cosmetic
        </button>
      </section>

      {/* Tournaments Directory Table */}
      <section className={`${cardClass} space-y-3 overflow-x-auto`}>
        <h2 className="text-base font-bold text-[var(--trc-ink)]">
          Recent Tournaments &amp; Audit Counts ({data.tournaments.length})
        </h2>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--trc-border)] text-[var(--trc-ink-muted)]">
            <tr>
              <th className="py-2 pr-3">Title</th>
              <th className="py-2 pr-3">Host</th>
              <th className="py-2 pr-3">Mode</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 pr-3">Entrants</th>
              <th className="py-2 pr-3">Fee Bps</th>
              <th className="py-2 pr-3">Settlement</th>
              <th className="py-2 pr-3">Audit</th>
            </tr>
          </thead>
          <tbody>
            {data.tournaments.map((t) => (
              <tr key={t.id} className="border-b border-[var(--trc-border)]/40">
                <td className="py-2 pr-3 font-semibold text-[var(--trc-ink)]">{t.title}</td>
                <td className="py-2 pr-3">{t.organizerDisplayName}</td>
                <td className="py-2 pr-3">{t.competitiveMode} ({t.matchFormat}P)</td>
                <td className="py-2 pr-3">{t.status}</td>
                <td className="py-2 pr-3">{t.registeredCount}/{t.maxCapacity}</td>
                <td className="py-2 pr-3">{t.platformFeeBpsSnapshot} bps</td>
                <td className="py-2 pr-3">{t.settlementStatus}</td>
                <td className="py-2 pr-3">{t.auditCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
