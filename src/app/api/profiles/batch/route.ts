import { NextResponse } from "next/server";
import { withPublicProfileColumns } from "@/lib/public-profile";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const raw = url.searchParams.get("ids") ?? "";
  const ids = Array.from(
    new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter((s) => UUID_RE.test(s)),
    ),
  ).slice(0, 32);

  if (ids.length === 0) {
    return NextResponse.json({ profiles: [] });
  }

  const supabase = await createClient();
  const { data, error } = await withPublicProfileColumns((cols) =>
    supabase.from("profiles").select(cols).in("id", ids),
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = ((data ?? []) as unknown as Profile[]).map((p) => ({
    id: p.id,
    username: p.username,
    display_name: p.display_name,
    avatar_url: p.avatar_url,
    role: p.role,
    is_verified: Boolean(p.is_verified),
    player_level: p.player_level ?? 0,
    gifter_tier: p.gifter_tier ?? 0,
  }));

  return NextResponse.json({ profiles: rows });
}
