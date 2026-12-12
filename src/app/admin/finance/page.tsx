import { PageFrame } from "@/components/layout/PageChrome";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import { ArenaPrizeReconcileDesk } from "@/components/finance/ArenaPrizeReconcileDesk";
import { FinanceControlTowerClient } from "@/components/finance/FinanceControlTowerClient";
import { RaffleCommitRevealAuditor } from "@/components/finance/RaffleCommitRevealAuditor";
import { RaffleSponsorContributeCard } from "@/components/finance/RaffleSponsorContributeCard";
import {
  buildRaffleAuditReport,
  type AuditDrawInput,
  type AuditWinner,
} from "@/lib/finance/raffle-audit";
import { filterOrphanRaffleSeeds } from "@/lib/finance/raffle-listing";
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
    { data: incompleteScheduleDraws },
    { data: auditDrawRows },
    { count: paystackSettled },
    { count: korapaySettled },
    { data: sponsors },
  ] = await Promise.all([
    supabase.rpc("trc_coin_reconcile_supply"),
    supabase.from("trc_coin_finance_settings").select("*").eq("id", "trc").maybeSingle(),
    supabase
      .from("trc_p2p_orders")
      .select("id", { count: "exact", head: true })
      .in("status", ["created", "payment_pending", "proof_submitted", "asset_transferred", "disputed"]),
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
      .order("draw_at", { ascending: false })
      .limit(45),
    supabase
      .from("trc_raffle_draws")
      .select("id, weekday, ticket_price, status, sales_close_at, draw_at")
      .or("draw_at.is.null,sales_close_at.is.null")
      .order("created_at", { ascending: true }),
    supabase
      .from("trc_raffle_draws")
      .select(
        "id, weekday, ticket_price, status, draw_at, seed_commit, seed_reveal, snapshot_hash, selection_algorithm_version, ranked_splits, winner_count"
      )
      .in("status", ["settled", "cancelled_refunded"])
      .not("seed_commit", "is", null)
      .order("draw_at", { ascending: false })
      .limit(21),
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

  const orphanSeeds = filterOrphanRaffleSeeds(
    (incompleteScheduleDraws as never[]) || []
  );

  const auditDraws = ((auditDrawRows as AuditDrawInput[]) || []).map((row) => ({
    ...row,
    ranked_splits: Array.isArray(row.ranked_splits)
      ? (row.ranked_splits as number[])
      : null,
  }));
  const auditIds = auditDraws.map((d) => d.id);

  const [{ data: auditResults }, { data: auditSnapshots }] =
    auditIds.length > 0
      ? await Promise.all([
          supabase
            .from("trc_raffle_results")
            .select("draw_id, rank, ticket_id, winner_user_id, payout_amount")
            .in("draw_id", auditIds),
          supabase
            .from("trc_raffle_ticket_snapshots")
            .select("draw_id, ticket_id, user_id, ordinal")
            .in("draw_id", auditIds)
            .order("ordinal", { ascending: true }),
        ])
      : [
          { data: [] as Array<AuditWinner & { draw_id: string }> },
          {
            data: [] as Array<{
              draw_id: string;
              ticket_id: string;
              user_id: string;
              ordinal: number;
            }>,
          },
        ];

  const resultsByDraw = new Map<string, AuditWinner[]>();
  for (const row of (auditResults as Array<AuditWinner & { draw_id: string }>) || []) {
    const list = resultsByDraw.get(row.draw_id) ?? [];
    list.push({
      rank: row.rank,
      ticket_id: row.ticket_id,
      winner_user_id: row.winner_user_id,
      payout_amount: row.payout_amount,
    });
    resultsByDraw.set(row.draw_id, list);
  }

  const snapshotsByDraw = new Map<
    string,
    Array<{ ticket_id: string; user_id: string; ordinal: number }>
  >();
  for (const row of (auditSnapshots as Array<{
    draw_id: string;
    ticket_id: string;
    user_id: string;
    ordinal: number;
  }>) || []) {
    const list = snapshotsByDraw.get(row.draw_id) ?? [];
    list.push({
      ticket_id: row.ticket_id,
      user_id: row.user_id,
      ordinal: row.ordinal,
    });
    snapshotsByDraw.set(row.draw_id, list);
  }

  const auditReports = auditDraws.map((draw) =>
    buildRaffleAuditReport({
      draw,
      winners: resultsByDraw.get(draw.id) ?? [],
      snapshotTickets: snapshotsByDraw.get(draw.id) ?? [],
    })
  );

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
        orphanSeeds={orphanSeeds}
      />
      <div className="mt-6 space-y-6">
        <ArenaPrizeReconcileDesk />
        <RaffleCommitRevealAuditor reports={auditReports} />
        <RaffleSponsorContributeCard
          draws={(draws as never[]) || []}
          sponsors={(sponsors as never[]) || []}
        />
      </div>
    </PageFrame>
  );
}
