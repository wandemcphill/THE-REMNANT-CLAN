import type { BoxingRingId } from "../integration/TrcBoxingBridge";

export interface BoxingRingAsset {
  url: string;
  deckNodeName: string;
}

/** Asset and floor-anchor mapping for the ring picker shown before every bout. */
export function resolveBoxingRingAsset(ringId: BoxingRingId): BoxingRingAsset {
  return ringId === "fight_night"
    ? {
        url: "/assets/boxing/venue/boxing-ring-v1-lod0.glb",
        deckNodeName: "ring_platform",
      }
    : {
        url: "/assets/boxing/venue/boxing_ring.glb",
        deckNodeName: "ring_canvas_deck",
      };
}
