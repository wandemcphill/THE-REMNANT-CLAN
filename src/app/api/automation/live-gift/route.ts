import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchPublicTikTokProfile } from "@/lib/tiktok-stats";

const FOUNDER_HANDLE = "mumcyimisiioluwa";

/**
 * Zero-Paid-API TikTok LIVE Gift & Destiny Helper Webhook Ingestion Endpoint.
 * Compatible with tiktok-live-connector (scripts/tiktok-live-bridge.mjs), TikFinity,
 * StreamToEarn webhooks, and TRC Moderator quick-logging.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const senderHandleRaw = String(
      body.senderHandle || body.uniqueId || body.username || ""
    ).trim();
    const coinsSpent = Number(
      body.coinsSpent ?? body.diamondCount ?? body.coins ?? 0
    );

    if (!senderHandleRaw || !Number.isFinite(coinsSpent) || coinsSpent <= 0) {
      return NextResponse.json(
        { ok: false, error: "senderHandle and positive coinsSpent required" },
        { status: 400 }
      );
    }

    const recipientRaw = String(
      body.recipientHandle || body.receiverUniqueId || `@${FOUNDER_HANDLE}`
    ).trim();
    const recipientClean = recipientRaw.replace(/^@/, "").toLowerCase();
    const peopleBlessed = Math.max(1, Number(body.peopleBlessed || 1));

    // Automatically distinguish Direct Host Gifting vs. "Destiny Helper" Box Gifting!
    let giftScope: "host_stream" | "box_contestant" | "destiny_helper_rain" =
      "host_stream";
    if (
      body.giftScope === "destiny_helper_rain" ||
      body.giftScope === "box_contestant"
    ) {
      giftScope = body.giftScope;
    } else if (peopleBlessed > 1) {
      giftScope = "destiny_helper_rain";
    } else if (recipientClean && recipientClean !== FOUNDER_HANDLE) {
      giftScope = "box_contestant";
    }

    // Opportunistically pull real TikTok follower & like counts for the gifter!
    const synced = await fetchPublicTikTokProfile(senderHandleRaw);

    const supabase = await createClient();
    const bridgeToken =
      req.headers.get("x-trc-bridge-token") ||
      body.bridgeToken ||
      process.env.TRC_LIVE_BRIDGE_TOKEN ||
      "trc-live-bridge-2026";

    // Route Affiliate stream gifts strictly to that Affiliate's Top Gifters Hall
    if (body.affiliateId || body.affiliateSlug) {
      let resolvedAffId = body.affiliateId ? String(body.affiliateId) : null;
      if (!resolvedAffId && body.affiliateSlug) {
        const { data: affRow } = await supabase
          .from("affiliate_communities")
          .select("id")
          .eq("slug", String(body.affiliateSlug))
          .maybeSingle();
        resolvedAffId = (affRow?.id as string | undefined) ?? null;
      }
      if (!resolvedAffId) {
        return NextResponse.json(
          { ok: false, error: "Affiliate community not found" },
          { status: 404 }
        );
      }

      const { data: affEventId, error: affErr } = await supabase.rpc(
        "record_affiliate_gift_event",
        {
          p_affiliate_id: resolvedAffId,
          p_sender_handle: senderHandleRaw,
          p_sender_display_name:
            body.senderDisplayName ||
            body.nickname ||
            synced?.nickname ||
            senderHandleRaw,
          p_coins_spent: Math.round(coinsSpent),
          p_gift_name: String(body.giftName || "TikTok Gift"),
          p_source:
            body.source === "moderator_log" ? "moderator_log" : "live_connector",
          p_webhook_bridge_token: bridgeToken,
        }
      );

      if (affErr) {
        return NextResponse.json(
          { ok: false, error: affErr.message },
          { status: 403 }
        );
      }

      return NextResponse.json({
        ok: true,
        classifiedAs: "affiliate_gifter",
        affiliateId: resolvedAffId,
        eventId: affEventId,
      });
    }

    const { data, error } = await supabase.rpc("record_tiktok_gift_event", {
      p_sender_handle: senderHandleRaw,
      p_sender_display_name:
        body.senderDisplayName ||
        body.nickname ||
        synced?.nickname ||
        senderHandleRaw,
      p_coins_spent: Math.round(coinsSpent),
      p_gift_scope: giftScope,
      p_recipient_handle: recipientRaw.startsWith("@")
        ? recipientRaw
        : `@${recipientRaw}`,
      p_people_blessed: peopleBlessed,
      p_gift_name: String(body.giftName || "TikTok Gift"),
      p_sender_followers: synced?.followerCount ?? Number(body.followers || 0),
      p_sender_likes: synced?.heartCount ?? Number(body.likes || 0),
      p_sender_avatar_url: body.avatarUrl || synced?.avatarUrl || null,
      p_source: body.source === "moderator_log" ? "moderator_log" : "live_connector",
      p_external_event_id: body.eventId ? String(body.eventId) : null,
      p_webhook_bridge_token:
        req.headers.get("x-trc-bridge-token") ||
        body.bridgeToken ||
        process.env.TRC_LIVE_BRIDGE_TOKEN ||
        "trc-live-bridge-2026",
    });

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 403 });
    }

    return NextResponse.json({
      ok: true,
      classifiedAs: giftScope === "host_stream" ? "official_gifter" : "destiny_helper",
      giftScope,
      syncedStats: synced
        ? { followers: synced.followerCount, likes: synced.heartCount }
        : null,
      result: data,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Invalid payload" },
      { status: 400 }
    );
  }
}
