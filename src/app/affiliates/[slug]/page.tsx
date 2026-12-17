import { loadPostComments } from "@/lib/feed/post-comments";
import { PageFrame } from "@/components/layout/PageChrome";
import { withPublicProfileColumns } from "@/lib/public-profile";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AffiliateDetailClient } from "@/components/affiliates/AffiliateDetailClient";
import { fetchPublicTikTokProfile } from "@/lib/tiktok-stats";
import { isClanAdmin } from "@/lib/clan-config";
import type {
  AffiliateCommunity,
  AffiliateCommunityMember,
  AffiliateModerator,
  BoxCategory,
  BoxEvent,
  FollowTrainEntry,
  LiveInteractiveSession,
  Post,
  PostComment,
  Profile,
  QuizQuestion,
  QuizScore,
  QuizSession,
  TikTokGiftEvent,
} from "@/types/database";

export default async function AffiliateDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string; join?: string }>;
}) {
  const [{ slug }, { tab, join }] = await Promise.all([params, searchParams]);
  const supabase = await createClient();

  const [{ data: affRow }, { data: authData }, { data: categoriesRaw }] =
    await Promise.all([
      supabase
        .from("affiliate_communities")
        .select("*")
        .eq("slug", slug)
        .maybeSingle(),
      supabase.auth.getUser(),
      supabase
        .from("box_categories")
        .select("*")
        .eq("is_active", true)
        .order("sort_order", { ascending: true }),
    ]);

  if (!affRow) notFound();
  const affiliate = affRow as AffiliateCommunity;

  // Auto-sync Affiliate's TikTok profile when stale (> 20 mins)
  const isStaleSync =
    !affiliate.tiktok_synced_at ||
    Date.now() - new Date(affiliate.tiktok_synced_at).getTime() > 20 * 60_000;

  if (isStaleSync && affiliate.tiktok_handle) {
    const stats = await fetchPublicTikTokProfile(affiliate.tiktok_handle);
    if (stats) {
      affiliate.tiktok_followers = stats.followerCount;
      affiliate.tiktok_likes = stats.heartCount;
      affiliate.tiktok_synced_at = new Date().toISOString();
      if (!affiliate.avatar_url && stats.avatarUrl) {
        affiliate.avatar_url = stats.avatarUrl;
      }
      await supabase.rpc("apply_synced_affiliate_tiktok", {
        p_affiliate_id: affiliate.id,
        p_followers: stats.followerCount,
        p_likes: stats.heartCount,
        p_avatar_url: stats.avatarUrl || null,
      });

      if (affiliate.owner_id) {
        await supabase.rpc("apply_synced_tiktok_profile", {
          p_profile_id: affiliate.owner_id,
          p_followers: stats.followerCount,
          p_likes: stats.heartCount,
          p_following: stats.followingCount,
          p_bio: stats.signature || null,
        });
      }
    }
  }

  const [
    { data: modsRaw },
    { data: membersRaw },
    { data: eventsRaw },
    { data: postsRaw },
    { data: giftsRaw },
    { data: f4fRaw },
    { data: interactiveRaw },
    { data: quizSessionsRaw },
  ] = await Promise.all([
    withPublicProfileColumns((cols) =>
      supabase
        .from("affiliate_moderators")
        .select(`*, moderator:profiles!affiliate_moderators_user_id_fkey(${cols})`)
        .eq("affiliate_id", affiliate.id)
        .order("created_at", { ascending: true })
    ),
    withPublicProfileColumns((cols) =>
      supabase
        .from("affiliate_community_members")
        .select(`*, member:profiles!affiliate_community_members_user_id_fkey(${cols})`)
        .eq("affiliate_id", affiliate.id)
        .order("created_at", { ascending: false })
    ),
    supabase
      .from("box_events")
      .select("*, category:box_categories(*), applications:box_applications(*)")
      .eq("affiliate_id", affiliate.id)
      .order("starts_at", { ascending: true }),
    withPublicProfileColumns((cols) =>
      supabase
        .from("posts")
        .select(
          `*, author:profiles!posts_author_id_fkey(${cols}), media:post_media(*), album:albums(id, title)`
        )
        .eq("affiliate_id", affiliate.id)
        .order("created_at", { ascending: false })
        .limit(20)
    ),
    supabase
      .from("tiktok_gift_events")
      .select("*")
      .eq("affiliate_id", affiliate.id)
      .order("gifted_at", { ascending: false })
      .limit(200),
    supabase
      .from("follow_train_entries")
      .select("*")
      .eq("affiliate_id", affiliate.id)
      .order("created_at", { ascending: false })
      .limit(80),
    supabase
      .from("live_interactive_sessions")
      .select("*")
      .eq("affiliate_id", affiliate.id)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("quiz_sessions")
      .select("*")
      .eq("affiliate_id", affiliate.id)
      .in("status", ["live", "completed"])
      .order("created_at", { ascending: false }),
  ]);

  const quizSessions = (quizSessionsRaw || []) as QuizSession[];
  const quizSessionIds = quizSessions.map((s) => s.id);
  let quizQuestions: QuizQuestion[] = [];
  let quizScores: QuizScore[] = [];

  if (quizSessionIds.length > 0) {
    const [{ data: qq }, { data: qs }] = await Promise.all([
      supabase
        .from("quiz_questions")
        .select("id, session_id, sort_order, prompt, options, points")
        .in("session_id", quizSessionIds)
        .order("sort_order", { ascending: true }),
      supabase
        .from("quiz_scores")
        .select("*")
        .in("session_id", quizSessionIds)
        .order("total_points", { ascending: false }),
    ]);
    quizQuestions = (qq || []) as QuizQuestion[];
    quizScores = (qs || []) as QuizScore[];
  }

  const posts = (postsRaw || []) as Post[];
  const commentsByPost: Record<string, PostComment[]> = {};
  if (posts.length > 0) {
    const { data: postComments } = await supabase
      .from("post_comments")
      .select(
        "*, author:profiles!post_comments_author_id_fkey(username, display_name, avatar_url, role, is_verified)"
      )
      .in(
        "post_id",
        posts.map((p) => p.id)
      )
      .order("created_at", { ascending: true });

    for (const c of (postComments || []) as PostComment[]) {
      if (!commentsByPost[c.post_id]) commentsByPost[c.post_id] = [];
      commentsByPost[c.post_id].push(c);
    }
  }

  let currentUser: Profile | null = null;
  let myLikedPostIds: string[] = [];
  let myAppliedEventIds: string[] = [];
  const myVotesByEvent: Record<string, string> = {};
  let myPledgedEntryIds: string[] = [];
  const myInteractiveVotes: Record<string, "a" | "b"> = {};
  const myQuizAnswers: Record<
    string,
    { selectedIndex: number; isCorrect: boolean }
  > = {};

  if (authData.user) {
    const uid = authData.user.id;
    const [
      { data: me },
      { data: likes },
      { data: apps },
      { data: bVotes },
      { data: pledges },
      { data: iVotes },
      { data: qResps },
    ] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", uid).maybeSingle(),
      posts.length > 0
        ? supabase
            .from("post_likes")
            .select("post_id")
            .eq("user_id", uid)
            .in(
              "post_id",
              posts.map((p) => p.id)
            )
        : Promise.resolve({ data: [] as { post_id: string }[] }),
      supabase.from("box_applications").select("event_id").eq("user_id", uid),
      supabase
        .from("box_votes")
        .select("event_id, application_id")
        .eq("voter_id", uid),
      supabase
        .from("follow_train_pledges")
        .select("entry_id")
        .eq("follower_user_id", uid),
      supabase
        .from("live_interactive_votes")
        .select("session_id, choice")
        .eq("user_id", uid),
      quizQuestions.length > 0
        ? supabase
            .from("quiz_responses")
            .select("question_id, selected_index, is_correct")
            .eq("user_id", uid)
            .in(
              "question_id",
              quizQuestions.map((q) => q.id)
            )
        : Promise.resolve({
            data: [] as {
              question_id: string;
              selected_index: number;
              is_correct: boolean;
            }[],
          }),
    ]);

    currentUser = (me as Profile | null) ?? null;
    myLikedPostIds = (likes || []).map((l) => l.post_id as string);
    myAppliedEventIds = (apps || []).map((a) => a.event_id as string);
    for (const v of bVotes || []) {
      myVotesByEvent[v.event_id as string] = v.application_id as string;
    }
    myPledgedEntryIds = (pledges || []).map((p) => p.entry_id as string);
    for (const iv of iVotes || []) {
      myInteractiveVotes[iv.session_id as string] = iv.choice as "a" | "b";
    }
    for (const qr of qResps || []) {
      myQuizAnswers[qr.question_id as string] = {
        selectedIndex: qr.selected_index,
        isCorrect: qr.is_correct,
      };
    }
  }

  const moderators = (modsRaw || []) as AffiliateModerator[];
  const members = (membersRaw || []) as AffiliateCommunityMember[];

  // Public subscriber total (count only). Member rows are visible only to the viewer and staff.
  const { data: memberCountRows } = await supabase.rpc("affiliate_member_counts", {
    p_affiliate_ids: [affiliate.id],
  });
  const communityMemberCount = Number(
    (memberCountRows as { affiliate_id: string; member_count: number }[] | null)?.[0]
      ?.member_count ?? 0
  );

  const isOwner = Boolean(
    currentUser &&
      ((affiliate.owner_id === currentUser.id &&
        currentUser.role === "affiliate") ||
        isClanAdmin(currentUser.role))
  );
  const isAffiliateModerator = Boolean(
    currentUser && moderators.some((m) => m.user_id === currentUser!.id)
  );
  const isAffiliateStaff = isOwner || isAffiliateModerator;

  return (
    
    <PageFrame>
    <AffiliateDetailClient
      affiliate={affiliate}
      currentUser={currentUser}
      isOwner={isOwner}
      isAffiliateStaff={isAffiliateStaff}
      initialTab={tab}
      autoOpenJoin={join === "1"}
      moderators={moderators}
      communityMembers={members}
      communityMemberCount={communityMemberCount}
      categories={(categoriesRaw || []) as BoxCategory[]}
      events={(eventsRaw || []) as BoxEvent[]}
      myAppliedEventIds={myAppliedEventIds}
      myVotesByEvent={myVotesByEvent}
      posts={posts}
      commentsByPost={commentsByPost}
      myLikedPostIds={myLikedPostIds}
      giftEvents={(giftsRaw || []) as TikTokGiftEvent[]}
      followTrainEntries={(f4fRaw || []) as FollowTrainEntry[]}
      myPledgedEntryIds={myPledgedEntryIds}
      interactiveSessions={(interactiveRaw || []) as LiveInteractiveSession[]}
      myInteractiveVotes={myInteractiveVotes}
      quizSessions={quizSessions}
      quizQuestions={quizQuestions}
      quizScores={quizScores}
      myQuizAnswers={myQuizAnswers}
    />
    </PageFrame>
  );
}


