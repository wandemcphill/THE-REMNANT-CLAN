"use client";

import { useCallback, useEffect, useState } from "react";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { formatTrcCoin } from "@/lib/finance/money";
import {
  canPostArenaPrizePayout,
  canUnwindArenaPrizeReserve,
  type ArenaPrizeAwaitingRow,
} from "@/lib/finance/arena-prize-desk";

type SettlementRow = {
  id: string;
  external_reference: string;
  projected_ngn: number | string;
  reconciled_ngn: number | string;
  status: string;
  reconciled_at: string | null;
  notes: string | null;
};

type OpenMatchRow = {
  id: string;
  game_type: string;
  status: string;
  round: number;
};

type SourceAccountRow = {
  code: string;
  account_kind: string;
};

export function ArenaPrizeReconcileDesk() {
  const [rows, setRows] = useState<ArenaPrizeAwaitingRow[]>([]);
  const [settlements, setSettlements] = useState<SettlementRow[]>([]);
  const [openMatches, setOpenMatches] = useState<OpenMatchRow[]>([]);
  const [sourceAccounts, setSourceAccounts] = useState<SourceAccountRow[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [msgTone, setMsgTone] = useState<"info" | "success" | "error">("info");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Reconcile settlement state
  const [reconcileSettlementId, setReconcileSettlementId] = useState("");
  const [reconcileNgn, setReconcileNgn] = useState("");
  const [reconcileRef, setReconcileRef] = useState("");
  const [reconcileBusy, setReconcileBusy] = useState(false);

  // Reserve Arena prize state
  const [reserveMatchId, setReserveMatchId] = useState("");
  const [reserveSettlementId, setReserveSettlementId] = useState("");
  const [reserveTrc, setReserveTrc] = useState("");
  const [reserveSource, setReserveSource] = useState("platform:trc_coin:treasury");
  const [reserveBusy, setReserveBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [payoutsRes, reservesRes] = await Promise.all([
        fetch("/api/finance/arena/prize-payouts", { method: "GET" }),
        fetch("/api/finance/arena/prize-reserves", { method: "GET" }),
      ]);
      const payoutsBody = (await payoutsRes.json().catch(() => ({}))) as {
        error?: string;
        awaiting?: ArenaPrizeAwaitingRow[];
      };
      if (!payoutsRes.ok) {
        setLoadError(payoutsBody.error || `Load failed (${payoutsRes.status})`);
        setRows([]);
        return;
      }
      setRows(payoutsBody.awaiting || []);

      if (reservesRes.ok) {
        const reservesBody = (await reservesRes.json().catch(() => ({}))) as {
          settlements?: SettlementRow[];
          openMatches?: OpenMatchRow[];
          sourceAccounts?: SourceAccountRow[];
        };
        setSettlements(reservesBody.settlements ?? []);
        setOpenMatches(reservesBody.openMatches ?? []);
        const accounts = reservesBody.sourceAccounts ?? [];
        setSourceAccounts(accounts);
        if (accounts.length > 0) {
          setReserveSource((prev) =>
            accounts.some((a) => a.code === prev) ? prev : accounts[0].code
          );
        }
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Load failed");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function postPayout(row: ArenaPrizeAwaitingRow) {
    const gate = canPostArenaPrizePayout(row);
    if (!gate.ok) {
      setMsgTone("error");
      setMsg(gate.reason);
      return;
    }
    setBusyId(row.reserveId);
    setMsg(null);
    try {
      const res = await fetch("/api/finance/arena/prize-payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "post",
          arenaMatchId: row.arenaMatchId,
          winnerUserId: row.winnerUserId,
          eventId: row.eventId,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        result?: { replayed?: boolean; payout_ledger_txn_id?: string };
      };
      if (!res.ok) {
        setMsgTone("error");
        setMsg(body.error || `Post failed (${res.status})`);
        return;
      }
      setMsgTone("success");
      setMsg(
        body.result?.replayed
          ? "Payout already posted (replayed)."
          : "Arena prize posted to withdrawable balance."
      );
      await load();
    } catch (err) {
      setMsgTone("error");
      setMsg(err instanceof Error ? err.message : "Post failed");
    } finally {
      setBusyId(null);
    }
  }

  async function unwindReserve(row: ArenaPrizeAwaitingRow) {
    const gate = canUnwindArenaPrizeReserve(row);
    if (!gate.ok) {
      setMsgTone("error");
      setMsg(gate.reason);
      return;
    }
    setBusyId(row.reserveId);
    setMsg(null);
    try {
      const res = await fetch("/api/finance/arena/prize-payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "unwind",
          arenaMatchId: row.arenaMatchId,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setMsgTone("error");
        setMsg(body.error || `Unwind failed (${res.status})`);
        return;
      }
      setMsgTone("success");
      setMsg("Unused Arena prize reserve unwound back to its funding account.");
      await load();
    } catch (err) {
      setMsgTone("error");
      setMsg(err instanceof Error ? err.message : "Unwind failed");
    } finally {
      setBusyId(null);
    }
  }

  async function handleReconcileSettlement(e: React.FormEvent) {
    e.preventDefault();
    if (!reconcileSettlementId || !reconcileNgn) return;
    setReconcileBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/finance/arena/prize-reserves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reconcile_settlement",
          settlementId: reconcileSettlementId,
          reconciledNgn: Number(reconcileNgn),
          externalReference: reconcileRef.trim() || undefined,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setMsgTone("error");
        setMsg(body.error || "Failed to reconcile settlement");
        return;
      }
      setMsgTone("success");
      setMsg("Settlement reconciled with cash receipt — now eligible to back Arena prize reserves.");
      setReconcileNgn("");
      setReconcileRef("");
      await load();
    } catch (err) {
      setMsgTone("error");
      setMsg(err instanceof Error ? err.message : "Reconcile failed");
    } finally {
      setReconcileBusy(false);
    }
  }

  async function handleReservePrize(e: React.FormEvent) {
    e.preventDefault();
    if (!reserveMatchId || !reserveSettlementId || !reserveTrc) return;
    setReserveBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/finance/arena/prize-reserves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reserve_prize",
          arenaMatchId: reserveMatchId,
          settlementId: reserveSettlementId,
          requiredPrizeTrc: Number(reserveTrc),
          amountTrc: Number(reserveTrc),
          sourceAccountCode: reserveSource,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setMsgTone("error");
        setMsg(body.error || "Failed to reserve Arena prize");
        return;
      }
      setMsgTone("success");
      setMsg("TRC reserved into platform:trc_coin:ad_prize_reserve for this Arena match.");
      setReserveTrc("");
      await load();
    } catch (err) {
      setMsgTone("error");
      setMsg(err instanceof Error ? err.message : "Reserve failed");
    } finally {
      setReserveBusy(false);
    }
  }

  const draftSettlements = settlements.filter((s) =>
    ["projected", "invoiced", "received"].includes(s.status)
  );
  const reconciledSettlements = settlements.filter((s) => s.status === "reconciled");

  return (
    <section
      id="arena-prize-desk"
      className="trc-card space-y-5 rounded-3xl p-5 sm:p-6"
      aria-labelledby="arena-prize-desk-title"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="trc-eyebrow">Arena</p>
          <h2
            id="arena-prize-desk-title"
            className="mt-1 font-display text-lg font-bold text-zinc-50"
          >
            Prize reconcile &amp; funding desk
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Reconcile verified ad cash settlements, reserve TRC for Arena matches, post winner
            payouts for completed matches, or unwind unused reserves on cancelled/no-winner matches.
          </p>
        </div>
        <button type="button" className="trc-btn-quiet text-xs" onClick={() => void load()}>
          Refresh
        </button>
      </div>

      {msg ? <StatusBanner tone={msgTone} message={msg} /> : null}
      {loadError ? (
        <StatusBanner tone="error" title="Desk unavailable" message={loadError} />
      ) : null}

      {loading ? (
        <p className="text-sm text-zinc-500">Loading awaiting reserves…</p>
      ) : rows.length === 0 && !loadError ? (
        <EmptyState
          eyebrow="Arena prizes"
          title="No reserves awaiting payout"
          description="prize_funded / winners_verified matches with a ledger reserve will appear here."
        />
      ) : (
        <ul className="divide-y divide-white/10">
          {rows.map((row) => {
            const postGate = canPostArenaPrizePayout(row);
            const unwindGate = canUnwindArenaPrizeReserve(row);
            return (
              <li
                key={row.reserveId}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0 space-y-1">
                  <p className="font-mono text-xs text-amber-200/90">
                    {row.gameType || "match"} · {row.arenaMatchId.slice(0, 8)}…
                  </p>
                  <p className="text-sm text-zinc-200">
                    {formatTrcCoin(String(row.requiredPrizeTrc))} TRC · {row.fundingStatus}
                    {row.matchStatus ? ` · match ${row.matchStatus}` : ""}
                  </p>
                  <p className="text-xs text-zinc-500">
                    Winner: {row.winnerUserId ? `${row.winnerUserId.slice(0, 8)}…` : "missing"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="trc-gold-btn rounded-xl px-4 text-xs disabled:opacity-40"
                    disabled={busyId === row.reserveId || !postGate.ok}
                    title={!postGate.ok ? postGate.reason : "Post winner payout"}
                    onClick={() => void postPayout(row)}
                  >
                    {busyId === row.reserveId ? "Working…" : "Post payout"}
                  </button>
                  {unwindGate.ok ? (
                    <button
                      type="button"
                      className="trc-btn-quiet rounded-xl border-rose-400/35 px-3 text-xs text-rose-200 disabled:opacity-40"
                      disabled={busyId === row.reserveId}
                      onClick={() => void unwindReserve(row)}
                    >
                      Unwind reserve
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Owner settlement reconciliation & Arena prize reserve creation */}
      <div className="grid grid-cols-1 gap-4 border-t border-white/10 pt-4 lg:grid-cols-2">
        <form
          onSubmit={handleReconcileSettlement}
          className="space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.02] p-4"
        >
          <p className="text-xs font-bold uppercase tracking-wider text-amber-200">
            1. Reconcile ad settlement (owner cash receipt)
          </p>
          <select
            aria-label="Settlement draft to reconcile"
            value={reconcileSettlementId}
            onChange={(e) => setReconcileSettlementId(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
            required
          >
            <option value="">
              {draftSettlements.length === 0
                ? "No unreconciled settlements"
                : "Select settlement draft…"}
            </option>
            {draftSettlements.map((s) => (
              <option key={s.id} value={s.id}>
                {s.external_reference} · {s.status} · ₦{Number(s.projected_ngn).toLocaleString()}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min="1"
              step="0.01"
              value={reconcileNgn}
              onChange={(e) => setReconcileNgn(e.target.value)}
              placeholder="Reconciled NGN"
              className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
              required
            />
            <input
              type="text"
              value={reconcileRef}
              onChange={(e) => setReconcileRef(e.target.value)}
              placeholder="Cash receipt ref (optional)"
              className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
            />
          </div>
          <button
            type="submit"
            disabled={reconcileBusy || draftSettlements.length === 0}
            className="trc-btn-quiet w-full rounded-xl py-2 text-xs disabled:opacity-40"
          >
            {reconcileBusy ? "Reconciling…" : "Mark settlement reconciled"}
          </button>
        </form>

        <form
          onSubmit={handleReservePrize}
          className="space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.02] p-4"
        >
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-200">
            2. Reserve prize TRC for Arena match
          </p>
          <select
            aria-label="Reconciled settlement"
            value={reserveSettlementId}
            onChange={(e) => setReserveSettlementId(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
            required
          >
            <option value="">
              {reconciledSettlements.length === 0
                ? "Reconcile a settlement first"
                : "Select reconciled settlement…"}
            </option>
            {reconciledSettlements.map((s) => (
              <option key={s.id} value={s.id}>
                {s.external_reference} · ₦{Number(s.reconciled_ngn).toLocaleString()} reconciled
              </option>
            ))}
          </select>
          <select
            aria-label="Open Arena match"
            value={reserveMatchId}
            onChange={(e) => setReserveMatchId(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
            required
          >
            <option value="">
              {openMatches.length === 0 ? "No open scheduled/live matches" : "Select open match…"}
            </option>
            {openMatches.map((m) => (
              <option key={m.id} value={m.id}>
                {m.game_type} · {m.status} · {m.id.slice(0, 8)}…
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={reserveTrc}
              onChange={(e) => setReserveTrc(e.target.value)}
              placeholder="Prize TRC amount"
              className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
              required
            />
            <select
              aria-label="Funding source account"
              value={reserveSource}
              onChange={(e) => setReserveSource(e.target.value)}
              className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
            >
              {(sourceAccounts.length > 0
                ? sourceAccounts
                : [{ code: "platform:trc_coin:treasury", account_kind: "treasury" }]
              ).map((acc) => (
                <option key={acc.code} value={acc.code}>
                  {acc.code}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={
              reserveBusy || reconciledSettlements.length === 0 || openMatches.length === 0
            }
            className="trc-gold-btn w-full rounded-xl py-2 text-xs disabled:opacity-40"
          >
            {reserveBusy ? "Reserving…" : "Reserve TRC into ad_prize_reserve"}
          </button>
        </form>
      </div>
    </section>
  );
}
