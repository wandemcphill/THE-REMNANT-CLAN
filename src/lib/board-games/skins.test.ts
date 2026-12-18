import { describe, expect, it } from "vitest";
import {
  BOARD_SKIN_LIST,
  BOARD_SKIN_STORAGE_KEY,
  DEFAULT_BOARD_SKIN,
  getBoardSkin,
  isValidBoardSkinId,
  loadSavedBoardSkin,
  saveBoardSkin,
} from "./skins";

describe("board skins", () => {
  it("defines Mahogany Classic, Obsidian Dark, and Cyberpunk Neon with complete palettes", () => {
    expect(BOARD_SKIN_LIST).toHaveLength(3);
    expect(BOARD_SKIN_LIST.map((s) => s.id)).toEqual(["mahogany_classic", "obsidian_dark", "cyberpunk_neon"]);

    for (const skin of BOARD_SKIN_LIST) {
      expect(skin.name.length).toBeGreaterThan(0);
      expect(skin.swatchColors).toHaveLength(3);
      for (const key of ["TW", "DW", "TL", "DL", "CENTER", "NONE"] as const) {
        expect(skin.scrabble.premium[key].bg.length).toBeGreaterThan(0);
      }
      expect(skin.checkers2d.darkSquareClass.length).toBeGreaterThan(0);
      expect(skin.checkers2d.lightSquareClass.length).toBeGreaterThan(0);
      expect(skin.checkers3d.frameBaseHex).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(skin.checkers3d.darkBaseHex).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(skin.checkers3d.lightBaseHex).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it("validates and persists board skin IDs safely", () => {
    expect(isValidBoardSkinId("cyberpunk_neon")).toBe(true);
    expect(isValidBoardSkinId("unknown_skin")).toBe(false);
    expect(getBoardSkin("invalid").id).toBe(DEFAULT_BOARD_SKIN);

    const mem = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
    };

    expect(loadSavedBoardSkin(mockStorage)).toBe(DEFAULT_BOARD_SKIN);
    saveBoardSkin("cyberpunk_neon", mockStorage);
    expect(mem.get(BOARD_SKIN_STORAGE_KEY)).toBe("cyberpunk_neon");
    expect(loadSavedBoardSkin(mockStorage)).toBe("cyberpunk_neon");

    mem.set(BOARD_SKIN_STORAGE_KEY, "corrupted_theme");
    expect(loadSavedBoardSkin(mockStorage)).toBe(DEFAULT_BOARD_SKIN);
  });
});
