import type { SupabaseClient } from "@supabase/supabase-js";
import type { PostComment } from "@/types/database";
import { withStickerJoin } from "@/lib/stickers/sticker-join";

const POST_COMMENT_SELECT =
  "*, author:profiles!post_comments_author_id_fkey(username, display_name, avatar_url, role, is_verified)";

/** Loads comments (with authors and any sticker) for the given posts, oldest first. */
export async function loadPostComments(supabase: SupabaseClient, postIds: string[]): Promise<PostComment[]> {
  if (postIds.length === 0) return [];
  const { data } = await withStickerJoin(
    (select) => supabase.from("post_comments").select(select).in("post_id", postIds).order("created_at", { ascending: true }),
    POST_COMMENT_SELECT,
  );
  return (data ?? []) as unknown as PostComment[];
}
