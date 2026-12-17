import { allowArenaRead } from "@/lib/arena/read-rate-limit";

/** Max gifts a single member can send per window. Process-local; the wallet balance and idempotency key remain the real guards. */
export const GIFT_SEND_LIMIT = 30;
export const GIFT_SEND_WINDOW_MS = 60_000;

export function allowGiftSend(userId: string, nowMs = Date.now()): boolean {
  return allowArenaRead(`gift-send:${userId}`, nowMs, GIFT_SEND_LIMIT, GIFT_SEND_WINDOW_MS);
}

export function allowGiftEventRead(userId: string, nowMs = Date.now()): boolean {
  return allowArenaRead(`gift-events:${userId}`, nowMs, 90, GIFT_SEND_WINDOW_MS);
}
