import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { listPurchaseOrdersForTrader } from "@/lib/finance/ledger";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";
import type { TrcTraderProfile } from "@/lib/finance/types";

function asList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item));
}

function settlementLines(value: unknown): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.entries(value as Record<string, unknown>).map(([key, entry]) => {
    const text =
      entry == null ? "—" : typeof entry === "string" ? entry : JSON.stringify(entry);
    return `${key.replace(/_/g, " ")}: ${text}`;
  });
}

function stamp(value: string | null | undefined): string {
  if (!value) return "—";
  return `${value.slice(0, 16).replace("T", " ")} UTC`;
}

export default async function TraderPaymentsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile, error: profileError }, purchaseOrders, { data: p2p, error: p2pError }] =
    await Promise.all([
      supabase
        .from("trc_trader_profiles")
        .select("payment_methods, settlement_json")
        .eq("user_id", user.id)
        .maybeSingle(),
      listPurchaseOrdersForTrader(user.id),
      supabase
        .from("trc_p2p_orders")
        .select("id, direction, fiat_total, payment_method, status, created_at")
        .eq("trader_user_id", user.id)
        .in("status", ["created", "payment_pending", "proof_submitted", "disputed"])
        .order("created_at", { ascending: false })
        .limit(30),
    ]);

  const trader = profile as Pick<TrcTraderProfile, "payment_methods" | "settlement_json"> | null;
  const methods = asList(trader?.payment_methods);
  const settlement = settlementLines(trader?.settlement_json);
  const loadError = profileError?.message || purchaseOrders.error || p2pError?.message || null;

  return (
    <div>
      <h1 className="font-serif text-3xl text-zinc-50">Payments</h1>
      <p className="mt-2 max-w-2xl text-sm text-zinc-400">
        Methods saved on the trader application, wholesale checkouts, and fiat still in flight
        on marketplace orders.
      </p>
      <p className="mt-3 text-sm">
        <Link href="/trader/wholesale" className="text-amber-300 hover:underline">
          Start a wholesale checkout
        </Link>
      </p>

      {loadError ? (
        <p className="mt-4 text-sm text-rose-300" role="alert">
          {loadError}
        </p>
      ) : null}

      <section className="mt-8">
        <h2 className="text-lg text-zinc-100">Application methods</h2>
        {methods.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">No payment methods on the application.</p>
        ) : (
          <p className="mt-2 text-sm text-zinc-300">{methods.join(", ")}</p>
        )}
        {settlement.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">No settlement details on file.</p>
        ) : (
          <ul className="mt-3 space-y-1 text-sm text-zinc-300">
            {settlement.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-lg text-zinc-100">Wholesale payments</h2>
        {purchaseOrders.rows.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">No wholesale purchase orders.</p>
        ) : (
          <ul className="mt-4 divide-y divide-zinc-800 border-t border-zinc-800">
            {purchaseOrders.rows.map((order) => (
              <li key={order.id} className="py-3">
                <p className="font-mono text-sm text-zinc-200">{order.internal_reference}</p>
                <p className="mt-1 text-xs text-zinc-500">
                  {formatTrcCoin(order.coin_qty)} · {formatNgn(order.fiat_amount)} · {order.provider}{" "}
                  · {order.status} · {stamp(order.created_at)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-lg text-zinc-100">Marketplace fiat in flight</h2>
        {(p2p || []).length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">No open marketplace payments.</p>
        ) : (
          <ul className="mt-4 divide-y divide-zinc-800 border-t border-zinc-800">
            {(p2p || []).map((order) => (
              <li key={order.id} className="py-3">
                <p className="text-sm text-zinc-200">
                  {order.direction === "user_buys" ? "Incoming fiat" : "Outgoing fiat"} ·{" "}
                  {formatNgn(order.fiat_total as string | number)}
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  {(order.payment_method as string | null) || "Method unset"} · {order.status as string}{" "}
                  · {stamp(order.created_at as string)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
