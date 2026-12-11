import { pageMetadata } from "@/lib/seo";
import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { BattlesArenaClient } from "@/components/battles/BattlesArenaClient";
import { SponsoredBannerCard } from "@/components/ads/SponsoredBannerCard";
import { selectAdsForPlacement } from "@/lib/monetization/ad-inventory";
import type { AdCampaign, BoxCategory, BoxEvent, Profile } from "@/types/database";

export const metadata = pageMetadata("/battles");

export default async function BattlesPage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: categories },
    { data: events },
    { data: arenaAds },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("box_categories")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true }),
    supabase
      .from("box_events")
      .select("*, category:box_categories(*), applications:box_applications(*)")
      .is("affiliate_id", null)
      .order("starts_at", { ascending: true }),
    supabase
      .from("ad_campaigns")
      .select("*")
      .eq("is_active", true)
      .eq("placement", "arena_sponsor")
      .order("impressions_count", { ascending: false })
      .limit(2),
  ]);

  let currentUser: Profile | null = null;
  let myAppliedEventIds: string[] = [];
  const myVotesByEvent: Record<string, string> = {};
  let operatorSponsors: Array<{
    id: string;
    company_name: string;
    slug: string;
    role: string;
  }> = [];

  if (user) {
    const [{ data: me }, { data: myApps }, { data: myVotes }, { data: mySponsors }] =
      await Promise.all([
        supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
        supabase.from("box_applications").select("event_id").eq("user_id", user.id),
        supabase
          .from("box_votes")
          .select("event_id, application_id")
          .eq("voter_id", user.id),
        supabase.rpc("trc_my_sponsor_companies"),
      ]);
    currentUser = (me as Profile | null) ?? null;
    myAppliedEventIds = (myApps || []).map((a) => a.event_id);
    for (const v of myVotes || []) {
      myVotesByEvent[v.event_id] = v.application_id;
    }
    if (Array.isArray(mySponsors)) {
      operatorSponsors = mySponsors as typeof operatorSponsors;
    }
  }

  const sponsorAds = selectAdsForPlacement(
    (arenaAds || []) as AdCampaign[],
    "arena_sponsor",
    2
  ) as AdCampaign[];

  return (
    <PageFrame>
      {sponsorAds.length > 0 && (
        <div className="mb-5 space-y-4">
          {sponsorAds.map((campaign) => (
            <SponsoredBannerCard key={campaign.id} campaign={campaign} />
          ))}
        </div>
      )}
      <BattlesArenaClient
        currentUser={currentUser}
        categories={(categories || []) as BoxCategory[]}
        events={(events || []) as BoxEvent[]}
        myAppliedEventIds={myAppliedEventIds}
        myVotesByEvent={myVotesByEvent}
        operatorSponsors={operatorSponsors}
      />
    </PageFrame>
  );
}
