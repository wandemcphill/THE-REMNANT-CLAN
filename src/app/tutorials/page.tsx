import { pageMetadata } from "@/lib/seo";
import { createClient } from "@/lib/supabase/server";
import { TikTokAcademyClient } from "@/components/tutorials/TikTokAcademyClient";
import type { Profile, TikTokTutorial } from "@/types/database";
import { SupportHubNav } from "@/components/clan/ClanHubNavs";
import { PageFrame } from "@/components/layout/PageChrome";

export const metadata = pageMetadata("/tutorials");

export default async function TutorialsPage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: tutorials },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("tiktok_tutorials")
      .select("*, author:profiles!tiktok_tutorials_author_id_fkey(username, display_name, avatar_url)")
      .order("is_featured", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);

  let currentUser: Profile | null = null;
  if (user) {
    const { data: me, error: meError } = await supabase.rpc("trc_get_my_profile");
    if (meError) throw new Error("Unable to load your member profile");
    currentUser = (me as unknown as Profile | null) ?? null;
  }

  return (
    
    <PageFrame>
      <SupportHubNav activeTab="tutorials" />
    <TikTokAcademyClient
      currentUser={currentUser}
      tutorials={(tutorials || []) as TikTokTutorial[]}
    />
    </PageFrame>
  );
}
