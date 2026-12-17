import { pageMetadata } from "@/lib/seo";
import { PageFrame } from "@/components/layout/PageChrome";
import { Tv, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { withPublicProfileColumns } from "@/lib/public-profile";
import type { ComponentProps } from "react";
import { LiveDashboardClient } from "@/components/live/LiveDashboardClient";
import { LiveShowReminder } from "@/components/live/LiveShowReminder";
import { ModeratorDesk } from "@/components/live/ModeratorDesk";
import Link from "next/link";
import { FollowTrainClient } from "@/components/live/FollowTrainClient";
import { InteractiveBoxToolsClient } from "@/components/live/InteractiveBoxToolsClient";
import { MumcyTikTokStatsBanner } from "@/components/brand/MumcyTikTokStatsBanner";
import { getMumcyTikTokStats } from "@/lib/tiktok-stats";
import { isClanStaff } from "@/lib/clan-config";
import { withStickerJoin } from "@/lib/stickers/sticker-join";
import { DEFAULT_HOST_FORMATS } from "@/lib/tiktok-formats";
import type {
  BoxApplication,
  BoxEvent,
  Broadcast,
  ClanSettings,
  FollowTrainEntry,
  Giveaway,
  LiveInteractiveSession,
  Mission,
  Profile,
} from "@/types/database";

export const metadata = pageMetadata("/live");

type ChatRow = ComponentProps<typeof LiveDashboardClient>["initialChat"][number];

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
    { data: interactiveSessions },
    { data: followTrainRows },
    tiktokStats,
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("clan_settings").select("*").eq("id", "trc").maybeSingle(),
    supabase
      .from("box_events")
      .select("*, category:box_categories(*)")
      .is("affiliate_id", null)
      .in("status", ["voting", "live", "open"])
      .order("starts_at", { ascending: true })
      .limit(1),
    supabase
      .from("giveaways")
      .select("*")
      .eq("status", "active")
      .order("ends_at", { ascending: true })
      .limit(3),
    withPublicProfileColumns((cols) =>
      supabase
        .from("profiles")
        .select(cols)
        .eq("role", "gifter")
        .order("gifter_coins_manual", { ascending: false })
        .limit(5)
    ),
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
    withStickerJoin(
      (select) =>
        supabase
          .from("live_chat_messages")
          .select(select)
          .order("is_pinned", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(35),
      "*, user:profiles(username, display_name, role)",
    ),
    supabase
      .from("live_interactive_sessions")
      .select("*")
      .is("affiliate_id", null)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("follow_train_entries")
      .select("*")
      .is("affiliate_id", null)
      .order("created_at", { ascending: false })
      .limit(60),
    getMumcyTikTokStats(),
  ]);

  let currentUser: Profile | null = null;
  const myInteractiveVotes: Record<string, "a" | "b"> = {};
  let myPledgedEntryIds: string[] = [];

  if (user) {
    const [{ data: me }, { data: myIVotes }, { data: myPledges }] =
      await Promise.all([
        supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
        supabase
          .from("live_interactive_votes")
          .select("session_id, choice")
          .eq("user_id", user.id),
        supabase
          .from("follow_train_pledges")
          .select("entry_id")
          .eq("follower_user_id", user.id),
      ]);
    currentUser = (me as Profile | null) ?? null;
    for (const v of myIVotes || []) {
      myInteractiveVotes[v.session_id as string] = v.choice as "a" | "b";
    }
    myPledgedEntryIds = (myPledges || []).map((p) => p.entry_id as string);
  }

  const resolvedSettings: ClanSettings = (settings as ClanSettings | null) ?? {
    id: "trc",
    clan_name: "The Remnant Clan",
    short_code: "TRC",
    founder_name: "Mumcy Imisi",
    founder_tiktok_handle: "@mumcyimisiioluwa",
    founder_tiktok_url: "https://www.tiktok.com/@mumcyimisiioluwa",
    is_live_now: true,
    live_title: "Mumcy Imisi LIVE — Box Games Arena",
    live_stream_url: "https://www.tiktok.com/@mumcyimisiioluwa/live",
    baseline_community_reach: 81500,
    subscribed_formats: DEFAULT_HOST_FORMATS,
    updated_at: new Date().toISOString(),
  };

  const subscribedFormats =
    resolvedSettings.subscribed_formats &&
    resolvedSettings.subscribed_formats.length > 0
      ? resolvedSettings.subscribed_formats
      : DEFAULT_HOST_FORMATS;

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
    
    <PageFrame>
    <div className="space-y-6">
      <LiveDashboardClient
        currentUser={currentUser}
        settings={resolvedSettings}
        featuredBattle={featuredBattle}
        battleContestants={contestants}
        userVotedAppId={userVotedAppId}
        activeGiveaways={(giveaways || []) as Giveaway[]}
        topGifters={(gifters || []) as unknown as Profile[]}
        liveBroadcasts={(broadcasts || []) as Broadcast[]}
        missions={(missions || []) as Mission[]}
        initialChat={(chatRows || []) as unknown as ChatRow[]}
      />

      <div className="trc-card flex flex-col gap-3 rounded-3xl p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <p className="trc-eyebrow inline-flex items-center gap-1.5">
            <Tv className="h-3.5 w-3.5" /> Host tools
          </p>
          <p className="mt-1 font-display text-sm font-bold text-white">
            Full-screen TV spin wheel and battle scoreboard
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <Link href="/recap" className="trc-btn-quiet w-full justify-center sm:w-auto">
            Public recap
          </Link>
          <Link
            href="/live/stage"
            className="trc-gold-btn inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs sm:w-auto"
          >
            <span>Open TV Stage</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <MumcyTikTokStatsBanner stats={tiktokStats} />
      <LiveShowReminder />

      <ModeratorDesk
        currentUser={currentUser}
        messages={(chatRows || []) as unknown as { id: string; user_id: string; body: string; is_pinned?: boolean; user?: { username?: string; display_name?: string } }[]}
        sessions={(interactiveSessions || []) as LiveInteractiveSession[]}
      />

      <InteractiveBoxToolsClient
        currentUser={currentUser}
        subscribedFormats={subscribedFormats}
        initialSessions={(interactiveSessions || []) as LiveInteractiveSession[]}
        myVotesBySession={myInteractiveVotes}
        canManage={isClanStaff(currentUser?.role)}
      />

      {subscribedFormats.includes("follow_for_follow") && (
        <FollowTrainClient
          currentUser={currentUser}
          initialEntries={(followTrainRows || []) as FollowTrainEntry[]}
          myPledgedEntryIds={myPledgedEntryIds}
          canModerate={isClanStaff(currentUser?.role)}
        />
      )}
    </div>
    </PageFrame>
  );
}



