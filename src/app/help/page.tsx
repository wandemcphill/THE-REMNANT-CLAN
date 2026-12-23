import { createClient } from "@/lib/supabase/server";
import { HelpSegmentClient } from "@/components/help/HelpSegmentClient";
import type { HelpRequest, Profile } from "@/types/database";
import { SupportHubNav } from "@/components/clan/ClanHubNavs";
import { PageFrame } from "@/components/layout/PageChrome";

export default async function HelpPage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: requests },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("help_requests")
      .select("*, requester:profiles(username, display_name, avatar_url)")
      .neq("status", "declined")
      .order("created_at", { ascending: true }),
  ]);

  let currentUser: Profile | null = null;
  if (user) {
    const { data: me, error: meError } = await supabase.rpc("trc_get_my_profile");
    if (meError) throw new Error("Unable to load your member profile");
    currentUser = (me as unknown as Profile | null) ?? null;
  }

  return (
    
    <PageFrame width="read">
      <SupportHubNav activeTab="help" />
    <HelpSegmentClient
      currentUser={currentUser}
      requests={(requests || []) as HelpRequest[]}
    />
    </PageFrame>
  );
}
