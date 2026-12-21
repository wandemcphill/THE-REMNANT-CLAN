import type { BoxerGender, FighterAppearance } from "@/lib/boxing/types";

export interface FighterAssetDescriptor {
  mode: "glb_rig";
  baseModelUrl: string;
  hairModelUrl: string | null;
  glovesPackUrl: string | null;
  entranceRobeUrl: string | null;
  coreClipsUrl: string;
  showcaseClipsUrl: string;
}

export interface VenueAssetDescriptor {
  mode: "glb_venue";
  ringGlbUrl: string;
}

export interface BoxingAssetProvider {
  readonly providerName: string;
  getFighterAsset(params: {
    gender: BoxerGender;
    appearance: Pick<FighterAppearance, "hairId" | "entranceOutfit">;
  }): FighterAssetDescriptor;
  getVenueAsset(): VenueAssetDescriptor;
}

const HAIR_MODEL_MAP: Record<string, string> = {
  short: "/assets/boxing/cosmetics/hair_short.glb",
  ponytail: "/assets/boxing/cosmetics/hair_ponytail.glb",
  afro: "/assets/boxing/cosmetics/hair_afro.glb",
  bob: "/assets/boxing/cosmetics/hair_bob.glb",
  mohawk: "/assets/boxing/cosmetics/hair_mohawk.glb",
  cornrows: "/assets/boxing/cosmetics/hair_cornrows.glb",
  box_braids: "/assets/boxing/cosmetics/hair_box_braids.glb",
};

/**
 * Production TRC asset provider resolving verified CC0/MIT GLB characters,
 * modular cosmetics, animation libraries, and competition ring geometry.
 */
export const trcProductionAssetProvider: BoxingAssetProvider = {
  providerName: "TRC Production GLB Asset Provider",
  getFighterAsset({ gender, appearance }) {
    return {
      mode: "glb_rig",
      baseModelUrl:
        gender === "female"
          ? "/assets/boxing/characters/boxer_female_base.glb"
          : "/assets/boxing/characters/boxer-rigged.glb",
      // The uploaded male GLB is a single atlas-textured Mixamo-compatible rig.
      // Skip legacy modular attachments until this model’s attachment points are verified.
      hairModelUrl:
        gender === "female" && appearance.hairId && appearance.hairId !== "none"
          ? HAIR_MODEL_MAP[appearance.hairId] ?? null
          : null,
      glovesPackUrl:
        gender === "female" ? "/assets/boxing/cosmetics/gloves_pack.glb" : null,
      entranceRobeUrl:
        gender === "female" && appearance.entranceOutfit === "royal_robe"
          ? "/assets/boxing/cosmetics/entrance_robe.glb"
          : null,
      coreClipsUrl: "/assets/boxing/animations/boxing_core_clips.glb",
      showcaseClipsUrl: "/assets/boxing/animations/boxing_showcase_clips.glb",
    };
  },
  getVenueAsset() {
    return {
      mode: "glb_venue",
      ringGlbUrl: "/assets/boxing/venue/boxing-ring-v1-lod0.glb",
    };
  },
};
