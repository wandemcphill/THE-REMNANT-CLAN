import type { LiveRoomGiftBroadcastPayload } from "./room-gift-broadcast";

/** Subset of `trc_gifts` needed to rebuild a presentation event. */
export interface ReplayGiftRow {
  id: string;
  sender_user_id: string | null;
  beneficiary_profile_id: string;
  gross_amount: number | string;
  public_anonymous: boolean;
  gift_kind: string;
  simple_gift_item_id: string | null;
  sticker_pack_id: string | null;
  status: string;
  created_at: string;
}

export interface ReplayItemInfo {
  slug?: string | null;
  title: string;
  assetUrl: string | null;
}

export const REPLAY_DEFAULT_LOOKBACK_MS = 60_000;
export const REPLAY_MAX_LOOKBACK_MS = 15 * 60_000;
export const REPLAY_MAX_LIMIT = 100;

export function clampReplayWindow(sinceRaw: string | null, nowMs = Date.now()): string {
  const parsed = sinceRaw ? Date.parse(sinceRaw) : NaN;
  const earliest = nowMs - REPLAY_MAX_LOOKBACK_MS;
  const base = Number.isFinite(parsed) ? parsed : nowMs - REPLAY_DEFAULT_LOOKBACK_MS;
  return new Date(Math.min(nowMs, Math.max(earliest, base))).toISOString();
}

export function clampReplayLimit(raw: string | null): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return 50;
  return Math.min(REPLAY_MAX_LIMIT, Math.floor(n));
}

/**
 * Rebuilds a broadcast-shaped payload from a persisted gift. `priceTrc` is the amount charged at the
 * time (`gross_amount`), so later catalogue price edits never rewrite history. Anonymous senders are
 * redacted, and only delivered gifts replay; refunded or reversed gifts never animate again.
 */
export function replayRowToPayload(
  row: ReplayGiftRow,
  names: ReadonlyMap<string, string>,
  item: ReplayItemInfo | undefined,
): LiveRoomGiftBroadcastPayload | null {
  if (row.status !== "delivered") return null;
  const isPack = row.gift_kind === "sticker_pack_gift";
  const redactSender = row.public_anonymous || !row.sender_user_id;
  return {
    id: row.id,
    senderUserId: redactSender ? "" : (row.sender_user_id as string),
    senderName: redactSender ? "Anonymous" : (names.get(row.sender_user_id as string) ?? "Player"),
    recipientUserId: row.beneficiary_profile_id,
    recipientName: names.get(row.beneficiary_profile_id) ?? "Player",
    kind: isPack ? "sticker_pack_gift" : "simple_appreciation",
    title: item?.title ?? (isPack ? "Sticker Pack" : "Appreciation Gift"),
    priceTrc: Number(row.gross_amount) || 0,
    assetUrl: item?.assetUrl ?? null,
    sentAtMs: Date.parse(row.created_at) || Date.now(),
    giftSlug: item?.slug ?? undefined,
    quantity: 1,
  };
}
