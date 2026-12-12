import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { withPublicProfileColumns } from "@/lib/public-profile";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { searchParams } = new URL(request.url);
  const scope = searchParams.get("scope") || "global";
  const userId = searchParams.get("userId");
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") || 25)));

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let actorIdsFilter: string[] | null = null;

  if (scope === "following") {
    if (!user) {
      return NextResponse.json({ items: [], scope: "following", signedIn: false });
    }
    const { data: followRows } = await supabase
      .from("trc_page_follows")
      .select("target_id")
      .eq("follower_user_id", user.id)
      .in("target_type", ["member", "gifter", "sponsor", "platform"]);

    const ids = Array.from(
      new Set([...(followRows ?? []).map((r) => r.target_id), user.id]),
    );
    actorIdsFilter = ids;
  } else if (scope === "user" && userId) {
    actorIdsFilter = [userId];
  }

  if (actorIdsFilter && actorIdsFilter.length === 0) {
    return NextResponse.json({ items: [], scope, signedIn: Boolean(user) });
  }

  const { data, error } = await withPublicProfileColumns((cols) => {
    let query = supabase
      .from("trc_public_activity_events")
      .select(
        `id, actor_user_id, activity_type, game_type, visibility, title, summary, payload, reference_id, created_at, actor:profiles!trc_public_activity_events_actor_user_id_fkey(${cols})`,
      )
      .order("created_at", { ascending: false })
      .limit(limit);

    if (actorIdsFilter && actorIdsFilter.length > 0) {
      query = query.in("actor_user_id", actorIdsFilter);
    }
    return query;
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    scope,
    signedIn: Boolean(user),
    items: data ?? [],
  });
}
