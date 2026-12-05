import { createClient } from "@/lib/supabase/server";
import { listWalletTransactions } from "@/lib/finance/ledger";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";

function stamp(value: string | null | undefined): string {
  if (!value) return "—";
  return `${value.slice(0, 16).replace("T", " ")} UTC`;
}

type RateAudit = {
  id: string;
  offer_id: string;
  old_rate: string | number | null;
  new_rate: string | number;
  created_at: string;
};

type ClosedOrder = {
  id: string;
  direction: string;
  coin_qty: string | number;
  fiat_total: string | number;
  status: string;
  updated_at: string;
};

export default async function TraderHistoryPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [transactions, { data: audits, error: auditError }, { data: closed, error: closedError }] =
    await Promise.all([
      listWalletTransactions(user.id, 40),
      supabase
        .from("trc_trader_offer_rate_audit")
        .select("id, offer_id, old_rate, new_rate, created_at")
        .order("created_at", { ascending: false })
        .limit(30),
      supabase
        .from("trc_p2p_orders")
        .select("id, direction, coin_qty, fiat_total, status, updated_at")
        .eq("trader_user_id", user.id)
        .in("status", ["released", "expired", "cancelled", "admin_released", "admin_refunded"])
        .order("updated_at", { ascending: false })
        .limit(30),
    ]);

  const loadError = transactions.error || auditError?.message || closedError?.message || null;

  return (
    <div>
      <h1 className="font-serif text-3xl text-zinc-50">History</h1>
      <p className="mt-2 max-w-2xl text-sm text-zinc-400">
        Ledger movements, offer rate changes, and closed marketplace orders. Figures come from
        the live tables.
      </p>
      {loadError ? (
        <p className="mt-4 text-sm text-rose-300" role="alert">
          {loadError}
        </p>
      ) : null}

      <section className="mt-8">
        <h2 className="text-lg text-zinc-100">Ledger</h2>
        {transactions.rows.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">No ledger transactions yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-zinc-800 border-t border-zinc-800">
            {transactions.rows.map((txn) => (
              <li key={txn.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
                <div>
                  <p className="font-mono text-sm text-zinc-200">{txn.reference}</p>
                  <p className="text-xs text-zinc-500">
                    {txn.reason}
                    {txn.source_tag ? ` · ${txn.source_tag}` : ""} · {stamp(txn.created_at)}
                  </p>
                </div>
                <p className="text-xs uppercase tracking-wide text-zinc-400">{txn.status}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-lg text-zinc-100">Rate changes</h2>
        {(audits || []).length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">No rate changes recorded.</p>
        ) : (
          <ul className="mt-4 divide-y divide-zinc-800 border-t border-zinc-800">
            {((audits || []) as RateAudit[]).map((row) => (
              <li key={row.id} className="py-3 text-sm text-zinc-300">
                <span className="font-mono text-amber-200">
                  {row.old_rate == null ? "new" : formatNgn(row.old_rate)} → {formatNgn(row.new_rate)}
                </span>
                <span className="mt-1 block text-xs text-zinc-500">
                  {row.offer_id} · {stamp(row.created_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-lg text-zinc-100">Closed orders</h2>
        {(closed || []).length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">No closed marketplace orders.</p>
        ) : (
          <ul className="mt-4 divide-y divide-zinc-800 border-t border-zinc-800">
            {((closed || []) as ClosedOrder[]).map((order) => (
              <li key={order.id} className="py-3">
                <p className="text-sm text-zinc-200">
                  {order.direction === "user_buys" ? "Customer buy" : "Customer sell"} ·{" "}
                  {formatTrcCoin(order.coin_qty)} · {formatNgn(order.fiat_total)}
                </p>
                <p className="mt-1 text-xs uppercase tracking-wide text-zinc-500">
                  {order.status} · {stamp(order.updated_at)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
