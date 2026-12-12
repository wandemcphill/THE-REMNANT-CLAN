import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { withPublicProfileColumns } from "@/lib/public-profile";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { data: favRows, error } = await supabase
    .from("trc_member_favourites")
    .select("favourite_user_id, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const ids = (favRows ?? []).map((r) => r.favourite_user_id);
  const { data: profiles } =
    ids.length > 0
      ? await withPublicProfileColumns((cols) =>
          supabase
            .from("profiles")
            .select(cols)
            .in("id", ids),
        )
      : { data: [] };

  const profileMap = new Map(
    ((profiles ?? []) as unknown as Array<{ id: string }>).map((p) => [p.id, p]),
  );

  const items = (favRows ?? [])
    .map((r) => ({
      favourite_user_id: r.favourite_user_id,
      created_at: r.created_at,
      profile: profileMap.get(r.favourite_user_id) ?? null,
    }))
    .filter((item) => Boolean(item.profile));

  return NextResponse.json({ items });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    favouriteUserId?: unknown;
  } | null;
  const favouriteUserId =
    typeof body?.favouriteUserId === "string" ? body.favouriteUserId : "";

  if (!UUID_REGEX.test(favouriteUserId) || favouriteUserId === user.id) {
    return NextResponse.json({ error: "Invalid player to favourite" }, { status: 400 });
  }

  const { error } = await supabase.from("trc_member_favourites").upsert(
    {
      user_id: user.id,
      favourite_user_id: favouriteUserId,
    },
    { onConflict: "user_id,favourite_user_id" },
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, favouriteUserId });
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    favouriteUserId?: unknown;
  } | null;
  const favouriteUserId =
    typeof body?.favouriteUserId === "string" ? body.favouriteUserId : "";

  if (!UUID_REGEX.test(favouriteUserId)) {
    return NextResponse.json({ error: "Invalid player ID" }, { status: 400 });
  }

  const { error } = await supabase
    .from("trc_member_favourites")
    .delete()
    .eq("user_id", user.id)
    .eq("favourite_user_id", favouriteUserId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, removed: true });
}
