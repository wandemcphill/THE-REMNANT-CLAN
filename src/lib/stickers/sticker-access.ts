import type { SupabaseClient } from "@supabase/supabase-js";
import { allowArenaRead } from "@/lib/arena/read-rate-limit";

export const STICKER_SEND_LIMIT = 40;
export const STICKER_SEND_WINDOW_MS = 60_000;

/** Process-local cap on sticker sends per member per minute (spam guard, not a quota). */
export function allowStickerSend(userId: string, nowMs = Date.now()): boolean {
  return allowArenaRead(`sticker-send:${userId}`, nowMs, STICKER_SEND_LIMIT, STICKER_SEND_WINDOW_MS);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SendableSticker {
  id: string;
  phrase: string;
  asset_url: string;
  animated_asset_url: string | null;
  pack_id: string;
  version: number;
}

export type StickerAccessResult =
  | { ok: true; sticker: SendableSticker }
  | { ok: false; status: 400 | 403 | 404 | 429 | 500; error: string };

/**
 * Single rule for sending a sticker anywhere in TRC (DMs, live chat, arena and Tycoon chat, recap and
 * post comments): the sticker must be approved, its pack published, and the pack free or owned.
 * The database trigger `trc_guard_chat_sticker` enforces the same rule for direct browser inserts.
 */
export async function resolveSendableSticker(
  supabase: SupabaseClient,
  userId: string,
  stickerId: unknown,
): Promise<StickerAccessResult> {
  if (typeof stickerId !== "string" || !UUID.test(stickerId.trim())) {
    return { ok: false, status: 400, error: "Invalid sticker id" };
  }
  if (!allowStickerSend(userId)) {
    return { ok: false, status: 429, error: "Too many stickers. Slow down for a moment." };
  }
  const id = stickerId.trim();

  const { data: stk, error } = await supabase
    .from("trc_stickers")
    .select("id, phrase, asset_url, pack_id, approval_status, version")
    .eq("id", id)
    .eq("approval_status", "approved")
    .maybeSingle();
  if (error) return { ok: false, status: 500, error: "Could not load sticker" };
  if (!stk) return { ok: false, status: 404, error: "Sticker not found" };

  const { data: pack } = await supabase
    .from("trc_sticker_packs")
    .select("id, is_free, price_trc, status")
    .eq("id", stk.pack_id)
    .maybeSingle();
  if (!pack || pack.status !== "published") {
    return { ok: false, status: 404, error: "Sticker not found" };
  }

  const isFree = Boolean(pack.is_free || Number(pack.price_trc ?? 0) === 0);
  if (!isFree) {
    const { data: owned } = await supabase
      .from("trc_user_sticker_packs")
      .select("id")
      .eq("user_id", userId)
      .eq("pack_id", stk.pack_id)
      .is("revoked_at", null)
      .maybeSingle();
    if (!owned) {
      return { ok: false, status: 403, error: "Own or receive this sticker pack to send it" };
    }
  }

  // animated_asset_url is optional (added by 20261331); read it separately so older schemas keep working.
  let animated: string | null = null;
  const anim = await supabase.from("trc_stickers").select("animated_asset_url").eq("id", id).maybeSingle();
  if (!anim.error) animated = (anim.data as { animated_asset_url?: string | null } | null)?.animated_asset_url ?? null;

  return {
    ok: true,
    sticker: {
      id: stk.id,
      phrase: stk.phrase,
      asset_url: stk.asset_url,
      animated_asset_url: animated,
      pack_id: stk.pack_id,
      version: Number((stk as { version?: number }).version ?? 1),
    },
  };
}
