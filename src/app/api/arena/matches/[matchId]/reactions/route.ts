import { NextResponse } from "next/server";
import { allowArenaRead } from "@/lib/arena/read-rate-limit";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { createClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ matchId: string }> },
) {
  const { matchId } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  // Rate-limit reaction bursts (max 12 per minute per user/match)
  if (!allowArenaRead(`reaction:${matchId}:${user.id}`, Date.now(), 12, 60_000)) {
    return NextResponse.json(
      { error: "Too many reactions — take a quick breather." },
      { status: 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const stickerId =
    typeof body?.stickerId === "string" ? body.stickerId.trim() : "";
  const emoji = typeof body?.emoji === "string" ? body.emoji.trim().slice(0, 16) : "";

  if (!stickerId && !emoji) {
    return NextResponse.json(
      { error: "Provide either stickerId or emoji" },
      { status: 400 },
    );
  }

  let resolvedPhrase: string | null = null;
  let resolvedAssetUrl: string | null = null;
  let resolvedAnimatedAssetUrl: string | null = null;

  if (stickerId) {
    const { data: stk, error: stkErr } = await supabase
      .from("trc_stickers")
      .select("id, phrase, asset_url, pack_id, approval_status")
      .eq("id", stickerId)
      .eq("approval_status", "approved")
      .maybeSingle();

    if (stkErr || !stk) {
      return NextResponse.json({ error: "Sticker not found" }, { status: 404 });
    }

    const { data: pack } = await supabase
      .from("trc_sticker_packs")
      .select("id, is_free, price_trc")
      .eq("id", stk.pack_id)
      .maybeSingle();

    const isFree = Boolean(pack?.is_free || Number(pack?.price_trc ?? 0) === 0);
    if (!isFree) {
      const { data: owned } = await supabase
        .from("trc_user_sticker_packs")
        .select("id")
        .eq("user_id", user.id)
        .eq("pack_id", stk.pack_id)
        .is("revoked_at", null)
        .maybeSingle();

      if (!owned) {
        return NextResponse.json(
          { error: "Unlock or receive this sticker pack to react with it." },
          { status: 403 },
        );
      }
    }

    resolvedPhrase = stk.phrase;
    resolvedAssetUrl = stk.asset_url;

    // Optional 3D animated art (column added by 20261331). Missing column or null => static only.
    const { data: anim } = await supabase
      .from("trc_stickers")
      .select("animated_asset_url")
      .eq("id", stickerId)
      .maybeSingle();
    resolvedAnimatedAssetUrl =
      (anim as { animated_asset_url?: string | null } | null)?.animated_asset_url ?? null;
  }

  const { data: me } = await supabase
    .from("profiles")
    .select("username, display_name")
    .eq("id", user.id)
    .maybeSingle();

  const payload = {
    id: `${user.id}:${Date.now()}`,
    userId: user.id,
    displayName: me?.display_name || me?.username || "Player",
    stickerId: stickerId || null,
    phrase: resolvedPhrase,
    assetUrl: resolvedAssetUrl,
    animatedAssetUrl: resolvedAnimatedAssetUrl,
    emoji: emoji || null,
    sentAtMs: Date.now(),
  };

  // Best-effort real-time broadcast over the existing match public channel
  const adminDb = createServiceRoleClient();
  if (adminDb) {
    try {
      const channel = adminDb.channel(`arena:${matchId}:public`);
      await channel.send({
        type: "broadcast",
        event: "match_reaction",
        payload,
      });
      await adminDb.removeChannel(channel);
    } catch {
      // Broadcast errors never block gameplay
    }
  }

  return NextResponse.json({ ok: true, reaction: payload });
}
