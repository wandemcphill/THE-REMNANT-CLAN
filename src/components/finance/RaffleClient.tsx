"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { PageHeader } from "@/components/layout/PageChrome";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { formatTrcCoin } from "@/lib/finance/money";
import {
  PRODUCT_ROUTES,
  raffleBoardDisclaimer,
} from "@/lib/giveaways/product-separation";
import { feedbackTone } from "@/lib/ui/feedback-tone";
import {
  formatLagosCountdown,
  resolveFeaturedRaffleDraw,
} from "@/lib/finance/raffle-ceremony";
import {
  RaffleBroadcastSpotlight,
  RaffleCeremonyModal,
} from "@/components/finance/RaffleDrawCeremony";
import type { Profile } from "@/types/database";
import { InlineAdultDeclaration } from "@/components/age/InlineAdultDeclaration";

const WEEKDAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

type Draw = {
  id: string;
  weekday: number;
  ticket_price: number | string;
  winner_count: number;
  draw_time_local: string;
  status: string;
  sales_close_at: string | null;
  draw_at?: string | null;
  seed_commit?: string | null;
  seed_reveal?: string | null;
  gross_pool: number | string;
  prize_pool: number | string;
  sponsorship_pool?: number | string | null;
  lead_sponsors?: string[];
  config_frozen: boolean;
  audience_scope?: "all" | "subscribers_only";
};

export type RaffleWinnerRow = {
  draw_id: string;
  rank: number;
  payout_amount: number | string;
  winner_user_id: string;
  winner_label?: string | null;
};

type Props = {
  currentUser: Profile | null;
  draws: Draw[];
  loadError: string | null;
  myTickets: Array<{ draw_id: string; count: number }>;
  ordinaryBalance?: number;
  promotionalBalance?: number;
  winners?: RaffleWinnerRow[];
  serverNowMs?: number;
};

function formatLagosDate(iso: string | null | undefined) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Lagos",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function formatLagosTime(iso: string | null | undefined) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Lagos",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(d);
  } catch {
    return d.toISOString().slice(11, 16);
  }
}

function newPurchaseKey(drawId: string, userId: string, qty: number) {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Math.random().toString(36).slice(2)}${Date.now()}`;
  return `raffle:${drawId}:${userId}:${qty}:${rand}`;
}

function shortHash(value: string | null | undefined) {
  if (!value) return null;
  return value.length > 12 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value;
}

function buyBannerTone(msg: string) {
  if (msg === "Submitting entry…") return "info" as const;
  if (msg.startsWith("Purchased") || msg.startsWith("Entry already")) {
    return "success" as const;
  }
  return feedbackTone(msg);
}

export function RaffleClient({
  currentUser,
  draws,
  loadError,
  myTickets,
  ordinaryBalance = 0,
  promotionalBalance = 0,
  winners = [],
  serverNowMs,
}: Props) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [promoSpend, setPromoSpend] = useState<Record<string, number>>({});
  const [consent, setConsent] = useState(false);
  const [ageOk, setAgeOk] = useState(false);
  const markAgeConfirmed = useCallback(() => setAgeOk(true), []);
  const [msg, setMsg] = useState<string | null>(null);
  const [submittingDrawId, setSubmittingDrawId] = useState<string | null>(null);
  const [ticketCounts, setTicketCounts] = useState(myTickets);
  const [drawState, setDrawState] = useState(draws);
  const [winnerRows, setWinnerRows] = useState(winners);
  const [ordBal, setOrdBal] = useState(ordinaryBalance);
  const [promoBal, setPromoBal] = useState(promotionalBalance);
  const [nowMs, setNowMs] = useState<number>(() => serverNowMs ?? Date.now());
  const [ceremonyDrawId, setCeremonyDrawId] = useState<string | null>(null);
  const mountNowOffsetRef = useRef<number>((serverNowMs ?? Date.now()) - Date.now());
  /** Stable key per in-flight / retryable purchase intent (drawId+qty+promo). */
  const pendingKeys = useRef<Record<string, string>>({});

  const intentKey = useCallback(
    (drawId: string, qty: number, promo: number) => `${drawId}:${qty}:${promo.toFixed(4)}`,
    [],
  );

  useEffect(() => {
    setDrawState(draws);
  }, [draws]);

  useEffect(() => {
    setTicketCounts(myTickets);
  }, [myTickets]);

  useEffect(() => {
    setWinnerRows(winners);
  }, [winners]);

  useEffect(() => {
    setOrdBal(ordinaryBalance);
  }, [ordinaryBalance]);

  useEffect(() => {
    setPromoBal(promotionalBalance);
  }, [promotionalBalance]);

  useEffect(() => {
    const hasPendingDraws = drawState.some(
      (d) => d.status !== "settled" && d.status !== "cancelled_refunded"
    );
    if (!hasPendingDraws) return;
    const id = window.setInterval(
      () => setNowMs(Date.now() + mountNowOffsetRef.current),
      1000
    );
    return () => window.clearInterval(id);
  }, [drawState]);

  // Auto-poll live settlement only when an active draw is past its scheduled draw_at
  const previousDrawStatusesRef = useRef<Record<string, string>>({});
  useEffect(() => {
    const nextMap: Record<string, string> = {};
    for (const d of drawState) nextMap[d.id] = d.status;
    for (const d of drawState) {
      const prev = previousDrawStatusesRef.current[d.id];
      if (prev && prev !== "settled" && d.status === "settled") {
        setCeremonyDrawId(d.id);
        break;
      }
    }
    previousDrawStatusesRef.current = nextMap;
  }, [drawState]);

  const waitingForDueDraw = drawState.some(
    (d) =>
      d.status !== "settled" &&
      d.status !== "cancelled_refunded" &&
      Boolean(d.draw_at) &&
      Date.parse(d.draw_at!) <= nowMs + 15_000
  );

  useEffect(() => {
    if (!waitingForDueDraw || drawState.length === 0) return;
    let active = true;
    const pollSettlement = async () => {
      try {
        const supabase = createClient();
        const ids = drawState.map((d) => d.id);
        const [{ data: latestDraws }, { data: latestResults }] = await Promise.all([
          supabase
            .from("trc_raffle_draws")
            .select(
              "id, weekday, ticket_price, winner_count, draw_time_local, status, sales_close_at, draw_at, seed_commit, seed_reveal, gross_pool, prize_pool, sponsorship_pool, config_frozen, audience_scope"
            )
            .in("id", ids),
          supabase
            .from("trc_raffle_results")
            .select("draw_id, rank, payout_amount, winner_user_id")
            .in("draw_id", ids)
            .order("rank", { ascending: true }),
        ]);
        if (!active) return;
        if (latestDraws && latestDraws.length > 0) {
          setDrawState((prev) =>
            prev.map((d) => {
              const found = (latestDraws as Draw[]).find((ld) => ld.id === d.id);
              return found ? { ...d, ...found } : d;
            })
          );
        }
        if (latestResults && latestResults.length > 0) {
          const typed = latestResults as RaffleWinnerRow[];
          const winnerIds = [...new Set(typed.map((w) => w.winner_user_id))];
          const labelById = new Map<string, string>();
          if (winnerIds.length > 0) {
            const { data: profs } = await supabase
              .from("profiles")
              .select("id, username, display_name")
              .in("id", winnerIds);
            for (const p of
              (profs as Array<{ id: string; username: string; display_name: string }> | null) ??
              []) {
              labelById.set(p.id, p.display_name || `@${p.username}`);
            }
          }
          if (!active) return;
          setWinnerRows(
            typed.map((w) => ({
              ...w,
              winner_label: labelById.get(w.winner_user_id) ?? w.winner_label ?? null,
            }))
          );
        }
      } catch {
        // Ignore transient poll errors in mocked or offline views
      }
    };

    const intervalId = window.setInterval(() => void pollSettlement(), 12_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [waitingForDueDraw, drawState]);

  async function refreshAfterPurchase(drawId: string) {
    const supabase = createClient();
    const [{ data: drawRow }, { data: tickets }, walletRes] = await Promise.all([
      supabase
        .from("trc_raffle_draws")
        .select(
          "id, weekday, ticket_price, winner_count, draw_time_local, status, sales_close_at, draw_at, seed_commit, seed_reveal, gross_pool, prize_pool, sponsorship_pool, config_frozen, audience_scope"
        )
        .eq("id", drawId)
        .maybeSingle(),
      currentUser
        ? supabase
            .from("trc_raffle_tickets")
            .select("draw_id")
            .eq("draw_id", drawId)
            .eq("user_id", currentUser.id)
        : Promise.resolve({ data: [] as Array<{ draw_id: string }> }),
      currentUser
        ? supabase.rpc("trc_coin_wallet_summary")
        : Promise.resolve({ data: null }),
    ]);

    if (drawRow) {
      setDrawState((prev) =>
        prev.map((d) => (d.id === drawId ? ({ ...d, ...drawRow } as Draw) : d))
      );
    }
    if (tickets) {
      setTicketCounts((prev) => {
        const others = prev.filter((t) => t.draw_id !== drawId);
        return [...others, { draw_id: drawId, count: tickets.length }];
      });
    }
    const walletData = walletRes?.data as {
      classifications?: { ordinary?: number; promotional?: number };
    } | null;
    if (walletData?.classifications) {
      setOrdBal(Number(walletData.classifications.ordinary ?? 0));
      setPromoBal(Number(walletData.classifications.promotional ?? 0));
    }
  }

  async function buy(draw: Draw) {
    if (!currentUser) {
      setMsg("Sign in required.");
      return;
    }
    if (submittingDrawId) return;
    if (!consent || !ageOk) {
      setMsg("Consent and 18+ attestation are required.");
      return;
    }
    if (
      draw.audience_scope === "subscribers_only" &&
      !currentUser.is_subscriber &&
      currentUser.role !== "mumcy_imisi" &&
      currentUser.role !== "chief_moderator"
    ) {
      setMsg("This raffle is exclusively for Mumcy Imisi Subscribers.");
      return;
    }
    if (!draw.seed_commit) {
      setMsg("This draw is not open for sales yet (seed commitment missing).");
      return;
    }
    if (!draw.sales_close_at || !draw.draw_at) {
      setMsg("This draw has an incomplete schedule and cannot accept entries.");
      return;
    }

    const n = counts[draw.id] || 1;
    const owned = ticketCounts.find((t) => t.draw_id === draw.id)?.count || 0;
    if (n < 1 || owned + n > 10) {
      setMsg("Ticket quantity must leave you at or under 10 for this draw.");
      return;
    }

    const total = n * Number(draw.ticket_price);
    const promo = Math.min(
      Math.max(0, Number(promoSpend[draw.id] || 0)),
      total,
      promoBal
    );
    const ordinary = total - promo;
    if (ordinary > ordBal) {
      setMsg(
        `Need ${formatTrcCoin(ordinary)} Ordinary TRC (after ${formatTrcCoin(promo)} Promotional).`
      );
      return;
    }

    const ik = intentKey(draw.id, n, promo);
    if (!pendingKeys.current[ik]) {
      pendingKeys.current[ik] = newPurchaseKey(draw.id, currentUser.id, n);
    }
    const idempotencyKey = pendingKeys.current[ik];

    setSubmittingDrawId(draw.id);
    setMsg("Submitting entry…");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_raffle_buy_tickets", {
        p_draw_id: draw.id,
        p_ticket_count: n,
        p_consent: consent,
        p_age_attested_18: ageOk,
        p_idempotency_key: idempotencyKey,
        p_promotional_amount: promo,
      });
      if (error) {
        setMsg(error.message);
        // Keep key for retry on ambiguous/network-style failures
        return;
      }
      const result = data as { replayed?: boolean; tickets?: number } | null;
      delete pendingKeys.current[ik];
      await refreshAfterPurchase(draw.id);
      setMsg(
        result?.replayed
          ? `Entry already recorded (${result.tickets ?? n} ticket(s)) for ${WEEKDAYS[draw.weekday]}.`
          : `Purchased ${n} ticket(s) for ${WEEKDAYS[draw.weekday]}.`
      );
    } catch (err) {
      setMsg(
        err instanceof Error
          ? `${err.message} — retry will reuse the same purchase key.`
          : "Network error — retry will reuse the same purchase key."
      );
    } finally {
      setSubmittingDrawId(null);
    }
  }

  function clearStalePendingKeys(drawId: string, keepKey?: string) {
    for (const key of Object.keys(pendingKeys.current)) {
      if (key.startsWith(`${drawId}:`) && key !== keepKey) {
        delete pendingKeys.current[key];
      }
    }
  }

  function onQtyChange(drawId: string, qty: number) {
    setCounts((prev) => ({ ...prev, [drawId]: qty }));
    const curPromo = Math.max(0, Number(promoSpend[drawId] || 0));
    clearStalePendingKeys(drawId, intentKey(drawId, qty, curPromo));
  }

  function onPromoChange(drawId: string, nextPromo: number) {
    const clean = Number.isFinite(nextPromo) ? Math.max(0, nextPromo) : 0;
    setPromoSpend((prev) => ({ ...prev, [drawId]: clean }));
    const curQty = counts[drawId] || 1;
    clearStalePendingKeys(drawId, intentKey(drawId, curQty, clean));
  }

  if (loadError) {
    return (
      <div>
        <PageHeader eyebrow="Raffle" title="Weekly raffle" />
        <StatusBanner
          tone="error"
          title="Raffle unavailable"
          message={loadError}
          className="mt-4"
        />
      </div>
    );
  }

  const winnersByDraw = winnerRows.reduce<Record<string, RaffleWinnerRow[]>>((acc, row) => {
    (acc[row.draw_id] ??= []).push(row);
    return acc;
  }, {});
  const featuredDraw = resolveFeaturedRaffleDraw(drawState, nowMs);
  const activeCeremonyDraw = ceremonyDrawId
    ? drawState.find((d) => d.id === ceremonyDrawId) ?? null
    : null;
  const activeCeremonyWinners = activeCeremonyDraw
    ? winnersByDraw[activeCeremonyDraw.id] ?? []
    : [];

  return (
    <div>
      <PageHeader
        eyebrow="Raffle"
        title="Weekly TRC Coin raffle"
        description="Pay with Ordinary TRC, Promotional TRC, or a mix. Platform fee follows the draw fee setting. Africa/Lagos schedule. Max 10 tickets per draw."
      />
      <p className="mt-2 text-xs text-[var(--trc-ink-muted)] sm:mt-3">
        {raffleBoardDisclaimer()}{" "}
        <Link
          href={PRODUCT_ROUTES.giveaways}
          className="font-semibold text-[var(--trc-blue)] underline-offset-2 hover:underline"
        >
          Open legacy giveaways
        </Link>
        .
      </p>

      {!currentUser ? (
        <StatusBanner
          tone="info"
          title="Sign in to enter"
          message="Balances and ticket purchases require a member session."
          action={
            <Link
              href="/auth?mode=login&next=/raffle"
              className="trc-btn-primary inline-flex items-center rounded-xl px-4 py-2 text-xs"
            >
              Sign in
            </Link>
          }
          className="mt-4"
        />
      ) : null}

      {featuredDraw ? (
        <RaffleBroadcastSpotlight
          draw={featuredDraw}
          winnersCount={(winnersByDraw[featuredDraw.id] || []).length}
          nowMs={nowMs}
          onWatchCeremony={(d) => setCeremonyDrawId(d.id)}
        />
      ) : null}

      <section className="trc-sheet trc-fade-in mt-4 space-y-4 rounded-2xl p-4 sm:mt-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--trc-border)] pb-3">
          <p className="trc-eyebrow">Available Balances</p>
          <p className="text-sm font-semibold tabular-nums text-[var(--trc-ink)]">
            Ordinary {formatTrcCoin(ordBal)} <span className="text-[var(--trc-ink-muted)]">·</span> Promotional{" "}
            {formatTrcCoin(promoBal)}
          </p>
        </div>
        <div className="space-y-1 text-sm text-[var(--trc-ink-soft)]">
          <label htmlFor="raffle-consent" className="flex min-h-10 items-center gap-2.5 cursor-pointer">
            <input
              id="raffle-consent"
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            I accept the raffle terms and consent to enter.
          </label>
          {currentUser ? <InlineAdultDeclaration source="raffle" onConfirmed={markAgeConfirmed} /> : <p className="text-xs text-[var(--trc-ink-muted)]">Sign in to enter. You can confirm your 18+ declaration here after signing in.</p>}
        </div>

        {msg ? <StatusBanner tone={buyBannerTone(msg)} message={msg} /> : null}

        <ul className="trc-hairline-list border-t border-[var(--trc-border)] pt-2">
          {drawState.length === 0 ? (
            <li className="list-none">
              <EmptyState
                variant="inline"
                eyebrow="Raffle board"
                title="No raffle draws open"
                description="Weekday draws (Mon–Sun entry amounts) appear here when a scheduled instance is on sale."
                actionLabel="Open legacy giveaways"
                actionHref={PRODUCT_ROUTES.giveaways}
              />
            </li>
          ) : null}
          {drawState.map((draw) => {
            const owned = ticketCounts.find((t) => t.draw_id === draw.id)?.count || 0;
            const busy = submittingDrawId === draw.id;
            const terminal =
              draw.status === "settled" || draw.status === "cancelled_refunded";
            const salesOpen =
              draw.status === "scheduled" || draw.status === "open"
                ? Boolean(
                    draw.seed_commit &&
                      draw.sales_close_at &&
                      draw.draw_at &&
                      new Date(draw.sales_close_at).getTime() > nowMs
                  )
                : false;
            const audienceAllowed =
              draw.audience_scope !== "subscribers_only" ||
              !currentUser ||
              Boolean(currentUser.is_subscriber) ||
              currentUser.role === "mumcy_imisi" ||
              currentUser.role === "chief_moderator";
            const atTicketLimit = owned >= 10;
            const drawDateLabel = formatLagosDate(draw.draw_at);
            const closeTimeLabel = formatLagosTime(draw.sales_close_at);
            const sponsorPoolAmt = Number(draw.sponsorship_pool ?? 0);
            const drawWinners = (winnersByDraw[draw.id] || []).sort(
              (a, b) => a.rank - b.rank
            );
            const youWon = currentUser
              ? drawWinners.some((w) => w.winner_user_id === currentUser.id)
              : false;
            const reveal = shortHash(draw.seed_reveal);
            return (
              <li
                key={draw.id}
                className="py-3.5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[var(--trc-ink)]">
                    {WEEKDAYS[draw.weekday]}
                    {drawDateLabel ? (
                      <span className="ml-1.5 text-xs font-normal text-[var(--trc-ink-muted)]">
                        · {drawDateLabel}
                      </span>
                    ) : null}
                    {draw.audience_scope === "subscribers_only" ? (
                      <span className="ml-2 rounded-full border border-[var(--trc-border-strong)] bg-[var(--trc-blue-soft)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--trc-blue)]">
                        Subscribers only
                      </span>
                    ) : null}
                    {terminal ? (
                      <span
                        className={`ml-2 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                          draw.status === "settled"
                            ? "border-[var(--trc-border-strong)] bg-[var(--trc-mint-soft)] text-[var(--trc-mint)]"
                            : "border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] text-[var(--trc-ink-muted)]"
                        }`}
                      >
                        {draw.status === "settled" ? "Settled" : "Cancelled"}
                      </span>
                    ) : (
                      <span
                        className={`ml-2 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                          salesOpen
                            ? "border-[var(--trc-mint)]/35 bg-[var(--trc-mint-soft)] text-[var(--trc-mint)]"
                            : "border-[var(--trc-border)] bg-[var(--trc-surface-2)] text-[var(--trc-ink-muted)]"
                        }`}
                      >
                        {salesOpen ? "Open" : "Scheduled"}
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-[var(--trc-ink-muted)]">
                    {formatTrcCoin(draw.ticket_price)} TRC / ticket · {draw.winner_count}{" "}
                    winner(s) · Draw {draw.draw_time_local} WAT
                    {closeTimeLabel ? ` (closes ${closeTimeLabel} WAT)` : ""}
                  </p>
                  {!terminal ? (
                    (() => {
                      const cd = formatLagosCountdown(
                        salesOpen ? draw.sales_close_at : draw.draw_at,
                        nowMs
                      );
                      if (!cd || cd.expired) return null;
                      return (
                        <p className="mt-0.5 text-[11px] font-bold text-[var(--trc-blue)] tabular-nums">
                          {salesOpen ? "Ticket window closes in " : "Official draw in "}
                          {cd.label}
                        </p>
                      );
                    })()
                  ) : null}
                  <p className="text-xs text-[var(--trc-ink-muted)] tabular-nums">
                    Pool {formatTrcCoin(draw.gross_pool)} · Prize{" "}
                    {formatTrcCoin(draw.prize_pool)}
                    {sponsorPoolAmt > 0 ? ` · Sponsored ${formatTrcCoin(sponsorPoolAmt)}` : ""} · You hold {owned}/10
                    {draw.seed_commit ? " · commit published" : " · awaiting commit"}
                    {reveal ? ` · reveal ${reveal}` : ""}
                  </p>
                  {draw.lead_sponsors && draw.lead_sponsors.length > 0 ? (
                    <p className="mt-0.5 text-xs font-medium text-[var(--trc-gold)]">
                      Sponsored by {draw.lead_sponsors.join(", ")}
                    </p>
                  ) : null}
                  {drawWinners.length > 0 ? (
                    <div className="mt-1 space-y-1">
                      <p
                        className={`text-xs font-semibold ${
                          youWon ? "text-[var(--trc-blue)]" : "text-[var(--trc-mint)]"
                        }`}
                      >
                        {youWon ? "You won · " : "Winners · "}
                        {drawWinners
                          .map(
                            (w) =>
                              `#${w.rank} ${w.winner_label || w.winner_user_id.slice(0, 8)} (${formatTrcCoin(w.payout_amount)})`
                          )
                          .join(" · ")}
                      </p>
                      {youWon ? (
                        <p className="text-xs text-[var(--trc-ink-muted)]">
                          Prize TRC is already in your withdrawable wallet.{" "}
                          <Link
                            href="/wallet"
                            className="font-semibold text-[var(--trc-blue)] underline-offset-2 hover:underline"
                          >
                            Open wallet to convert or sell
                          </Link>
                          .
                        </p>
                      ) : null}
                    </div>
                  ) : terminal && draw.status === "settled" && owned > 0 ? (
                    <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">
                      Settled — winner details will appear when results are posted.
                    </p>
                  ) : null}
                </div>
                <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-end">
                  {!terminal ? (
                    <>
                      <label className="flex min-w-0 flex-1 flex-col gap-1 text-[11px] font-semibold text-[var(--trc-ink-muted)] sm:flex-none">
                        <span>Tickets</span>
                        <input
                          type="number"
                          min={1}
                          max={Math.max(1, 10 - owned)}
                          disabled={busy || !salesOpen || !currentUser || !audienceAllowed || atTicketLimit}
                          className="trc-field w-full sm:w-20 disabled:opacity-50"
                          value={counts[draw.id] || 1}
                          onChange={(e) => onQtyChange(draw.id, Number(e.target.value))}
                          aria-label="Ticket count"
                        />
                      </label>
                      <label className="flex min-w-0 flex-1 flex-col gap-1 text-[11px] font-semibold text-[var(--trc-ink-muted)] sm:flex-none">
                        <span>Promo TRC</span>
                        <input
                          type="number"
                          min={0}
                          step={1}
                          disabled={busy || !salesOpen || !currentUser || !audienceAllowed || atTicketLimit}
                          className="trc-field w-full sm:w-28 disabled:opacity-50"
                          value={promoSpend[draw.id] ?? 0}
                          onChange={(e) => onPromoChange(draw.id, Number(e.target.value))}
                          aria-label="Promotional TRC to spend"
                          title="Promotional TRC to apply"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={
                          busy ||
                          !salesOpen ||
                          !consent ||
                          !ageOk ||
                          !currentUser ||
                          !audienceAllowed ||
                          atTicketLimit
                        }
                        className="trc-gold-btn min-h-11 rounded-xl px-4 text-sm disabled:opacity-100 disabled:bg-[var(--trc-surface-2)] disabled:text-[var(--trc-ink-muted)] disabled:border disabled:border-[var(--trc-border)] disabled:shadow-none disabled:cursor-not-allowed sm:min-h-[2.75rem]"
                        onClick={() => void buy(draw)}
                      >
                        {busy
                          ? "Submitting…"
                          : !audienceAllowed
                            ? "Subscribers only"
                            : atTicketLimit
                              ? "Max 10/10"
                              : salesOpen
                                ? "Enter"
                                : "Sales closed"}
                      </button>
                    </>
                  ) : (
                    <div className="flex flex-col items-start gap-2 sm:items-end">
                      {drawWinners.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setCeremonyDrawId(draw.id)}
                          className="trc-btn-quiet !rounded-xl !px-3.5 !py-2 text-xs font-extrabold cursor-pointer"
                        >
                          Watch Reveal
                        </button>
                      ) : null}
                      <p className="text-xs text-zinc-500 sm:text-right">
                        {owned > 0
                          ? "Your entries are on this settled draw."
                          : "Draw closed — entry unavailable."}
                      </p>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <RaffleCeremonyModal
        open={Boolean(activeCeremonyDraw)}
        draw={activeCeremonyDraw}
        winners={activeCeremonyWinners}
        currentUserId={currentUser?.id}
        onClose={() => setCeremonyDrawId(null)}
      />
    </div>
  );
}
