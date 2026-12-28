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
  arenaShellGlbUrl: string;
  crowdSpectatorsGlbUrl: string;
  cornerCrewGlbUrl: string;
  refereeRigGlbUrl: string;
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
 * Production TRC asset provider resolving Blender-authored & verified CC0/MIT GLB characters,
 * modular cosmetics, animation libraries, competition ring, indoor arena, and crowd assets.
 */
export const trcProductionAssetProvider: BoxingAssetProvider = {
  providerName: "TRC Production Blender GLB Asset Provider",
  getFighterAsset({ gender, appearance }) {
    return {
      mode: "glb_rig",
      baseModelUrl:
        gender === "female"
          ? "/assets/boxing/characters/boxer_female_base.glb"
          : "/assets/boxing/characters/boxer_male_ara.glb",
      hairModelUrl:
        appearance.hairId && appearance.hairId !== "none" &&
        !(gender === "male" && appearance.hairId === "cornrows")
          ? HAIR_MODEL_MAP[appearance.hairId] ?? null
          : null,
      glovesPackUrl: "/assets/boxing/cosmetics/gloves_pack.glb",
      entranceRobeUrl:
        appearance.entranceOutfit === "royal_robe"
          ? "/assets/boxing/cosmetics/entrance_robe.glb"
          : null,
      coreClipsUrl: "/assets/boxing/animations/boxing_core_clips.glb",
      showcaseClipsUrl: "/assets/boxing/animations/boxing_showcase_clips.glb",
    };
  },
  getVenueAsset() {
    return {
      mode: "glb_venue",
      ringGlbUrl: "/assets/boxing/venue/boxing_ring.glb",
      arenaShellGlbUrl: "/assets/boxing/venue/boxing_arena_shell.glb",
      crowdSpectatorsGlbUrl: "/assets/boxing/venue/crowd_spectators.glb",
      cornerCrewGlbUrl: "/assets/boxing/venue/corner_crew.glb",
      refereeRigGlbUrl: "/assets/boxing/characters/referee_rig.glb",
    };
  },
};
