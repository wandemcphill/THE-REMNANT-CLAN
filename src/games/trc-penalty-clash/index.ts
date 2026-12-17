/**
 * TRC ARENA - PENALTY CLASH
 * Public barrel for the 3D presentation package. Game logic, payments,
 * persistence and multiplayer live on the TRC server (src/lib/penalty-clash).
 */
export { PenaltyClashVisual, type PenaltyClashVisualExtendedProps } from "./PenaltyClashVisual";
export { PenaltyClashEngine } from "./engine/PenaltyClashEngine";
export {
  classifyVertexAnatomicalZone,
  isJerseyPatternAccentVertex,
} from "./characters/CharacterLoader";
export { PENALTY_ASSET_MANIFEST, PENALTY_ASSET_PATHS } from "./assets/assetManifest";
export { MIXAMO_CLIP_MANIFEST, MIXAMO_BASE_CHARACTER_URL } from "./characters/MixamoAssetManifest";
export {
  DEFAULT_USER_ROSTER,
  DEFAULT_AI_ROSTER,
  appearanceToIdentity,
  buildDeterministicRevealPayload,
} from "./fixtures/demoFixtures";
export * from "./types";
