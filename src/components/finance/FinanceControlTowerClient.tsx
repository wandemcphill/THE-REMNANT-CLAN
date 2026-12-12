"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PageHeader } from "@/components/layout/PageChrome";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { formatTrcCoin } from "@/lib/finance/money";
import type { TrcFinanceSettings } from "@/lib/finance/types";
import { feedbackTone } from "@/lib/ui/feedback-tone";
import {
  orphanSeedSummary,
  type OrphanSeedDraw,
} from "@/lib/finance/raffle-listing";

type Draw = {
  id: string;
  weekday: number;
  winner_count: number;
  ticket_price: number | string;
  config_frozen: boolean;
  status: string;
  audience_scope?: "all" | "subscribers_only";
  platform_fee_bps?: number | null;
  fee_frozen_at?: string | null;
  sales_close_at?: string | null;
  draw_at?: string | null;
  seed_commit?: string | null;
};

type Props = {
  reconciliation: Record<string, unknown> | null;
  settings: TrcFinanceSettings | null;
  metrics: Record<string, number>;
  draws: Draw[];
  orphanSeeds?: OrphanSeedDraw[];
};

const WEEKDAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function figureLabel(key: string) {
  return key.replaceAll("_", " ");
}

function supplyHeadline(record: Record<string, unknown> | null) {
  if (!record) return null;
  if ("circulating_plus_treasury" in record) return "circulating_plus_treasury";
  if ("treasury" in record) return "treasury";
  return null;
}

function formatSchedule(iso: string | null | undefined) {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

function shortCommit(commit: string | null | undefined) {
  if (!commit) return "Pending";
  return `${commit.slice(0, 8)}…`;
}

export function FinanceControlTowerClient({
  reconciliation,
  settings,
  metrics,
  draws,
  orphanSeeds = [],
}: Props) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [drawRows, setDrawRows] = useState(draws);
  const orphanSummary = orphanSeedSummary(orphanSeeds);
  const [winnerCounts, setWinnerCounts] = useState<Record<string, number>>(
    Object.fromEntries(draws.map((d) => [d.id, d.winner_count]))
  );
  const [audienceScopes, setAudienceScopes] = useState<
    Record<string, "all" | "subscribers_only">
  >(
    Object.fromEntries(
      draws.map((d) => [d.id, d.audience_scope === "subscribers_only" ? "subscribers_only" : "all"])
    )
  );
  const [feeBps, setFeeBps] = useState<Record<string, number>>(
    Object.fromEntries(draws.map((d) => [d.id, d.platform_fee_bps ?? 1000]))
  );
  const [paystack, setPaystack] = useState(Boolean(settings?.paystack_enabled));
  const [korapay, setKorapay] = useState(Boolean(settings?.korapay_enabled));
  const [mode, setMode] = useState(settings?.payment_mode ?? "paused");

  useEffect(() => {
    setDrawRows(draws);
    setWinnerCounts(Object.fromEntries(draws.map((d) => [d.id, d.winner_count])));
    setAudienceScopes(
      Object.fromEntries(
        draws.map((d) => [
          d.id,
          d.audience_scope === "subscribers_only" ? "subscribers_only" : "all",
        ])
      )
    );
    setFeeBps(
      Object.fromEntries(draws.map((d) => [d.id, d.platform_fee_bps ?? 1000]))
    );
  }, [draws]);

  async function saveProviders() {
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_coin_update_finance_settings", {
      p_patch: {
        payment_mode: mode,
        paystack_enabled: paystack,
        korapay_enabled: korapay,
      },
    });
    setMsg(error ? error.message : "Provider settings saved.");
  }

  async function saveWinnerCount(drawId: string) {
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_raffle_set_winner_count", {
      p_draw_id: drawId,
      p_winner_count: winnerCounts[drawId],
    });
    setMsg(error ? error.message : "Winner count updated.");
    if (!error) router.refresh();
  }

  async function saveAudienceScope(drawId: string) {
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_raffle_set_audience_scope", {
      p_draw_id: drawId,
      p_audience_scope: audienceScopes[drawId] ?? "all",
    });
    setMsg(error ? error.message : "Raffle audience updated.");
    if (!error) router.refresh();
  }

  async function expireStaleP2p() {
    setMsg(null);
    const res = await fetch("/api/finance/p2p/expire", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ limit: 50 }),
    });
    const body = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    if (!res.ok) {
      setMsg(body?.error || "Could not expire stale P2P orders.");
      return;
    }
    setMsg("Stale unpaid P2P orders expired (if any were due).");
  }

  async function generateWeeklyDraws() {
    setMsg(null);
    setBusyKey("generate");
    try {
      const res = await fetch("/api/finance/raffle/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ days: 14 }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        result?: unknown;
      } | null;
      if (!res.ok) {
        setMsg(body?.error || "Could not generate weekly raffle instances.");
        return;
      }
      setMsg("Weekly raffle instances generated (or already present).");
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function processDueDraws() {
    setMsg(null);
    setBusyKey("process-due");
    try {
      const res = await fetch("/api/finance/raffle/process-due", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ limit: 20 }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        result?: {
          processed?: number;
          failed?: number;
          last_error?: string | null;
        } | null;
      } | null;
      if (!res.ok) {
        setMsg(body?.error || "Could not process due raffle draws.");
        return;
      }
      const result = body?.result;
      const processed =
        typeof result?.processed === "number" ? result.processed : null;
      const failed = typeof result?.failed === "number" ? result.failed : null;
      const parts = ["Process due finished"];
      if (processed != null) parts.push(`processed ${processed}`);
      if (failed != null) parts.push(`failed ${failed}`);
      if (result?.last_error) parts.push(`last error: ${result.last_error}`);
      setMsg(`${parts[0]}${parts.length > 1 ? ` · ${parts.slice(1).join(" · ")}` : ""}.`);
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function runDraw(drawId: string) {
    setMsg(null);
    setBusyKey(`draw:${drawId}`);
    try {
      const res = await fetch("/api/finance/raffle/draw", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ drawId }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        status?: string;
        reason?: string;
        winners?: unknown[];
        seed_commit?: string;
      } | null;
      if (!res.ok) {
        setMsg(body?.error || "Draw failed.");
        return;
      }
      if (body?.status === "cancelled_refunded") {
        setMsg(`Draw cancelled and refunded (${body.reason || "shortfall"}).`);
        setDrawRows((prev) =>
          prev.map((d) =>
            d.id === drawId ? { ...d, status: "cancelled_refunded" } : d
          )
        );
        router.refresh();
        return;
      }
      setMsg(
        `Draw settled with ${Array.isArray(body?.winners) ? body.winners.length : 0} winner(s).`
      );
      setDrawRows((prev) =>
        prev.map((d) =>
          d.id === drawId
            ? {
                ...d,
                status: "settled",
                seed_commit: body?.seed_commit ?? d.seed_commit,
              }
            : d
        )
      );
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function cancelDraw(drawId: string) {
    if (
      !window.confirm(
        "Cancel this draw and refund all ticket purchases and sponsorships? This cannot be undone."
      )
    ) {
      return;
    }
    setMsg(null);
    setBusyKey(`cancel:${drawId}`);
    try {
      const res = await fetch("/api/finance/raffle/cancel", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ drawId }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        status?: string;
        replayed?: boolean;
      } | null;
      if (!res.ok) {
        setMsg(body?.error || "Cancel failed.");
        return;
      }
      setMsg(
        body?.replayed
          ? "Draw was already cancelled and refunded."
          : "Draw cancelled; purchases and sponsorships refunded."
      );
      setDrawRows((prev) =>
        prev.map((d) =>
          d.id === drawId ? { ...d, status: "cancelled_refunded" } : d
        )
      );
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function saveFeeBps(drawId: string) {
    const supabase = createClient();
    const bps = feeBps[drawId] ?? 1000;
    const { error } = await supabase.rpc("trc_raffle_set_fee_bps", {
      p_draw_id: drawId,
      p_fee_bps: bps,
    });
    setMsg(error ? error.message : `Platform fee set to ${bps / 100}%.`);
    if (!error) router.refresh();
  }

  const headlineKey = supplyHeadline(reconciliation);
  const supplyRows = reconciliation
    ? Object.entries(reconciliation).filter(([key]) => key !== headlineKey)
    : [];
  const deskRows = Object.entries(metrics).filter(([key]) => key !== "open_p2p");
  const lifecycleBusy = busyKey !== null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title="Finance desk"
        description="Ledger supply, payment gateways, and owner raffle draw controls. Generate, process-due, run, and cancel call owner-only routes."
        action={
          <button
            type="button"
            className="trc-gold-btn rounded-xl px-5 text-sm"
            onClick={() => void saveProviders()}
          >
            Save
          </button>
        }
      />

      {msg ? <StatusBanner tone={feedbackTone(msg)} message={msg} /> : null}

      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
          {headlineKey && reconciliation ? (
            <div>
              <p className="trc-eyebrow">{figureLabel(headlineKey)}</p>
              <div className="mt-1 font-display text-4xl font-bold tracking-tight text-amber-200 sm:text-5xl">
                {typeof reconciliation[headlineKey] === "boolean"
                  ? String(reconciliation[headlineKey])
                  : formatTrcCoin(String(reconciliation[headlineKey]))}
              </div>
            </div>
          ) : null}
          <div>
            <p className="trc-eyebrow">{figureLabel("open_p2p")}</p>
            <div className="mt-1 flex flex-wrap items-end gap-3">
              <div className="font-display text-4xl font-bold tracking-tight text-zinc-50 sm:text-5xl">
                {metrics.open_p2p ?? 0}
              </div>
              <button
                type="button"
                className="trc-btn-quiet mb-1 text-xs"
                onClick={() => void expireStaleP2p()}
              >
                Expire due
              </button>
            </div>
          </div>
        </div>

        {!reconciliation ? (
          <StatusBanner
            tone="error"
            title="Ledger unavailable"
            message="Reconciliation did not return supply figures. Refresh or check the finance RPC."
          />
        ) : null}

        {supplyRows.length > 0 || deskRows.length > 0 ? (
          <ul>
            {supplyRows.map(([k, v]) => (
              <li key={`supply-${k}`} className="trc-row flex items-baseline justify-between gap-3">
                <p className="trc-eyebrow">{figureLabel(k)}</p>
                <p className="font-mono text-sm text-zinc-100">
                  {typeof v === "boolean" ? String(v) : formatTrcCoin(String(v))}
                </p>
              </li>
            ))}
            {deskRows.map(([k, v]) => (
              <li key={`desk-${k}`} className="trc-row flex items-baseline justify-between gap-3">
                <p className="trc-eyebrow">{figureLabel(k)}</p>
                {k === "open_disputes" ? (
                  <Link href="/admin/disputes" className="font-mono text-sm text-amber-200 underline">
                    {v}
                  </Link>
                ) : (
                  <p className="font-mono text-sm text-zinc-100">{v}</p>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <p className="trc-eyebrow">Gateways</p>
          <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Payment controls</h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <select
            className="trc-field max-w-xs"
            value={mode}
            onChange={(e) => setMode(e.target.value as typeof mode)}
          >
            <option value="paused">Paused</option>
            <option value="automatic">Automatic</option>
            <option value="manual">Manual</option>
          </select>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={paystack}
              onChange={(e) => setPaystack(e.target.checked)}
            />
            Paystack
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={korapay}
              onChange={(e) => setKorapay(e.target.checked)}
            />
            Korapay
          </label>
        </div>
      </section>

      <section
        id="raffle-draws"
        className="trc-card scroll-mt-24 rounded-3xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="trc-eyebrow">Raffle</p>
            <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">
              Draw desk — generate, process due, settle, cancel
            </h2>
            <p className="mt-1 max-w-2xl text-xs text-zinc-500">
              Owner-only routes. Process due mirrors the 5-minute cron (freeze then settle).
              Run draw publishes the seed commit if needed, freezes, then settles. Cancel
              refunds tickets and sponsorships. Times are Africa/Lagos.{" "}
              <a href="#raffle-auditor" className="text-amber-200/90 underline-offset-2 hover:underline">
                Commit-reveal auditor
              </a>
              .
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={lifecycleBusy}
              className="trc-btn-quiet text-sm disabled:opacity-40"
              onClick={() => void processDueDraws()}
            >
              {busyKey === "process-due" ? "Processing…" : "Process due"}
            </button>
            <button
              type="button"
              disabled={lifecycleBusy}
              className="trc-gold-btn rounded-xl px-4 text-sm disabled:opacity-40"
              onClick={() => void generateWeeklyDraws()}
            >
              {busyKey === "generate" ? "Generating…" : "Generate next 14 days"}
            </button>
          </div>
        </div>
        {orphanSummary.total > 0 ? (
          <StatusBanner
            tone={orphanSummary.activeCount > 0 ? "warning" : "info"}
            title={
              orphanSummary.activeCount > 0
                ? "Orphan raffle seeds need attention"
                : "Historical orphan raffle seeds on ledger"
            }
            message={
              orphanSummary.activeCount > 0
                ? `${orphanSummary.activeCount} open/scheduled draw(s) still missing draw_at or sales_close_at. Migration 20261281 cancels ticket-less orphans; investigate any that remain active. ${
                    orphanSummary.cancelledCount > 0
                      ? `${orphanSummary.cancelledCount} cancelled incomplete row(s) also listed.`
                      : ""
                  }`
                : `${orphanSummary.cancelledCount} cancelled incomplete schedule row(s) remain (pre-generator weekday seed cleanup). They stay hidden from the actionable draw table.`
            }
          />
        ) : null}
        {drawRows.length === 0 ? (
          <EmptyState
            title="No raffle draws on the ledger"
            description="Generate the next window to create upcoming draw rows with schedule and seed commit."
            actionLabel={busyKey === "generate" ? "Generating…" : "Generate next 14 days"}
            onAction={() => {
              if (!lifecycleBusy) void generateWeeklyDraws();
            }}
          />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[var(--trc-card-border)]">
            <table className="trc-data-table min-w-[960px]">
              <thead>
                <tr>
                  <th scope="col">Draw</th>
                  <th scope="col">Status</th>
                  <th scope="col">Sales close</th>
                  <th scope="col">Draw at</th>
                  <th scope="col">Seed</th>
                  <th scope="col">Config</th>
                  <th scope="col">Lifecycle</th>
                </tr>
              </thead>
              <tbody>
                {drawRows.map((d) => {
                  const terminal =
                    d.status === "settled" || d.status === "cancelled_refunded";
                  const rowBusy =
                    busyKey === `draw:${d.id}` || busyKey === `cancel:${d.id}`;
                  return (
                    <tr key={d.id}>
                      <td>
                        <p className="font-semibold text-zinc-100">
                          {WEEKDAYS[d.weekday] || "Draw"} · {formatTrcCoin(d.ticket_price)} TRC
                        </p>
                        <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                          {d.id.slice(0, 8)}…
                          {d.config_frozen ? " · frozen" : ""}
                        </p>
                      </td>
                      <td className="tabular">
                        <span className="font-mono text-xs text-zinc-200">{d.status}</span>
                      </td>
                      <td className="tabular whitespace-nowrap">
                        {formatSchedule(d.sales_close_at)}
                      </td>
                      <td className="tabular whitespace-nowrap">
                        {formatSchedule(d.draw_at)}
                      </td>
                      <td>
                        <span
                          className={`font-mono text-xs ${
                            d.seed_commit ? "text-emerald-200" : "text-amber-200"
                          }`}
                          title={d.seed_commit || "Seed commit not published yet"}
                        >
                          {shortCommit(d.seed_commit)}
                        </span>
                      </td>
                      <td>
                        <div className="flex flex-col gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="number"
                              min={1}
                              className="trc-field max-w-20 !py-1.5 text-xs"
                              value={winnerCounts[d.id]}
                              disabled={d.config_frozen || lifecycleBusy}
                              onChange={(e) =>
                                setWinnerCounts((prev) => ({
                                  ...prev,
                                  [d.id]: Number(e.target.value),
                                }))
                              }
                              aria-label={`Winner count for ${WEEKDAYS[d.weekday]}`}
                            />
                            <button
                              type="button"
                              disabled={d.config_frozen || lifecycleBusy}
                              className="trc-btn-quiet !min-h-0 !px-2 !py-1 text-[10px] disabled:opacity-40"
                              onClick={() => void saveWinnerCount(d.id)}
                            >
                              Winners
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <select
                              className="trc-field !py-1.5 text-xs"
                              disabled={d.config_frozen || lifecycleBusy}
                              value={audienceScopes[d.id] ?? "all"}
                              onChange={(e) =>
                                setAudienceScopes((prev) => ({
                                  ...prev,
                                  [d.id]:
                                    e.target.value === "subscribers_only"
                                      ? "subscribers_only"
                                      : "all",
                                }))
                              }
                              aria-label={`Audience for ${WEEKDAYS[d.weekday]}`}
                            >
                              <option value="all">All members</option>
                              <option value="subscribers_only">Subscribers only</option>
                            </select>
                            <button
                              type="button"
                              disabled={d.config_frozen || lifecycleBusy}
                              className="trc-btn-quiet !min-h-0 !px-2 !py-1 text-[10px] disabled:opacity-40"
                              onClick={() => void saveAudienceScope(d.id)}
                            >
                              Audience
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <select
                              className="trc-field !py-1.5 text-xs"
                              disabled={
                                d.config_frozen ||
                                Boolean(d.fee_frozen_at) ||
                                lifecycleBusy
                              }
                              value={feeBps[d.id] ?? 1000}
                              onChange={(e) =>
                                setFeeBps((prev) => ({
                                  ...prev,
                                  [d.id]: Number(e.target.value),
                                }))
                              }
                              aria-label={`Platform fee for ${WEEKDAYS[d.weekday]}`}
                            >
                              <option value={500}>5% fee</option>
                              <option value={1000}>10% fee</option>
                              <option value={1500}>15% fee</option>
                              <option value={2000}>20% fee</option>
                            </select>
                            <button
                              type="button"
                              disabled={
                                d.config_frozen ||
                                Boolean(d.fee_frozen_at) ||
                                lifecycleBusy
                              }
                              className="trc-btn-quiet !min-h-0 !px-2 !py-1 text-[10px] disabled:opacity-40"
                              onClick={() => void saveFeeBps(d.id)}
                            >
                              Fee
                            </button>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="flex flex-col gap-1.5">
                          <button
                            type="button"
                            disabled={terminal || lifecycleBusy}
                            className="trc-gold-btn rounded-lg px-3 py-1.5 text-xs disabled:opacity-40"
                            onClick={() => void runDraw(d.id)}
                          >
                            {busyKey === `draw:${d.id}` ? "Running…" : "Run draw"}
                          </button>
                          <button
                            type="button"
                            disabled={terminal || lifecycleBusy}
                            className="trc-btn-quiet text-rose-200 disabled:opacity-40"
                            onClick={() => void cancelDraw(d.id)}
                          >
                            {busyKey === `cancel:${d.id}`
                              ? "Cancelling…"
                              : "Cancel & refund"}
                          </button>
                          {rowBusy ? (
                            <p className="text-[10px] text-zinc-500">Working…</p>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
