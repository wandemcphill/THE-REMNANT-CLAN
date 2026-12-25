"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { PageHeader } from "@/components/layout/PageChrome";
import { useRouter } from "next/navigation";
import type { Profile } from "@/types/database";
import type {
  TrcCoinLedgerTransaction,
  TrcCoinPurchaseOrder,
  TrcCoinWalletSummary,
} from "@/lib/finance/types";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";
import {
  canonicalPositiveCoin,
  clearStoredLedgerAttempt,
  loadStoredLedgerAttempt,
  resolveLedgerAttempt,
  saveStoredLedgerAttempt,
  type LedgerAttempt,
} from "@/lib/finance/ledger-attempt";
import { ORDINARY_AVAILABLE_LABEL } from "@/lib/finance/wallet-integrity";
import { wholesalePurchaseReturnNotice } from "@/lib/finance/wholesale-purchase-return";
import { directMemberPurchaseReturnNotice } from "@/lib/finance/member-purchase-return";
import type { DirectMemberPurchaseOrder } from "@/lib/finance/member-purchase";
import { createClient } from "@/lib/supabase/client";

type Props = {
  currentUser: Profile;
  summary: TrcCoinWalletSummary | null;
  summaryError: string | null;
  transactions: TrcCoinLedgerTransaction[];
  transactionsError: string | null;
  purchaseOrders: TrcCoinPurchaseOrder[];
  purchaseOrdersError: string | null;
  /** FUND-06: `?purchase=` internal_reference from wholesale gateway callback. */
  purchaseReturnRef?: string | null;
  directPurchaseOrders?: DirectMemberPurchaseOrder[];
  directPurchaseOrdersError?: string | null;
  directPurchaseReturnRef?: string | null;
};

function Metric({
  label,
  value,
  row = false,
}: {
  label: string;
  value: string;
  row?: boolean;
}) {
  if (row) {
    return (
      <div className="flex items-center justify-between gap-3 py-2.5 px-1">
        <p className="text-xs font-semibold text-[var(--trc-ink-muted)]">{label}</p>
        <p className="font-mono text-sm font-bold tabular-nums text-[var(--trc-ink)]">{value}</p>
      </div>
    );
  }
  return (
    <div>
      <p className="trc-eyebrow">{label}</p>
      <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[var(--trc-ink)]">
        {value}
      </p>
    </div>
  );
}

export function WalletClient({
  currentUser,
  summary,
  summaryError,
  transactions,
  transactionsError,
  purchaseOrders,
  purchaseOrdersError,
  purchaseReturnRef = null,
  directPurchaseOrders = [],
  directPurchaseOrdersError = null,
  directPurchaseReturnRef = null,
}: Props) {
  const router = useRouter();
  const [convertAmount, setConvertAmount] = useState("");
  const [cashEstimateAmount,setCashEstimateAmount]=useState("1000");
  const [sellRates,setSellRates]=useState<number[]>([]);
  const [convertError, setConvertError] = useState<string | null>(null);
  const [convertNotice, setConvertNotice] = useState<string | null>(null);
  const [giftHistory, setGiftHistory] = useState<
    Array<{
      id: string;
      gift_kind: string;
      gross_amount: number;
      beneficiary_amount: number;
      public_anonymous: boolean;
      status: string;
      created_at: string;
      sender_user_id: string | null;
      beneficiary_profile_id: string;
      sender?: { username?: string; display_name?: string } | null;
      recipient?: { username?: string; display_name?: string } | null;
    }>
  >([]);
  const [giftHistoryLoaded, setGiftHistoryLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    const client = createClient() as any;
    if (typeof client?.from !== "function" || typeof client?.rpc !== "function") {
      return () => { active = false; };
    }

    void (async () => {
      try {
        const primary = await client.rpc("trc_list_marketplace_traders", { p_profile_ids: null });
        let approvedTraders = !primary.error && Array.isArray(primary.data) ? primary.data : [];
        if (primary.error) {
          const fallback = await client.rpc("trc_list_approved_trader_cards", { p_profile_ids: null });
          approvedTraders = !fallback.error && Array.isArray(fallback.data) ? fallback.data : [];
        }
        const approvedTraderIds = Array.from(new Set(
          approvedTraders
            .map((trader: any) => trader?.id)
            .filter((id: unknown): id is string => typeof id === "string" && id.length > 0)
        ));
        if (approvedTraderIds.length === 0) {
          if (active) setSellRates([]);
          return;
        }

        const { data, error } = await client
          .from("trc_trader_offers")
          .select("rate_ngn")
          .in("trader_profile_id", approvedTraderIds)
          .eq("side", "buy")
          .eq("asset_unit", "trc_coin")
          .eq("status", "active")
          .gt("buy_capacity", 0);
        if (active) {
          setSellRates(error ? [] : (data || [])
            .map((row: any) => Number(row.rate_ngn))
            .filter((rate: number) => Number.isFinite(rate) && rate > 0));
        }
      } catch {
        if (active) setSellRates([]);
      }
    })();

    return () => { active = false; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/gifts/history", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { gifts: [] }))
      .then((json: { gifts?: typeof giftHistory }) => {
        if (!cancelled && Array.isArray(json.gifts)) {
          setGiftHistory(json.gifts);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setGiftHistoryLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const [converting, setConverting] = useState(false);
  const convertingRef = useRef(false);
  const convertAttemptRef = useRef<LedgerAttempt | null>(null);
  const convertStorageKey = `trc:prize-convert:${currentUser.id}`;
  const classifications = summary?.classifications;
  const purchaseReturn = wholesalePurchaseReturnNotice(purchaseReturnRef, purchaseOrders);
  const directPurchaseReturn = directMemberPurchaseReturnNotice(directPurchaseReturnRef, directPurchaseOrders);

  const currentSellRates=[...sellRates].sort((a,b)=>a-b);
  const estimateMin=currentSellRates[0] ?? null;
  const estimateMax=currentSellRates[currentSellRates.length-1] ?? null;
  const estimatedCashLow=estimateMin==null?null:Number(cashEstimateAmount||0)*estimateMin;
  const estimatedCashHigh=estimateMax==null?null:Number(cashEstimateAmount||0)*estimateMax;
  const withdrawablePrizeBalance = Number(classifications?.withdrawable_prize ?? 0) || 0;
  const prizeSellEstimateLow = estimateMin == null ? null : withdrawablePrizeBalance * estimateMin;
  const prizeSellEstimateHigh = estimateMax == null ? null : withdrawablePrizeBalance * estimateMax;

  function convertPrize() {
    if (convertingRef.current) return;
    const amount = canonicalPositiveCoin(convertAmount);
    if (!amount) {
      setConvertError("Enter a positive amount");
      return;
    }
    const random =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const prior = convertAttemptRef.current ?? loadStoredLedgerAttempt(convertStorageKey);
    const attempt = resolveLedgerAttempt(
      prior,
      `prize-convert:${currentUser.id}:${amount}`,
      random
    );
    convertAttemptRef.current = attempt;
    saveStoredLedgerAttempt(convertStorageKey, attempt);
    convertingRef.current = true;
    setConverting(true);
    setConvertError(null);
    setConvertNotice(null);
    void (async () => {
      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc("trc_coin_convert_prize_to_ordinary", {
          p_amount: Number(amount),
          p_idempotency_key: attempt.key,
        });
        if (error) {
          setConvertError(`${error.message} Confirm again retries this amount.`);
          return;
        }
        convertAttemptRef.current = null;
        clearStoredLedgerAttempt(convertStorageKey);
        const replayed = Boolean(
          (data as { idempotent?: boolean } | null)?.idempotent
        );
        const converted = String(
          (data as { converted?: string | number } | null)?.converted ?? amount
        );
        setConvertNotice(
          replayed
            ? `This conversion was already posted (${converted} TRC). No second debit was made.`
            : `Converted ${converted} Withdrawable Prize TRC to Ordinary TRC.`
        );
        setConvertAmount("");
        router.refresh();
      } finally {
        convertingRef.current = false;
        setConverting(false);
      }
    })();
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        eyebrow="TRC Coin Wallet"
        title={currentUser.display_name}
        description="Ordinary, promotional, Referral TRC, and withdrawable-prize balances stay separate. Referral TRC is restricted to eligible in-app use — never cash-out, Ajo or standard raffles."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/wallet/campaigns"
              className="trc-btn-quiet inline-flex items-center rounded-xl px-4 text-sm"
            >
              Campaigns
            </Link>
            <Link
              href="/wallet/claim"
              className="trc-gold-btn inline-flex items-center rounded-xl px-5 text-sm"
            >
              Daily claim
            </Link>
            <Link
              href="/marketplace/buy#direct-purchase"
              className="inline-flex min-h-11 items-center rounded-xl bg-emerald-400 px-4 text-xs font-black text-[#07111F] hover:brightness-105"
            >
              BUY DIRECT
            </Link>
            <Link
              href="/marketplace/sell?asset=trc_coin"
              className="inline-flex min-h-11 items-center rounded-xl border border-amber-300 bg-amber-300/10 px-4 text-xs font-black text-amber-200 hover:bg-amber-300/20"
            >
              SELL VIA P2P
            </Link>
          </div>
        }
      />

      {purchaseReturn ? (
        <StatusBanner
          tone={purchaseReturn.tone}
          title={purchaseReturn.title}
          message={purchaseReturn.message}
        />
      ) : null}

      {directPurchaseReturn ? (
        <StatusBanner
          tone={directPurchaseReturn.tone}
          title={directPurchaseReturn.title}
          message={directPurchaseReturn.message}
        />
      ) : null}

      <section className="trc-sheet rounded-2xl border border-emerald-400/25 bg-emerald-400/5 p-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <h2 className="text-sm font-black text-white">P2P cash-out estimator</h2>
            <p className="mt-1 text-xs text-zinc-300">Enter the TRC Coin amount you want to sell. This estimate uses active verified trader buy rates; the exact Naira amount depends on the trader and offer you accept.</p>
            <input type="number" min="0" step="1" value={cashEstimateAmount} onChange={e=>setCashEstimateAmount(e.target.value)} className="trc-field mt-2 w-full sm:max-w-xs" aria-label="TRC Coin amount to estimate"/>
            {estimateMin==null ? <p className="mt-2 text-xs text-zinc-400">No active TRC Coin buy offers are available right now.</p> : <p className="mt-2 text-sm font-bold text-emerald-200">Estimated proceeds: ₦{new Intl.NumberFormat("en-NG",{maximumFractionDigits:0}).format(estimatedCashLow||0)} – ₦{new Intl.NumberFormat("en-NG",{maximumFractionDigits:0}).format(estimatedCashHigh||0)}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/marketplace/buy#direct-purchase" className="trc-gold-btn inline-flex min-h-11 items-center rounded-lg px-4 text-xs font-black">BUY DIRECT</Link>
            <Link href="/marketplace/buy#p2p-offers" className="trc-btn-quiet inline-flex min-h-11 items-center rounded-lg px-4 text-xs font-black">BUY VIA P2P</Link>
            <Link href="/marketplace/sell?asset=trc_coin" className="trc-btn-quiet inline-flex min-h-11 items-center rounded-lg px-4 text-xs font-black">SELL VIA P2P</Link>
          </div>
        </div>
      </section>

      <section className="trc-sheet trc-texture-vault trc-fade-in rounded-2xl p-5 sm:p-6">
        {summaryError || !summary ? (
          <StatusBanner
            tone="error"
            title="Wallet unavailable"
            message={
              summaryError ||
              "Financial tables could not be loaded. No balance is shown."
            }
          />
        ) : (() => {
          const ord = Number(classifications?.ordinary ?? summary.available) || 0;
          const promo = Number(classifications?.promotional ?? 0) || 0;
          const prize = Number(classifications?.withdrawable_prize ?? 0) || 0;
          const referral = Number(classifications?.referral ?? 0) || 0;
          const dailyBonus = Number(classifications?.daily_bonus ?? 0) || 0;
          const sum = Math.max(0.0001, ord + promo + prize + referral + dailyBonus);
          const ordPct = (ord / sum) * 100;
          const promoPct = (promo / sum) * 100;
          const prizePct = (prize / sum) * 100;
          const referralPct = (referral / sum) * 100;
          const dailyBonusPct = (dailyBonus / sum) * 100;
          return (
          <div>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="trc-eyebrow">{ORDINARY_AVAILABLE_LABEL}</p>
                <div className="mt-1 font-display text-4xl font-bold tracking-tight text-[var(--trc-blue)] tabular-nums sm:text-5xl">
                  {formatTrcCoin(classifications?.ordinary ?? summary.available)}
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--trc-ink-muted)] tabular-nums">
                Total ledger: {formatTrcCoin(ord + promo + prize + referral + dailyBonus)} TRC
              </span>
            </div>

            {/* Proportional five-bucket liquidity allocation */}
            <div className="mt-4 space-y-1.5">
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--trc-surface-2)] flex gap-0.5" aria-hidden>
                {ordPct > 0 ? (
                  <span style={{ width: `${ordPct}%` }} className="h-full bg-[var(--trc-blue)] transition-all" />
                ) : null}
                {promoPct > 0 ? (
                  <span style={{ width: `${promoPct}%` }} className="h-full bg-[var(--trc-flame)] transition-all" />
                ) : null}
                {prizePct > 0 ? (
                  <span style={{ width: `${prizePct}%` }} className="h-full bg-[var(--trc-mint)] transition-all" />
                ) : null}
                {referralPct > 0 ? (
                  <span style={{ width: `${referralPct}%` }} className="h-full bg-[#A78BFA] transition-all" />
                ) : null}
                {dailyBonusPct > 0 ? (
                  <span style={{ width: `${dailyBonusPct}%` }} className="h-full bg-[#F59E0B] transition-all" />
                ) : null}
              </div>
              {ord + promo + prize + referral + dailyBonus === 0 ? (
                <p className="text-[11px] font-medium text-[var(--trc-ink-muted)]">
                  No TRC Coins held yet — claim 20 free Daily Bonus TRC each Lagos day for qualifying game wagers, or buy verified coins below.
                </p>
              ) : null}
            </div>

            <div className="mt-4 grid gap-4 sm:mt-5 sm:grid-cols-2 xl:grid-cols-5 border-t border-[var(--trc-border)] pt-4 sm:gap-0 sm:divide-x sm:divide-[var(--trc-border)]">
              <div className="space-y-1 sm:pr-4">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--trc-blue)]" />
                  <span>Bucket 1</span>
                </div>
                <Metric
                  label="Ordinary TRC Coin"
                  value={formatTrcCoin(classifications?.ordinary ?? summary.available)}
                />
              </div>
              <div className="space-y-1 sm:px-4">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--trc-flame)]" />
                  <span>Bucket 2</span>
                </div>
                <Metric
                  label="Promotional TRC"
                  value={formatTrcCoin(classifications?.promotional ?? 0)}
                />
              </div>
              <div className="space-y-1 sm:pl-4">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--trc-mint)]" />
                  <span>Bucket 3</span>
                </div>
                <Metric
                  label="Withdrawable Prize TRC"
                  value={formatTrcCoin(classifications?.withdrawable_prize ?? 0)}
                />
              </div>
              <div className="space-y-1 border-t border-[var(--trc-border)] pt-3 sm:border-t-0 sm:pt-0 sm:pl-4">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">
                  <span className="h-2 w-2 rounded-full bg-[#A78BFA]" />
                  <span>Bucket 4</span>
                </div>
                <Metric label="Referral TRC · restricted" value={formatTrcCoin(classifications?.referral ?? 0)} />
                <p className="text-[10px] leading-relaxed text-[var(--trc-ink-muted)]">Eligible games, rooms and shops; coin-entry sponsored raffle exception only. Never withdrawable or usable in Ajo/standard raffles.</p>
              </div>
              <div className="space-y-1 border-t border-[var(--trc-border)] pt-3 sm:border-t-0 sm:pt-0 sm:pl-4">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">
                  <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
                  <span>Bucket 5</span>
                </div>
                <Metric label="Daily Bonus TRC · wagers only" value={formatTrcCoin(classifications?.daily_bonus ?? 0)} />
                <p className="text-[10px] leading-relaxed text-[var(--trc-ink-muted)]">Qualifying game wagers only. Not withdrawable or usable in any raffle (including sponsored raffles) or Ajo.</p>
              </div>
            </div>
            <p className="mt-3 text-xs sm:text-sm text-[var(--trc-ink-muted)]">
              Ordinary: eligible for gifts, Ajo and raffles. Promotional: standard raffles only.
              Referral TRC: eligible in-app uses, with coin-entry sponsored raffle exception.
              Daily Bonus TRC: qualifying game wagers only; never Ajo, any raffle or withdrawal.
              Withdrawable Prize TRC: verified trader sale or 1:1 conversion to Ordinary. Referral TRC remains restricted to permitted in-app spending.

              Ordinary: gifts &amp; raffles. Promotional: raffles only (includes the daily 5 TRC
              claim). Withdrawable Prize: marketplace sale or free 1:1 convert to Ordinary —
              never mixed with promotional claims.
            </p>
          </div>
          );
        })()}

        <div className="mt-4 flex flex-wrap gap-2 sm:mt-5" aria-label="Wallet money journey">
          <Link href="/wallet/claim" className="trc-btn-quiet">
            Daily claim
          </Link>
          <Link href="/marketplace/buy#direct-purchase" className="trc-btn-quiet">
            Buy direct
          </Link>
          <Link href="/marketplace/buy#p2p-offers" className="trc-btn-quiet">
            Buy via P2P
          </Link>
          <Link href="/marketplace/sell" className="trc-btn-quiet">
            Sell via P2P
          </Link>
          <Link href="/marketplace/orders" className="trc-btn-quiet">
            Orders
          </Link>
          <Link href="/raffle" className="trc-btn-quiet">
            Raffle
          </Link>
          <Link href="/arena" className="trc-btn-quiet">
            Arena
          </Link>
          <Link href="/quizzes" className="trc-btn-quiet">
            Quizzes
          </Link>
        </div>
      </section>

      {summary && !summaryError ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
          <section className="trc-sheet space-y-3 rounded-2xl p-4 sm:space-y-4 sm:p-5 lg:col-span-6">
            <div>
              <p className="trc-eyebrow">Prize</p>
              <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
                Convert prize to ordinary
              </h2>
              <p className="mt-1 text-sm text-[var(--trc-ink-muted)]">
                Raffle, Arena, and Box Game winnings land as{" "}
                <strong className="text-[var(--trc-ink)]">Withdrawable Prize TRC</strong>. To
                cash out to fiat via a verified trader, keep your balance as Withdrawable Prize
                and sell it directly on{" "}
                <Link
                  href="/marketplace/sell"
                  className="font-semibold text-[var(--trc-blue)] underline-offset-2 hover:underline"
                >
                  Marketplace → Sell
                </Link>
                . Only convert 1:1 to Ordinary if you want to spend coins on gifts, raffles,
                stickers, or DM passes — conversion to Ordinary is one-way and cannot be reversed.
              </p>
            </div>
            {withdrawablePrizeBalance > 0 ? (
              <div className="rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4" data-testid="prize-p2p-sell-callout">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-black uppercase tracking-wider text-emerald-200">Your prize can be sold</p>
                    <p className="mt-1 font-mono text-2xl font-black text-white">{formatTrcCoin(withdrawablePrizeBalance)} TRC</p>
                    {sellRates.length > 0 ? (
                      <p className="mt-1 text-xs text-emerald-100">
                        {sellRates.length} active approved-trader buy offer{sellRates.length === 1 ? "" : "s"} · indicative payout range {formatNgn(prizeSellEstimateLow ?? 0)}–{formatNgn(prizeSellEstimateHigh ?? 0)}.
                      </p>
                    ) : (
                      <p className="mt-1 text-xs text-emerald-100">No active approved-trader buy offers are available right now. Open the P2P sell book to check again.</p>
                    )}
                    <p className="mt-1 text-[11px] text-emerald-100/80">Choose a trader and open a protected P2P order. Your Withdrawable Prize TRC is locked in escrow before you contact the buyer.</p>
                  </div>
                  <Link
                    href="/marketplace/sell?asset=trc_coin"
                    className="inline-flex min-h-11 shrink-0 items-center rounded-xl bg-emerald-300 px-4 text-xs font-black text-[#07111F] hover:brightness-105"
                  >
                    Find traders to buy your prize
                  </Link>
                </div>
              </div>
            ) : null}
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-sm text-[var(--trc-ink-soft)]">
                Convert prize → ordinary (1:1 free)
                <input
                  type="number"
                  min="0"
                  step="0.0001"
                  value={convertAmount}
                  disabled={converting}
                  onChange={(e) => setConvertAmount(e.target.value)}
                  className="trc-field mt-1 block w-40 max-w-full px-3 py-2 font-mono text-sm text-[var(--trc-ink)]"
                />
              </label>
              <button
                type="button"
                disabled={converting}
                onClick={convertPrize}
                className="trc-btn-primary rounded-xl px-4 text-sm disabled:opacity-50"
              >
                {converting ? "Converting…" : "Convert"}
              </button>
            </div>
            {convertError ? (
              <StatusBanner tone="error" title="Convert failed" message={convertError} />
            ) : null}
            {convertNotice ? (
              <StatusBanner tone="success" message={convertNotice} />
            ) : null}
          </section>

          <section className="trc-sheet space-y-3 rounded-2xl p-4 sm:space-y-4 sm:p-5 lg:col-span-6">
            <h2 className="font-display text-lg font-bold text-[var(--trc-ink)]">Ledger totals</h2>
            <div className="trc-hairline-list">
              <Metric
                row
                label="Locked in escrow"
                value={formatTrcCoin(
                  summary.user?.escrow_locked ?? summary.escrow_locked
                )}
              />
              <Metric
                row
                label="Lifetime purchased"
                value={formatTrcCoin(summary.lifetime_purchased)}
              />
              <Metric
                row
                label="Lifetime received"
                value={formatTrcCoin(summary.lifetime_received)}
              />
              <Metric
                row
                label="Lifetime transferred"
                value={formatTrcCoin(summary.lifetime_transferred)}
              />
            </div>
            {summary.trader ? (
              <div className="border-t border-[var(--trc-border)] pt-3">
                <p className="trc-eyebrow">Trader wallet</p>
                <p className="mb-2 mt-1 text-sm text-[var(--trc-ink-muted)]">
                  Separate from member spendable balances. Wholesale credits land here.
                </p>
                <div className="trc-hairline-list">
                  <Metric
                    row
                    label="Trader available"
                    value={formatTrcCoin(summary.trader.available)}
                  />
                  <Metric
                    row
                    label="Trader escrow locked"
                    value={formatTrcCoin(summary.trader.escrow_locked)}
                  />
                </div>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      <section className="trc-sheet space-y-3 rounded-2xl p-4 sm:space-y-4 sm:p-5">
        <h2 className="font-display text-lg font-bold text-[var(--trc-ink)]">Transaction history</h2>
        {transactionsError ? (
          <StatusBanner
            tone="error"
            title="Transactions unavailable"
            message={transactionsError}
          />
        ) : transactions.length === 0 ? (
          <EmptyState
            variant="inline"
            eyebrow="Ledger"
            title="No ledger transactions yet"
            description="Completed coin purchases, gifts, raffle entries, and prize conversions will appear here."
            actionLabel="Buy TRC Coins"
            actionHref="/marketplace/buy"
          />
        ) : (
          <ul className="trc-hairline-list">
            {transactions.map((txn) => (
              <li
                key={txn.id}
                className="trc-hairline-item flex-wrap"
              >
                <div className="min-w-0">
                  <p className="truncate font-mono text-sm font-semibold text-[var(--trc-ink)]">{txn.reference}</p>
                  <p className="text-xs text-[var(--trc-ink-muted)]">
                    {txn.reason}
                    {txn.source_tag ? ` · ${txn.source_tag}` : ""}
                  </p>
                </div>
                <p className="shrink-0 rounded-md border border-[var(--trc-border)] bg-[var(--trc-surface-2)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--trc-ink-soft)]">
                  {txn.status}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="trc-sheet space-y-3 rounded-2xl p-4 sm:space-y-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-[var(--trc-ink)]">Gift history</h2>
          <Link href="/stickers" className="text-xs font-semibold text-[var(--trc-blue)] hover:underline">
            Sticker Shop →
          </Link>
        </div>
        {!giftHistoryLoaded ? (
          <p className="text-xs text-[var(--trc-ink-muted)]">Loading gift history…</p>
        ) : giftHistory.length === 0 ? (
          <EmptyState
            variant="inline"
            eyebrow="Gifting"
            title="No gifts sent or received yet"
            description="Appreciation gifts, gifted sticker packs, and classic contestant coin gifts will appear here."
          />
        ) : (
          <ul className="trc-hairline-list">
            {giftHistory.map((g) => {
              const senderLabel = g.public_anonymous && !g.sender_user_id
                ? "Anonymous supporter"
                : g.sender?.display_name || (g.sender?.username ? `@${g.sender.username}` : "Member");
              const recipientLabel =
                g.recipient?.display_name ||
                (g.recipient?.username ? `@${g.recipient.username}` : "Member");
              const kindLabel =
                g.gift_kind === "sticker_pack_gift"
                  ? "Sticker Pack Gift"
                  : g.gift_kind === "simple_appreciation"
                    ? "Appreciation Gift"
                    : "Classic Coin Gift";
              return (
                <li key={g.id} className="trc-hairline-item flex-wrap">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--trc-ink)]">
                      {kindLabel} · {formatTrcCoin(g.gross_amount)} TRC
                    </p>
                    <p className="text-xs text-[var(--trc-ink-muted)]">
                      {senderLabel} → {recipientLabel}
                      {Number(g.beneficiary_amount ?? 0) > 0
                        ? ` · Recipient credited ${formatTrcCoin(g.beneficiary_amount)} Prize TRC`
                        : ""}
                    </p>
                  </div>
                  <p className="shrink-0 rounded-md border border-[var(--trc-border)] bg-[var(--trc-surface-2)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--trc-ink-soft)]">
                    {g.status}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="trc-sheet space-y-3 rounded-2xl p-4 sm:space-y-4 sm:p-5">
        <h2 className="font-display text-lg font-bold text-[var(--trc-ink)]">Direct TRC purchases</h2>
        {directPurchaseOrdersError ? (
          <StatusBanner tone="info" title="Direct purchases unavailable" message={directPurchaseOrdersError} />
        ) : directPurchaseOrders.length === 0 ? (
          <EmptyState
            variant="inline"
            eyebrow="Paystack · Korapay"
            title="No direct purchases yet"
            description="Successful direct checkout payments and pending confirmations will appear here."
            actionLabel="Buy TRC Coin"
            actionHref="/marketplace/buy#direct-purchase"
          />
        ) : (
          <ul className="trc-hairline-list">
            {directPurchaseOrders.map((order) => {
              const highlighted = order.internal_reference === directPurchaseReturnRef;
              return (
                <li
                  key={order.id}
                  className={`py-2.5${highlighted ? " rounded-xl bg-[var(--trc-blue-soft)] ring-1 ring-[var(--trc-blue)]/35 px-3" : ""}`}
                  data-direct-purchase-highlight={highlighted ? "true" : undefined}
                >
                  <p className="font-mono text-sm font-semibold text-[var(--trc-ink)]">
                    {order.internal_reference}
                  </p>
                  <p className="text-xs text-[var(--trc-ink-muted)]">
                    {formatTrcCoin(order.coin_qty)} TRC · ₦{Number(order.fiat_amount).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · {order.provider} · {order.status}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="trc-sheet space-y-3 rounded-2xl p-4 sm:space-y-4 sm:p-5">
        <h2 className="font-display text-lg font-bold text-[var(--trc-ink)]">Purchase orders</h2>
        {purchaseOrdersError ? (
          <StatusBanner
            tone="info"
            title="Purchase orders unavailable"
            message={
              purchaseOrdersError.includes("does not exist")
                ? "Purchase orders will appear here for approved traders once wholesale tables are live."
                : purchaseOrdersError
            }
          />
        ) : purchaseOrders.length === 0 ? (
          <EmptyState
            variant="inline"
            eyebrow="Wholesale"
            title="No wholesale purchase orders"
            description="Approved trader wholesale orders will list here when posted."
          />
        ) : (
          <ul className="trc-hairline-list">
            {purchaseOrders.map((order) => {
              const highlighted =
                purchaseReturn?.order?.id === order.id ||
                order.internal_reference === purchaseReturnRef;
              return (
                <li
                  key={order.id}
                  className={`py-2.5${highlighted ? " rounded-xl bg-[var(--trc-blue-soft)] ring-1 ring-[var(--trc-blue)]/35 px-3" : ""}`}
                  data-purchase-highlight={highlighted ? "true" : undefined}
                >
                  <p className="font-mono text-sm font-semibold text-[var(--trc-ink)]">
                    {order.internal_reference}
                  </p>
                  <p className="text-xs text-[var(--trc-ink-muted)]">
                    {formatTrcCoin(order.coin_qty)} coins · {order.provider} ·{" "}
                    {order.status}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
