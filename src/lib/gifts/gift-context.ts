import type { TrcContextType } from "@/lib/gift-engine/shared/types";

/** Context types that resolve to a `trc_arena_matches` row (the id is the match id). */
export const ARENA_MATCH_CONTEXT_TYPES: ReadonlySet<string> = new Set([
  "chase",
  "property_tycoon",
  "quiz_arena",
  "penalty_clash",
  "quiz_game_show",
  "dice_race",
  "drop_zone",
  "roll_and_drop",
  "box_battle",
  "arena",
]);

/** Context types with their own session ids that carry no arena match row. */
export const SESSION_CONTEXT_TYPES: ReadonlySet<string> = new Set(["box_games", "live_quiz"]);

/** TRC Whot Arena: the id is a `trc_whot_matches` row; the recipient must be a seated player. */
export const WHOT_MATCH_CONTEXT_TYPES: ReadonlySet<string> = new Set(["whot_arena"]);

/** Scrabble and Checkers match ids. The recipient must be seated at that table. */
export const BOARD_MATCH_CONTEXT_TYPES: ReadonlySet<string> = new Set(["scrabble", "checkers"]);

/** Every context a verified gift may be broadcast into on `arena:<id>:public`. */
export const ROOM_GIFT_CONTEXT_TYPES: ReadonlySet<string> = new Set([
  ...ARENA_MATCH_CONTEXT_TYPES,
  ...SESSION_CONTEXT_TYPES,
  ...WHOT_MATCH_CONTEXT_TYPES,
  ...BOARD_MATCH_CONTEXT_TYPES,
]);

/** Channel-name safe id: stops a caller injecting separators into `arena:<id>:public`. */
const SAFE_CONTEXT_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isSafeGiftContextId(value: unknown): value is string {
  return typeof value === "string" && SAFE_CONTEXT_ID.test(value);
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

/** Maps a TRC gift context onto the engine's presentation context (queue isolation key). */
export function engineContextTypeFor(contextType: string | null | undefined): TrcContextType {
  if (!contextType) return "custom";
  if (contextType === "dm") return "dm";
  if (contextType === "live" || contextType === "live_stage") return "live";
  if (contextType === "comment" || contextType === "recap_comment") return "comment";
  if (contextType === "profile") return "profile";
  if (contextType === "tournament") return "tournament";
  if (ROOM_GIFT_CONTEXT_TYPES.has(contextType)) return "game";
  return "custom";
}

/** Combo window: gifts from one sender of one item into one context within this span stack. */
export const GIFT_COMBO_WINDOW_MS = 8_000;

