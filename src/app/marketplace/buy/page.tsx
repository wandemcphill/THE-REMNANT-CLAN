import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { MarketplaceClient } from "@/components/finance/MarketplaceClient";
import { MarketplaceSubNav } from "@/components/finance/MarketplaceSubNav";
import { attachApprovedTraderCards } from "@/lib/finance/marketplace-offers";

export default async function MarketplaceBuyPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: rawOffers, error } = await supabase
    .from("trc_trader_offers")
    .select(
      "*, trader:profiles!trc_trader_offers_trader_user_id_fkey(username, display_name, avatar_url)"
    )
    .eq("side", "sell")
    .eq("status", "active")
    .order("rate_ngn", { ascending: true });

  const offers = await attachApprovedTraderCards(supabase, rawOffers || []);

  return (
    <PageFrame>
      <PageHeader
        eyebrow="Marketplace"
        title="Buy TRC Coins"
        description="Browse the live trader book freely. Sign in to open an order — rates lock when you do."
        action={
          <Link href="/wallet" className="trc-btn-quiet">
            Wallet
          </Link>
        }
      />
      <MarketplaceSubNav />
      <MarketplaceClient
        mode="buy"
        currentUserId={user?.id ?? null}
        offers={(offers as never[]) || []}
        loadError={error?.message ?? null}
      />
    </PageFrame>
  );
}
