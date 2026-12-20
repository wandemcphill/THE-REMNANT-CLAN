import { describe, expect, it } from "vitest";
import * as THREE from "three";
import type { CharacterAppearance } from "../types";
import {
  createFallbackFootballer,
  disposeFallbackFootballer,
} from "./ProceduralFootballCharacter";

const appearance = {
  id: "trc-player-test",
  displayName: "TRC Player",
  shortTag: "PLY",
  squadNumber: 9,
  skinToneHex: "#70452F",
  hairHex: "#17120F",
  heightCm: 181,
  shirtHex: "#18345C",
  shirtSecondaryHex: "#D4AF37",
  shortsHex: "#141822",
  socksHex: "#F5C542",
  bootsHex: "#171A22",
  gloveHex: "#F3F6FA",
  dominantFoot: "right",
  runUpStyle: "classic",
  shotTechnique: "power",
} as unknown as CharacterAppearance;

describe("Penalty Clash visible humanoid fallback", () => {
  it.each(["shooter", "goalkeeper"] as const)(
    "creates a full 3D human footballer for the %s role",
    (role) => {
      const group = createFallbackFootballer(role, appearance);
      const meshes: THREE.Mesh[] = [];
      group.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) meshes.push(node as THREE.Mesh);
      });

      expect(group.name).toBe(
        role === "shooter" ? "ShooterProceduralFallback" : "GoalkeeperProceduralFallback",
      );
      expect(group.getObjectByName("FallbackHead")).toBeInstanceOf(THREE.Mesh);
      expect(group.getObjectByName("FallbackTorso")).toBeInstanceOf(THREE.Mesh);
      expect(group.getObjectByName("FallbackBoot-1")).toBeInstanceOf(THREE.Mesh);
      expect(meshes.length).toBeGreaterThanOrEqual(18);
      expect(meshes.every((mesh) => mesh.geometry instanceof THREE.BufferGeometry)).toBe(true);

      if (role === "goalkeeper") {
        expect(group.getObjectByName("FallbackGlove-1")).toBeInstanceOf(THREE.Mesh);
      }

      expect(() => disposeFallbackFootballer(group)).not.toThrow();
    },
  );
});
