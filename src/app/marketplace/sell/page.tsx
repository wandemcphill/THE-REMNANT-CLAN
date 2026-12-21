import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { MarketplaceClient } from "@/components/finance/MarketplaceClient";
import { MarketplaceSubNav } from "@/components/finance/MarketplaceSubNav";
import { getWalletSummary } from "@/lib/finance/ledger";
import {
  attachApprovedTraderCards,
  listApprovedMarketplaceTraders,
} from "@/lib/finance/marketplace-offers";

export default async function MarketplaceSellPage({
  searchParams,
}: {
  searchParams?: Promise<{ asset?: string; country?: string }>;
}) {
  const sp = (await searchParams) || {};
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [
    { data: rawOffers, error },
    traders,
    profileRes,
    walletRes,
    traderProfileRes,
  ] = await Promise.all([
    supabase
      .from("trc_trader_offers")
      .select(
        "*, trader:profiles!trc_trader_offers_trader_user_id_fkey(username, display_name, avatar_url)"
      )
      .eq("side", "buy")
      .eq("status", "active")
      .order("rate_ngn", { ascending: false }),
    listApprovedMarketplaceTraders(supabase),
    user
      ? supabase
          .from("profiles")
          .select("tiktok_handle, country")
          .eq("id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    user ? getWalletSummary(user.id) : Promise.resolve({ summary: null }),
    user
      ? supabase
          .from("trc_trader_profiles")
          .select("status")
          .eq("user_id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const offers = await attachApprovedTraderCards(supabase, rawOffers || []);
  const initialAsset =
    sp.asset === "trc_coin" || sp.asset === "tiktok_coin" ? sp.asset : "all";
  const withdrawablePrize =
    walletRes.summary?.classifications?.withdrawable_prize != null
      ? Number(walletRes.summary.classifications.withdrawable_prize)
      : null;
  const isApprovedTrader =
    (traderProfileRes.data as { status?: string } | null)?.status === "approved";

  return (
    <PageFrame>
      <PageHeader
        eyebrow="Buy & Sell Coin · P2P Marketplace"
        title="Sell TRC Coin & TikTok Coins"
        description="Sell Withdrawable Prize TRC to KYC-verified traders. Your coins lock in escrow; message the trader on WhatsApp and confirm inside TRC after fiat is received. Escrow releases only after both sides confirm. TikTok Coin sales keep their separate delivery flow."
        action={
          <div className="flex flex-wrap gap-2">
            {!user ? (
              <Link
                href="/auth?mode=login&next=/marketplace/sell"
                className="inline-flex min-h-10 items-center justify-center rounded-xl bg-[#F5C542] px-4 text-xs font-black text-[#070D1F] hover:brightness-105 transition"
              >
                Sign in to Sell
              </Link>
            ) : isApprovedTrader ? (
              <Link href="/trader/offers" className="trc-gold-btn inline-flex items-center justify-center rounded-xl px-4 text-xs">
                Manage Offers
              </Link>
            ) : (
              <Link href="/traders/apply" className="trc-btn-quiet text-xs">
                Become a Trader
              </Link>
            )}
            <Link href="/wallet" className="trc-btn-quiet text-xs">
              Wallet
            </Link>
          </div>
        }
      />
      <MarketplaceSubNav />
      <MarketplaceClient
        mode="sell"
        currentUserId={user?.id ?? null}
        offers={(offers as never[]) || []}
        traders={traders}
        defaultAsset={initialAsset}
        initialCountry={sp.country || ""}
        userWithdrawablePrize={withdrawablePrize}
        userTiktokHandle={
          (profileRes.data as { tiktok_handle?: string | null } | null)
            ?.tiktok_handle ?? null
        }
        loadError={error?.message ?? null}
      />
    </PageFrame>
  );
}
