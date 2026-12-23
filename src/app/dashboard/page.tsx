import { PageFrame } from "@/components/layout/PageChrome";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type {
  AdCampaign,
  AffiliateCommunity,
  BoxApplication,
  CoachingBooking,
  CoinCashoutRequest,
  CoinListing,
  CoinTraderSubscription,
  HelpRequest,
  MemberAudienceCrm,
  Mission,
  Profile,
  RechargePin,
} from "@/types/database";
import { isClanAdmin } from "@/lib/clan-config";
import { DashboardWorkspaceClient } from "@/components/dashboard/DashboardWorkspaceClient";
import { getWalletSummary } from "@/lib/finance/ledger";
import { getMumcyTikTokStats } from "@/lib/tiktok-stats";

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?next=/dashboard&mode=login");

  await supabase.rpc("sweep_expired_coin_subscriptions");

  const { data: me, error: profileError } = await supabase.rpc("trc_get_my_profile");
  const profile = me as unknown as Profile | null;
  if (profileError) redirect("/auth?next=/dashboard&mode=login");
  if (!profile) redirect("/auth?next=/dashboard&mode=login");

  const isAdminUser = isClanAdmin(profile.role);
  const today = new Date().toISOString().slice(0, 10);

  const [
    { data: cashouts },
    { data: listings },
    { data: helps },
    { data: entries },
    { data: pins },
    { data: battleApps },
    { data: clinicBookings },
    { data: wishes },
    { data: missionsDone },
    { data: activeMissions },
    { count: postsCount },
    { count: unreadDms },
    { data: myCampaigns },
    { data: myAffiliate },
    adminCounts,
    tiktokStats,
    { data: crmRow },
    { data: myJoinedAffsRaw },
    { data: myCoinSubRow },
  ] = await Promise.all([
    supabase
      .from("coin_cashout_requests")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("coin_listings")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("help_requests")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("giveaway_entries")
      .select("id, is_winner")
      .eq("user_id", user.id),
    supabase
      .from("recharge_pins")
      .select("*")
      .eq("winner_user_id", user.id),
    supabase
      .from("box_applications")
      .select("*, event:box_events(title)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("coaching_bookings")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("birthday_wishes")
      .select(
        "id, wish_message, sender:profiles!birthday_wishes_sender_id_fkey(username)"
      )
      .eq("celebrant_id", user.id)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("user_missions")
      .select("id, mission_id")
      .eq("user_id", user.id)
      .eq("completed_date", today),
    supabase
      .from("missions")
      .select("*")
      .eq("is_active", true)
      .order("points_reward", { ascending: false }),
    supabase
      .from("posts")
      .select("id", { count: "exact", head: true })
      .eq("author_id", user.id),
    supabase
      .from("dm_messages")
      .select("id", { count: "exact", head: true })
      .eq("is_read", false)
      .neq("sender_id", user.id),
    supabase
      .from("ad_campaigns")
      .select("*")
      .eq("partner_id", user.id),
    supabase
      .from("affiliate_communities")
      .select("*")
      .eq("owner_id", user.id)
      .maybeSingle(),
    isAdminUser
      ? Promise.all([
          supabase
            .from("coin_cashout_requests")
            .select("id", { count: "exact", head: true })
            .in("status", ["pending_transfer", "verifying", "processing_payout"]),
          supabase
            .from("verification_requests")
            .select("id", { count: "exact", head: true })
            .eq("status", "pending"),
          supabase
            .from("help_requests")
            .select("id", { count: "exact", head: true })
            .eq("status", "pending"),
          supabase.from("profiles").select("id", { count: "exact", head: true }),
          supabase
            .from("member_audience_crm")
            .select("user_id", { count: "exact", head: true }),
          supabase
            .from("box_applications")
            .select("id", { count: "exact", head: true })
            .eq("is_published", true),
          supabase
            .from("coaching_bookings")
            .select("id", { count: "exact", head: true })
            .in("status", ["pending", "reviewing", "scheduled"]),
        ])
      : Promise.resolve(null),
    getMumcyTikTokStats(),
    supabase
      .from("member_audience_crm")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("affiliate_community_members")
      .select(
        "affiliate_id, affiliate:affiliate_communities(id, slug, community_name, host_name)"
      )
      .eq("user_id", user.id),
    supabase
      .from("coin_trader_subscriptions")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  const [
    { count: openAdminCashouts = 0 },
    { count: pendingVerifications = 0 },
    { count: pendingHelps = 0 },
    { count: totalMembersCount = 0 },
    { count: crmContactsCount = 0 },
    { count: spotlightsCount = 0 },
    { count: openClinicCount = 0 },
  ] = adminCounts ?? [{}, {}, {}, {}, {}, {}, {}];

  const mySubscribedCommunities = (myJoinedAffsRaw || [])
    .map(
      (r) =>
        r.affiliate as unknown as {
          id: string;
          slug: string;
          community_name: string;
          host_name: string;
        } | null
    )
    .filter(
      (
        a
      ): a is {
        id: string;
        slug: string;
        community_name: string;
        host_name: string;
      } => Boolean(a)
    );

  const wins = (entries || []).filter((e) => e.is_winner).length;
  const formattedWishes = (wishes || []).map(
    (w: {
      id: string;
      wish_message: string;
      sender?: { username: string } | { username: string }[] | null;
    }) => ({
      id: w.id,
      wish_message: w.wish_message,
      sender: Array.isArray(w.sender) ? w.sender[0] : w.sender,
    })
  );

  const { summary: walletSummary, error: walletSummaryError } =
    await getWalletSummary(user.id);
  const walletSnapshot = {
    ordinary: Number(
      walletSummary?.classifications?.ordinary ?? walletSummary?.available ?? 0
    ),
    promotional: Number(walletSummary?.classifications?.promotional ?? 0),
    withdrawablePrize: Number(
      walletSummary?.classifications?.withdrawable_prize ?? 0
    ),
    error: walletSummaryError,
  };

  return (
    
    <PageFrame>
    <DashboardWorkspaceClient
      profile={profile}
      tiktokStats={tiktokStats}
      existingCrm={(crmRow as MemberAudienceCrm | null) ?? null}
      myCashouts={(cashouts || []) as CoinCashoutRequest[]}
      myListings={(listings || []) as CoinListing[]}
      myHelps={(helps || []) as HelpRequest[]}
      myWonPins={(pins || []) as RechargePin[]}
      myBattleApps={
        (battleApps || []) as (BoxApplication & {
          event?: { title: string } | null;
        })[]
      }
      myClinicBookings={(clinicBookings || []) as CoachingBooking[]}
      myWishes={formattedWishes}
      myCampaigns={(myCampaigns || []) as AdCampaign[]}
      myAffiliate={(myAffiliate as AffiliateCommunity | null) ?? null}
      mySubscribedCommunities={mySubscribedCommunities}
      myCoinSubscription={
        (myCoinSubRow as CoinTraderSubscription | null) ?? null
      }
      giveawayEntriesCount={(entries || []).length}
      giveawayWinsCount={wins}
      activeMissions={(activeMissions || []) as Mission[]}
      completedMissionIdsToday={(missionsDone || []).map((m) => m.mission_id)}
      missionsDoneToday={(missionsDone || []).length}
      missionsTotal={(activeMissions || []).length}
      postsCount={postsCount ?? 0}
      unreadDms={unreadDms ?? 0}
      checkedInToday={profile.last_checkin_date === today}
      walletSnapshot={walletSnapshot}
      openAdminCounts={
        isClanAdmin(profile.role)
          ? {
              openCashouts: openAdminCashouts ?? 0,
              pendingVerifications: pendingVerifications ?? 0,
              pendingHelps: pendingHelps ?? 0,
              totalMembers: totalMembersCount ?? 0,
              optedInContacts: crmContactsCount ?? 0,
              publishedSpotlights: spotlightsCount ?? 0,
              openClinicBookings: openClinicCount ?? 0,
            }
          : undefined
      }
    />
    </PageFrame>
  );
}
