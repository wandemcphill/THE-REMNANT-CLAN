import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ARENA_MATCH_CONTEXT_TYPES,
  BOARD_MATCH_CONTEXT_TYPES,
  isSafeGiftContextId,
  isUuid,
  ROOM_GIFT_CONTEXT_TYPES,
  SESSION_CONTEXT_TYPES,
  WHOT_MATCH_CONTEXT_TYPES,
} from "./gift-context";

export type GiftContextVerdict =
  | { ok: true }
  | { ok: false; reason: "unsupported_context" | "unsafe_context_id" | "context_not_found" | "context_closed" | "lookup_failed" };

/**
 * Decides whether a *verified* gift may be shown inside a live room channel.
 *
 * This guards presentation only. The gift itself is charged and recorded by the wallet RPC
 * regardless; this stops a payer from pushing animations into a room that does not exist, is
 * cancelled, or has an id crafted to reach another channel.
 *
 * - Arena-backed contexts must reference a real `trc_arena_matches` row that is not cancelled.
 * - Session contexts (`live_quiz`, `box_games`) carry their own ids and only get the id-shape check.
 */
export async function authoriseRoomGiftContext(
  adminDb: SupabaseClient,
  input: { contextType: string | null; contextId: string | null; recipientUserId?: string | null },
): Promise<GiftContextVerdict> {
  const { contextType, contextId } = input;
  if (!contextType || !ROOM_GIFT_CONTEXT_TYPES.has(contextType)) {
    return { ok: false, reason: "unsupported_context" };
  }
  if (!isSafeGiftContextId(contextId)) return { ok: false, reason: "unsafe_context_id" };
  if (SESSION_CONTEXT_TYPES.has(contextType)) return { ok: true };

  if (ARENA_MATCH_CONTEXT_TYPES.has(contextType)) {
    if (!isUuid(contextId)) return { ok: false, reason: "context_not_found" };
    const { data, error } = await adminDb
      .from("trc_arena_matches")
      .select("id, status")
      .eq("id", contextId)
      .maybeSingle();
    if (error) return { ok: false, reason: "lookup_failed" };
    if (!data) return { ok: false, reason: "context_not_found" };
    if ((data as { status?: string }).status === "cancelled") {
      return { ok: false, reason: "context_closed" };
    }
    return { ok: true };
  }
  if (WHOT_MATCH_CONTEXT_TYPES.has(contextType)) {
    if (!isUuid(contextId)) return { ok: false, reason: "context_not_found" };
    const { data, error } = await adminDb.from("trc_whot_matches").select("id, status").eq("id", contextId).maybeSingle();
    if (error) return { ok: false, reason: "lookup_failed" };
    if (!data) return { ok: false, reason: "context_not_found" };
    if (["cancelled", "abandoned"].includes((data as { status?: string }).status ?? "")) return { ok: false, reason: "context_closed" };
    if (input.recipientUserId) {
      const { data: seat, error: seatErr } = await adminDb
        .from("trc_whot_match_players")
        .select("user_id")
        .eq("match_id", contextId)
        .eq("user_id", input.recipientUserId)
        .maybeSingle();
      if (seatErr) return { ok: false, reason: "lookup_failed" };
      if (!seat) return { ok: false, reason: "context_not_found" };
    }
    return { ok: true };
  }
  if (BOARD_MATCH_CONTEXT_TYPES.has(contextType)) {
    if (!isUuid(contextId)) return { ok: false, reason: "context_not_found" };
    const { data, error } = await adminDb.from("trc_board_matches").select("id, status").eq("id", contextId).maybeSingle();
    if (error) return { ok: false, reason: "lookup_failed" };
    if (!data) return { ok: false, reason: "context_not_found" };
    if (["cancelled"].includes((data as { status?: string }).status ?? "")) return { ok: false, reason: "context_closed" };
    if (input.recipientUserId) {
      const { data: seat, error: seatErr } = await adminDb
        .from("trc_board_match_players")
        .select("user_id")
        .eq("match_id", contextId)
        .eq("user_id", input.recipientUserId)
        .maybeSingle();
      if (seatErr) return { ok: false, reason: "lookup_failed" };
      if (!seat) return { ok: false, reason: "context_not_found" };
    }
    return { ok: true };
  }
  return { ok: false, reason: "unsupported_context" };
}
