import type { PremiumSquareType } from "@/lib/games/scrabble/types";

export type BoardSkinId = "mahogany_classic" | "obsidian_dark" | "cyberpunk_neon";

export const DEFAULT_BOARD_SKIN: BoardSkinId = "mahogany_classic";
export const BOARD_SKIN_STORAGE_KEY = "trc_board_skin_v1";

export interface ScrabbleSkinPalette {
  frameClass: string;
  coordClass: string;
  gridBgClass: string;
  focusOutlineClass: string;
  premium: Record<PremiumSquareType, { bg: string; label: string; text: string }>;
  tileCommittedClass: string;
  tileDraftClass: string;
  tileLastTurnClass: string;
  tileLetterClass: string;
  tileBlankLetterClass: string;
  tilePointsClass: string;
  dragHoverClass: string;
  hintCellClass: string;
  hintLetterClass: string;
  rackContainerClass: string;
  rackTileClass: string;
  rackTileSelectedClass: string;
  rackPointsClass: string;
}

export interface Checkers2DSkinPalette {
  frameClass: string;
  boardBorderClass: string;
  focusOutlineClass: string;
  darkSquareClass: string;
  lightSquareClass: string;
  selectedSquareClass: string;
  lastMoveSquareClass: string;
  hintSquareClass: string;
  targetHoverClass: string;
  darkCoordClass: string;
  lightCoordClass: string;
  darkPieceClass: string;
  lightPieceClass: string;
  darkInnerRingClass: string;
  lightInnerRingClass: string;
  darkCrownClass: string;
  lightCrownClass: string;
  selectedPieceRingClass: string;
  captureTargetClass: string;
  normalTargetClass: string;
  darkPieceLabel: string;
  lightPieceLabel: string;
}

export interface Checkers3DSkinPalette {
  sceneBgHex: number;
  frameBaseHex: string;
  frameStripeHex: string;
  lightBaseHex: string;
  lightStripeHex: string;
  darkBaseHex: string;
  darkStripeHex: string;
  inlayHex: number;
  inlayEmissiveHex: number;
  darkPieceHex: number;
  lightPieceHex: number;
  darkRingHex: number;
  lightRingHex: number;
  kingCrownHex: number;
  highlightHex: number;
  highlightEmissiveHex: number;
  captureHex: number;
  captureEmissiveHex: number;
  rimLightHex: number;
  canvasBorderClass: string;
}

export interface BoardSkinConfig {
  id: BoardSkinId;
  name: string;
  shortName: string;
  description: string;
  swatchColors: [string, string, string];
  scrabble: ScrabbleSkinPalette;
  checkers2d: Checkers2DSkinPalette;
  checkers3d: Checkers3DSkinPalette;
}

export const BOARD_SKINS: Record<BoardSkinId, BoardSkinConfig> = {
  mahogany_classic: {
    id: "mahogany_classic",
    name: "Mahogany Classic",
    shortName: "Mahogany",
    description: "Heritage walnut frame, forest baize, and warm maple wood accents.",
    swatchColors: ["#3A2316", "#243B30", "#D4A359"],
    scrabble: {
      frameClass: "bg-[#261B14] border-[#D4A359]/35 shadow-2xl",
      coordClass: "text-amber-200/65",
      gridBgClass: "bg-[#0E1A15]",
      focusOutlineClass: "focus-visible:outline-[#D4A359]",
      premium: {
        TW: { bg: "bg-[#8F242A]", label: "TW", text: "text-rose-100" },
        DW: { bg: "bg-[#7A4430]", label: "DW", text: "text-amber-100" },
        TL: { bg: "bg-[#1D4E7A]", label: "TL", text: "text-sky-100" },
        DL: { bg: "bg-[#264653]", label: "DL", text: "text-cyan-100" },
        CENTER: { bg: "bg-[#946B2D]", label: "★", text: "text-amber-50" },
        NONE: { bg: "bg-[#172821]", label: "", text: "text-emerald-900" },
      },
      tileCommittedClass: "bg-[#EAD6AE] text-[#1A140E] shadow-sm",
      tileDraftClass: "bg-[#F8E9C8] text-[#1A140E] ring-2 ring-[#D4A359] shadow-md",
      tileLastTurnClass: "bg-[#F2E0B9] text-[#1A140E] ring-1 ring-emerald-400 shadow-sm",
      tileLetterClass: "text-[#1B140E]",
      tileBlankLetterClass: "text-emerald-800 underline decoration-dotted",
      tilePointsClass: "text-[#4A3828]",
      dragHoverClass: "bg-[#D4A359]/35 ring-2 ring-[#F2D399]",
      hintCellClass: "bg-sky-900/60 ring-2 ring-sky-400/80",
      hintLetterClass: "text-sky-200",
      rackContainerClass: "bg-[#1A1410] border-[#D4A359]/30",
      rackTileClass: "bg-[#F3E3C2] text-[#1A140E]",
      rackTileSelectedClass: "ring-2 ring-[#D4A359]",
      rackPointsClass: "text-[#54402D]",
    },
    checkers2d: {
      frameClass: "bg-[#271911] border-[#D4A359]/35 shadow-2xl",
      boardBorderClass: "border-[#D4A359]/40",
      focusOutlineClass: "focus-visible:outline-[#D4A359]",
      darkSquareClass: "bg-[#243B30]",
      lightSquareClass: "bg-[#E5D3B3]",
      selectedSquareClass: "bg-[#2C5E44]",
      lastMoveSquareClass: "bg-[#3C4F38]",
      hintSquareClass: "bg-[#1D4E7A]",
      targetHoverClass: "hover:bg-[#326B4E]",
      darkCoordClass: "text-amber-100",
      lightCoordClass: "text-[#4A321F]",
      darkPieceClass: "bg-gradient-to-b from-[#2B313C] to-[#11151B] border-2 border-[#D4A359]/75",
      lightPieceClass: "bg-gradient-to-b from-[#FAF3E6] to-[#D8C5A3] border-2 border-[#8E2B2B]/80",
      darkInnerRingClass: "border-[#D4A359]/35",
      lightInnerRingClass: "border-[#8E2B2B]/35",
      darkCrownClass: "text-[#E8C27A]",
      lightCrownClass: "text-[#9A2828]",
      selectedPieceRingClass: "ring-3 ring-[#D4A359]",
      captureTargetClass: "bg-amber-400/30 border-2 border-amber-300 text-amber-100",
      normalTargetClass: "bg-emerald-300/65 ring-4 ring-emerald-400/25",
      darkPieceLabel: "Obsidian",
      lightPieceLabel: "Ivory",
    },
    checkers3d: {
      sceneBgHex: 0x0d1218,
      frameBaseHex: "#2B1A11",
      frameStripeHex: "#180D07",
      lightBaseHex: "#E5D2B0",
      lightStripeHex: "#C9AE82",
      darkBaseHex: "#213A2F",
      darkStripeHex: "#14261E",
      inlayHex: 0xd4a359,
      inlayEmissiveHex: 0x000000,
      darkPieceHex: 0x1a1e26,
      lightPieceHex: 0xf4ecdc,
      darkRingHex: 0xd4a359,
      lightRingHex: 0x9b2226,
      kingCrownHex: 0xd4a359,
      highlightHex: 0x10b981,
      highlightEmissiveHex: 0x065f46,
      captureHex: 0xf59e0b,
      captureEmissiveHex: 0x92400e,
      rimLightHex: 0x70a8ff,
      canvasBorderClass: "border-[#D4A359]/30",
    },
  },

  obsidian_dark: {
    id: "obsidian_dark",
    name: "Obsidian Dark",
    shortName: "Obsidian",
    description: "Stealth volcanic basalt, matte graphite squares, and brushed titanium trim.",
    swatchColors: ["#101319", "#323A49", "#CBD5E1"],
    scrabble: {
      frameClass: "bg-[#11141B] border-slate-400/25 shadow-2xl",
      coordClass: "text-slate-400/75",
      gridBgClass: "bg-[#080A0F]",
      focusOutlineClass: "focus-visible:outline-slate-300",
      premium: {
        TW: { bg: "bg-[#5E2232]", label: "TW", text: "text-rose-200" },
        DW: { bg: "bg-[#46362B]", label: "DW", text: "text-amber-200" },
        TL: { bg: "bg-[#213854]", label: "TL", text: "text-sky-200" },
        DL: { bg: "bg-[#24343D]", label: "DL", text: "text-slate-200" },
        CENTER: { bg: "bg-[#3C4659]", label: "★", text: "text-slate-100" },
        NONE: { bg: "bg-[#171B24]", label: "", text: "text-slate-700" },
      },
      tileCommittedClass: "bg-[#D6DCE6] text-[#0E1117] shadow-sm",
      tileDraftClass: "bg-[#EDF2F7] text-[#0E1117] ring-2 ring-slate-200 shadow-md",
      tileLastTurnClass: "bg-[#E2E8F0] text-[#0E1117] ring-1 ring-emerald-400 shadow-sm",
      tileLetterClass: "text-[#0E1117]",
      tileBlankLetterClass: "text-indigo-800 underline decoration-dotted",
      tilePointsClass: "text-slate-600",
      dragHoverClass: "bg-slate-400/30 ring-2 ring-slate-200",
      hintCellClass: "bg-sky-900/60 ring-2 ring-sky-300/80",
      hintLetterClass: "text-sky-100",
      rackContainerClass: "bg-[#10131A] border-slate-400/25",
      rackTileClass: "bg-[#DDE3EC] text-[#0E1117]",
      rackTileSelectedClass: "ring-2 ring-white",
      rackPointsClass: "text-slate-600",
    },
    checkers2d: {
      frameClass: "bg-[#10131A] border-slate-400/25 shadow-2xl",
      boardBorderClass: "border-slate-500/35",
      focusOutlineClass: "focus-visible:outline-slate-300",
      darkSquareClass: "bg-[#181D27]",
      lightSquareClass: "bg-[#464F60]",
      selectedSquareClass: "bg-[#2B3B52]",
      lastMoveSquareClass: "bg-[#273242]",
      hintSquareClass: "bg-[#1E4466]",
      targetHoverClass: "hover:bg-[#314561]",
      darkCoordClass: "text-slate-300",
      lightCoordClass: "text-slate-950",
      darkPieceClass: "bg-gradient-to-b from-[#1E232D] to-[#080A0F] border-2 border-slate-300/80",
      lightPieceClass: "bg-gradient-to-b from-[#F1F5F9] to-[#B6C2D1] border-2 border-slate-600",
      darkInnerRingClass: "border-slate-400/40",
      lightInnerRingClass: "border-slate-600/45",
      darkCrownClass: "text-slate-100",
      lightCrownClass: "text-slate-900",
      selectedPieceRingClass: "ring-3 ring-slate-200",
      captureTargetClass: "bg-amber-400/30 border-2 border-amber-200 text-amber-100",
      normalTargetClass: "bg-slate-200/70 ring-4 ring-slate-300/25",
      darkPieceLabel: "Basalt",
      lightPieceLabel: "Titanium",
    },
    checkers3d: {
      sceneBgHex: 0x090b10,
      frameBaseHex: "#12161E",
      frameStripeHex: "#0A0C12",
      lightBaseHex: "#515B6E",
      lightStripeHex: "#434C5E",
      darkBaseHex: "#191E28",
      darkStripeHex: "#12161F",
      inlayHex: 0x94a3b8,
      inlayEmissiveHex: 0x0f172a,
      darkPieceHex: 0x101319,
      lightPieceHex: 0xdce3ec,
      darkRingHex: 0xcbd5e1,
      lightRingHex: 0x475569,
      kingCrownHex: 0xe2e8f0,
      highlightHex: 0x38bdf8,
      highlightEmissiveHex: 0x0c4a6e,
      captureHex: 0xf59e0b,
      captureEmissiveHex: 0x78350f,
      rimLightHex: 0x94a3b8,
      canvasBorderClass: "border-slate-400/30",
    },
  },

  cyberpunk_neon: {
    id: "cyberpunk_neon",
    name: "Cyberpunk Neon",
    shortName: "Cyberpunk",
    description: "Midnight synth-grid, electric cyan & hot magenta accents, high-contrast holo pieces.",
    swatchColors: ["#090A1F", "#06B6D4", "#EC4899"],
    scrabble: {
      frameClass: "bg-[#09081A] border-cyan-400/55 shadow-[0_0_32px_rgba(34,211,238,0.18)]",
      coordClass: "text-cyan-300/80",
      gridBgClass: "bg-[#040612]",
      focusOutlineClass: "focus-visible:outline-cyan-300",
      premium: {
        TW: { bg: "bg-[#9D174D]", label: "TW", text: "text-pink-100" },
        DW: { bg: "bg-[#5B21B6]", label: "DW", text: "text-fuchsia-100" },
        TL: { bg: "bg-[#0E7490]", label: "TL", text: "text-cyan-100" },
        DL: { bg: "bg-[#1E3A8A]", label: "DL", text: "text-sky-100" },
        CENTER: { bg: "bg-[#BE185D]", label: "★", text: "text-pink-50" },
        NONE: { bg: "bg-[#10142A]", label: "", text: "text-indigo-900" },
      },
      tileCommittedClass: "bg-[#121D38] text-cyan-50 border border-cyan-400/55 shadow-[0_0_8px_rgba(34,211,238,0.22)]",
      tileDraftClass: "bg-[#1E1438] text-fuchsia-100 ring-2 ring-fuchsia-400 shadow-[0_0_12px_rgba(232,121,249,0.45)]",
      tileLastTurnClass: "bg-[#11243E] text-cyan-50 ring-1 ring-cyan-300 shadow-[0_0_10px_rgba(34,211,238,0.35)]",
      tileLetterClass: "text-cyan-100",
      tileBlankLetterClass: "text-fuchsia-300 underline decoration-dotted",
      tilePointsClass: "text-cyan-300/85",
      dragHoverClass: "bg-cyan-400/30 ring-2 ring-cyan-300",
      hintCellClass: "bg-fuchsia-900/60 ring-2 ring-fuchsia-300",
      hintLetterClass: "text-fuchsia-100",
      rackContainerClass: "bg-[#0A0B1E] border-cyan-400/40 shadow-[0_0_20px_rgba(34,211,238,0.12)]",
      rackTileClass: "bg-[#121D38] text-cyan-100 border border-cyan-400/55",
      rackTileSelectedClass: "ring-2 ring-fuchsia-400 shadow-[0_0_12px_rgba(232,121,249,0.5)]",
      rackPointsClass: "text-cyan-300/85",
    },
    checkers2d: {
      frameClass: "bg-[#09081A] border-cyan-400/55 shadow-[0_0_32px_rgba(34,211,238,0.18)]",
      boardBorderClass: "border-fuchsia-500/50",
      focusOutlineClass: "focus-visible:outline-cyan-300",
      darkSquareClass: "bg-[#111530]",
      lightSquareClass: "bg-[#252B52]",
      selectedSquareClass: "bg-[#154261]",
      lastMoveSquareClass: "bg-[#2A1C4C]",
      hintSquareClass: "bg-[#0E5A75]",
      targetHoverClass: "hover:bg-[#195378]",
      darkCoordClass: "text-cyan-300",
      lightCoordClass: "text-fuchsia-200",
      darkPieceClass: "bg-gradient-to-b from-[#0891B2] to-[#0B2942] border-2 border-cyan-300 shadow-[0_0_10px_rgba(34,211,238,0.4)]",
      lightPieceClass: "bg-gradient-to-b from-[#EC4899] to-[#6B1246] border-2 border-fuchsia-200 shadow-[0_0_10px_rgba(236,72,153,0.4)]",
      darkInnerRingClass: "border-cyan-200/60",
      lightInnerRingClass: "border-pink-200/60",
      darkCrownClass: "text-amber-300",
      lightCrownClass: "text-amber-200",
      selectedPieceRingClass: "ring-3 ring-cyan-300",
      captureTargetClass: "bg-fuchsia-500/35 border-2 border-fuchsia-300 text-fuchsia-100",
      normalTargetClass: "bg-cyan-300/75 ring-4 ring-cyan-400/35",
      darkPieceLabel: "Neon Cyan",
      lightPieceLabel: "Hot Magenta",
    },
    checkers3d: {
      sceneBgHex: 0x060714,
      frameBaseHex: "#0A0920",
      frameStripeHex: "#151238",
      lightBaseHex: "#282E58",
      lightStripeHex: "#1E2346",
      darkBaseHex: "#10142D",
      darkStripeHex: "#0A0D22",
      inlayHex: 0x22d3ee,
      inlayEmissiveHex: 0x0891b2,
      darkPieceHex: 0x0891b2,
      lightPieceHex: 0xdb2777,
      darkRingHex: 0x67e8f9,
      lightRingHex: 0xf9a8d4,
      kingCrownHex: 0xfde047,
      highlightHex: 0x22d3ee,
      highlightEmissiveHex: 0x0e7490,
      captureHex: 0xf43f5e,
      captureEmissiveHex: 0x9f1239,
      rimLightHex: 0xe879f9,
      canvasBorderClass: "border-cyan-400/50 shadow-[0_0_24px_rgba(34,211,238,0.18)]",
    },
  },
};

export const BOARD_SKIN_LIST: BoardSkinConfig[] = [
  BOARD_SKINS.mahogany_classic,
  BOARD_SKINS.obsidian_dark,
  BOARD_SKINS.cyberpunk_neon,
];

export function isValidBoardSkinId(value: unknown): value is BoardSkinId {
  return value === "mahogany_classic" || value === "obsidian_dark" || value === "cyberpunk_neon";
}

export function getBoardSkin(id?: string | null): BoardSkinConfig {
  if (isValidBoardSkinId(id)) return BOARD_SKINS[id];
  return BOARD_SKINS[DEFAULT_BOARD_SKIN];
}

export function loadSavedBoardSkin(storage?: Pick<Storage, "getItem"> | null): BoardSkinId {
  try {
    const raw = storage?.getItem(BOARD_SKIN_STORAGE_KEY);
    if (isValidBoardSkinId(raw)) return raw;
  } catch {
    // Ignore storage access restrictions
  }
  return DEFAULT_BOARD_SKIN;
}

export function saveBoardSkin(id: BoardSkinId, storage?: Pick<Storage, "setItem"> | null): void {
  try {
    storage?.setItem(BOARD_SKIN_STORAGE_KEY, id);
  } catch {
    // Ignore storage quota/sandbox errors
  }
}
