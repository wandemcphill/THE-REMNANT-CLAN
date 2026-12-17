import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defaultGiftCatalog } from "@/lib/gift-engine/gifts/catalog/giftCatalog";
import {
  APEX_GIFT_CATALOG_SEED,
  SIMPLE_GIFT_CATALOG_SEED,
  STICKER_CATEGORIES_SEED,
  STICKER_ITEMS_SEED,
  STICKER_PACKS_SEED,
} from "@/lib/stickers/catalog-seed";

const SUBMITTED_EXPRESSIONS = [
  "You too much",
  "My oga at the top",
  "E choke",
  "Iskelebe ti o lele",
  "Wagbayi",
  "Omo",
  "Gbam",
  "O por / Opo",
  "Wahala",
  "No wahala",
  "Shey you dey whine me?",
  "Dey play",
  "Sapa",
  "Soft life",
  "Gbas gbos",
  "Vawulence",
  "Ginger",
  "No gree for anybody",
  "Shine your eye",
  "E don cast",
  "Take am play",
  "Yawa don gas",
  "Ganusi",
  "Lapo baby",
  "If e reach your turn",
  "Everywhere Go First Blurr",
  "Sope Purrr",
  "Chakam",
  "Gadus",
  "Atasa / Ataasa",
  "Involve me",
  "Kundusi",
  "Achalugo",
  "Aura",
  "Go warm eba",
  "Pressure ti wa",
  "HOH body",
  "Alobam",
  "Tule",
  "Comot",
  "Wetin?",
  "I sabi",
  "Woto woto",
  "No be juju be dat",
  "Soro soke",
  "Japa",
  "Die am",
  "Packaging",
  "Mbok",
];

describe("TRC Sticker & Simple Gift Catalogue Seed", () => {
  it("contains all 15 required sticker categories and unique pack slugs", () => {
    expect(STICKER_CATEGORIES_SEED).toHaveLength(15);
    const catSlugs = new Set(STICKER_CATEGORIES_SEED.map((c) => c.slug));
    expect(catSlugs.size).toBe(15);

    const packSlugs = new Set(STICKER_PACKS_SEED.map((p) => p.slug));
    expect(packSlugs.size).toBe(STICKER_PACKS_SEED.length);
    for (const pack of STICKER_PACKS_SEED) {
      expect(catSlugs.has(pack.categorySlug)).toBe(true);
    }
  });

  it("includes every submitted Nigerian slang expression and marks uncertain items pending_native_review", () => {
    const phrases = new Set(STICKER_ITEMS_SEED.map((s) => s.phrase));
    for (const submitted of SUBMITTED_EXPRESSIONS) {
      expect(phrases.has(submitted)).toBe(true);
    }

    const packSlugs = new Set(STICKER_PACKS_SEED.map((p) => p.slug));
    const catSlugs = new Set(STICKER_CATEGORIES_SEED.map((c) => c.slug));
    const slugSet = new Set<string>();
    for (const item of STICKER_ITEMS_SEED) {
      expect(slugSet.has(item.slug)).toBe(false);
      slugSet.add(item.slug);
      expect(packSlugs.has(item.packSlug)).toBe(true);
      expect(catSlugs.has(item.categorySlug)).toBe(true);
      expect(item.assetUrl).toMatch(/^\/stickers\/trc\/.+\.svg$/);
      expect(item.licenceInfo).toContain("Original TRC");
    }

    const iskelebe = STICKER_ITEMS_SEED.find((s) => s.slug === "iskelebe-ti-o-lele");
    const kundusi = STICKER_ITEMS_SEED.find((s) => s.slug === "kundusi");
    expect(iskelebe?.culturalVerificationStatus).toBe("pending_native_review");
    expect(kundusi?.culturalVerificationStatus).toBe("pending_native_review");
  });

  it("seeds all 12 lightweight static simple appreciation gifts", () => {
    expect(SIMPLE_GIFT_CATALOG_SEED).toHaveLength(12);
    for (const gift of SIMPLE_GIFT_CATALOG_SEED) {
      expect(gift.priceTrc).toBeGreaterThan(0);
      expect(gift.assetUrl).toMatch(/^\/gifts\/trc\/.+\.svg$/);
    }
  });

  it("seeds the five Tier-4 apex gifts consistently with the stage animations and the draft migration", () => {
    expect(APEX_GIFT_CATALOG_SEED).toHaveLength(5);
    const existing = new Set(SIMPLE_GIFT_CATALOG_SEED.map((g) => g.slug));
    const sql = fs.readFileSync(
      path.join(process.cwd(), "supabase", "migrations", "20261330_trc_tier4_apex_gifts.sql"),
      "utf8",
    );
    for (const gift of APEX_GIFT_CATALOG_SEED) {
      expect(existing.has(gift.slug)).toBe(false);
      const stage = defaultGiftCatalog.getById(gift.slug);
      expect(stage?.tier).toBe(4);
      expect(stage?.apexScene).toBe(gift.slug);
      expect(fs.existsSync(path.join(process.cwd(), "public", gift.assetUrl))).toBe(true);
      expect(sql).toContain(`'${gift.slug}'`);
      expect(sql).toContain(String(gift.priceTrc));
    }
    expect(sql).toMatch(/on conflict \(slug\) do nothing/);
  });
});
