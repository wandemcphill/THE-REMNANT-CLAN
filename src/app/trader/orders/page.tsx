import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import {
  TraderOrdersClient,
  type TraderP2pOrder,
} from "@/components/finance/TraderOrdersClient";

export default async function TraderOrdersPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data, error }, { data: myRatings }] = await Promise.all([
    supabase
      .from("trc_p2p_orders")
      .select(
        "id, direction, asset_unit, coin_qty, quoted_rate_ngn, fiat_total, fiat_currency, payment_method, status, payment_window_expires_at, fiat_sent_at, fiat_received_at, first_fiat_confirmation_at, dispute_available_at, proof_json, terms_snapshot, delivery_details, created_at, customer:profiles!trc_p2p_orders_customer_user_id_fkey(username, display_name)"
      )
      .eq("trader_user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("trc_p2p_ratings")
      .select("order_id, score, comment")
      .eq("rater_user_id", user.id),
  ]);

  const ratingsMap: Record<string, { score: number; comment: string | null }> = {};
  for (const r of (myRatings || []) as Array<{
    order_id: string;
    score: number;
    comment: string | null;
  }>) {
    ratingsMap[r.order_id] = { score: r.score, comment: r.comment };
  }

  return (
    <div>
      <PageHeader
        title="Orders"
        description="Confirm TRC release after receiving fiat, deliver TikTok Coins after verifying buyer proof, or submit fiat payout proofs on customer sell orders."
      />
      <TraderOrdersClient
        orders={(data || []) as TraderP2pOrder[]}
        existingRatings={ratingsMap}
        loadError={error?.message ?? null}
      />
    </div>
  );
}
