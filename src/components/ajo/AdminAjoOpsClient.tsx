"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Coins,
  Play,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { AjoCard, GoldButton, NavyButton } from "./DesignSystem";
import { ajoFetch, formatShortDate, formatTrcAmount } from "./api";
import type {
  AjoWorkerRunSummary,
  FinancialReconciliationReport,
  OpsAuditRecord,
  OpsRoomRiskItem,
  RestrictionAppeal,
} from "@/lib/ajo/types";

interface OpsConsolePayload {
  reconciliation: FinancialReconciliationReport;
  riskRadar: OpsRoomRiskItem[];
  appeals: RestrictionAppeal[];
  auditLogs: OpsAuditRecord[];
  workerRuns: AjoWorkerRunSummary[];
}

export function AdminAjoOpsClient({ canAdminIntervene = false }: { canAdminIntervene?: boolean }) {
  const [data, setData] = useState<OpsConsolePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [targetUserId, setTargetUserId] = useState("");
  const [restrictReason, setRestrictReason] = useState("");
  const [severity, setSeverity] = useState<"YELLOW" | "RED">("YELLOW");
  const [prevCoins, setPrevCoins] = useState(10000);
  const [appealNotes, setAppealNotes] = useState<Record<string, string>>({});
  const [identityTargetUserId, setIdentityTargetUserId] = useState("");
  const [identityReason, setIdentityReason] = useState("");
  const [identityBusy, setIdentityBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await ajoFetch<OpsConsolePayload>("/ops");
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load TRC Ajo Operations Console."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function runSweep() {
    setError(null);
    setNotice(null);
    try {
      const res = await ajoFetch<{ summary: AjoWorkerRunSummary }>(
        "/process-due",
        { method: "POST", body: {} }
      );
      setNotice(
        `Worker sweep ran (live=${res.summary.liveFinancialsEnabled}): checked ${res.summary.dueChecked}, collected ${res.summary.collectedCount}.`
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sweep trigger failed.");
    }
  }

  async function resolveAppeal(
    appealId: string,
    decision: "APPROVED" | "REJECTED"
  ) {
    setError(null);
    try {
      await ajoFetch("/ops", {
        method: "POST",
        body: {
          action: "RESOLVE_APPEAL",
          appealId,
          decision,
          resolutionNotes:
            appealNotes[appealId] || `Reviewed and ${decision.toLowerCase()} by TRC Ops.`,
        },
      });
      setNotice(`Appeal ${decision} & audit log persisted.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Appeal decision failed.");
    }
  }

  async function decidePlatformIdentity(status: "VERIFIED" | "REJECTED") {
    const targetUserId = identityTargetUserId.trim();
    const reason = identityReason.trim();
    if (!targetUserId || !reason) {
      setError("Enter the member's TRC user ID and a mandatory review reason.");
      return;
    }
    setError(null);
    setNotice(null);
    setIdentityBusy(true);
    try {
      await ajoFetch("/ops", {
        method: "POST",
        body: {
          action: "ATTEST_VERIFICATION",
          targetUserId,
          status,
          source: "TRC_ADMIN",
          reason,
        },
      });
      setNotice(
        status === "VERIFIED"
          ? "Identity verified. This result now applies across Connections, Ajo and Trader; Trader still needs finance approval."
          : "Platform identity review rejected and recorded across TRC."
      );
      setIdentityReason("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record platform identity decision.");
    } finally {
      setIdentityBusy(false);
    }
  }

  async function applyRestriction(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await ajoFetch("/ops", {
        method: "POST",
        body: {
          action: "RESTRICT_USER",
          targetUserId,
          severity,
          reason: restrictReason,
          previousCommitmentCoins: prevCoins,
        },
      });
      setNotice(`${severity} Marker applied and logged.`);
      setTargetUserId("");
      setRestrictReason("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to apply restriction.");
    }
  }

  async function interveneRoom(roomId: string, mode: "FREEZE" | "RESUME") {
    setError(null);
    try {
      await ajoFetch("/ops", {
        method: "POST",
        body: {
          action: "ROOM_INTERVENE",
          roomId,
          mode,
          justification: `Ops risk review (${mode})`,
        },
      });
      setNotice(`Room ${mode.toLowerCase()} applied.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Intervention failed.");
    }
  }

  if (loading && !data) {
    return (
      <div className="trc-ajo-scope h-48 animate-pulse rounded-2xl bg-[#0E1729]" />
    );
  }

  return (
    <div className="trc-ajo-scope space-y-5 rounded-3xl border border-[#1E293B] bg-[#070D19] p-4 sm:p-6 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-black uppercase tracking-wider text-[#D4AF37]">
            Restricted · Clan Admin & Finance Audit
          </p>
          <h2 className="text-xl font-black text-white">
            Ajo Financial Reconciliation, Risk Radar & Intervention Desk
          </h2>
        </div>
        <div className="flex gap-2">
          <NavyButton onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </NavyButton>
          <GoldButton onClick={() => void runSweep()}>
            <Play className="h-3.5 w-3.5" /> Run Collection Sweep
          </GoldButton>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-xs text-emerald-200">
          {notice}
        </div>
      ) : null}

      {canAdminIntervene ? (
        <AjoCard className="space-y-3">
          <div>
            <p className="text-[11px] font-black uppercase tracking-wider text-[#D4AF37]">
              Platform Identity · Admin Fallback
            </p>
            <h3 className="mt-1 text-sm font-extrabold text-white">
              Verify a member across Connections, Ajo and Trader
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Use only when Didit is unavailable or the automated review needs human intervention. This is an account-level identity decision, not an Ajo participation decision or Trader application approval. A reason is recorded in the shared identity audit.
            </p>
          </div>
          <input
            value={identityTargetUserId}
            onChange={(e) => setIdentityTargetUserId(e.target.value)}
            placeholder="Target TRC user UUID"
            className="w-full rounded-lg border border-slate-700 bg-[#070D19] px-3 py-2 text-sm text-white"
          />
          <textarea
            value={identityReason}
            onChange={(e) => setIdentityReason(e.target.value)}
            placeholder="Mandatory review reason and what evidence was checked"
            rows={3}
            className="w-full rounded-lg border border-slate-700 bg-[#070D19] px-3 py-2 text-sm text-white"
          />
          <div className="flex flex-wrap gap-2">
            <GoldButton
              disabled={identityBusy}
              onClick={() => void decidePlatformIdentity("VERIFIED")}
              className="!min-h-9"
            >
              Verify across TRC
            </GoldButton>
            <NavyButton
              disabled={identityBusy}
              onClick={() => void decidePlatformIdentity("REJECTED")}
              className="!min-h-9"
            >
              Reject identity
            </NavyButton>
          </div>
        </AjoCard>
      ) : null}

      {data?.reconciliation ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <AjoCard>
            <p className="text-[11px] text-slate-400 font-bold uppercase">
              Subledger Balance Status
            </p>
            <p className="mt-1 text-lg font-black flex items-center gap-1.5 text-emerald-300">
              {data.reconciliation.isBalanced ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-rose-400" />
              )}
              {data.reconciliation.isBalanced ? "BALANCED (0 Drift)" : "IMBALANCE"}
            </p>
            <p className="text-[11px] text-slate-400">
              {data.reconciliation.totalTransactions} txns ·{" "}
              {data.reconciliation.adapterMode}
            </p>
          </AjoCard>
          <AjoCard>
            <p className="text-[11px] text-slate-400 font-bold uppercase">
              3% Fee Revenue
            </p>
            <p className="mt-1 text-lg font-black text-[#F5D061] flex items-center gap-1.5">
              <Coins className="h-4 w-4" />
              {formatTrcAmount(data.reconciliation.totalTrcFeeCollectedCoins)}
            </p>
          </AjoCard>
          <AjoCard>
            <p className="text-[11px] text-slate-400 font-bold uppercase">
              Active Cycle Exposure
            </p>
            <p className="mt-1 text-lg font-black text-white">
              {formatTrcAmount(data.reconciliation.totalActivePoolCoins)}
            </p>
          </AjoCard>
          <AjoCard>
            <p className="text-[11px] text-slate-400 font-bold uppercase">
              Underfunded Payout Holds
            </p>
            <p className="mt-1 text-lg font-black text-amber-300">
              {data.reconciliation.underfundedSlotsCount}
            </p>
          </AjoCard>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <AjoCard className="space-y-3">
          <div className="flex items-center gap-2 text-[#F5D061]">
            <Activity className="h-4 w-4" />
            <h3 className="text-sm font-extrabold text-white">
              Ops Room Risk Radar
            </h3>
          </div>
          <div className="space-y-2 text-xs">
            {(data?.riskRadar ?? []).map((r) => (
              <div
                key={r.roomId}
                className="rounded-xl border border-slate-800 bg-[#070D19] p-3 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <p className="font-bold text-white">
                    {r.roomName} · Cycle #{r.cycleNumber}
                  </p>
                  <p className="text-slate-400">
                    Overdue: {r.overdueObligationsCount} · Holds: {r.underfundedHoldCount} ·
                    Risk: <strong className="text-white">{r.riskLevel}</strong>
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <NavyButton
                    onClick={() => void interveneRoom(r.roomId, "FREEZE")}
                    className="!min-h-8 !text-xs"
                  >
                    Freeze
                  </NavyButton>
                  <NavyButton
                    onClick={() => void interveneRoom(r.roomId, "RESUME")}
                    className="!min-h-8 !text-xs"
                  >
                    Resume
                  </NavyButton>
                </div>
              </div>
            ))}
          </div>
        </AjoCard>

        <AjoCard className="space-y-3">
          <div className="flex items-center gap-2 text-[#F5D061]">
            <ShieldAlert className="h-4 w-4" />
            <h3 className="text-sm font-extrabold text-white">
              Appeals & Restriction Desk
            </h3>
          </div>
          <div className="space-y-2 text-xs">
            {(data?.appeals ?? [])
              .filter((a) => a.status === "PENDING")
              .map((ap) => (
                <div
                  key={ap.id}
                  className="rounded-xl border border-slate-800 bg-[#070D19] p-3 space-y-2"
                >
                  <p className="font-bold text-white">
                    Appeal {ap.id.slice(0, 8)} · User {ap.userId.slice(0, 8)}
                  </p>
                  <p className="text-slate-300">{ap.statement}</p>
                  <input
                    value={appealNotes[ap.id] ?? ""}
                    onChange={(e) =>
                      setAppealNotes((prev) => ({
                        ...prev,
                        [ap.id]: e.target.value,
                      }))
                    }
                    placeholder="Mandatory Ops resolution justification..."
                    className="w-full rounded-lg border border-slate-700 bg-[#0E1729] px-2.5 py-1.5 text-white"
                  />
                  <div className="flex gap-2">
                    <GoldButton
                      onClick={() => void resolveAppeal(ap.id, "APPROVED")}
                      className="!min-h-8"
                    >
                      Approve & Lift
                    </GoldButton>
                    <NavyButton
                      onClick={() => void resolveAppeal(ap.id, "REJECTED")}
                      className="!min-h-8"
                    >
                      Reject
                    </NavyButton>
                  </div>
                </div>
              ))}
          </div>

          <form
            onSubmit={applyRestriction}
            className="border-t border-slate-800 pt-3 space-y-2 text-xs"
          >
            <p className="font-bold text-slate-300">Apply Direct Marker</p>
            <input
              required
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              placeholder="Target TRC User UUID"
              className="w-full rounded-lg border border-slate-700 bg-[#070D19] px-2.5 py-1.5 text-white"
            />
            <div className="flex gap-2">
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as "YELLOW" | "RED")}
                className="rounded-lg border border-slate-700 bg-[#070D19] px-2.5 py-1.5 text-white"
              >
                <option value="YELLOW">YELLOW Ceiling</option>
                <option value="RED">RED Default</option>
              </select>
              <input
                type="number"
                value={prevCoins}
                onChange={(e) => setPrevCoins(Number(e.target.value))}
                className="w-32 rounded-lg border border-slate-700 bg-[#070D19] px-2.5 py-1.5 text-white"
              />
            </div>
            <input
              required
              value={restrictReason}
              onChange={(e) => setRestrictReason(e.target.value)}
              placeholder="Mandatory audit reason"
              className="w-full rounded-lg border border-slate-700 bg-[#070D19] px-2.5 py-1.5 text-white"
            />
            <NavyButton type="submit" className="w-full">
              Apply Audited Restriction
            </NavyButton>
          </form>
        </AjoCard>
      </div>

      <AjoCard className="space-y-2.5">
        <h3 className="text-sm font-extrabold text-white">
          Immutable Operations Audit Trail & Scheduled Worker Runs
        </h3>
        <div className="grid gap-3 md:grid-cols-2 text-xs">
          <div className="space-y-1.5">
            <p className="font-bold text-[#F5D061]">Latest Ops Audit Entries</p>
            {(data?.auditLogs ?? []).slice(0, 8).map((log) => (
              <div key={log.id} className="rounded-lg bg-[#070D19] p-2">
                <p className="font-bold text-white">
                  {log.action} → {log.targetType} {log.targetId.slice(0, 8)}
                </p>
                <p className="text-slate-400">
                  {log.justification} · {formatShortDate(log.createdAt)}
                </p>
              </div>
            ))}
          </div>
          <div className="space-y-1.5">
            <p className="font-bold text-[#F5D061]">Recent Cron Worker Sweeps</p>
            {(data?.workerRuns ?? []).slice(0, 8).map((run) => (
              <div key={run.id} className="rounded-lg bg-[#070D19] p-2">
                <p className="font-bold text-white">
                  {run.triggerSource} · due:{run.dueChecked} paid:{run.collectedCount}
                </p>
                <p className="text-slate-400">
                  Live: {run.liveFinancialsEnabled ? "ON" : "OFF"} ·{" "}
                  {formatShortDate(run.startedAt)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </AjoCard>
    </div>
  );
}
