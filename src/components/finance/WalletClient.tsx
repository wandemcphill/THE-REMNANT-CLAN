"use client";

import Link from "next/link";
import type { Profile } from "@/types/database";
import type {
  TrcCoinLedgerTransaction,
  TrcCoinPurchaseOrder,
  TrcCoinWalletSummary,
} from "@/lib/finance/types";
import { formatTrcCoin } from "@/lib/finance/money";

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
    <div className="border-b border-zinc-800/80 py-3">
      <p className="text-[11px] uppercase tracking-[0.18em] text-zinc-500">{label}</p>
      <p className="mt-1 font-mono text-xl text-amber-200">{value}</p>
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
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-8">
        <p className="text-[11px] uppercase tracking-[0.22em] text-rose-300/80">
          TRC Coin Wallet
        </p>
        <h1 className="mt-2 font-serif text-3xl text-zinc-50">
          {currentUser.display_name}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-zinc-400">
          Balances are derived from the authoritative double-entry ledger. There
          are no sample or fallback figures on this screen.
        </p>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          <Link href="/marketplace/buy" className="text-amber-300 underline-offset-4 hover:underline">
            Buy from traders
          </Link>
          <Link href="/marketplace/sell" className="text-amber-300 underline-offset-4 hover:underline">
            Sell to traders
          </Link>
          <Link href="/raffle" className="text-amber-300 underline-offset-4 hover:underline">
            Weekly raffle
          </Link>
        </div>
      </div>

      {summaryError || !summary ? (
        <div
          role="alert"
          className="rounded-md border border-rose-500/40 bg-rose-950/40 px-4 py-5 text-rose-100"
        >
          <p className="font-medium">Wallet unavailable</p>
          <p className="mt-1 text-sm text-rose-200/80">
            {summaryError ||
              "Financial tables could not be loaded. No balance is shown."}
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          <section>
            <h2 className="mb-2 text-lg text-zinc-100">Member wallet</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              <Metric
                label="Available TRC Coins"
                value={formatTrcCoin(summary.user?.available ?? summary.available)}
              />
              <Metric
                label="Locked in escrow"
                value={formatTrcCoin(
                  summary.user?.escrow_locked ?? summary.escrow_locked
                )}
              />
            </div>
          </section>

          {summary.trader ? (
            <section>
              <h2 className="mb-2 text-lg text-zinc-100">Trader wallet</h2>
              <p className="mb-2 text-xs text-zinc-500">
                Separate from member spendable balance. Wholesale credits land here.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <Metric
                  label="Trader available"
                  value={formatTrcCoin(summary.trader.available)}
                />
                <Metric
                  label="Trader escrow locked"
                  value={formatTrcCoin(summary.trader.escrow_locked)}
                />
              </div>
            </section>
          ) : null}

          <section className="grid gap-2 sm:grid-cols-2">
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
          </section>
        </div>
      )}

      <section className="mt-10">
        <h2 className="text-lg text-zinc-100">Transaction history</h2>
        {transactionsError ? (
          <p className="mt-3 text-sm text-rose-300" role="alert">
            {transactionsError}
          </p>
        ) : transactions.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">No ledger transactions yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-zinc-800 border-t border-zinc-800">
            {transactions.map((txn) => (
              <li key={txn.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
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

      <section className="mt-10">
        <h2 className="text-lg text-zinc-100">Purchase orders</h2>
        {purchaseOrdersError ? (
          <p className="mt-3 text-sm text-zinc-500">
            Purchase orders will appear here for approved traders once wholesale
            tables are live.
            {purchaseOrdersError.includes("does not exist")
              ? ""
              : ` (${purchaseOrdersError})`}
          </p>
        ) : purchaseOrders.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">
            No wholesale purchase orders.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-zinc-800 border-t border-zinc-800">
            {purchaseOrders.map((order) => (
              <li key={order.id} className="py-3">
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
