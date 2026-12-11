import { pageMetadata } from "@/lib/seo";
import { createClient } from "@/lib/supabase/server";
import { MovieTrailersClient } from "@/components/trailers/MovieTrailersClient";
import type { MovieTrailer, Profile } from "@/types/database";
import { MediaHubNav } from "@/components/clan/ClanHubNavs";
import { PageFrame } from "@/components/layout/PageChrome";

export const metadata = pageMetadata("/trailers");

export default async function MovieTrailersPage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: trailersRaw },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("movie_trailers")
      .select(
        "*, uploader:profiles!movie_trailers_uploaded_by_fkey(username, display_name, avatar_url, role)"
      )
      .order("is_featured", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);

  let currentUser: Profile | null = null;
  let myLikedTrailerIds: string[] = [];

  if (user) {
    const [{ data: me }, { data: likes }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("movie_trailer_likes")
        .select("trailer_id")
        .eq("user_id", user.id),
    ]);
    currentUser = (me as Profile | null) ?? null;
    myLikedTrailerIds = (likes || []).map((l) => l.trailer_id as string);
  }

  return (
    
    <PageFrame>
      <MediaHubNav activeTab="trailers" />
    <MovieTrailersClient
      currentUser={currentUser}
      initialTrailers={(trailersRaw || []) as MovieTrailer[]}
      myLikedTrailerIds={myLikedTrailerIds}
    />
    </PageFrame>
  );
}
