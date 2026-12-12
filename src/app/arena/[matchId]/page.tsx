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
  let initialReactionsMuted = false;

  if (user) {
    const supabase = await createClient();
    const { data: me } = await supabase
      .from("profiles")
      .select("role, privacy_settings")
      .eq("id", user.id)
      .maybeSingle();
    if (me) {
      const row = me as Pick<Profile, "role" | "privacy_settings">;
      isStaff = isClanAdmin(row.role);
      initialReactionsMuted = Boolean(
        (row.privacy_settings as { mute_reactions?: boolean } | null)?.mute_reactions,
      );
    }
  }

  return (
    <PageFrame width="wide">
      <ArenaMatchRoomClient
        matchId={decodeURIComponent(matchId)}
        initialTab={tab === "replay" ? "replay" : "live"}
        viewerUserId={user?.id}
        isStaff={isStaff}
        initialReactionsMuted={initialReactionsMuted}
      />
    </PageFrame>
  );
}
