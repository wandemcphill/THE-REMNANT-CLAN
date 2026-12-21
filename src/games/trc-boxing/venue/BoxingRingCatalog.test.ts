import { describe, expect, it } from "vitest";
import { resolveBoxingRingAsset } from "./BoxingRingCatalog";

describe("TRC boxing ring asset selection", () => {
  it("loads the selected custom TRC championship ring and uses its canvas deck as the floor", () => {
    expect(resolveBoxingRingAsset("trc_championship")).toEqual({
      url: "/assets/boxing/venue/boxing_ring.glb",
      deckNodeName: "ring_canvas_deck",
    });
  });

  it("loads the selected Fight Night ring and uses its ring platform as the floor", () => {
    expect(resolveBoxingRingAsset("fight_night")).toEqual({
      url: "/assets/boxing/venue/boxing-ring-v1-lod0.glb",
      deckNodeName: "ring_platform",
    });
  });
});
