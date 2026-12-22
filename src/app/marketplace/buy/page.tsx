import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { MarketplaceClient } from "@/components/finance/MarketplaceClient";
import { DirectCoinCheckout } from "@/components/finance/DirectCoinCheckout";
import { MarketplaceSubNav } from "@/components/finance/MarketplaceSubNav";
import {
  attachApprovedTraderCards,
  listApprovedMarketplaceTraders,
} from "@/lib/finance/marketplace-offers";

export default async function MarketplaceBuyPage({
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
    traderProfileRes,
    financeSettingsRes,
  ] = await Promise.all([
    supabase
      .from("trc_trader_offers")
      .select(
        "*, trader:profiles!trc_trader_offers_trader_user_id_fkey(username, display_name, avatar_url)"
      )
      .eq("side", "sell")
      .eq("status", "active")
      .order("rate_ngn", { ascending: true }),
    listApprovedMarketplaceTraders(supabase),
    user
      ? supabase
          .from("profiles")
          .select("tiktok_handle, country")
          .eq("id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    user
      ? supabase
          .from("trc_trader_profiles")
          .select("status")
          .eq("user_id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("trc_coin_finance_settings")
      .select("direct_member_sell_rate_ngn, paystack_enabled, korapay_enabled")
      .eq("id", "trc")
      .maybeSingle(),
  ]);

  const offers = await attachApprovedTraderCards(supabase, rawOffers || []);
  const initialAsset =
    sp.asset === "trc_coin" || sp.asset === "tiktok_coin" ? sp.asset : "all";
  const isApprovedTrader =
    (traderProfileRes.data as { status?: string } | null)?.status === "approved";

  return (
    <PageFrame>
      <PageHeader
        eyebrow="Buy & Sell Coin · P2P Marketplace"
        title="Buy TRC Coin & TikTok Coins"
        description="Buy TRC Coin directly from the platform at a fixed ₦1.10 rate using Paystack or Korapay, or compare KYC-approved traders below and use protected P2P escrow."
        action={
          <div className="flex flex-wrap gap-2">
            {!user ? (
              <Link
                href="/auth?mode=login&next=/marketplace/buy"
                className="inline-flex min-h-10 items-center justify-center rounded-xl bg-[#F5C542] px-4 text-xs font-black text-[#070D1F] hover:brightness-105 transition"
              >
                Sign in to Buy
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
      <DirectCoinCheckout
        signedIn={Boolean(user)}
        rate={Number(financeSettingsRes.data?.direct_member_sell_rate_ngn ?? 1.1)}
        paystackEnabled={Boolean(financeSettingsRes.data?.paystack_enabled)}
        korapayEnabled={Boolean(financeSettingsRes.data?.korapay_enabled)}
      />
      <div className="mb-3 flex items-center gap-2 text-xs font-bold text-[var(--trc-ink-muted)]">
        <span className="h-px flex-1 bg-[var(--trc-border)]" />
        OR BUY FROM A VERIFIED TRADER VIA P2P
        <span className="h-px flex-1 bg-[var(--trc-border)]" />
      </div>
      <section className="mb-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3 rounded-2xl border border-[#F5C542]/25 bg-[#0C152E] p-3.5 text-xs">
        <div>
          <p className="font-extrabold text-[#F5C542]">1. Verified Merchants Only</p>
          <p className="mt-0.5 text-[11px] text-[var(--trc-ink-muted)]">
            Every listed seller passes manual TRC KYC review before publishing offers.
          </p>
        </div>
        <div>
          <p className="font-extrabold text-[#2CEAA3]">2. Ledger Escrow Lock</p>
          <p className="mt-0.5 text-[11px] text-[var(--trc-ink-muted)]">
            Trader TRC Coins lock in platform escrow the moment an order opens.
          </p>
        </div>
        <div>
          <p className="font-extrabold text-[#6BA0FF]">3. Track &amp; Dispute Protection</p>
          <p className="mt-0.5 text-[11px] text-[var(--trc-ink-muted)]">
            Confirm both sides of a TRC Coin payment inside TRC. Receipts are requested only if you open a dispute.
          </p>
        </div>
      </section>
      <MarketplaceSubNav />
      <MarketplaceClient
        mode="buy"
        currentUserId={user?.id ?? null}
        offers={(offers as never[]) || []}
        traders={traders}
        defaultAsset={initialAsset}
        initialCountry={sp.country || ""}
        userTiktokHandle={
          (profileRes.data as { tiktok_handle?: string | null } | null)
            ?.tiktok_handle ?? null
        }
        loadError={error?.message ?? null}
      />
    </PageFrame>
  );
}
