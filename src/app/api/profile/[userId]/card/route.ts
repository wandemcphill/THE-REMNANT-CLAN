import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { followTargetForProfileRole } from "@/lib/follows/rules";
import { canDirectMessageFounder } from "@/lib/clan-config";
import type { ClanRole } from "@/types/database";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ userId: string }> },
) {
  const { userId } = await ctx.params;
  if (!UUID_REGEX.test(userId)) {
    return NextResponse.json({ error: "Invalid player ID" }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user: viewer },
  } = await supabase.auth.getUser();

  const rpcRes = await supabase.rpc("trc_get_player_profile_card", {
    p_user_id: userId,
  });

  if (rpcRes.error) {
    return NextResponse.json(
      { error: "The privacy-filtered profile card is temporarily unavailable" },
      { status: 503 },
    );
  }
  if (!rpcRes.data || typeof rpcRes.data !== "object") {
    return NextResponse.json({ error: "Player profile not found" }, { status: 404 });
  }

  const profileCard = rpcRes.data as unknown as Record<string, unknown>;
  const targetRole = String(profileCard.role ?? "member") as ClanRole;
  const followTarget = followTargetForProfileRole(targetRole, userId);

  let isFollowing = false;
  let isMandatoryFollow = false;
  let isFavourite = false;
  let viewerRole: ClanRole | null = null;
  let dmEligible = false;
  let dmProtectedBlocked = false;

  if (viewer && viewer.id !== userId) {
    const [{ data: viewerProfile }, { data: followRow }, { data: favRow }] =
      await Promise.all([
        supabase.from("profiles").select("role").eq("id", viewer.id).maybeSingle(),
        followTarget
          ? supabase
              .from("trc_page_follows")
              .select("id, is_mandatory")
              .eq("follower_user_id", viewer.id)
              .eq("target_type", followTarget.targetType)
              .eq("target_id", followTarget.targetId)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        supabase
          .from("trc_member_favourites")
          .select("favourite_user_id")
          .eq("user_id", viewer.id)
          .eq("favourite_user_id", userId)
          .maybeSingle()
          .then((res) => (res.error ? { data: null } : res)),
      ]);

    viewerRole = ((viewerProfile?.role as ClanRole | undefined) ?? "member") as ClanRole;
    isFollowing = Boolean(followRow);
    isMandatoryFollow = Boolean(followRow?.is_mandatory);
    isFavourite = Boolean(favRow);

    if (
      (targetRole === "mumcy_imisi" && canDirectMessageFounder(viewerRole)) ||
      (viewerRole === "mumcy_imisi" && canDirectMessageFounder(targetRole))
    ) {
      dmEligible = true;
    } else if (viewerRole === "member" && targetRole === "member") {
      dmEligible = Boolean(profileCard.allow_dm_requests ?? true);
    } else {
      dmProtectedBlocked = true;
    }
  }

  // Optional enrichment tables (graceful fallback during staged migrations)
  const [ratingsRes, milestonesRes, activityRes] = await Promise.all([
    supabase
      .from("trc_game_player_ratings")
      .select("game_type, rating, matches_completed, wins, best_streak")
      .eq("user_id", userId)
      .order("rating", { ascending: false })
      .then((res) => (res.error ? { data: [] } : res)),
    supabase
      .from("trc_user_milestones")
      .select("milestone_code, achieved_at, trc_follower_milestones(title, badge_icon)")
      .eq("user_id", userId)
      .order("achieved_at", { ascending: false })
      .then((res) => (res.error ? { data: [] } : res)),
    profileCard.show_activity
      ? supabase
          .from("trc_public_activity_events")
          .select("id, activity_type, game_type, title, summary, created_at")
          .eq("actor_user_id", userId)
          .order("created_at", { ascending: false })
          .limit(6)
          .then((res) => (res.error ? { data: [] } : res))
      : Promise.resolve({ data: [] }),
  ]);

  return NextResponse.json({
    profile: profileCard,
    rankings: ratingsRes.data ?? [],
    milestones: milestonesRes.data ?? [],
    recentActivity: activityRes.data ?? [],
    relationship: {
      isSelf: Boolean(viewer && viewer.id === userId),
      signedIn: Boolean(viewer),
      followTarget,
      isFollowing,
      isMandatoryFollow,
      isFavourite,
      dmEligible,
      dmProtectedBlocked,
    },
  });
}
