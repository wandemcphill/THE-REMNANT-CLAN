import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { assertFollowTargetType } from "@/lib/follows/rules";
import { withPublicProfileColumns } from "@/lib/public-profile";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode");
  const userIdParam = searchParams.get("userId");

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Paginated followers / following list mode for profiles and social hub
  if (mode === "followers" || mode === "following") {
    const targetUserId = userIdParam || user?.id;
    if (!targetUserId) {
      return NextResponse.json({ error: "userId required" }, { status: 400 });
    }
    const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") || 50)));

    if (mode === "followers") {
      const { data, error } = await withPublicProfileColumns((cols) =>
        supabase
          .from("trc_page_follows")
          .select(
            `id, target_type, created_at, follower:profiles!trc_page_follows_follower_user_id_fkey(${cols})`,
          )
          .eq("target_id", targetUserId)
          .in("target_type", ["member", "gifter", "sponsor", "platform"])
          .order("created_at", { ascending: false })
          .limit(limit),
      );

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      return NextResponse.json({ mode: "followers", items: data ?? [] });
    }

    const { data: followRows, error } = await supabase
      .from("trc_page_follows")
      .select("id, target_type, target_id, is_mandatory, created_at")
      .eq("follower_user_id", targetUserId)
      .in("target_type", ["member", "gifter", "sponsor", "platform"])
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const targetIds = Array.from(
      new Set((followRows ?? []).map((r) => r.target_id).filter(Boolean)),
    );
    const { data: profiles } =
      targetIds.length > 0
        ? await withPublicProfileColumns((cols) =>
            supabase
              .from("profiles")
              .select(cols)
              .in("id", targetIds),
          )
        : { data: [] };

    const profileMap = new Map(
      ((profiles ?? []) as unknown as Array<{ id: string }>).map((p) => [p.id, p]),
    );

    const items = (followRows ?? [])
      .map((r) => ({
        id: r.id,
        target_type: r.target_type,
        is_mandatory: r.is_mandatory,
        created_at: r.created_at,
        profile: profileMap.get(r.target_id) ?? null,
      }))
      .filter((item) => Boolean(item.profile));

    return NextResponse.json({ mode: "following", items });
  }

  const targetTypeRaw = searchParams.get("targetType");
  const targetId = searchParams.get("targetId");
  const list = searchParams.get("list");

  if (!targetTypeRaw || !targetId) {
    return NextResponse.json({ error: "targetType and targetId required" }, { status: 400 });
  }

  let targetType;
  try {
    targetType = assertFollowTargetType(targetTypeRaw);
  } catch {
    return NextResponse.json({ error: "Unsupported follow target type" }, { status: 400 });
  }

  const [{ data: countRaw }, { data: mine }] = await Promise.all([
    supabase.rpc("trc_page_follower_count", {
      p_target_type: targetType,
      p_target_id: targetId,
    }),
    user
      ? supabase
          .from("trc_page_follows")
          .select("id, is_mandatory, created_at")
          .eq("follower_user_id", user.id)
          .eq("target_type", targetType)
          .eq("target_id", targetId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  let followers: unknown[] | undefined;
  if (list === "1") {
    const { data } = await supabase
      .from("trc_page_follows")
      .select(
        "id, created_at, follower:profiles!trc_page_follows_follower_user_id_fkey(id, username, display_name, avatar_url, role, player_level, gifter_tier, is_verified)"
      )
      .eq("target_type", targetType)
      .eq("target_id", targetId)
      .order("created_at", { ascending: false })
      .limit(100);
    followers = data || [];
  }

  return NextResponse.json({
    targetType,
    targetId,
    followerCount: Number(countRaw || 0),
    following: Boolean(mine),
    isMandatory: Boolean(mine?.is_mandatory),
    canUnfollow: Boolean(mine) && !mine?.is_mandatory && targetType !== "platform",
    followers,
  });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  let targetType;
  try {
    targetType = assertFollowTargetType(body?.targetType);
  } catch {
    return NextResponse.json({ error: "Unsupported follow target type" }, { status: 400 });
  }
  const targetId = typeof body?.targetId === "string" ? body.targetId : null;
  if (!targetId) {
    return NextResponse.json({ error: "targetId required" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("trc_follow_page", {
    p_target_type: targetType,
    p_target_id: targetId,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }

  return NextResponse.json({ ok: true, follow: data });
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  let targetType;
  try {
    targetType = assertFollowTargetType(body?.targetType);
  } catch {
    return NextResponse.json({ error: "Unsupported follow target type" }, { status: 400 });
  }
  const targetId = typeof body?.targetId === "string" ? body.targetId : null;
  if (!targetId) {
    return NextResponse.json({ error: "targetId required" }, { status: 400 });
  }

  if (targetType === "platform") {
    return NextResponse.json(
      { error: "official platform subscription cannot be removed" },
      { status: 403 }
    );
  }

  const { data, error } = await supabase.rpc("trc_unfollow_page", {
    p_target_type: targetType,
    p_target_id: targetId,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }

  return NextResponse.json({ ok: true, result: data });
}
