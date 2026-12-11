"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/ui/StatePrimitives";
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
import { createClient } from "@/lib/supabase/client";

type Props = {
  currentUser: Profile;
  summary: TrcCoinWalletSummary | null;
  summaryError: string | null;
  transactions: TrcCoinLedgerTransaction[];
  transactionsError: string | null;
  purchaseOrders: TrcCoinPurchaseOrder[];
  purchaseOrdersError: string | null;
};

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="trc-row">
      <p className="trc-eyebrow">{label}</p>
      <p className="mt-1 font-mono text-sm text-zinc-200">{value}</p>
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
    <div className="space-y-6">
      <section className="trc-card-glow trc-fade-in rounded-3xl p-6 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="trc-eyebrow">TRC Coin Wallet</p>
            <h1 className="mt-1 font-display text-3xl font-bold text-zinc-50 sm:text-4xl">
              {currentUser.display_name}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              Ordinary, promotional, and prize balances stay separate on the ledger.
            </p>
          </div>
          <Link
            href="/wallet/claim"
            className="trc-gold-btn inline-flex items-center rounded-xl px-5 text-sm"
          >
            Daily claim
          </Link>
        </div>

        {summaryError || !summary ? (
          <div
            role="alert"
            className="mt-6 rounded-md border border-rose-500/40 bg-rose-950/40 px-4 py-5 text-rose-100"
          >
            <p className="font-medium">Wallet unavailable</p>
            <p className="mt-1 text-sm text-rose-200/80">
              {summaryError ||
                "Financial tables could not be loaded. No balance is shown."}
            </p>
          </div>
        ) : (
          <div className="mt-8">
            <p className="trc-eyebrow">{ORDINARY_AVAILABLE_LABEL}</p>
            <div className="mt-1 font-display text-5xl font-bold tracking-tight text-amber-200 sm:text-6xl">
              {formatTrcCoin(classifications?.ordinary ?? summary.available)}
            </div>
            <div className="mt-6 grid gap-2 sm:grid-cols-3">
              <Metric
                label="Ordinary TRC Coin"
                value={formatTrcCoin(classifications?.ordinary ?? summary.available)}
              />
              <Metric
                label="Promotional TRC"
                value={formatTrcCoin(classifications?.promotional ?? 0)}
              />
              <Metric
                label="Withdrawable Prize TRC"
                value={formatTrcCoin(classifications?.withdrawable_prize ?? 0)}
              />
            </div>
            <p className="mt-3 text-sm text-zinc-400">
              Ordinary: gifts & raffles. Promotional: raffles only (includes the daily 5 TRC
              claim). Withdrawable Prize: marketplace sale or free 1:1 convert to Ordinary —
              never mixed with promotional claims.
            </p>
          </div>
        )}

        <div className="mt-6 flex flex-wrap gap-2">
          <Link href="/marketplace/buy" className="trc-btn-quiet">
            Buy
          </Link>
          <Link href="/marketplace/sell" className="trc-btn-quiet">
            Sell
          </Link>
          <Link href="/marketplace/orders" className="trc-btn-quiet">
            Orders
          </Link>
          <Link href="/raffle" className="trc-btn-quiet">
            Raffle
          </Link>
        </div>
      </section>

      {summary && !summaryError ? (
        <>
          <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div>
              <p className="trc-eyebrow">Prize</p>
              <h2 className="mt-1 font-display text-lg font-bold text-zinc-100">
                Convert prize to ordinary
              </h2>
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
                Convert
              </button>
              {convertError ? (
                <p className="w-full text-sm text-rose-300">{convertError}</p>
              ) : null}
              {convertNotice ? (
                <p className="w-full text-sm text-emerald-300">{convertNotice}</p>
              ) : null}
            </div>
          </section>

          <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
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

      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-zinc-100">Transaction history</h2>
        {transactionsError ? (
          <p className="text-sm text-rose-300" role="alert">
            {transactionsError}
          </p>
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
              <li key={txn.id} className="trc-row flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p className="font-mono text-sm text-zinc-200">{txn.reference}</p>
                  <p className="text-xs text-zinc-500">
                    {txn.reason}
                    {txn.source_tag ? ` · ${txn.source_tag}` : ""}
                  </p>
                </div>
                <p className="text-xs uppercase tracking-wide text-zinc-400">
                  {txn.status}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-zinc-100">Purchase orders</h2>
        {purchaseOrdersError ? (
          <p className="text-sm text-zinc-500">
            Purchase orders will appear here for approved traders once wholesale
            tables are live.
            {purchaseOrdersError.includes("does not exist")
              ? ""
              : ` (${purchaseOrdersError})`}
          </p>
        ) : purchaseOrders.length === 0 ? (
          <div className="trc-empty">
            <p className="text-sm text-zinc-400">No wholesale purchase orders.</p>
          </div>
        ) : (
          <ul>
            {purchaseOrders.map((order) => (
              <li key={order.id} className="trc-row">
                <p className="font-mono text-sm text-zinc-200">
                  {order.internal_reference}
                </p>
                <p className="text-xs text-zinc-500">
                  {formatTrcCoin(order.coin_qty)} coins · {order.provider} ·{" "}
                  {order.status}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
