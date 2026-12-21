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
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("giveaways").select("*").order("status", { ascending: true }).order("ends_at", { ascending: true }),
    supabase.from("giveaway_entries").select("id, giveaway_id, created_at, user:profiles(username, display_name)").eq("is_winner", true).order("created_at", { ascending: false }).limit(9),
    supabase.from("ad_campaigns").select("*").eq("is_active", true).eq("placement", "giveaway_sponsor").order("impressions_count", { ascending: false }).limit(2),
    db.from("trc_sponsored_giveaways").select("*").in("status", ["pending_review", "open", "paused", "drawing", "completed"]).order("created_at", { ascending: false }),
    db.from("trc_sponsored_giveaway_winners").select("giveaway_id,user_id,winner_number,prize_amount,selected_at").order("selected_at", { ascending: false }),
  ]);

  let currentUser: Profile | null = null;
  let myEnteredIds: string[] = [];
  let myWonPins: RechargePin[] = [];
  let sponsoredEntries: { giveaway_id: string; user_id: string }[] = [];

  if (user) {
    const [{ data: me }, { data: myEntries }, { data: pins }, { data: mySponsoredEntries }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase.from("giveaway_entries").select("giveaway_id").eq("user_id", user.id),
      supabase.from("recharge_pins").select("*").eq("winner_user_id", user.id),
      db.from("trc_sponsored_giveaway_entries").select("giveaway_id,user_id").eq("user_id", user.id),
    ]);
    currentUser = (me as Profile | null) ?? null;
    myEnteredIds = (myEntries || []).map((e) => e.giveaway_id);
    myWonPins = (pins || []) as RechargePin[];
    sponsoredEntries = mySponsoredEntries || [];
  }

  const winnerIds = [...new Set((sponsoredWinners || []).map((w: any) => w.user_id))];
  const { data: winnerProfiles } = winnerIds.length ? await supabase.from("profiles").select("id,seal_serial_code").in("id", winnerIds) : { data: [] };
  const winnerProfileMap = new Map<string, string>();
  (winnerProfiles || []).forEach((profile) => winnerProfileMap.set(profile.id, profile.seal_serial_code));
  const sponsoredWinnersWithProfiles = (sponsoredWinners || []).map((winner: any) => ({ ...winner, profile: { seal_serial_code: winnerProfileMap.get(winner.user_id) } }));

  const sponsorAds = selectAdsForPlacement((giveawayAds || []) as AdCampaign[], "giveaway_sponsor", 2) as AdCampaign[];

  return (
    <PageFrame>
      {sponsorAds.length > 0 && <div className="mb-5 space-y-4">{sponsorAds.map((campaign) => <SponsoredBannerCard key={campaign.id} campaign={campaign} />)}</div>}
      <div className="space-y-7">
        <SponsoredGiveawaysSection
          currentUser={currentUser}
          giveaways={(sponsoredGiveaways || []) as any[]}
          entries={sponsoredEntries}
          winners={sponsoredWinnersWithProfiles as any[]}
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
