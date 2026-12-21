import Link from "next/link";
import { PageHeader } from "@/components/layout/PageChrome";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { createClient } from "@/lib/supabase/server";
import { listPurchaseOrdersForTrader } from "@/lib/finance/ledger";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";
import {
  formatCurrencyAmount,
  formatOrderAssetAmount,
} from "@/lib/finance/p2p-party";
import { TraderSettlementEditor } from "@/components/finance/TraderSettlementEditor";
import type { TrcTraderProfile } from "@/lib/finance/types";

function asList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item));
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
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

  const [
    { data: profile, error: profileError },
    purchaseOrders,
    { data: p2p, error: p2pError },
  ] = await Promise.all([
    supabase
      .from("trc_trader_profiles")
      .select("country_of_operation, payment_methods, settlement_json, contact_json")
      .eq("user_id", user.id)
      .maybeSingle(),
    listPurchaseOrdersForTrader(user.id),
    supabase
      .from("trc_p2p_orders")
      .select(
        "id, direction, asset_unit, coin_qty, fiat_total, fiat_currency, payment_method, status, created_at"
      )
      .eq("trader_user_id", user.id)
      .in("status", [
        "created",
        "payment_pending",
        "proof_submitted",
        "asset_transferred",
        "disputed",
      ])
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const trader = profile as Pick<
    TrcTraderProfile,
    "country_of_operation" | "payment_methods" | "settlement_json"
  > | null;
  const methods = asList(trader?.payment_methods);
  const settlementObj = {
    ...asRecord(trader?.settlement_json),
    whatsapp_number: asRecord((profile as { contact_json?: unknown } | null)?.contact_json).whatsapp_number,
  };
  const loadError =
    profileError?.message || purchaseOrders.error || p2pError?.message || null;

  return (
    <div>
      <PageHeader
        title="Payments & Settlement"
        description="Maintain the bank, digital wallet, and TikTok @handle instructions shared with customers inside P2P orders."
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
            <p className="trc-eyebrow">Payout &amp; Delivery Settings</p>
            <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
              Bank account, payment rails &amp; TikTok @handle
            </h2>
          </div>
          <TraderSettlementEditor
            countryOfOperation={trader?.country_of_operation || "Nigeria"}
            initialSettlement={settlementObj}
            initialPaymentMethods={methods}
          />
        </section>

        <section className="space-y-4 border-t border-[var(--trc-border)] pt-5">
          <div>
            <p className="trc-eyebrow">Treasury</p>
            <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
              Wholesale payments
            </h2>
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
                  <p className="font-mono text-[var(--trc-ink)]">
                    {order.internal_reference}
                  </p>
                  <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">
                    {formatTrcCoin(order.coin_qty)} · {formatNgn(order.fiat_amount)} ·{" "}
                    {order.provider} · {order.status} · {stamp(order.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-4 border-t border-[var(--trc-border)] pt-5">
          <div>
            <p className="trc-eyebrow">In flight</p>
            <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
              Marketplace fiat in flight
            </h2>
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
                  <p className="font-semibold text-[var(--trc-ink)]">
                    {order.direction === "user_buys" ? "Incoming fiat" : "Outgoing fiat"} ·{" "}
                    {formatOrderAssetAmount(
                      order.coin_qty as string | number,
                      order.asset_unit as string | undefined
                    )}{" "}
                    ·{" "}
                    {formatCurrencyAmount(
                      order.fiat_total as string | number,
                      (order.fiat_currency as string | undefined) || "NGN"
                    )}
                  </p>
                  <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">
                    {(order.payment_method as string | null) || "Method unset"} ·{" "}
                    {String(order.status)} · {stamp(order.created_at as string)}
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
