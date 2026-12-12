import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  CORE_PUBLIC_PROFILE_COLUMNS,
  isMissingProfileExpansionColumnError,
  projectPlayerProfileCard,
  PUBLIC_PROFILE_COLUMNS,
} from "@/lib/public-profile";
import { isDemoAccount } from "@/lib/presentation";
import type { ClanRole, Profile } from "@/types/database";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { searchParams } = new URL(request.url);
  const tab = searchParams.get("tab") || "trending";
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const interest = (searchParams.get("interest") || "").trim().toLowerCase();
  const limit = Math.min(48, Math.max(1, Number(searchParams.get("limit") || 24)));

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let orderCol: "follower_count" | "player_level" | "gifter_tier" | "updated_at" =
    "follower_count";
  if (tab === "active") orderCol = "updated_at";
  if (tab === "gifters") orderCol = "gifter_tier";
  if (tab === "levels") orderCol = "player_level";

  let { data: profilesRaw, error } = await supabase
    .from("profiles")
    .select(PUBLIC_PROFILE_COLUMNS)
    .order(orderCol, { ascending: false })
    .limit(120);

  if (isMissingProfileExpansionColumnError(error)) {
    const fallback = await supabase
      .from("profiles")
      .select(CORE_PUBLIC_PROFILE_COLUMNS)
      .order("updated_at", { ascending: false })
      .limit(120);
    profilesRaw = fallback.data as typeof profilesRaw;
    error = fallback.error;
  }

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const candidates = ((profilesRaw ?? []) as unknown as Array<{
    id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    role: string;
    is_verified: boolean;
    is_subscriber: boolean;
    bio: string | null;
    city: string | null;
    country: string | null;
    education_level?: string | null;
    profession?: string | null;
    interests?: string[];
    privacy_settings?: { discoverable?: boolean } | null;
    player_level?: number;
    gifter_tier?: number;
    follower_count?: number;
    following_count?: number;
  }>).filter((p) => {
    if (isDemoAccount(p.username)) return false;
    // Subscribers without a higher role remain hidden from general player discovery per PRD privacy rule
    if (p.role === "member" && p.is_subscriber) return false;
    if (p.privacy_settings && p.privacy_settings.discoverable === false) return false;
    if (interest) {
      const tags = (p.interests ?? []).map((t) => t.toLowerCase());
      if (!tags.some((t) => t.includes(interest))) return false;
    }
    if (q) {
      const hay = [p.display_name, p.username, p.bio, p.profession, p.city, ...(p.interests ?? [])]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Optional Chase rating highlight
  const chaseRankMap = new Map<string, { rating: number; wins: number }>();
  if (tab === "chase" || candidates.length > 0) {
    const { data: chaseRows } = await supabase
      .from("trc_game_player_ratings")
      .select("user_id, rating, wins")
      .eq("game_type", "chase")
      .order("rating", { ascending: false })
      .limit(100)
      .then((res) => (res.error ? { data: [] } : res));

    for (const row of (chaseRows ?? []) as Array<{
      user_id: string;
      rating: number;
      wins: number;
    }>) {
      chaseRankMap.set(row.user_id, {
        rating: Number(row.rating),
        wins: Number(row.wins),
      });
    }
  }

  let sorted = candidates;
  if (tab === "chase") {
    sorted = [...candidates].sort((a, b) => {
      const ra = chaseRankMap.get(a.id)?.rating ?? 0;
      const rb = chaseRankMap.get(b.id)?.rating ?? 0;
      return rb - ra;
    });
  } else if (tab === "gifters") {
    sorted = candidates.filter((p) => (p.gifter_tier ?? 0) > 0);
  }

  const sliced = sorted.slice(0, limit);

  let followingIds = new Set<string>();
  let favouriteIds = new Set<string>();
  if (user && sliced.length > 0) {
    const ids = sliced.map((p) => p.id);
    const [{ data: follows }, { data: favs }] = await Promise.all([
      supabase
        .from("trc_page_follows")
        .select("target_id")
        .eq("follower_user_id", user.id)
        .in("target_id", ids),
      supabase
        .from("trc_member_favourites")
        .select("favourite_user_id")
        .eq("user_id", user.id)
        .in("favourite_user_id", ids)
        .then((res) => (res.error ? { data: [] } : res)),
    ]);
    followingIds = new Set((follows ?? []).map((f) => f.target_id));
    favouriteIds = new Set((favs ?? []).map((f) => f.favourite_user_id));
  }

  return NextResponse.json({
    tab,
    items: sliced.map((p) => ({
      ...projectPlayerProfileCard(
        p as Partial<Profile> & { id: string; username: string; display_name: string; role: ClanRole },
        { viewerId: user?.id ?? null },
      ),
      chaseStats: chaseRankMap.get(p.id) ?? null,
      isFollowing: followingIds.has(p.id),
      isFavourite: favouriteIds.has(p.id),
    })),
  });
}
