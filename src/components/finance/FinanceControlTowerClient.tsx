"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { PageHeader } from "@/components/layout/PageChrome";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { formatTrcCoin } from "@/lib/finance/money";
import type { TrcFinanceSettings } from "@/lib/finance/types";
import { feedbackTone } from "@/lib/ui/feedback-tone";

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
};

type Props = {
  reconciliation: Record<string, unknown> | null;
  settings: TrcFinanceSettings | null;
  metrics: Record<string, number>;
  draws: Draw[];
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

export function FinanceControlTowerClient({
  reconciliation,
  settings,
  metrics,
  draws,
}: Props) {
  const [msg, setMsg] = useState<string | null>(null);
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
  }

  async function saveAudienceScope(drawId: string) {
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_raffle_set_audience_scope", {
      p_draw_id: drawId,
      p_audience_scope: audienceScopes[drawId] ?? "all",
    });
    setMsg(error ? error.message : "Raffle audience updated.");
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
    setMsg("Weekly raffle instances generated (or already present). Refresh to see new draws.");
  }

  async function runDraw(drawId: string) {
    setMsg(null);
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
    } | null;
    if (!res.ok) {
      setMsg(body?.error || "Draw failed.");
      return;
    }
    if (body?.status === "cancelled_refunded") {
      setMsg(`Draw cancelled and refunded (${body.reason || "shortfall"}).`);
      return;
    }
    setMsg(
      `Draw settled with ${Array.isArray(body?.winners) ? body.winners.length : 0} winner(s).`
    );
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
  }

  async function saveFeeBps(drawId: string) {
    const supabase = createClient();
    const bps = feeBps[drawId] ?? 1000;
    const { error } = await supabase.rpc("trc_raffle_set_fee_bps", {
      p_draw_id: drawId,
      p_fee_bps: bps,
    });
    setMsg(error ? error.message : `Platform fee set to ${bps / 100}%.`);
  }

  const headlineKey = supplyHeadline(reconciliation);
  const supplyRows = reconciliation
    ? Object.entries(reconciliation).filter(([key]) => key !== headlineKey)
    : [];
  const deskRows = Object.entries(metrics).filter(([key]) => key !== "open_p2p");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title="Finance desk"
        description="All figures come from the live ledger. Save applies gateway settings."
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

      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="trc-eyebrow">Raffle</p>
            <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">
              Raffle winner counts, audience & lifecycle
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Generate, run, and cancel call owner-only server routes. Cancel refunds tickets and sponsorships.
            </p>
          </div>
          <button
            type="button"
            className="trc-gold-btn rounded-xl px-4 text-sm"
            onClick={() => void generateWeeklyDraws()}
          >
            Generate next 14 days
          </button>
        </div>
        {draws.length === 0 ? (
          <EmptyState
            title="No raffle draws on the ledger"
            description="Generate the next window to create upcoming draw rows."
          />
        ) : (
          <ul className="space-y-2">
            {draws.map((d) => {
              const terminal =
                d.status === "settled" || d.status === "cancelled_refunded";
              return (
              <li key={d.id} className="trc-row flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-zinc-300">
                  {WEEKDAYS[d.weekday]} · ticket {formatTrcCoin(d.ticket_price)} · {d.status}
                  {d.config_frozen ? " · frozen" : ""}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    className="trc-field max-w-24"
                    value={winnerCounts[d.id]}
                    disabled={d.config_frozen}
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
                    disabled={d.config_frozen}
                    className="trc-btn-quiet disabled:opacity-40"
                    onClick={() => void saveWinnerCount(d.id)}
                  >
                    Set winners
                  </button>
                  <select
                    className="trc-field"
                    disabled={d.config_frozen}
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
                    disabled={d.config_frozen}
                    className="trc-btn-quiet disabled:opacity-40"
                    onClick={() => void saveAudienceScope(d.id)}
                  >
                    Set audience
                  </button>
                  <select
                    className="trc-field"
                    disabled={d.config_frozen || Boolean(d.fee_frozen_at)}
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
                    disabled={d.config_frozen || Boolean(d.fee_frozen_at)}
                    className="trc-btn-quiet disabled:opacity-40"
                    onClick={() => void saveFeeBps(d.id)}
                  >
                    Set fee
                  </button>
                  <button
                    type="button"
                    disabled={terminal}
                    className="trc-gold-btn rounded-lg px-3 text-xs disabled:opacity-40"
                    onClick={() => void runDraw(d.id)}
                  >
                    Run draw
                  </button>
                  <button
                    type="button"
                    disabled={terminal}
                    className="trc-btn-quiet text-rose-200 disabled:opacity-40"
                    onClick={() => void cancelDraw(d.id)}
                  >
                    Cancel &amp; refund
                  </button>
                </div>
              </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
