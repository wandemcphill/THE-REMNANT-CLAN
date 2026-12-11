import { PageFrame } from "@/components/layout/PageChrome";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import { FinanceControlTowerClient } from "@/components/finance/FinanceControlTowerClient";
import { RaffleSponsorContributeCard } from "@/components/finance/RaffleSponsorContributeCard";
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
    { data: sponsors },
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
      .in("status", ["open", "under_review"]),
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
        "id, weekday, ticket_price, status, sales_close_at, draw_at, seed_commit, selection_algorithm_version, winner_count, audience_scope, config_frozen, platform_fee_bps, fee_frozen_at"
      )
      .not("draw_at", "is", null)
      .order("draw_at", { ascending: true }),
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
    supabase
      .from("trc_sponsors")
      .select("id, company_name, slug, is_active")
      .order("company_name", { ascending: true }),
  ]);

  return (
    <PageFrame>
      <AdminSubNav viewerRole={(me as Profile).role} />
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
      <div className="mt-6">
        <RaffleSponsorContributeCard
          draws={(draws as never[]) || []}
          sponsors={(sponsors as never[]) || []}
        />
      </div>
    </PageFrame>
  );
}
