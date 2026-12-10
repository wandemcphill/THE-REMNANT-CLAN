import { PageFrame } from "@/components/layout/PageChrome";
import { ArenaLobbyClient } from "@/components/arena/ArenaLobbyClient";
import { isClanAdmin } from "@/lib/clan-config";
import { createClient, getServerAuthUser } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export const metadata = {
  title: "TRC Live Arena | The Remnant Clan",
  description:
    "Compete live and watch fair-play multiplayer games with Full Broadcast and Low-Data modes.",
};

export default async function ArenaLobbyPage() {
  const user = await getServerAuthUser();
  let isStaff = false;
  let username: string | null = null;

  if (user) {
    const supabase = await createClient();
    const { data: me } = await supabase
      .from("profiles")
      .select("role, username")
      .eq("id", user.id)
      .maybeSingle();

    if (me) {
      const profile = me as Pick<Profile, "role" | "username">;
      isStaff = isClanAdmin(profile.role);
      username = profile.username;
    }
  }

  return (
    <PageFrame width="wide">
      <ArenaLobbyClient
        isAuthenticated={Boolean(user)}
        isStaff={isStaff}
        username={username}
      />
    </PageFrame>
  );
}
