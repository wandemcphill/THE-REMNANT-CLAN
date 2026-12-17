import type { AvatarAssetKey } from "../game/types";

/** Public static assets under /public/chase (Next-friendly string URLs). */
export const ARENA_BACKDROP_SRC =
  "/chase/arena_stage_backdrop_1797295944264.jpg";

export const AVATAR_ASSET_MAP: Record<AvatarAssetKey, string> = {
  player_kemi: "/chase/player_avatar_kemi_1797295943639.jpg",
  player_tobi: "/chase/contestant_avatar_tobi_1797295945156.jpg",
  chaser_vex: "/chase/chaser_avatar_vex_1797295944259.jpg",
  host_darius: "/chase/host_avatar_darius_1797295945317.jpg",
};
