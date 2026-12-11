import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { MarketplaceClient } from "@/components/finance/MarketplaceClient";
import { MarketplaceSubNav } from "@/components/finance/MarketplaceSubNav";
import { attachApprovedTraderCards } from "@/lib/finance/marketplace-offers";

export default async function MarketplaceSellPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: rawOffers, error } = await supabase
    .from("trc_trader_offers")
    .select(
      "*, trader:profiles!trc_trader_offers_trader_user_id_fkey(username, display_name, avatar_url)"
    )
    .eq("side", "buy")
    .eq("status", "active")
    .order("rate_ngn", { ascending: false });

  const offers = await attachApprovedTraderCards(supabase, rawOffers || []);

  return (
    <PageFrame>
      <PageHeader
        eyebrow="Marketplace"
        title="Sell TRC Coins"
        description="Cash out Withdrawable Prize TRC by selling to traders who publish buy offers. Prize balance locks into escrow when the order opens; fiat settles off-platform with the trader. Convert prize → Ordinary on your wallet if you need spendable TRC instead."
        action={
          <Link href="/wallet" className="trc-btn-quiet">
            Wallet
          </Link>
        }
      />
      <MarketplaceSubNav />
      <MarketplaceClient
        mode="sell"
        currentUserId={user?.id ?? null}
        offers={(offers as never[]) || []}
        loadError={error?.message ?? null}
      />
    </PageFrame>
  );
}
