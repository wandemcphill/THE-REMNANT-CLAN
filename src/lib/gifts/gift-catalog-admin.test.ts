import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { GiftCatalogRegistry } from "@/lib/gift-engine/gifts/catalog/giftCatalog";
import { hydrateGiftCatalog, serverRowToCatalogItem } from "@/lib/gift-engine/catalog/server-catalog";
import {
  buildReorderSlots,
  isAcceptableGiftAssetUrl,
  isGiftAvailableIn,
  parseGiftItemInput,
} from "./gift-catalog-admin";

describe("gift catalogue admin validation", () => {
  const valid = { slug: "golden-agbada", title: "Golden Agbada", asset_url: "/gift-engine/gifts/golden-agbada.webp", price_trc: 1500 };

  it("accepts a well-formed new gift and normalises it", () => {
    const parsed = parseGiftItemInput({ ...valid, tier: 3, animation_key: "crown", availability: "live" }, "create");
    expect(parsed).toEqual({
      ok: true,
      patch: expect.objectContaining({ slug: "golden-agbada", tier: 3, animation_key: "crown", availability: "live", price_trc: 1500 }),
    });
  });

  it("rejects svg, script and traversal asset urls", () => {
    for (const url of ["/x.svg", "/x.svg?v=1", "javascript:alert(1).webp", "data:image/webp;base64,AAA", "//evil.com/x.webp", "/a/../b.webp", "http://cdn.test/x.webp"]) {
      expect(isAcceptableGiftAssetUrl(url), url).toBe(false);
    }
    expect(isAcceptableGiftAssetUrl("https://cdn.trc.test/g/a.webp")).toBe(true);
  });

  it("rejects bad prices, tiers, slugs and animations", () => {
    expect(parseGiftItemInput({ ...valid, price_trc: 0 }, "create").ok).toBe(false);
    expect(parseGiftItemInput({ ...valid, price_trc: -4 }, "create").ok).toBe(false);
    expect(parseGiftItemInput({ ...valid, price_trc: 1e9 }, "create").ok).toBe(false);
    expect(parseGiftItemInput({ ...valid, tier: 7 }, "create").ok).toBe(false);
    expect(parseGiftItemInput({ ...valid, slug: "Bad Slug!" }, "create").ok).toBe(false);
    expect(parseGiftItemInput({ ...valid, animation_key: "nuke" }, "create").ok).toBe(false);
  });

  it("allows partial updates (price only) without requiring the other fields", () => {
    expect(parseGiftItemInput({ price_trc: 800 }, "update")).toEqual({ ok: true, patch: { price_trc: 800 } });
    expect(parseGiftItemInput({ is_active: "yes" }, "update").ok).toBe(false);
  });

  it("only accepts a complete, duplicate-free ordering", () => {
    const existing = ["a", "b", "c"];
    expect(buildReorderSlots(["c", "a", "b"], existing)).toEqual({
      ok: true,
      slots: [{ id: "c", sort_order: 10 }, { id: "a", sort_order: 20 }, { id: "b", sort_order: 30 }],
    });
    expect(buildReorderSlots(["a", "a", "b"], existing).ok).toBe(false);
    expect(buildReorderSlots(["a", "b"], existing).ok).toBe(false);
    expect(buildReorderSlots(["a", "b", "z"], existing).ok).toBe(false);
  });

  it("applies availability per context", () => {
    expect(isGiftAvailableIn("everywhere", "chase")).toBe(true);
    expect(isGiftAvailableIn("dm", "dm")).toBe(true);
    expect(isGiftAvailableIn("dm", "chase")).toBe(false);
    expect(isGiftAvailableIn("live", "live")).toBe(true);
    expect(isGiftAvailableIn("games", "chase")).toBe(true);
    expect(isGiftAvailableIn("games", "dm")).toBe(false);
    expect(isGiftAvailableIn(null, "dm")).toBe(true);
  });
});

describe("server catalogue hydration", () => {
  it("registers new raster gifts but never overrides or downgrades built-ins", () => {
    const registry = new GiftCatalogRegistry();
    const before = registry.getById("crown")!;
    const added = hydrateGiftCatalog(
      [
        { id: "1", slug: "crown", title: "Hacked crown", asset_url: "/x.webp", tier: 1 },
        { id: "2", slug: "golden-agbada", title: "Golden Agbada", asset_url: "/gift-engine/gifts/ga.webp", tier: 4, animation_key: "trophy" },
        { id: "3", slug: "bad-art", title: "Bad", asset_url: "/gifts/x.svg" },
      ],
      registry,
    );
    expect(added).toEqual(["golden-agbada"]);
    expect(registry.getById("crown")).toEqual(before);
    const item = registry.getById("golden-agbada")!;
    expect(item.tier).toBe(3); // admin gifts cap at tier 3 (apex needs bespoke scene art)
    expect(item.animationKey).toBe("trophy");
    expect(item.durationMs).toBe(3800);
    expect(registry.getById("bad-art")).toBeUndefined();
    expect(serverRowToCatalogItem({ id: "4", slug: "x1", title: "X", asset_url: "javascript:1.webp" })).toBeNull();
  });
});

describe("migration 20261332", () => {
  const sql = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/20261332_trc_gift_engine_catalogue.sql"), "utf8");

  it("is presentation-only: no wallet, ledger or RPC redefinition", () => {
    const code = sql.split(/\r?\n/).filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(code).not.toMatch(/trc_send_simple_gift|trc_coin_post_transaction|trc_coin_accounts/i);
    expect(sql).toMatch(/trc_simple_gift_price_history/);
    expect(sql).toMatch(/idx_trc_gifts_context_delivered/);
  });

  it("backfills every built-in and apex gift", () => {
    for (const slug of ["appreciation", "crown", "panda", "black-jaguar", "talking-drum"]) {
      expect(sql).toContain(`'${slug}'`);
    }
  });
});

