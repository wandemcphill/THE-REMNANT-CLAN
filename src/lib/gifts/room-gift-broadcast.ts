import { createServiceRoleClient } from "@/lib/automation-auth";
import { computeGiftCombo } from "./gift-combo";
import { authoriseRoomGiftContext } from "./gift-context-auth";
import { ROOM_GIFT_CONTEXT_TYPES } from "./gift-context";

export { ROOM_GIFT_CONTEXT_TYPES };

/** Wire contract for the `match_gift` Realtime broadcast (`arena:<contextId>:public`). */
export interface LiveRoomGiftBroadcastPayload {
  id: string;
  senderUserId: string;
  senderName: string;
  recipientUserId: string;
  recipientName: string;
  kind: "simple_appreciation" | "sticker_pack_gift";
  title: string;
  priceTrc: number;
  assetUrl: string | null;
  sentAtMs: number;
  /** Catalogue slug, so clients resolve the animation without matching on titles. */
  giftSlug?: string;
  /** Server-built combo from persisted gifts (same sender + item + context inside the window). */
  comboIndex?: number;
  comboCount?: number;
  quantity?: number;
}

/**
 * Best-effort server broadcast of a verified gift onto the live room channel so spectators and
 * contestants see it in real time. It must only be called after the gift RPC succeeded and was not
 * an idempotent replay. Failures never affect the already-posted gift.
 *
 * Returns the payload that was published, or `null` when nothing was published (unsupported or
 * unauthorised context, missing service client, transport error).
 */
export async function broadcastLiveRoomGift(input: {
  contextType: string | null;
  contextId: string | null;
  senderUserId: string;
  recipientUserId: string;
  giftId: string;
  kind: "simple_appreciation" | "sticker_pack_gift";
  title: string;
  priceTrc: number;
  assetUrl?: string | null;
  giftSlug?: string | null;
  simpleGiftItemId?: string | null;
}): Promise<LiveRoomGiftBroadcastPayload | null> {
  if (!input.contextType || !input.contextId) return null;
  if (!ROOM_GIFT_CONTEXT_TYPES.has(input.contextType)) return null;

  const adminDb = createServiceRoleClient();
  if (!adminDb) return null;

  try {
    const verdict = await authoriseRoomGiftContext(adminDb, {
      contextType: input.contextType,
      contextId: input.contextId,
      recipientUserId: input.recipientUserId,
    });
    if (!verdict.ok) return null;

    const [{ data: profiles }, combo] = await Promise.all([
      adminDb
        .from("profiles")
        .select("id, username, display_name")
        .in("id", [input.senderUserId, input.recipientUserId]),
      input.simpleGiftItemId
        ? computeGiftCombo(adminDb, {
            senderUserId: input.senderUserId,
            simpleGiftItemId: input.simpleGiftItemId,
            contextType: input.contextType,
            contextId: input.contextId,
          })
        : Promise.resolve(null),
    ]);

    const nameMap = new Map<string, string>();
    for (const p of (profiles ?? []) as Array<{
      id: string;
      username?: string | null;
      display_name?: string | null;
    }>) {
      nameMap.set(p.id, p.display_name || (p.username ? `@${p.username}` : "Player"));
    }

    const payload: LiveRoomGiftBroadcastPayload = {
      id: input.giftId,
      senderUserId: input.senderUserId,
      senderName: nameMap.get(input.senderUserId) ?? "Player",
      recipientUserId: input.recipientUserId,
      recipientName: nameMap.get(input.recipientUserId) ?? "Player",
      kind: input.kind,
      title: input.title,
      priceTrc: input.priceTrc,
      assetUrl: input.assetUrl ?? null,
      sentAtMs: Date.now(),
      giftSlug: input.giftSlug ?? undefined,
      comboIndex: combo?.comboIndex,
      comboCount: combo?.comboCount,
      quantity: 1,
    };

    const channel = adminDb.channel(`arena:${input.contextId}:public`);
    await channel.send({ type: "broadcast", event: "match_gift", payload });
    await adminDb.removeChannel(channel);
    return payload;
  } catch {
    // Live broadcast errors never block verified gift accounting.
    return null;
  }
}
