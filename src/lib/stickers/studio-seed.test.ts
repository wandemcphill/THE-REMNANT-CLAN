import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  STICKER_CATEGORIES_SEED,
  STICKER_ITEMS_SEED,
  STICKER_PACKS_SEED,
} from "@/lib/stickers/catalog-seed";
import { STUDIO_STICKER_ITEMS_SEED, STUDIO_STICKER_PACKS_SEED } from "@/lib/stickers/studio-seed";

const pub = (url: string) => path.join(process.cwd(), "public", url);

describe("TRC studio 3D sticker packs", () => {
  it("defines three packs and twenty stickers that never collide with the 2D catalogue", () => {
    expect(STUDIO_STICKER_PACKS_SEED).toHaveLength(3);
    expect(STUDIO_STICKER_ITEMS_SEED).toHaveLength(20);

    const existingSlugs = new Set(STICKER_ITEMS_SEED.map((s) => s.slug));
    const existingPacks = new Set(STICKER_PACKS_SEED.map((p) => p.slug));
    const categories = new Set(STICKER_CATEGORIES_SEED.map((c) => c.slug));
    const packSlugs = new Set(STUDIO_STICKER_PACKS_SEED.map((p) => p.slug));
    const seen = new Set<string>();

    for (const p of STUDIO_STICKER_PACKS_SEED) {
      expect(existingPacks.has(p.slug)).toBe(false);
      expect(categories.has(p.categorySlug)).toBe(true);
      expect(fs.existsSync(pub(p.coverAssetUrl))).toBe(true);
      expect(p.priceTrc).toBeGreaterThan(0);
    }
    for (const s of STUDIO_STICKER_ITEMS_SEED) {
      expect(s.slug.startsWith("studio-")).toBe(true);
      expect(existingSlugs.has(s.slug)).toBe(false);
      expect(seen.has(s.slug)).toBe(false);
      seen.add(s.slug);
      expect(packSlugs.has(s.packSlug)).toBe(true);
      expect(categories.has(s.categorySlug)).toBe(true);
    }
  });

  it("ships a static and an animated WebP on disk for every sticker, animated within the 500 KB WhatsApp budget", () => {
    for (const s of STUDIO_STICKER_ITEMS_SEED) {
      expect(fs.existsSync(pub(s.assetUrl))).toBe(true);
      expect(fs.existsSync(pub(s.animatedAssetUrl))).toBe(true);
      expect(fs.statSync(pub(s.animatedAssetUrl)).size).toBeLessThanOrEqual(500 * 1024);
    }
  });

  it("keeps the draft migration in sync with the seed and gates unverified phrases", () => {
    const sql = fs.readFileSync(
      path.join(process.cwd(), "supabase", "migrations", "20261331_trc_studio_sticker_packs.sql"),
      "utf8",
    );
    expect(sql).toContain("add column if not exists animated_asset_url");
    expect(sql).toMatch(/pending_native_review' then 'in_review' else 'approved'/);
    for (const p of STUDIO_STICKER_PACKS_SEED) expect(sql).toContain(p.slug);
    for (const s of STUDIO_STICKER_ITEMS_SEED) {
      expect(sql).toContain(s.slug);
      expect(sql).toContain(s.animatedAssetUrl);
    }
    const pending = STUDIO_STICKER_ITEMS_SEED.filter(
      (s) => s.culturalVerificationStatus === "pending_native_review",
    );
    expect(pending.length).toBeGreaterThan(0);
  });
});
