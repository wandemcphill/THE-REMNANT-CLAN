import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { computeGiftCombo } from "./gift-combo";
import { authoriseRoomGiftContext } from "./gift-context-auth";
import {
  engineContextTypeFor,
  GIFT_COMBO_WINDOW_MS,
  isSafeGiftContextId,
  ROOM_GIFT_CONTEXT_TYPES,
} from "./gift-context";
import { allowGiftSend, GIFT_SEND_LIMIT } from "./gift-rate-limit";
import {
  clampReplayLimit,
  clampReplayWindow,
  REPLAY_MAX_LIMIT,
  REPLAY_MAX_LOOKBACK_MS,
  replayRowToPayload,
  type ReplayGiftRow,
} from "./gift-replay";

const MATCH_ID = "11111111-2222-3333-4444-555555555555";

function fakeDb(handler: (table: string) => { data?: unknown; count?: number | null; error?: unknown }) {
  const make = (table: string) => {
    const result = handler(table);
    const chain: Record<string, unknown> = {};
    const self = () => chain;
    for (const m of ["select", "eq", "gte", "gt", "in", "order", "limit"]) chain[m] = self;
    chain.maybeSingle = async () => ({ data: result.data ?? null, error: result.error ?? null });
    chain.then = (resolve: (v: unknown) => void) =>
      resolve({ data: result.data ?? null, count: result.count ?? null, error: result.error ?? null });
    return chain;
  };
  return { from: make } as unknown as SupabaseClient;
}

describe("gift context safety", () => {
  it("rejects ids that could escape the realtime channel name", () => {
    expect(isSafeGiftContextId(MATCH_ID)).toBe(true);
    expect(isSafeGiftContextId("trc-quizzes-live")).toBe(true);
    expect(isSafeGiftContextId("a:public,arena:other")).toBe(false);
    expect(isSafeGiftContextId("../etc")).toBe(false);
    expect(isSafeGiftContextId("")).toBe(false);
    expect(isSafeGiftContextId("x".repeat(65))).toBe(false);
  });

  it("maps TRC contexts onto isolated engine contexts", () => {
    expect(engineContextTypeFor("dm")).toBe("dm");
    expect(engineContextTypeFor("live")).toBe("live");
    expect(engineContextTypeFor("chase")).toBe("game");
    expect(engineContextTypeFor("live_quiz")).toBe("game");
    expect(engineContextTypeFor("mystery")).toBe("custom");
    expect(engineContextTypeFor(null)).toBe("custom");
  });

  it("only broadcasts arena match contexts that exist and are not cancelled", async () => {
    const live = fakeDb(() => ({ data: { id: MATCH_ID, status: "live" } }));
    await expect(authoriseRoomGiftContext(live, { contextType: "chase", contextId: MATCH_ID })).resolves.toEqual({ ok: true });

    const cancelled = fakeDb(() => ({ data: { id: MATCH_ID, status: "cancelled" } }));
    await expect(authoriseRoomGiftContext(cancelled, { contextType: "arena", contextId: MATCH_ID })).resolves.toMatchObject({ ok: false, reason: "context_closed" });

    const missing = fakeDb(() => ({ data: null }));
    await expect(authoriseRoomGiftContext(missing, { contextType: "chase", contextId: MATCH_ID })).resolves.toMatchObject({ ok: false, reason: "context_not_found" });

    await expect(authoriseRoomGiftContext(live, { contextType: "chase", contextId: "not-a-uuid" })).resolves.toMatchObject({ ok: false, reason: "context_not_found" });
    await expect(authoriseRoomGiftContext(live, { contextType: "profile", contextId: MATCH_ID })).resolves.toMatchObject({ ok: false, reason: "unsupported_context" });
    await expect(authoriseRoomGiftContext(live, { contextType: "chase", contextId: "a:public" })).resolves.toMatchObject({ ok: false, reason: "unsafe_context_id" });
    await expect(authoriseRoomGiftContext(live, { contextType: "live_quiz", contextId: "trc-quizzes-live" })).resolves.toEqual({ ok: true });
    expect(ROOM_GIFT_CONTEXT_TYPES.has("dm")).toBe(false);
  });
});

describe("server-built combo", () => {
  it("counts the persisted streak including the new gift", async () => {
    const db = fakeDb(() => ({ count: 3 }));
    await expect(
      computeGiftCombo(db, { senderUserId: "u1", simpleGiftItemId: "i1", contextType: "chase", contextId: MATCH_ID }),
    ).resolves.toEqual({ comboIndex: 3, comboCount: 3 });
    expect(GIFT_COMBO_WINDOW_MS).toBeGreaterThan(0);
  });

  it("falls back to a single gift when the lookup fails", async () => {
    const db = fakeDb(() => ({ error: { message: "boom" } }));
    await expect(
      computeGiftCombo(db, { senderUserId: "u1", simpleGiftItemId: "i1", contextType: "chase", contextId: MATCH_ID }),
    ).resolves.toEqual({ comboIndex: 1, comboCount: 1 });
  });
});

describe("replay mapping", () => {
  const row: ReplayGiftRow = {
    id: "g1",
    sender_user_id: "u1",
    beneficiary_profile_id: "u2",
    gross_amount: "750.0000",
    public_anonymous: false,
    gift_kind: "simple_appreciation",
    simple_gift_item_id: "i1",
    sticker_pack_id: null,
    status: "delivered",
    created_at: "2026-12-16T10:00:00.000Z",
  };
  const names = new Map([["u1", "Ada"], ["u2", "Bayo"]]);

  it("uses the historical amount, never the current catalogue price", () => {
    const payload = replayRowToPayload(row, names, { slug: "crown", title: "Crown", assetUrl: null });
    expect(payload).toMatchObject({ id: "g1", priceTrc: 750, giftSlug: "crown", senderName: "Ada", recipientName: "Bayo" });
  });

  it("never replays refunded gifts and redacts anonymous senders", () => {
    expect(replayRowToPayload({ ...row, status: "refunded" }, names, undefined)).toBeNull();
    const anon = replayRowToPayload({ ...row, public_anonymous: true }, names, undefined);
    expect(anon?.senderName).toBe("Anonymous");
    expect(anon?.senderUserId).toBe("");
  });

  it("clamps the replay window and page size", () => {
    const now = Date.parse("2026-12-16T12:00:00.000Z");
    expect(Date.parse(clampReplayWindow("2000-01-01T00:00:00Z", now))).toBe(now - REPLAY_MAX_LOOKBACK_MS);
    expect(Date.parse(clampReplayWindow(null, now))).toBeLessThan(now);
    expect(Date.parse(clampReplayWindow("2099-01-01T00:00:00Z", now))).toBe(now);
    expect(clampReplayLimit("9999")).toBe(REPLAY_MAX_LIMIT);
    expect(clampReplayLimit("nope")).toBe(50);
  });
});

describe("gift send rate limit", () => {
  it("blocks a burst beyond the per-minute cap", () => {
    const user = `rl-${Date.now()}`;
    const now = 1_000_000;
    for (let i = 0; i < GIFT_SEND_LIMIT; i += 1) expect(allowGiftSend(user, now)).toBe(true);
    expect(allowGiftSend(user, now)).toBe(false);
  });
});
