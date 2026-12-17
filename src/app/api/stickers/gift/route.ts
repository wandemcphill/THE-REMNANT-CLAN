import { NextResponse } from "next/server";
import { broadcastLiveRoomGift } from "@/lib/gifts/room-gift-broadcast";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const packId = typeof body?.packId === "string" ? body.packId.trim() : "";
  const recipientUserId =
    typeof body?.recipientUserId === "string" ? body.recipientUserId.trim() : "";
  const contextType =
    typeof body?.contextType === "string" ? body.contextType.trim() : null;
  const contextId =
    typeof body?.contextId === "string" ? body.contextId.trim() : null;
  const idempotencyKey =
    typeof body?.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";

  if (!packId || !recipientUserId || idempotencyKey.length < 8) {
    return NextResponse.json(
      { error: "packId, recipientUserId and valid idempotencyKey are required" },
      { status: 400 },
    );
  }

  const { data, error } = await supabase.rpc("trc_gift_sticker_pack", {
    p_pack_id: packId,
    p_recipient_user_id: recipientUserId,
    p_context_type: contextType,
    p_context_id: contextId,
    p_idempotency_key: idempotencyKey,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const giftRow = data as {
    gift_id?: string;
    idempotent?: boolean;
    pack_title?: string;
    cover_asset_url?: string;
    price_trc?: number;
  } | null;

  if (giftRow && !giftRow.idempotent && giftRow.gift_id) {
    await broadcastLiveRoomGift({
      contextType,
      contextId,
      senderUserId: user.id,
      recipientUserId,
      giftId: giftRow.gift_id,
      kind: "sticker_pack_gift",
      title: giftRow.pack_title || "Sticker Pack",
      priceTrc: Number(giftRow.price_trc ?? 0),
      assetUrl: giftRow.cover_asset_url ?? null,
    });
  }

  return NextResponse.json({ ok: true, gift: data });
}

