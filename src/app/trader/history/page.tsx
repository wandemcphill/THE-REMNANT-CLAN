import { EmptyState, PageHeader } from "@/components/layout/PageChrome";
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
      <PageHeader
        title="History"
        description="Ledger movements, offer rate changes, and closed marketplace orders. Figures come from the live tables."
      />
      {loadError ? (
        <p className="mt-4 text-sm text-rose-300" role="alert">
          {loadError}
        </p>
      ) : null}

      <div className="trc-card trc-fade-in space-y-6 rounded-3xl p-5 sm:p-6">
        <section className="space-y-4">
          <div>
            <p className="trc-eyebrow">Wallet</p>
            <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Ledger</h2>
          </div>
          {transactions.rows.length === 0 ? (
            <EmptyState title="No ledger transactions yet." />
          ) : (
            <ul>
              {transactions.rows.map((txn) => (
                <li key={txn.id} className="trc-row flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <p className="font-mono text-zinc-200">{txn.reference}</p>
                    <p className="text-xs text-zinc-500">
                      {txn.reason}
                      {txn.source_tag ? ` · ${txn.source_tag}` : ""} · {stamp(txn.created_at)}
                    </p>
                  </div>
                  <div className="trc-eyebrow">{txn.status}</div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-4">
          <div>
            <p className="trc-eyebrow">Offers</p>
            <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Rate changes</h2>
          </div>
          {(audits || []).length === 0 ? (
            <EmptyState title="No rate changes recorded." />
          ) : (
            <ul>
              {((audits || []) as RateAudit[]).map((row) => (
                <li key={row.id} className="trc-row text-zinc-300">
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

        <section className="space-y-4">
          <div>
            <p className="trc-eyebrow">Marketplace</p>
            <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Closed orders</h2>
          </div>
          {(closed || []).length === 0 ? (
            <EmptyState title="No closed marketplace orders." />
          ) : (
            <ul>
              {((closed || []) as ClosedOrder[]).map((order) => (
                <li key={order.id} className="trc-row">
                  <p className="text-zinc-200">
                    {order.direction === "user_buys" ? "Customer buy" : "Customer sell"} ·{" "}
                    {formatTrcCoin(order.coin_qty)} · {formatNgn(order.fiat_total)}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    <span className="trc-eyebrow">{order.status}</span>
                    <span className="text-zinc-500"> · {stamp(order.updated_at)}</span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
