import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import seed from "@/lib/stickers/pidgin-stickers.json";

const root = process.cwd();
const pub = (url: string) => path.join(root, "public", url);
const migration = (name: string) =>
  fs.readFileSync(path.join(root, "supabase", "migrations", name), "utf8");

describe("imported Pidgin sticker packs", () => {
  it("has unique slugs and every sticker belongs to a known pack", () => {
    const packs = new Set(seed.packs.map((p) => p.slug));
    expect(packs.size).toBe(seed.packs.length);
    const slugs = new Set<string>();
    for (const s of seed.stickers) {
      expect(slugs.has(s.slug)).toBe(false);
      slugs.add(s.slug);
      expect(packs.has(s.packSlug)).toBe(true);
    }
    expect(seed.packs.length).toBeGreaterThanOrEqual(10);
    expect(seed.stickers.length).toBeGreaterThan(100);
  });

  it("ships every asset on disk and never uses SVG", () => {
    for (const p of seed.packs) {
      expect(p.coverAssetUrl.toLowerCase().endsWith(".svg")).toBe(false);
      expect(fs.existsSync(pub(p.coverAssetUrl))).toBe(true);
    }
    for (const s of seed.stickers) {
      expect(s.assetUrl.toLowerCase().endsWith(".svg")).toBe(false);
      expect(fs.existsSync(pub(s.assetUrl))).toBe(true);
    }
  });

  it("seeds everything hidden until a human approves licence and language review", () => {
    const sql = migration("20261333_trc_pidgin_sticker_packs.sql");
    expect(sql).toMatch(/in_review/);
    expect(sql).not.toMatch(/'published'/);
    expect(sql).not.toMatch(/'approved'/);
  });

  it("stickers/chat migration only adds presentation and access objects", () => {
    const sql = migration("20261334_trc_sticker_favourites_recents_and_chat_stickers.sql");
    expect(sql).toMatch(/trc_guard_chat_sticker/);
    expect(sql).toMatch(/trc_user_sticker_favourites/);
    // No money movement in the sticker access migration.
    expect(sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n")).not.toMatch(
      /trc_post_ledger_transaction|trc_send_simple_gift/,
    );
  });
});
