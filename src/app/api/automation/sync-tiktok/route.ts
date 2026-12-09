import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchPublicTikTokProfile } from "@/lib/tiktok-stats";
import { isClanStaff } from "@/lib/clan-config";
import {
  bridgeTokenMatches,
  createServiceRoleClient,
} from "@/lib/automation-auth";
import { tiktokSyncAccepted } from "@/lib/communications/write-result";
import type { ClanRole } from "@/types/database";

/**
 * Pulls public TikTok counts and writes them through the sync RPCs.
 * Staff (or the server bridge) may sync leaders and hubs.
 * An affiliate host may sync only the hub id they send.
 * GET is not a public cron hook.
 */
async function syncTikTok(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const bridgeOk = bridgeTokenMatches(req.headers.get("x-trc-bridge-token"));
  const service = bridgeOk ? createServiceRoleClient() : null;

  if (!user && !service) {
    if (bridgeOk) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "The bridge token is configured, but this server has no service-role key.",
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { ok: false, error: "Authentication required" },
      { status: 401 }
    );
  }

  let staff = Boolean(service);
  if (!staff && user) {
    const { data: me } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    staff = isClanStaff((me?.role as ClanRole | undefined) ?? null);
  }

  let affiliateId: string | null = null;
  if (req.method === "POST") {
    const body = await req.json().catch(() => null);
    if (body && typeof body.affiliateId === "string" && body.affiliateId) {
      affiliateId = body.affiliateId;
    }
  }

  if (!staff && !affiliateId) {
    return NextResponse.json(
      { ok: false, error: "Only TRC staff can sync clan TikTok stats" },
      { status: 403 }
    );
  }

  const db = service ?? supabase;

  const profileQuery = staff
    ? db
        .from("profiles")
        .select("id, username, tiktok_handle, role, is_destiny_helper")
        .or(
          "role.in.(mumcy_imisi,chief_moderator,moderator,gifter,affiliate),is_destiny_helper.eq.true"
        )
        .limit(40)
    : Promise.resolve({ data: [], error: null });

  const hubQuery = db
    .from("affiliate_communities")
    .select("id, slug, tiktok_handle, owner_id")
    .limit(staff ? 30 : 1);

  const [{ data: profiles, error }, { data: affiliateHubs, error: hubError }] = await Promise.all([
    profileQuery,
    staff ? hubQuery : hubQuery.eq("id", affiliateId as string),
  ]);

  if (error || hubError) {
    return NextResponse.json({ ok: false, error: error?.message || hubError?.message }, { status: 500 });
  }

  let syncedCount = 0;
  const failedProfileIds: string[] = [];
  const failedAffiliateIds: string[] = [];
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
      if (!stats) return;
      const { error: profileErr } = await db.rpc("apply_synced_tiktok_profile", {
        p_profile_id: p.id,
        p_followers: stats.followerCount,
        p_likes: stats.heartCount,
        p_following: stats.followingCount,
        p_bio: stats.signature || null,
      });
      if (profileErr) {
        failedProfileIds.push(p.id);
        return;
      }
      syncedCount += 1;
      results.push({
        username: p.username,
        handle: stats.handle,
        followers: stats.followerCount,
        likes: stats.heartCount,
      });
    })
  );

  let syncedAffiliates = 0;
  await Promise.all(
    (affiliateHubs || []).map(async (hub) => {
      if (!hub.tiktok_handle) return;
      const stats = await fetchPublicTikTokProfile(hub.tiktok_handle);
      if (!stats) return;
      const { error: affiliateErr } = await db.rpc("apply_synced_affiliate_tiktok", {
        p_affiliate_id: hub.id,
        p_followers: stats.followerCount,
        p_likes: stats.heartCount,
        p_avatar_url: stats.avatarUrl || null,
      });
      if (affiliateErr) failedAffiliateIds.push(hub.id);
      else syncedAffiliates += 1;
    })
  );

  const failed = failedProfileIds.length + failedAffiliateIds.length;
  return NextResponse.json({
    ok: tiktokSyncAccepted({
      synced: syncedCount,
      syncedAffiliates,
      failed,
    }),
    checked: (profiles || []).length,
    synced: syncedCount,
    syncedAffiliates,
    failedProfileIds,
    failedAffiliateIds,
    results,
  });
}

export async function POST(req: Request) {
  return syncTikTok(req);
}

export async function GET(req: Request) {
  return syncTikTok(req);
}
