import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchPublicTikTokProfile } from "@/lib/tiktok-stats";

/**
 * Automated Zero-API-Key TikTok Profile Sync for Mumcy Imisi, Chief Moderators,
 * Moderators, Official Gifters, Approved Affiliates, and Destiny Helpers.
 */
export async function POST() {
  const supabase = await createClient();

  const [{ data: profiles, error }, { data: affiliateHubs }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, username, tiktok_handle, role, is_destiny_helper")
      .or(
        "role.in.(mumcy_imisi,chief_moderator,moderator,gifter,affiliate),is_destiny_helper.eq.true"
      )
      .limit(40),
    supabase
      .from("affiliate_communities")
      .select("id, slug, tiktok_handle, owner_id")
      .limit(30),
  ]);

  if (error) {
    return NextResponse.json(
      { ok: false, error: error.message },
      { status: 500 }
    );
  }

  let syncedCount = 0;
  const results: {
    username: string;
    handle: string;
    followers: number;
    likes: number;
  }[] = [];

  await Promise.all(
    (profiles || []).map(async (p) => {
      const handle = p.tiktok_handle || p.username;
      const stats = await fetchPublicTikTokProfile(handle);
      if (stats) {
        const { error: profileErr } = await supabase.rpc("apply_synced_tiktok_profile", {
          p_profile_id: p.id,
          p_followers: stats.followerCount,
          p_likes: stats.heartCount,
          p_following: stats.followingCount,
          p_bio: stats.signature || null,
        });
        if (profileErr) return;
        syncedCount += 1;
        results.push({
          username: p.username,
          handle: stats.handle,
          followers: stats.followerCount,
          likes: stats.heartCount,
        });
      }
    })
  );

  let syncedAffiliates = 0;
  await Promise.all(
    (affiliateHubs || []).map(async (hub) => {
      if (!hub.tiktok_handle) return;
      const stats = await fetchPublicTikTokProfile(hub.tiktok_handle);
      if (stats) {
        const { error: affiliateErr } = await supabase.rpc(
          "apply_synced_affiliate_tiktok",
          {
            p_affiliate_id: hub.id,
            p_followers: stats.followerCount,
            p_likes: stats.heartCount,
            p_avatar_url: stats.avatarUrl || null,
          }
        );
        if (!affiliateErr) syncedAffiliates += 1;
      }
    })
  );

  return NextResponse.json({
    ok: true,
    checked: (profiles || []).length,
    synced: syncedCount,
    syncedAffiliates,
    results,
  });
}

export async function GET() {
  return POST();
}
