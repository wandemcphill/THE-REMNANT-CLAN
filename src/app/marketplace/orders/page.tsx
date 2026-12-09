import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  MemberOrdersClient,
  type MemberP2pOrder,
} from "@/components/finance/MemberOrdersClient";

export default async function MarketplaceOrdersPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?mode=login&next=/marketplace/orders");

  const { data, error } = await supabase
    .from("trc_p2p_orders")
    .select(
      "id, direction, coin_qty, quoted_rate_ngn, fiat_total, payment_method, status, payment_window_expires_at, proof_json, created_at, trader:profiles!trc_p2p_orders_trader_user_id_fkey(username, display_name)"
    )
    .eq("customer_user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <PageFrame>
      <PageHeader
        eyebrow="Marketplace"
        title="Your orders"
        description="Submit payment proof when you are buying. Confirm release when you are selling and the trader has paid you."
        action={
          <>
            <Link href="/marketplace/buy" className="trc-btn-quiet">
              Buy coins
            </Link>
            <Link href="/marketplace/sell" className="trc-btn-quiet">
              Sell coins
            </Link>
            <Link href="/wallet" className="trc-btn-quiet">
              Wallet
            </Link>
          </>
        }
      />
      <MemberOrdersClient
        orders={(data || []) as MemberP2pOrder[]}
        loadError={error?.message ?? null}
      />
    </PageFrame>
  );
}
