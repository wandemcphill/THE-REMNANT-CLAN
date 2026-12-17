import { pageMetadata } from "@/lib/seo";
import { MediaHubNav } from "@/components/clan/ClanHubNavs";
import { PageFrame } from "@/components/layout/PageChrome";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { NightlyRecap } from "@/components/recap/NightlyRecap";
import { formatWat, isFillerMedia } from "@/lib/presentation";
import { withStickerJoin } from "@/lib/stickers/sticker-join";

export const metadata = pageMetadata("/recap");

export default async function RecapPage() {
  const supabase = await createClient();
  const [
    {
      data: { user },
    },
    { data: battle },
    { data: gifter },
    { data: clip },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("box_events")
      .select("id, winner_name, winner_tiktok, created_at")
      .eq("status", "completed")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("display_name, tiktok_handle, username")
      .eq("role", "gifter")
      .order("top_gifter_rank", { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("post_media")
      .select("media_url, media_type")
      .eq("media_type", "video")
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

  const recapKey = battle?.id ? `battle:${battle.id as string}` : "nightly:latest";

  const [
    { count: initialLikesCount },
    { data: viewerLikeRow },
    { data: initialComments },
    { data: viewerProfile },
  ] = await Promise.all([
    supabase
      .from("trc_recap_likes")
      .select("id", { count: "exact", head: true })
      .eq("recap_key", recapKey),
    user
      ? supabase
          .from("trc_recap_likes")
          .select("id")
          .eq("recap_key", recapKey)
          .eq("user_id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    withStickerJoin(
      (select) =>
        supabase
          .from("trc_recap_comments")
          .select(select)
          .eq("recap_key", recapKey)
          .order("created_at", { ascending: false })
          .limit(30),
      "id, user_id, author_label, body, created_at",
    ),
    user
      ? supabase
          .from("profiles")
          .select("id, display_name, username")
          .eq("id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const playable = (clip || []).find(
    (item) => item.media_url && !isFillerMedia(item.media_url as string)
  );

  return (
    
    <PageFrame>
      <MediaHubNav activeTab="recap" />
    <div className="space-y-4">
      <NightlyRecap
        recapKey={recapKey}
        isRegistered={Boolean(user)}
        currentUserId={user?.id ?? null}
        currentUserLabel={
          (viewerProfile?.display_name as string | null) ||
          (viewerProfile?.username ? `@${viewerProfile.username as string}` : null)
        }
        initialLikesCount={initialLikesCount ?? 0}
        initialLiked={Boolean(viewerLikeRow)}
        initialComments={
          (initialComments || []) as unknown as Array<{
            id: string;
            user_id: string;
            author_label: string;
            body: string;
            created_at: string;
          }>
        }
        winnerName={(battle?.winner_name as string | null) || (battle?.winner_tiktok as string | null) || null}
        winnerWhen={battle?.created_at ? formatWat(battle.created_at as string) : null}
        topGifterName={(gifter?.display_name as string | null) || null}
        topGifterHandle={
          (gifter?.tiktok_handle as string | null) ||
          (gifter?.username ? `@${gifter.username as string}` : null)
        }
        clipUrl={(playable?.media_url as string | undefined) || null}
      />
      <Link href="/" className="trc-btn-quiet">
        Back to the clan home
      </Link>
    </div>
    </PageFrame>
  );
}



