import { describe, expect, it } from "vitest";
import { TRC_GAMES_CATALOG } from "@/lib/products/catalog";
import { QUIZ_CATEGORIES } from "@/games/trc-quiz-arena/data/categories";
import { QUIZ_PACK_CATALOG } from "@/lib/quiz-packs/catalog";
import {
  getConnectionsActivityCatalog,
  SOLO_ONLY_ACTIVITIES,
} from "../activity-registry";
import { resolveChallengeRedirect } from "../activity-adapters";
import { CLASSIC_WHOT_PRESET, LAGOS_BLITZ_PRESET, BUILTIN_RULESETS } from "@/lib/games/whot/rulesets/presets";

describe("Connections Chat Play Activity Catalogue Audit", () => {
  const catalog = getConnectionsActivityCatalog();
  const byType = new Map(catalog.map((c) => [c.gameType, c]));

  it("includes every multiplayer-capable game from TRC_GAMES_CATALOG", () => {
    const soloIds = new Set(SOLO_ONLY_ACTIVITIES.map((s) => s.id));
    const alias: Record<string, string> = {
      "property-tycoon": "property_tycoon",
      "penalty-clash": "penalty_clash",
      "drop-zone": "drop_zone",
    };

    for (const g of TRC_GAMES_CATALOG) {
      if (soloIds.has(g.id)) continue;
      if (g.id === "trc-quiz-arena") {
        // Verified via all 14 QUIZ_CATEGORIES below
        continue;
      }
      const key = alias[g.id] ?? g.id;
      const entry = byType.get(key);
      expect(entry, `Missing Connections Play launcher entry for game ${g.id}`).toBeDefined();
      expect(entry?.category).toBe("games");
      expect(entry?.modes.length).toBeGreaterThan(0);
      expect(entry?.entryType).toBe("free");
    }
  });

  it("includes all 14 TRC Quiz Arena categories", () => {
    for (const cat of QUIZ_CATEGORIES) {
      const key = `trc_quiz_arena:${cat.id}`;
      const entry = byType.get(key);
      expect(entry, `Missing Quiz Arena category ${cat.id} in Connections Play`).toBeDefined();
      expect(entry?.category).toBe("quizzes");
      expect(entry?.modes.length).toBe(3);
    }
  });

  it("includes all 18 standalone Quiz Pack fields", () => {
    for (const pack of QUIZ_PACK_CATALOG) {
      const key = `quiz_pack:${pack.id}`;
      const entry = byType.get(key);
      expect(entry, `Missing Quiz Pack ${pack.id} in Connections Play`).toBeDefined();
      expect(entry?.category).toBe("quizzes");
      expect(entry?.modes.length).toBeGreaterThan(0);
    }
  });

  it("includes CHASE, Naija Quiz Arena, and Quiz Show Studio", () => {
    expect(byType.get("chase")?.category).toBe("quizzes");
    expect(byType.get("quiz_arena")?.category).toBe("quizzes");
    expect(byType.get("quiz_show")?.category).toBe("quizzes");
  });

  it("only exposes WHOT preset ids registered in the authoritative WHOT engine", () => {
    const whot = byType.get("whot");
    expect(whot?.modes.map((mode) => mode.id)).toEqual([
      CLASSIC_WHOT_PRESET.id,
      LAGOS_BLITZ_PRESET.id,
    ]);
    for (const mode of whot?.modes ?? []) {
      expect(BUILTIN_RULESETS.some((preset) => preset.id === mode.id)).toBe(true);
    }
  });

  it("resolves valid non-404 redirect routes for every activity", () => {
    for (const item of catalog) {
      const url = resolveChallengeRedirect({
        gameType: item.gameType,
        mode: item.modes[0].id,
        arenaMatchId: "11111111-1111-4111-8111-111111111111",
        token: "tok_test_123",
      });
      expect(url.startsWith("/")).toBe(true);
      expect(url).not.toBe("/404");
    }
  });
});
