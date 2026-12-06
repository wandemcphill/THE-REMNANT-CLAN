import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { assertFollowTargetType } from "@/lib/follows/rules";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { searchParams } = new URL(request.url);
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

  const {
    data: { user },
  } = await supabase.auth.getUser();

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
        "id, created_at, follower:profiles!trc_page_follows_follower_user_id_fkey(id, username, display_name, avatar_url, role)"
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
