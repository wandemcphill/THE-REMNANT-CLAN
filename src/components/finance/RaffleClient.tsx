"use client";

import { useCallback, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { PageHeader } from "@/components/layout/PageChrome";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { formatTrcCoin } from "@/lib/finance/money";
import {
  PRODUCT_ROUTES,
  raffleBoardDisclaimer,
} from "@/lib/giveaways/product-separation";
import type { Profile } from "@/types/database";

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
  gross_pool: number | string;
  prize_pool: number | string;
  config_frozen: boolean;
  audience_scope?: "all" | "subscribers_only";
};

type Props = {
  currentUser: Profile | null;
  draws: Draw[];
  loadError: string | null;
  myTickets: Array<{ draw_id: string; count: number }>;
  ordinaryBalance?: number;
  promotionalBalance?: number;
};

function newPurchaseKey(drawId: string, userId: string, qty: number) {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Math.random().toString(36).slice(2)}${Date.now()}`;
  return `raffle:${drawId}:${userId}:${qty}:${rand}`;
}

export function RaffleClient({
  currentUser,
  draws,
  loadError,
  myTickets,
  ordinaryBalance = 0,
  promotionalBalance = 0,
}: Props) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [promoSpend, setPromoSpend] = useState<Record<string, number>>({});
  const [consent, setConsent] = useState(false);
  const [ageOk, setAgeOk] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [submittingDrawId, setSubmittingDrawId] = useState<string | null>(null);
  const [ticketCounts, setTicketCounts] = useState(myTickets);
  const [drawState, setDrawState] = useState(draws);
  /** Stable key per in-flight / retryable purchase intent (drawId+qty). */
  const pendingKeys = useRef<Record<string, string>>({});

  const intentKey = useCallback((drawId: string, qty: number) => `${drawId}:${qty}`, []);

  async function refreshAfterPurchase(drawId: string) {
    const supabase = createClient();
    const [{ data: drawRow }, { data: tickets }] = await Promise.all([
      supabase
        .from("trc_raffle_draws")
        .select(
          "id, weekday, ticket_price, winner_count, draw_time_local, status, sales_close_at, draw_at, seed_commit, gross_pool, prize_pool, config_frozen, audience_scope"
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
      promotionalBalance
    );
    const ordinary = total - promo;
    if (ordinary > ordinaryBalance) {
      setMsg(
        `Need ${formatTrcCoin(ordinary)} Ordinary TRC (after ${formatTrcCoin(promo)} Promotional).`
      );
      return;
    }

    const ik = intentKey(draw.id, n);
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

  function onQtyChange(drawId: string, qty: number) {
    setCounts((prev) => ({ ...prev, [drawId]: qty }));
    // Changing quantity is a new intended purchase — drop old pending key for other qtys
    for (const key of Object.keys(pendingKeys.current)) {
      if (key.startsWith(`${drawId}:`) && key !== intentKey(drawId, qty)) {
        delete pendingKeys.current[key];
      }
    }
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

  return (
    <div>
      <PageHeader
        eyebrow="Raffle"
        title="Weekly TRC Coin raffle"
        description="Pay with Ordinary TRC, Promotional TRC, or a mix. Platform fee follows the draw fee setting. Africa/Lagos schedule. Max 10 tickets per draw."
      />
      <p className="mt-2 text-xs text-zinc-400 sm:mt-3">
        {raffleBoardDisclaimer()}{" "}
        <Link
          href={PRODUCT_ROUTES.giveaways}
          className="text-amber-300 underline-offset-2 hover:underline"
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
          className="mt-4"
        />
      ) : null}
      {!currentUser ? (
        <div className="mt-3">
          <Link
            href="/auth?mode=login&next=/raffle"
            className="trc-gold-btn inline-flex items-center rounded-xl px-4 text-sm"
          >
            Sign in
          </Link>
        </div>
      ) : null}

      <section className="trc-card trc-fade-in mt-4 space-y-3 rounded-3xl p-4 sm:mt-5 sm:space-y-4 sm:p-5">
        <div>
          <p className="trc-eyebrow">Wallet</p>
          <p className="trc-row mt-2 text-sm tabular-nums text-zinc-300">
            Ordinary {formatTrcCoin(ordinaryBalance)} · Promotional{" "}
            {formatTrcCoin(promotionalBalance)}
          </p>
        </div>
        <div className="space-y-2.5 text-sm text-zinc-300 sm:space-y-3">
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            I accept the raffle terms and consent to enter.
          </label>
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={ageOk}
              onChange={(e) => setAgeOk(e.target.checked)}
            />
            I am 18 years of age or older.
          </label>
        </div>

        {msg ? (
          <StatusBanner
            tone={
              msg.startsWith("Purchased") || msg.startsWith("Entry already")
                ? "success"
                : msg === "Submitting entry…"
                  ? "info"
                  : "error"
            }
            message={msg}
          />
        ) : null}

        <ul className="space-y-2">
          {drawState.length === 0 ? (
            <li className="list-none">
              <EmptyState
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
            const salesOpen =
              draw.status === "scheduled" || draw.status === "open"
                ? Boolean(
                    draw.seed_commit &&
                      draw.sales_close_at &&
                      draw.draw_at &&
                      new Date(draw.sales_close_at).getTime() > Date.now()
                  )
                : false;
            return (
              <li
                key={draw.id}
                className="trc-row flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-medium text-zinc-100">
                    {WEEKDAYS[draw.weekday]}
                    {draw.audience_scope === "subscribers_only" ? (
                      <span className="ml-2 rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-200">
                        Subscribers only
                      </span>
                    ) : null}
                  </p>
                  <p className="text-sm text-zinc-500">
                    {formatTrcCoin(draw.ticket_price)} TRC / ticket · {draw.winner_count}{" "}
                    winner(s) · {draw.draw_time_local} LAGOS · {draw.status}
                  </p>
                  <p className="text-xs text-zinc-500">
                    Pool {formatTrcCoin(draw.gross_pool)} · Prize{" "}
                    {formatTrcCoin(draw.prize_pool)} · You hold {owned}/10
                    {draw.seed_commit ? " · commit published" : " · awaiting commit"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, 10 - owned)}
                    disabled={busy || !salesOpen || !currentUser}
                    className="trc-field w-20 disabled:opacity-50"
                    value={counts[draw.id] || 1}
                    onChange={(e) => onQtyChange(draw.id, Number(e.target.value))}
                    aria-label="Ticket count"
                  />
                  <input
                    type="number"
                    min={0}
                    step={1}
                    disabled={busy || !salesOpen || !currentUser}
                    className="trc-field w-28 disabled:opacity-50"
                    value={promoSpend[draw.id] ?? 0}
                    onChange={(e) =>
                      setPromoSpend((prev) => ({
                        ...prev,
                        [draw.id]: Number(e.target.value),
                      }))
                    }
                    aria-label="Promotional TRC to spend"
                    title="Promotional TRC to apply"
                  />
                  <button
                    type="button"
                    disabled={busy || !salesOpen || !consent || !ageOk || !currentUser}
                    className="trc-gold-btn rounded-xl px-4 text-sm disabled:opacity-50"
                    onClick={() => void buy(draw)}
                  >
                    {busy ? "Submitting…" : "Enter"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
