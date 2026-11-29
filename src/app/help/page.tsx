import { createClient } from "@/lib/supabase/server";
import { HelpSegmentClient } from "@/components/help/HelpSegmentClient";
import type { HelpRequest, Profile } from "@/types/database";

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
    const { data: me } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();
    currentUser = (me as Profile | null) ?? null;
  }

  return (
    <HelpSegmentClient
      currentUser={currentUser}
      requests={(requests || []) as HelpRequest[]}
    />
  );
}
