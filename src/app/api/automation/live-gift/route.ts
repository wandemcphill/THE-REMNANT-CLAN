import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchPublicTikTokProfile } from "@/lib/tiktok-stats";
import { isClanStaff } from "@/lib/clan-config";
import {
  bridgeTokenMatches,
  createServiceRoleClient,
} from "@/lib/automation-auth";
import type { ClanRole } from "@/types/database";

const FOUNDER_HANDLE = "mumcyimisiioluwa";

/**
 * TikTok LIVE gift ingestion.
 * Signed-in TRC staff record gifts with their session.
 * The local bridge must send x-trc-bridge-token matching TRC_LIVE_BRIDGE_TOKEN
 * and the server must have SUPABASE_SERVICE_ROLE_KEY. The old published token is rejected.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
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

    const affiliateAttempt = Boolean(body.affiliateId || body.affiliateSlug);
    if (!service && !staff && !affiliateAttempt) {
      return NextResponse.json(
        { ok: false, error: "Only TRC staff can record gift events" },
        { status: 403 }
      );
    }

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

    const synced = await fetchPublicTikTokProfile(senderHandleRaw);
    const db = service ?? supabase;

    if (body.affiliateId || body.affiliateSlug) {
      let resolvedAffId = body.affiliateId ? String(body.affiliateId) : null;
      if (!resolvedAffId && body.affiliateSlug) {
        const { data: affRow } = await db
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

      const { data: affEventId, error: affErr } = await db.rpc(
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
          p_webhook_bridge_token: null,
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

    const externalEventId = body.eventId ? String(body.eventId) : null;
    const { data, error } = await db.rpc("record_tiktok_gift_event", {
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
      p_external_event_id: externalEventId,
      p_webhook_bridge_token: null,
    });

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 403 });
    }

    let boxSupport: unknown = null;
    const boxApplicationId =
      typeof body.boxApplicationId === "string" ? body.boxApplicationId : null;
    if (
      giftScope === "box_contestant" &&
      boxApplicationId &&
      externalEventId &&
      (service || staff)
    ) {
      const { data: supportData, error: supportErr } = await db.rpc(
        "trc_box_ingest_tiktok_support",
        {
          p_payload: {
            box_application_id: boxApplicationId,
            tiktok_coins: Math.round(coinsSpent),
            external_event_id: externalEventId,
            tiktok_gift_event_id:
              typeof data === "object" && data
                ? ("event_id" in (data as object) &&
                  typeof (data as { event_id?: unknown }).event_id === "string"
                    ? (data as { event_id: string }).event_id
                    : "id" in (data as object) &&
                        typeof (data as { id?: unknown }).id === "string"
                      ? (data as { id: string }).id
                      : null)
                : null,
            sender_handle: senderHandleRaw,
            gift_name: String(body.giftName || "TikTok Gift"),
          },
        }
      );
      if (supportErr) {
        return NextResponse.json(
          {
            ok: false,
            error: supportErr.message,
            tiktokGiftRecorded: data,
            boxAllocationStatus: "unknown",
            recoverable: true,
          },
          { status: 403 }
        );
      }
      // Ingest now returns structured { ok:false, box_allocation_status } without raising,
      // so failure state is durable on the gift event.
      if (
        supportData &&
        typeof supportData === "object" &&
        "ok" in (supportData as object) &&
        (supportData as { ok?: boolean }).ok === false
      ) {
        return NextResponse.json(
          {
            ok: false,
            error:
              typeof (supportData as { error?: unknown }).error === "string"
                ? (supportData as { error: string }).error
                : "TikTok support allocation failed",
            code: (supportData as { code?: string }).code ?? null,
            tiktokGiftRecorded: data,
            boxAllocationStatus:
              (supportData as { box_allocation_status?: string })
                .box_allocation_status ?? "failed",
            recoverable: true,
            result: supportData,
          },
          { status: 403 }
        );
      }
      boxSupport = supportData;
    }

    return NextResponse.json({
      ok: true,
      classifiedAs:
        giftScope === "box_contestant"
          ? "box_contestant"
          : giftScope === "host_stream"
            ? "official_gifter"
            : "destiny_helper",
      giftScope,
      syncedStats: synced
        ? { followers: synced.followerCount, likes: synced.heartCount }
        : null,
      result: data,
      boxSupport,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Invalid payload" },
      { status: 400 }
    );
  }
}
