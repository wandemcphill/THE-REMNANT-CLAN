import { PageFrame } from "@/components/layout/PageChrome";
import { ArenaMatchRoomClient } from "@/components/arena/ArenaMatchRoomClient";
import { isClanAdmin } from "@/lib/clan-config";
import { createClient, getServerAuthUser } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export default async function ArenaMatchRoomPage({
  params,
  searchParams,
}: {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { matchId } = await params;
  const { tab } = await searchParams;
  const user = await getServerAuthUser();
  let isStaff = false;

  if (user) {
    const supabase = await createClient();
    const { data: me } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    if (me) {
      isStaff = isClanAdmin((me as Pick<Profile, "role">).role);
    }
  }

  return (
    <PageFrame width="wide">
      <ArenaMatchRoomClient
        matchId={decodeURIComponent(matchId)}
        initialTab={tab === "replay" ? "replay" : "live"}
        viewerUserId={user?.id}
        isStaff={isStaff}
      />
    </PageFrame>
  );
}
