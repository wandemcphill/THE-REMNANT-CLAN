import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  MemberOrdersClient,
  type MemberP2pOrder,
} from "@/components/finance/MemberOrdersClient";
import { MarketplaceSubNav } from "@/components/finance/MarketplaceSubNav";

export default async function MarketplaceOrdersPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?mode=login&next=/marketplace/orders");

  const [{ data, error }, { data: myRatings }] = await Promise.all([
    supabase
      .from("trc_p2p_orders")
      .select(
        "id, lock_txn_id, direction, asset_unit, coin_qty, quoted_rate_ngn, fiat_total, fiat_currency, payment_method, status, payment_window_expires_at, fiat_sender_confirmed_at, fiat_receiver_confirmed_at, first_confirmation_at, trader_transfer_confirmed_at, proof_json, terms_snapshot, delivery_details, created_at, trader:profiles!trc_p2p_orders_trader_user_id_fkey(username, display_name)"
      )
      .eq("customer_user_id", user.id)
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
    <PageFrame>
      <PageHeader
        eyebrow="Marketplace"
        title="Your Orders & Escrow"
        description="View payout details and message traders on WhatsApp. TRC Coin releases immediately when the trader confirms the fiat transfer. Open a dispute before trader confirmation if payment has not arrived. TikTok Coin orders retain their separate delivery-proof flow."
        action={
          <Link href="/wallet" className="trc-btn-quiet">
            Wallet
          </Link>
        }
      />
      <MarketplaceSubNav />
      <MemberOrdersClient
        orders={(data || []) as MemberP2pOrder[]}
        existingRatings={ratingsMap}
        loadError={error?.message ?? null}
      />
    </PageFrame>
  );
}
