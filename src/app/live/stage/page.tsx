import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import {
  LiveStageClient,
  type StageGiveawayEntrant,
} from "@/components/live/LiveStageClient";
import { getMumcyTikTokStats } from "@/lib/tiktok-stats";
import type { BoxEvent, Giveaway, Profile } from "@/types/database";

export default async function LiveStagePage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: giveaways },
    { data: entryRows },
    { data: subscribers },
    { data: battles },
    { count: registeredCount },
    tiktokStats,
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("giveaways")
      .select("*")
      .eq("status", "active")
      .order("created_at", { ascending: false }),
    supabase
      .from("giveaway_entries")
      .select(
        "giveaway_id, user_id, is_winner, entrant:profiles!giveaway_entries_user_id_fkey(username, display_name, tiktok_handle)"
      )
      .limit(200),
    supabase
      .from("profiles")
      .select("id, username, display_name, tiktok_handle")
      .eq("is_subscriber", true)
      .limit(100),
    supabase
      .from("box_events")
      .select("*, category:box_categories(*), applications:box_applications(*)")
      .in("status", ["live", "voting", "open"])
      .order("starts_at", { ascending: true }),
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    getMumcyTikTokStats(),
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

  const formattedEntrants: StageGiveawayEntrant[] = (entryRows || []).map(
    (row: {
      giveaway_id: string;
      user_id: string;
      is_winner: boolean;
      entrant?:
        | { username: string; display_name: string; tiktok_handle: string | null }
        | { username: string; display_name: string; tiktok_handle: string | null }[]
        | null;
    }) => {
      const p = Array.isArray(row.entrant) ? row.entrant[0] : row.entrant;
      const uname = p?.username || "member";
      return {
        giveawayId: row.giveaway_id,
        userId: row.user_id,
        label: p?.display_name || uname,
        handle: p?.tiktok_handle || `@${uname}`,
        isWinner: Boolean(row.is_winner),
      };
    }
  );

  const subscriberWheels = (subscribers || []).map((s) => ({
    userId: s.id,
    label: s.display_name,
    handle: s.tiktok_handle || `@${s.username}`,
  }));

  return (
    <PageFrame>
    <LiveStageClient
      currentUser={currentUser}
      giveaways={(giveaways || []) as Giveaway[]}
      entrants={formattedEntrants}
      subscriberWheels={subscriberWheels}
      battles={(battles || []) as BoxEvent[]}
      tiktokStats={tiktokStats}
      registeredCount={registeredCount ?? 0}
    />
    </PageFrame>
  );
}
