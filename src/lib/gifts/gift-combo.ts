import type { SupabaseClient } from "@supabase/supabase-js";
import { GIFT_COMBO_WINDOW_MS } from "./gift-context";

export interface GiftCombo {
  /** 1-based position of this gift inside the streak. */
  comboIndex: number;
  comboCount: number;
}

/**
 * Builds the combo from real, persisted gifts: the same sender sending the same catalogue item into
 * the same context inside the combo window. The new gift is already in `trc_gifts` when this runs,
 * so it counts itself. Nothing here is client supplied, so a combo can never be faked.
 */
export async function computeGiftCombo(
  adminDb: SupabaseClient,
  input: {
    senderUserId: string;
    simpleGiftItemId: string;
    contextType: string;
    contextId: string;
    sentAtMs?: number;
  },
): Promise<GiftCombo> {
  const sentAt = input.sentAtMs ?? Date.now();
  const since = new Date(sentAt - GIFT_COMBO_WINDOW_MS).toISOString();
  try {
    const { count, error } = await adminDb
      .from("trc_gifts")
      .select("id", { count: "exact", head: true })
      .eq("sender_user_id", input.senderUserId)
      .eq("simple_gift_item_id", input.simpleGiftItemId)
      .eq("context_type", input.contextType)
      .eq("context_id", input.contextId)
      .eq("status", "delivered")
      .gte("created_at", since);
    if (error || !count || count < 1) return { comboIndex: 1, comboCount: 1 };
    const streak = Math.min(count, 999);
    return { comboIndex: streak, comboCount: streak };
  } catch {
    return { comboIndex: 1, comboCount: 1 };
  }
}
