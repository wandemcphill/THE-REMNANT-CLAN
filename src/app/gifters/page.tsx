import { pageMetadata } from "@/lib/seo";
import { createClient } from "@/lib/supabase/server";
import { GiftersDestinyHubClient } from "@/components/gifters/GiftersDestinyHubClient";
import { fetchPublicTikTokProfile } from "@/lib/tiktok-stats";
import { withPublicProfileColumns } from "@/lib/public-profile";
import type { Profile, TikTokGiftEvent } from "@/types/database";
import { DirectoryHubNav } from "@/components/clan/ClanHubNavs";
import { PageFrame } from "@/components/layout/PageChrome";

export const metadata = pageMetadata("/gifters");

export default async function GiftersPage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: profilesData },
    { data: giftEventsData },
  ] = await Promise.all([
    supabase.auth.getUser(),
    withPublicProfileColumns((cols) =>
      supabase
        .from("profiles")
        .select(cols)
        .or(
          "role.in.(mumcy_imisi,chief_moderator,moderator,gifter,partner),is_destiny_helper.eq.true"
        )
    ),
    supabase
      .from("tiktok_gift_events")
      .select("*")
      .is("affiliate_id", null)
      .order("gifted_at", { ascending: false })
      .limit(300),
  ]);

  let currentUser: Profile | null = null;
  if (user) {
    const { data: me } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();
    currentUser = (me as Profile | null) ?? null;
  }

  // Anon rows carry only PUBLIC_PROFILE_COLUMNS; hidden columns are absent at runtime.
  const profiles = (profilesData || []) as unknown as Profile[];

  // Opportunistically auto-sync stale leader/gifter TikTok stats only for signed-in TRC staff.
  // Regular signed-in members and anon visitors never trigger outbound TikTok scrapes or failing RPC writes.
  const isStaffViewer =
    currentUser &&
    ["mumcy_imisi", "chief_moderator", "moderator"].includes(currentUser.role);

  if (isStaffViewer && profiles.length > 0) {
    const syncRows = (
      await supabase
        .from("profiles")
        .select("id, tiktok_synced_at")
        .in(
          "id",
          profiles.filter((p) => Boolean(p.tiktok_handle)).map((p) => p.id)
        )
    ).data;
    const syncedAtById = new Map(
      (syncRows || []).map((r) => [r.id as string, r.tiktok_synced_at as string | null])
    );

    const staleTargets = profiles
      .filter((p) => {
        if (!p.tiktok_handle) return false;
        const syncedAt = syncedAtById.get(p.id);
        return !syncedAt || Date.now() - new Date(syncedAt).getTime() > 30 * 60 * 1000;
      })
      .slice(0, 5);

    if (staleTargets.length > 0) {
      await Promise.all(
        staleTargets.map(async (p) => {
          const synced = await fetchPublicTikTokProfile(p.tiktok_handle || p.username);
          if (synced) {
            p.tiktok_followers = synced.followerCount;
            p.tiktok_likes = synced.heartCount;
            await supabase.rpc("apply_synced_tiktok_profile", {
              p_profile_id: p.id,
              p_followers: synced.followerCount,
              p_likes: synced.heartCount,
              p_following: synced.followingCount,
              p_bio: synced.signature || null,
            });
          }
        })
      );
    }
  }

  return (
    
    <PageFrame>
      <DirectoryHubNav activeTab="gifters" />
    <GiftersDestinyHubClient
      currentUser={currentUser}
      profiles={profiles}
      initialGiftEvents={(giftEventsData || []) as TikTokGiftEvent[]}
    />
    </PageFrame>
  );
}
