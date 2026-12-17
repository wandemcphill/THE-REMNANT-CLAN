import studioData from "./studio-stickers.json";
import type { StickerCulturalVerificationStatus } from "./catalog-seed";

/**
 * TRC 3D animated sticker packs (Godot Sticker Studio export).
 * The JSON is the single source for this seed and for
 * `supabase/migrations/20261331_trc_studio_sticker_packs.sql`
 * (regenerate with `scripts/studio/gen-studio-sticker-migration.mjs`).
 */
export interface StudioStickerPackSeed {
  slug: string;
  title: string;
  description: string;
  categorySlug: string;
  priceTrc: number;
  isFree: boolean;
  isGiftable: boolean;
  isLimitedEdition: boolean;
  coverAssetUrl: string;
  collectionId: string;
  catalogueProductId: string;
  entitlementScope: string;
  accentHex: string;
}

export interface StudioStickerItemSeed {
  slug: string;
  baseSlug: string;
  packSlug: string;
  categorySlug: string;
  phrase: string;
  meaning: string;
  exampleUsage: string;
  language: string;
  regionalOrigin: string | null;
  variantSpellings: string[];
  searchTags: string[];
  moderationClass: "all_ages" | "mild_banter";
  culturalVerificationStatus: StickerCulturalVerificationStatus;
  assetUrl: string;
  animatedAssetUrl: string;
  sourceNotes: string;
  accentHex: string;
}

export const STUDIO_STICKER_PACKS_SEED = studioData.packs as ReadonlyArray<StudioStickerPackSeed>;
export const STUDIO_STICKER_ITEMS_SEED = studioData.stickers as ReadonlyArray<StudioStickerItemSeed>;
