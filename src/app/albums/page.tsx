import { MediaHubNav } from "@/components/clan/ClanHubNavs";
import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import {
  AlbumsGalleryClient,
  type AlbumWithMedia,
} from "@/components/feed/AlbumsGalleryClient";
import type { PostMedia } from "@/types/database";

export default async function AlbumsPage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: albumsRaw },
    { data: recentMedia },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("albums")
      .select(
        "*, author:profiles(username, display_name, avatar_url, role), media:post_media(*)"
      )
      .is("affiliate_id", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("post_media")
      .select("*, post:posts(caption, author:profiles!posts_author_id_fkey(username))")
      .order("created_at", { ascending: false })
      .limit(16),
  ]);

  const clips = (recentMedia || []).map((m) => {
    const p = m.post as { caption?: string; author?: { username?: string } } | null;
    return {
      ...(m as PostMedia),
      caption: p?.caption,
      authorUsername: p?.author?.username,
    };
  });

  return (
    
    <PageFrame>
      <MediaHubNav activeTab="albums" />
    <AlbumsGalleryClient
      albums={(albumsRaw || []) as AlbumWithMedia[]}
      standaloneClips={clips}
      isRegistered={Boolean(user)}
    />
    </PageFrame>
  );
}
