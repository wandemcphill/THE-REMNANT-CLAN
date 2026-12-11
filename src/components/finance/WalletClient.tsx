"use client";

import { useRef, useState } from "react";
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
import { formatTrcCoin } from "@/lib/finance/money";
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
};

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="trc-row">
      <p className="trc-eyebrow">{label}</p>
      <p className="mt-1 font-mono text-sm tabular-nums text-zinc-200">{value}</p>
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
}: Props) {
  const router = useRouter();
  const [convertAmount, setConvertAmount] = useState("");
  const [convertError, setConvertError] = useState<string | null>(null);
  const [convertNotice, setConvertNotice] = useState<string | null>(null);
  const [converting, setConverting] = useState(false);
  const convertingRef = useRef(false);
  const convertAttemptRef = useRef<LedgerAttempt | null>(null);
  const convertStorageKey = `trc:prize-convert:${currentUser.id}`;
  const classifications = summary?.classifications;
  const purchaseReturn = wholesalePurchaseReturnNotice(purchaseReturnRef, purchaseOrders);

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
        description="Ordinary, promotional, and prize balances stay separate on the ledger. Cash out Withdrawable Prize via marketplace sell to a verified trader (or convert 1:1 to Ordinary below)."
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

      <section className="trc-card-glow trc-fade-in rounded-3xl p-5 sm:p-6">
        {summaryError || !summary ? (
          <StatusBanner
            tone="error"
            title="Wallet unavailable"
            message={
              summaryError ||
              "Financial tables could not be loaded. No balance is shown."
            }
          />
        ) : (
          <div>
            <p className="trc-eyebrow">{ORDINARY_AVAILABLE_LABEL}</p>
            <div className="mt-1 font-display text-4xl font-bold tracking-tight text-[var(--trc-blue)] tabular-nums sm:text-5xl">
              {formatTrcCoin(classifications?.ordinary ?? summary.available)}
            </div>
            <div className="mt-4 grid gap-2.5 sm:mt-5 sm:grid-cols-3">
              <div className="rounded-2xl border border-[var(--trc-border-strong)] bg-[var(--trc-blue-soft)] p-3">
                <Metric
                  label="Ordinary TRC Coin"
                  value={formatTrcCoin(classifications?.ordinary ?? summary.available)}
                />
              </div>
              <div className="rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-flame-soft)] p-3">
                <Metric
                  label="Promotional TRC"
                  value={formatTrcCoin(classifications?.promotional ?? 0)}
                />
              </div>
              <div className="rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-mint-soft)] p-3">
                <Metric
                  label="Withdrawable Prize TRC"
                  value={formatTrcCoin(classifications?.withdrawable_prize ?? 0)}
                />
              </div>
            </div>
            <p className="mt-3 text-sm text-[var(--trc-ink-muted)]">
              Ordinary: gifts &amp; raffles. Promotional: raffles only (includes the daily 5 TRC
              claim). Withdrawable Prize: marketplace sale or free 1:1 convert to Ordinary —
              never mixed with promotional claims.
            </p>
          </div>
        )}

        <div className="mt-4 flex flex-wrap gap-2 sm:mt-5" aria-label="Wallet money journey">
          <Link href="/wallet/claim" className="trc-btn-quiet">
            Daily claim
          </Link>
          <Link href="/marketplace/buy" className="trc-btn-quiet">
            Buy TRC
          </Link>
          <Link href="/marketplace/sell" className="trc-btn-quiet">
            Sell / cash out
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
        <>
          <section className="trc-card space-y-3 rounded-3xl p-4 sm:space-y-4 sm:p-5">
            <div>
              <p className="trc-eyebrow">Prize</p>
              <h2 className="mt-1 font-display text-lg font-bold text-zinc-100">
                Convert prize to ordinary
              </h2>
              <p className="mt-1 text-sm text-zinc-400">
                Raffle and Arena winnings land as Withdrawable Prize. Convert 1:1 to
                Ordinary for gifts and raffles, or sell Ordinary on the marketplace to
                cash out via a verified trader.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-sm text-zinc-400">
                Convert prize → ordinary (1:1 free)
                <input
                  type="number"
                  min="0"
                  step="0.0001"
                  value={convertAmount}
                  disabled={converting}
                  onChange={(e) => setConvertAmount(e.target.value)}
                  className="trc-field mt-1 block w-40 max-w-full px-3 py-2 font-mono text-sm text-zinc-100"
                />
              </label>
              <button
                type="button"
                disabled={converting}
                onClick={convertPrize}
                className="trc-btn-quiet disabled:opacity-50"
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

          <section className="trc-card space-y-3 rounded-3xl p-4 sm:space-y-4 sm:p-5">
            <h2 className="font-display text-lg font-bold text-zinc-100">Ledger totals</h2>
            <div>
              <Metric
                label="Locked in escrow"
                value={formatTrcCoin(
                  summary.user?.escrow_locked ?? summary.escrow_locked
                )}
              />
              <Metric
                label="Lifetime purchased"
                value={formatTrcCoin(summary.lifetime_purchased)}
              />
              <Metric
                label="Lifetime received"
                value={formatTrcCoin(summary.lifetime_received)}
              />
              <Metric
                label="Lifetime transferred"
                value={formatTrcCoin(summary.lifetime_transferred)}
              />
            </div>
            {summary.trader ? (
              <div>
                <p className="trc-eyebrow">Trader wallet</p>
                <p className="mb-2 mt-1 text-sm text-zinc-400">
                  Separate from member spendable balances. Wholesale credits land here.
                </p>
                <Metric
                  label="Trader available"
                  value={formatTrcCoin(summary.trader.available)}
                />
                <Metric
                  label="Trader escrow locked"
                  value={formatTrcCoin(summary.trader.escrow_locked)}
                />
              </div>
            ) : null}
          </section>
        </>
      ) : null}

      <section className="trc-card space-y-3 rounded-3xl p-4 sm:space-y-4 sm:p-5">
        <h2 className="font-display text-lg font-bold text-zinc-100">Transaction history</h2>
        {transactionsError ? (
          <StatusBanner
            tone="error"
            title="Transactions unavailable"
            message={transactionsError}
          />
        ) : transactions.length === 0 ? (
          <EmptyState
            eyebrow="Ledger"
            title="No ledger transactions yet"
            description="Completed coin purchases, gifts, raffle entries, and prize conversions will appear here."
            actionLabel="Buy TRC Coins"
            actionHref="/marketplace/buy"
          />
        ) : (
          <ul>
            {transactions.map((txn) => (
              <li
                key={txn.id}
                className="trc-row flex flex-wrap items-baseline justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="truncate font-mono text-sm text-zinc-200">{txn.reference}</p>
                  <p className="text-xs text-zinc-500">
                    {txn.reason}
                    {txn.source_tag ? ` · ${txn.source_tag}` : ""}
                  </p>
                </div>
                <p className="shrink-0 text-xs uppercase tracking-wide text-zinc-400">
                  {txn.status}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="trc-card space-y-3 rounded-3xl p-4 sm:space-y-4 sm:p-5">
        <h2 className="font-display text-lg font-bold text-zinc-100">Purchase orders</h2>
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
            eyebrow="Wholesale"
            title="No wholesale purchase orders"
            description="Approved trader wholesale orders will list here when posted."
          />
        ) : (
          <ul>
            {purchaseOrders.map((order) => {
              const highlighted =
                purchaseReturn?.order?.id === order.id ||
                order.internal_reference === purchaseReturnRef;
              return (
                <li
                  key={order.id}
                  className={`trc-row${highlighted ? " rounded-xl bg-[var(--trc-blue-soft)] ring-1 ring-[var(--trc-blue)]/35 px-3" : ""}`}
                  data-purchase-highlight={highlighted ? "true" : undefined}
                >
                  <p className="font-mono text-sm text-zinc-200">
                    {order.internal_reference}
                  </p>
                  <p className="text-xs text-zinc-500">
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
