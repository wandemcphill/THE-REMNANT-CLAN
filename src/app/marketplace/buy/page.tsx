import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { MarketplaceClient } from "@/components/finance/MarketplaceClient";

export default async function MarketplaceBuyPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: offers, error } = await supabase
    .from("trc_trader_offers")
    .select(
      "*, trader:profiles!trc_trader_offers_trader_user_id_fkey(username, display_name, avatar_url), profile:trc_trader_profiles!trc_trader_offers_trader_profile_id_fkey(nationality, country_of_operation, status, username)"
    )
    .eq("side", "sell")
    .eq("status", "active")
    .order("rate_ngn", { ascending: true });

  return (
    <PageFrame>
      <PageHeader
        eyebrow="Marketplace"
        title="Buy TRC Coins"
        description="Purchase from verified traders. Rates are locked when you open an order."
        action={
          <>
            <Link href="/marketplace/sell" className="trc-btn-quiet">
              Sell coins
            </Link>
            <Link href="/marketplace/orders" className="trc-btn-quiet">
              Your orders
            </Link>
            <Link href="/wallet" className="trc-btn-quiet">
              Wallet
            </Link>
          </>
        }
      />
      <MarketplaceClient
        mode="buy"
        currentUserId={user?.id ?? null}
        offers={(offers as never[]) || []}
        loadError={error?.message ?? null}
      />
    </PageFrame>
  );
}
