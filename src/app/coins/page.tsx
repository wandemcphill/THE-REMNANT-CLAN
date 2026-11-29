import { createClient } from "@/lib/supabase/server";
import { CoinMarketplaceClient } from "@/components/coins/CoinMarketplaceClient";
import type { CoinListing, CoinListingContact, Profile } from "@/types/database";

export default async function CoinMarketplacePage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: listings },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("coin_listings")
      .select(
        "*, trader:profiles!coin_listings_user_id_fkey(username, display_name, avatar_url, role, is_verified, seal_serial_code)"
      )
      .eq("status", "active")
      .order("is_verified_vendor", { ascending: false })
      .order("rate_per_1000", { ascending: true }),
  ]);

  let currentUser: Profile | null = null;
  const contactsMap: Record<string, CoinListingContact> = {};

  // Protected trade contacts are ONLY fetched & accessible when user is registered!
  if (user) {
    const [{ data: me }, { data: contacts }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase.from("coin_listing_contacts").select("*"),
    ]);
    currentUser = (me as Profile | null) ?? null;
    for (const c of (contacts || []) as CoinListingContact[]) {
      contactsMap[c.listing_id] = c;
    }
  }

  return (
    <CoinMarketplaceClient
      currentUser={currentUser}
      listings={(listings || []) as CoinListing[]}
      contactsMap={contactsMap}
    />
  );
}
