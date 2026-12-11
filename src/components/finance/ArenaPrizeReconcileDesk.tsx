"use client";

import { useCallback, useEffect, useState } from "react";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { formatTrcCoin } from "@/lib/finance/money";
import {
  canPostArenaPrizePayout,
  type ArenaPrizeAwaitingRow,
} from "@/lib/finance/arena-prize-desk";

export function ArenaPrizeReconcileDesk() {
  const [rows, setRows] = useState<ArenaPrizeAwaitingRow[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/finance/arena/prize-payouts", { method: "GET" });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        awaiting?: ArenaPrizeAwaitingRow[];
      };
      if (!res.ok) {
        setLoadError(body.error || `Load failed (${res.status})`);
        setRows([]);
        return;
      }
      setRows(body.awaiting || []);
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
          arenaMatchId: row.arenaMatchId,
          winnerUserId: row.winnerUserId,
          eventId: row.eventId,
          requiredPrizeTrc: row.requiredPrizeTrc,
          fundingStatus: row.fundingStatus,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        result?: { replayed?: boolean; payout_ledger_txn_id?: string };
      };
      if (!res.ok) {
        setMsg(body.error || `Post failed (${res.status})`);
        return;
      }
      setMsg(
        body.result?.replayed
          ? "Payout already posted (replayed)."
          : "Arena prize posted to withdrawable balance."
      );
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Post failed");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section
      id="arena-prize-desk"
      className="trc-card rounded-3xl p-5 sm:p-6 space-y-4"
      aria-labelledby="arena-prize-desk-title"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="trc-eyebrow">Arena</p>
          <h2
            id="arena-prize-desk-title"
            className="mt-1 font-display text-lg font-bold text-zinc-50"
          >
            Prize reconcile desk
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Post ledger payouts for prize-funded matches that finished without an automatic
            credit (or retry idempotently). Writes in-app winner notify on success.
          </p>
        </div>
        <button type="button" className="trc-btn-quiet text-xs" onClick={() => void load()}>
          Refresh
        </button>
      </div>

      {msg ? <StatusBanner tone="info" message={msg} /> : null}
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
            const gate = canPostArenaPrizePayout(row);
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
                <button
                  type="button"
                  className="trc-gold-btn rounded-xl px-4 text-xs"
                  disabled={busyId === row.reserveId || !gate.ok}
                  title={!gate.ok ? gate.reason : "Post winner payout"}
                  onClick={() => void postPayout(row)}
                >
                  {busyId === row.reserveId ? "Posting…" : "Post payout"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
