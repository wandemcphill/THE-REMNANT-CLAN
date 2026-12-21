import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { GiveawaysClient } from "@/components/giveaways/GiveawaysClient";
import { SponsoredGiveawaysSection } from "@/components/giveaways/SponsoredGiveawaysSection";
import { SponsoredBannerCard } from "@/components/ads/SponsoredBannerCard";
import { selectAdsForPlacement } from "@/lib/monetization/ad-inventory";
import { pageMetadata } from "@/lib/seo";
import type { AdCampaign, Giveaway, Profile, RechargePin } from "@/types/database";

export const metadata = pageMetadata("/giveaways");

export default async function GiveawaysPage() {
  const supabase = await createClient();
  const db = supabase as any;

  const [
    { data: { user } },
    { data: giveaways },
    { data: winners },
    { data: giveawayAds },
    { data: sponsoredGiveaways },
    { data: sponsoredWinners },
    { data: gifterLeaderboard },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("giveaways").select("*").order("status", { ascending: true }).order("ends_at", { ascending: true }),
    supabase.from("giveaway_entries").select("id, giveaway_id, created_at, user:profiles(username, display_name)").eq("is_winner", true).order("created_at", { ascending: false }).limit(9),
    supabase.from("ad_campaigns").select("*").eq("is_active", true).eq("placement", "giveaway_sponsor").order("impressions_count", { ascending: false }).limit(2),
    db.from("trc_sponsored_giveaway_public").select("*").order("created_at", { ascending: false }).order("created_at", { ascending: false }),
    db.from("trc_sponsored_giveaway_public_winners").select("*").order("selected_at", { ascending: false }),
    db.from("trc_giveaway_gifter_leaderboard").select("*").limit(20),
  ]);

  let currentUser: Profile | null = null;
  let myEnteredIds: string[] = [];
  let myWonPins: RechargePin[] = [];
  let sponsoredEntries: { giveaway_id: string; user_id: string }[] = [];
  let sponsoredCampaigns: any[] = (sponsoredGiveaways || []) as any[];
  let sponsoredWinnerRows: any[] = (sponsoredWinners || []) as any[];

  if (user) {
    const [{ data: me }, { data: myEntries }, { data: pins }, { data: mySponsoredEntries }, { data: privateCampaigns }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase.from("giveaway_entries").select("giveaway_id").eq("user_id", user.id),
      supabase.from("recharge_pins").select("*").eq("winner_user_id", user.id),
      db.from("trc_sponsored_giveaway_entries").select("giveaway_id,user_id").eq("user_id", user.id),
      db.from("trc_sponsored_giveaway_owner").select("*").order("created_at", { ascending: false }),
    ]);
    currentUser = (me as Profile | null) ?? null;
    const { data: adminWinnerRows } = await db.from("trc_sponsored_giveaway_admin_winners").select("*").order("selected_at", { ascending: false });
    if (adminWinnerRows?.length) sponsoredWinnerRows = adminWinnerRows;
    myEnteredIds = (myEntries || []).map((e) => e.giveaway_id);
    myWonPins = (pins || []) as RechargePin[];
    sponsoredEntries = mySponsoredEntries || [];
    const byId = new Map<string, any>();
    [...((sponsoredGiveaways || []) as any[]), ...((privateCampaigns || []) as any[])].forEach((row) => byId.set(row.id, row));
    sponsoredCampaigns = [...byId.values()];
  }

  const sponsorAds = selectAdsForPlacement((giveawayAds || []) as AdCampaign[], "giveaway_sponsor", 2) as AdCampaign[];

  return (
    <PageFrame>
      {sponsorAds.length > 0 && <div className="mb-5 space-y-4">{sponsorAds.map((campaign) => <SponsoredBannerCard key={campaign.id} campaign={campaign} />)}</div>}
      <div className="space-y-7">
        <SponsoredGiveawaysSection
          currentUser={currentUser}
          giveaways={sponsoredCampaigns}
          entries={sponsoredEntries}
          winners={sponsoredWinnerRows}
          leaderboard={(gifterLeaderboard || []) as any[]}
        />
        <GiveawaysClient
          currentUser={currentUser}
          giveaways={(giveaways || []) as Giveaway[]}
          myEnteredIds={myEnteredIds}
          myWonPins={myWonPins}
          recentWinners={(winners || []) as never[]}
        />
      </div>
    </PageFrame>
  );
}
