import { pageMetadata } from "@/lib/seo";
import { createClient } from "@/lib/supabase/server";
import { AdvertiseClient } from "@/components/ads/AdvertiseClient";
import { getMumcyTikTokStats } from "@/lib/tiktok-stats";
import type { AdCampaign, ClanSettings, Profile } from "@/types/database";
import { PageFrame } from "@/components/layout/PageChrome";

export const metadata = pageMetadata("/advertise");

export default async function AdvertisePage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { count: registeredCount },
    { data: settings },
    { data: campaigns },
    tiktokStats,
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    supabase.from("clan_settings").select("*").eq("id", "trc").maybeSingle(),
    supabase
      .from("ad_campaigns")
      .select("*")
      .eq("is_active", true)
      .order("impressions_count", { ascending: false }),
    getMumcyTikTokStats(),
  ]);

  let currentUser: Profile | null = null;
  if (user) {
    const { data: me, error: meError } = await supabase.rpc("trc_get_my_profile");
    if (meError) throw new Error("Unable to load your member profile");
    currentUser = (me as unknown as Profile | null) ?? null;
  }

  return (
    
    <PageFrame>
    <AdvertiseClient
      currentUser={currentUser}
      registeredCount={registeredCount ?? 0}
      baselineReach={
        tiktokStats.followerCount ||
        ((settings as ClanSettings | null)?.baseline_community_reach ?? 81500)
      }
      campaigns={(campaigns || []) as AdCampaign[]}
    />
    </PageFrame>
  );
}
