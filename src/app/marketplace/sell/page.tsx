import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { MarketplaceClient } from "@/components/finance/MarketplaceClient";

export default async function MarketplaceSellPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: offers, error } = await supabase
    .from("trc_trader_offers")
    .select(
      "*, trader:profiles!trc_trader_offers_trader_user_id_fkey(username, display_name, avatar_url), profile:trc_trader_profiles!trc_trader_offers_trader_profile_id_fkey(nationality, country_of_operation, status, username)"
    )
    .eq("side", "buy")
    .eq("status", "active")
    .order("rate_ngn", { ascending: false });

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-rose-300/80">
            Marketplace
          </p>
          <h1 className="mt-1 font-serif text-3xl text-zinc-50">Sell TRC Coins</h1>
          <p className="mt-2 text-sm text-zinc-400">
            Sell to traders who publish buy offers. Your coins move into escrow when the
            order opens.
          </p>
        </div>
        <div className="flex gap-3 text-sm">
          <Link href="/marketplace/buy" className="text-amber-300 hover:underline">
            Buy coins
          </Link>
          <Link href="/wallet" className="text-amber-300 hover:underline">
            Wallet
          </Link>
        </div>
      </div>
      <MarketplaceClient
        mode="sell"
        currentUserId={user?.id ?? null}
        offers={(offers as never[]) || []}
        loadError={error?.message ?? null}
      />
    </div>
  );
}
