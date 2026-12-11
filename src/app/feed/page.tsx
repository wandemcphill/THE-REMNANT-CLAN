import { createClient } from "@/lib/supabase/server";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { PUBLIC_PROFILE_COLUMNS } from "@/lib/public-profile";
import { SocialDiscoveryClient } from "@/components/social/SocialDiscoveryClient";
import type { PublicActivityFeedItem } from "@/components/social/ActivityFeedList";

export default async function SocialFeedPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: initialEvents } = await supabase
    .from("trc_public_activity_events")
    .select(
      `id, actor_user_id, activity_type, game_type, title, summary, created_at, actor:profiles!trc_public_activity_events_actor_user_id_fkey(${PUBLIC_PROFILE_COLUMNS})`,
    )
    .order("created_at", { ascending: false })
    .limit(20)
    .then((res) => (res.error ? { data: [] } : res));

  return (
    <PageFrame>
      <PageHeader
        eyebrow="Social Network & Discovery"
        title="Clan Feed, Players & Favourites"
        description="Follow competitors, track verified match highlights, discover rivals across Chase and Quiz Arena, and keep private favourites."
      />
      <SocialDiscoveryClient
        signedIn={Boolean(user)}
        initialFeed={(initialEvents ?? []) as unknown as PublicActivityFeedItem[]}
      />
    </PageFrame>
  );
}
