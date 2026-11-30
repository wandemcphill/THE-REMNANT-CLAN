import { createClient } from "@/lib/supabase/server";
import { CoinMarketplaceClient } from "@/components/coins/CoinMarketplaceClient";
import { isClanAdmin } from "@/lib/clan-config";
import type {
  CoinListing,
  CoinListingContact,
  CoinSubscriptionSettings,
  CoinTraderPayment,
  CoinTraderSubscription,
  Profile,
} from "@/types/database";

const DEFAULT_SUB_SETTINGS: CoinSubscriptionSettings = {
  id: "trc",
  monthly_fee_ngn: 3000,
  duration_days: 30,
  settlement_bank_name: "OPay / Moniepoint (TRC Coin Desk)",
  settlement_account_number: "8012345678",
  settlement_account_name: "The Remnant Clan Official",
  payment_instructions:
    "Transfer ₦3,000 monthly Coin Trading Pass fee to the official account above, then upload your payment receipt image file below to activate 30 days of buying & selling.",
  auto_activate_on_receipt: true,
  updated_at: new Date().toISOString(),
};

export default async function CoinMarketplacePage() {
  const supabase = await createClient();

  // Automatically expire overdue 30-day subscriptions and unlist unrenewed coin listings
  await supabase.rpc("sweep_expired_coin_subscriptions");

  const [
    {
      data: { user },
    },
    { data: subSettingsRow },
    { data: activeSubsRaw },
    { data: listingsRaw },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("coin_subscription_settings")
      .select("*")
      .eq("id", "trc")
      .maybeSingle(),
    supabase
      .from("coin_trader_subscriptions")
      .select("user_id, status, expires_at")
      .eq("status", "active"),
    supabase
      .from("coin_listings")
      .select(
        "*, trader:profiles!coin_listings_user_id_fkey(username, display_name, avatar_url, role, is_verified, seal_serial_code)"
      )
      .eq("status", "active")
      .order("is_verified_vendor", { ascending: false })
      .order("rate_per_1000", { ascending: true }),
  ]);

  const nowMs = Date.now();
  const validSubUserIds = new Set(
    (activeSubsRaw || [])
      .filter((s) => new Date(s.expires_at as string).getTime() > nowMs)
      .map((s) => s.user_id as string)
  );

  // Double-guard: only display active listings from Founder or non-expired ₦3,000 subscribers
  const listings = ((listingsRaw || []) as CoinListing[]).filter(
    (l) =>
      l.trader?.role === "mumcy_imisi" || validSubUserIds.has(l.user_id)
  );

  let currentUser: Profile | null = null;
  let mySubscription: CoinTraderSubscription | null = null;
  let myUnlistedCount = 0;
  const contactsMap: Record<string, CoinListingContact> = {};
  let recentPayments: CoinTraderPayment[] = [];

  if (user) {
    const [
      { data: me },
      { data: mySubRow },
      { count: unlistedCnt },
      { data: contacts },
    ] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("coin_trader_subscriptions")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("coin_listings")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("status", "paused")
        .eq("unlisted_reason", "subscription_expired"),
      supabase.from("coin_listing_contacts").select("*"),
    ]);

    currentUser = (me as Profile | null) ?? null;
    mySubscription = (mySubRow as CoinTraderSubscription | null) ?? null;
    myUnlistedCount = unlistedCnt ?? 0;

    for (const c of (contacts || []) as CoinListingContact[]) {
      contactsMap[c.listing_id] = c;
    }

    if (currentUser && isClanAdmin(currentUser.role)) {
      const { data: payRows } = await supabase
        .from("coin_trader_payments")
        .select(
          "*, payer:profiles!coin_trader_payments_user_id_fkey(username, display_name, role)"
        )
        .order("created_at", { ascending: false })
        .limit(20);
      recentPayments = (payRows || []) as CoinTraderPayment[];
    }
  }

  return (
    <CoinMarketplaceClient
      currentUser={currentUser}
      subSettings={
        (subSettingsRow as CoinSubscriptionSettings | null) ??
        DEFAULT_SUB_SETTINGS
      }
      mySubscription={mySubscription}
      myUnlistedCount={myUnlistedCount}
      listings={listings}
      contactsMap={contactsMap}
      recentPayments={recentPayments}
    />
  );
}
