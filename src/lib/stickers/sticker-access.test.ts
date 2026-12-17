import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveSendableSticker } from "@/lib/stickers/sticker-access";

const STICKER = "11111111-1111-4111-8111-111111111111";
const PACK = "22222222-2222-4222-8222-222222222222";

interface Fixture {
  sticker?: Record<string, unknown> | null;
  pack?: Record<string, unknown> | null;
  owned?: boolean;
}

/** Minimal chainable fake of the supabase-js query builder (every filter returns the builder). */
function fakeClient(fx: Fixture): SupabaseClient {
  const from = (table: string) => {
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    for (const m of ["select", "eq", "is"]) builder[m] = chain;
    builder.maybeSingle = async () => {
      if (table === "trc_stickers") return { data: fx.sticker ?? null, error: null };
      if (table === "trc_sticker_packs") return { data: fx.pack ?? null, error: null };
      if (table === "trc_user_sticker_packs") return { data: fx.owned ? { id: "own" } : null, error: null };
      return { data: null, error: null };
    };
    return builder;
  };
  return { from } as unknown as SupabaseClient;
}

const approved = { id: STICKER, phrase: "Chai!", asset_url: "/s.png", pack_id: PACK, approval_status: "approved", version: 1 };
let userSeq = 0;
const nextUser = () => `user-${++userSeq}`;

describe("resolveSendableSticker", () => {
  it("rejects malformed ids before touching the database", async () => {
    const r = await resolveSendableSticker(fakeClient({}), nextUser(), "nope");
    expect(r).toMatchObject({ ok: false, status: 400 });
  });

  it("allows a free sticker in a published pack", async () => {
    const r = await resolveSendableSticker(
      fakeClient({ sticker: approved, pack: { id: PACK, is_free: true, price_trc: 0, status: "published" } }),
      nextUser(),
      STICKER,
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.sticker.phrase).toBe("Chai!");
  });

  it("hides stickers that are not approved", async () => {
    const r = await resolveSendableSticker(fakeClient({ sticker: null }), nextUser(), STICKER);
    expect(r).toMatchObject({ ok: false, status: 404 });
  });

  it("hides stickers whose pack is not published", async () => {
    const r = await resolveSendableSticker(
      fakeClient({ sticker: approved, pack: { id: PACK, is_free: true, price_trc: 0, status: "in_review" } }),
      nextUser(),
      STICKER,
    );
    expect(r).toMatchObject({ ok: false, status: 404 });
  });

  it("requires ownership for paid packs", async () => {
    const pack = { id: PACK, is_free: false, price_trc: 500, status: "published" };
    const locked = await resolveSendableSticker(fakeClient({ sticker: approved, pack, owned: false }), nextUser(), STICKER);
    expect(locked).toMatchObject({ ok: false, status: 403 });
    const owned = await resolveSendableSticker(fakeClient({ sticker: approved, pack, owned: true }), nextUser(), STICKER);
    expect(owned.ok).toBe(true);
  });

  it("rate limits a member that floods stickers", async () => {
    const user = nextUser();
    const client = fakeClient({ sticker: approved, pack: { id: PACK, is_free: true, price_trc: 0, status: "published" } });
    let limited = false;
    for (let i = 0; i < 60; i += 1) {
      const r = await resolveSendableSticker(client, user, STICKER);
      if (!r.ok && r.status === 429) limited = true;
    }
    expect(limited).toBe(true);
  });
});
