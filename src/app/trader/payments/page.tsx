import Link from "next/link";
import { PageHeader } from "@/components/layout/PageChrome";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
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
      <PageHeader
        title="Payments"
        description="Methods saved on the trader application, wholesale checkouts, and fiat still in flight on marketplace orders."
        action={
          <Link
            href="/trader/wholesale"
            className="trc-gold-btn inline-flex items-center justify-center rounded-xl px-4 text-xs"
          >
            Wholesale checkout
          </Link>
        }
      />

      {loadError ? (
        <StatusBanner
          className="mb-6"
          tone="error"
          title="Payments unavailable"
          message={loadError}
        />
      ) : null}

      <div className="trc-card trc-fade-in space-y-6 rounded-3xl p-5 sm:p-6">
        <section className="space-y-4">
          <div>
            <p className="trc-eyebrow">On file</p>
            <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Application methods</h2>
          </div>
          {methods.length === 0 ? (
            <EmptyState
              title="No payment methods on the application"
              description="Methods captured during trader KYC appear here after approval."
            />
          ) : (
            <p className="trc-row text-zinc-300">{methods.join(", ")}</p>
          )}
          {settlement.length === 0 ? (
            <EmptyState
              title="No settlement details on file"
              description="Bank or wallet settlement fields from your application will show here when present."
            />
          ) : (
            <ul>
              {settlement.map((line) => (
                <li key={line} className="trc-row text-zinc-300">
                  {line}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-4">
          <div>
            <p className="trc-eyebrow">Treasury</p>
            <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Wholesale payments</h2>
          </div>
          {purchaseOrders.rows.length === 0 ? (
            <EmptyState
              title="No wholesale purchase orders"
              description="Treasury checkouts settle here after you buy inventory."
              actionLabel="Buy wholesale"
              actionHref="/trader/wholesale"
            />
          ) : (
            <ul>
              {purchaseOrders.rows.map((order) => (
                <li key={order.id} className="trc-row">
                  <p className="font-mono text-zinc-200">{order.internal_reference}</p>
                  <p className="mt-1 text-xs text-zinc-500">
                    {formatTrcCoin(order.coin_qty)} · {formatNgn(order.fiat_amount)} · {order.provider}{" "}
                    · {order.status} · {stamp(order.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-4">
          <div>
            <p className="trc-eyebrow">In flight</p>
            <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Marketplace fiat in flight</h2>
          </div>
          {(p2p || []).length === 0 ? (
            <EmptyState
              title="No open marketplace payments"
              description="Active P2P orders that still need fiat movement appear in this list."
              actionLabel="Open orders"
              actionHref="/trader/orders"
            />
          ) : (
            <ul>
              {(p2p || []).map((order) => (
                <li key={order.id} className="trc-row">
                  <p className="text-zinc-200">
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
    </div>
  );
}
