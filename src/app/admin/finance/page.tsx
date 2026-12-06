import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import { FinanceControlTowerClient } from "@/components/finance/FinanceControlTowerClient";
import type { Profile } from "@/types/database";

export default async function AdminFinancePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?mode=login&next=/admin/finance");

  const { data: me } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  if (!me || !isPlatformOwnerRole((me as Profile).role)) redirect("/");

  const [
    { data: reconciliation },
    { data: settings },
    { count: openP2p },
    { count: openDisputes },
    { count: manualReview },
    { count: suspendedTraders },
    { data: draws },
    { count: paystackSettled },
    { count: korapaySettled },
  ] = await Promise.all([
    supabase.rpc("trc_coin_reconcile_supply"),
    supabase.from("trc_coin_finance_settings").select("*").eq("id", "trc").maybeSingle(),
    supabase
      .from("trc_p2p_orders")
      .select("id", { count: "exact", head: true })
      .in("status", ["created", "payment_pending", "proof_submitted", "disputed"]),
    supabase
      .from("trc_p2p_disputes")
      .select("id", { count: "exact", head: true })
      .eq("status", "open"),
    supabase
      .from("trc_coin_purchase_orders")
      .select("id", { count: "exact", head: true })
      .eq("status", "manual_review"),
    supabase
      .from("trc_trader_profiles")
      .select("id", { count: "exact", head: true })
      .eq("status", "suspended"),
    supabase
      .from("trc_raffle_draws")
      .select(
        "id, weekday, label, ticket_price, status, sales_close_at, draw_at, seed_commit, algorithm_version, winner_count"
      )
      .order("weekday"),
    supabase
      .from("trc_coin_purchase_orders")
      .select("id", { count: "exact", head: true })
      .eq("provider", "paystack")
      .eq("status", "settled"),
    supabase
      .from("trc_coin_purchase_orders")
      .select("id", { count: "exact", head: true })
      .eq("provider", "korapay")
      .eq("status", "settled"),
  ]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl text-zinc-50">Finance control tower</h1>
          <p className="mt-2 text-sm text-zinc-400">
            All figures are queried from the live ledger and order tables.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-sm">
          <Link href="/admin/treasury" className="text-amber-300 hover:underline">
            Treasury desk
          </Link>
          <Link href="/admin/traders" className="text-amber-300 hover:underline">
            Trader KYC
          </Link>
          <Link href="/admin/disputes" className="text-amber-300 hover:underline">
            Disputes
          </Link>
        </div>
      </div>
      <FinanceControlTowerClient
        reconciliation={(reconciliation as Record<string, unknown>) || null}
        settings={(settings as never) || null}
        metrics={{
          open_p2p: openP2p ?? 0,
          open_disputes: openDisputes ?? 0,
          manual_review: manualReview ?? 0,
          suspended_traders: suspendedTraders ?? 0,
          paystack_settled: paystackSettled ?? 0,
          korapay_settled: korapaySettled ?? 0,
        }}
        draws={(draws as never[]) || []}
      />
    </div>
  );
}
