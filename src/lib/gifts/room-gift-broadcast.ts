import { createServiceRoleClient } from "@/lib/automation-auth";

export const ROOM_GIFT_CONTEXT_TYPES = new Set([
  "chase",
  "property_tycoon",
  "quiz_arena",
  "penalty_clash",
  "quiz_game_show",
  "dice_race",
  "drop_zone",
  "roll_and_drop",
  "arena",
  "box_games",
  "live_quiz",
]);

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
}

/**
 * Best-effort server broadcast of a verified gift onto the live room channel
 * (`arena:${contextId}:public`) so spectators and contestants see real-time
 * gift celebrations inside CHASE, Quiz Arena, Live Quizzes, and Box Games.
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
}): Promise<void> {
  if (!input.contextType || !input.contextId) return;
  if (!ROOM_GIFT_CONTEXT_TYPES.has(input.contextType)) return;

  const adminDb = createServiceRoleClient();
  if (!adminDb) return;

  try {
    const { data: profiles } = await adminDb
      .from("profiles")
      .select("id, username, display_name")
      .in("id", [input.senderUserId, input.recipientUserId]);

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
    };

    const channel = adminDb.channel(`arena:${input.contextId}:public`);
    await channel.send({
      type: "broadcast",
      event: "match_gift",
      payload,
    });
    await adminDb.removeChannel(channel);
  } catch {
    // Live broadcast errors never block verified gift accounting
  }
}
