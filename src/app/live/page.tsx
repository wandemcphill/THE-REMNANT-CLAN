import Link from "next/link";
import { Tv, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { LiveDashboardClient } from "@/components/live/LiveDashboardClient";
import { MumcyTikTokStatsBanner } from "@/components/brand/MumcyTikTokStatsBanner";
import { getMumcyTikTokStats } from "@/lib/tiktok-stats";
import type {
  BoxApplication,
  BoxEvent,
  Broadcast,
  ClanSettings,
  Giveaway,
  Mission,
  Profile,
} from "@/types/database";

export default async function LivePage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: settings },
    { data: battles },
    { data: giveaways },
    { data: gifters },
    { data: broadcasts },
    { data: missions },
    { data: chatRows },
    tiktokStats,
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("clan_settings").select("*").eq("id", "trc").maybeSingle(),
    supabase
      .from("box_events")
      .select("*, category:box_categories(*)")
      .in("status", ["voting", "live", "open"])
      .order("starts_at", { ascending: true })
      .limit(1),
    supabase
      .from("giveaways")
      .select("*")
      .eq("status", "active")
      .order("ends_at", { ascending: true })
      .limit(3),
    supabase
      .from("profiles")
      .select("*")
      .eq("role", "gifter")
      .order("gifter_coins_manual", { ascending: false })
      .limit(5),
    supabase
      .from("broadcasts")
      .select("*")
      .eq("is_live_ticker", true)
      .order("created_at", { ascending: false })
      .limit(3),
    supabase
      .from("missions")
      .select("*")
      .eq("is_active", true)
      .order("points_reward", { ascending: false }),
    supabase
      .from("live_chat_messages")
      .select("*, user:profiles(username, display_name, role)")
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(35),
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

  const featuredBattle = ((battles || [])[0] as BoxEvent | undefined) ?? null;
  let contestants: BoxApplication[] = [];
  let userVotedAppId: string | null = null;

  if (featuredBattle) {
    const { data: apps } = await supabase
      .from("box_applications")
      .select("*")
      .eq("event_id", featuredBattle.id)
      .in("status", ["approved", "finalist", "winner"])
      .order("votes_count", { ascending: false });
    contestants = (apps || []) as BoxApplication[];

    if (user) {
      const { data: myVote } = await supabase
        .from("box_votes")
        .select("application_id")
        .eq("event_id", featuredBattle.id)
        .eq("voter_id", user.id)
        .maybeSingle();
      userVotedAppId = myVote?.application_id ?? null;
    }
  }

  return (
    <div className="space-y-6">
      <div className="trc-card-glow rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm font-extrabold text-white">
          <Tv className="h-4 w-4 text-amber-300 shrink-0" />
          <span>
            Hosting on TikTok LIVE? Launch the Full-Screen{" "}
            <span className="text-amber-300">TV Spin-the-Wheel &amp; Battle Scoreboard Stage</span>
          </span>
        </div>
        <Link
          href="/live/stage"
          className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
        >
          <span>Open TV Stage Mode</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <MumcyTikTokStatsBanner stats={tiktokStats} />
      <LiveDashboardClient
        currentUser={currentUser}
        settings={
          (settings as ClanSettings | null) ?? {
            id: "trc",
            clan_name: "The Remnant Clan",
            short_code: "TRC",
            founder_name: "Mumcy Imisi",
            founder_tiktok_handle: "@mumcyimisiioluwa",
            founder_tiktok_url: "https://www.tiktok.com/@mumcyimisiioluwa",
            is_live_now: true,
            live_title: "Mumcy Imisi LIVE — Box Battles Arena",
            live_stream_url: "https://www.tiktok.com/@mumcyimisiioluwa/live",
            baseline_community_reach: 81500,
            updated_at: new Date().toISOString(),
          }
        }
        featuredBattle={featuredBattle}
        battleContestants={contestants}
        userVotedAppId={userVotedAppId}
        activeGiveaways={(giveaways || []) as Giveaway[]}
        topGifters={(gifters || []) as Profile[]}
        liveBroadcasts={(broadcasts || []) as Broadcast[]}
        missions={(missions || []) as Mission[]}
        initialChat={chatRows || []}
      />
    </div>
  );
}
