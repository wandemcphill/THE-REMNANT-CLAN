import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { resolveBroadcastPose } from "../engine/BoxingBroadcastDirector";
import { BoxingCameraController } from "../engine/BoxingCameraController";
import { QUALITY_PRESETS } from "../engine/QualityManager";
import { trcProductionAssetProvider } from "../integration/BoxingAssetProvider";

describe("TRC Boxing — Broadcast Camera, Quality Presets & Blender Asset Provider", () => {
  it("keeps both fighters framed cleanly across desktop (16:9) and mobile portrait (390x844)", () => {
    const camDesktop = new BoxingCameraController(1280 / 720);
    camDesktop.resize(1280, 720);
    expect(camDesktop.camera.fov).toBeLessThanOrEqual(42);

    const camMobile = new BoxingCameraController(390 / 844);
    camMobile.resize(390, 844);
    expect(camMobile.camera.fov).toBeGreaterThanOrEqual(48);

    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    for (const aspect of [1280 / 720, 390 / 844]) {
      const rig = resolveBroadcastPose({
        selectedRig: "auto",
        phase: "fighting",
        elapsedSec: 25,
        playerPos: new THREE.Vector3(-0.72, 1.05, 0.82),
        opponentPos: new THREE.Vector3(0.72, 1.05, -0.82),
        ringSurfaceY: 1.05,
        aspect,
        outPos: pos,
        outLook: look,
        zoomPunch: 0.25,
      });
      // Auto director remains rock-steady on elevated_broadcast during live exchanges
      expect(rig).toBe("elevated_broadcast");
      expect(Math.abs(pos.x)).toBeLessThanOrEqual(5.21);
      expect(Math.abs(pos.z)).toBeLessThanOrEqual(5.21);
      expect(pos.y).toBeGreaterThan(2.0);
    }
  });

  it("scales quality presets progressively from low mobile to high desktop", () => {
    expect(QUALITY_PRESETS.low.crowdCount).toBeLessThan(QUALITY_PRESETS.medium.crowdCount);
    expect(QUALITY_PRESETS.medium.crowdCount).toBeLessThan(QUALITY_PRESETS.high.crowdCount);
    expect(QUALITY_PRESETS.low.volumetricBeams).toBe(false);
    expect(QUALITY_PRESETS.high.volumetricBeams).toBe(true);
    expect(QUALITY_PRESETS.low.shadows).toBe(false);
    expect(QUALITY_PRESETS.high.shadows).toBe(true);
  });

  it("resolves all Blender-authored venue, crowd, corner crew, and referee GLB URLs", () => {
    const venue = trcProductionAssetProvider.getVenueAsset();
    expect(venue.ringGlbUrl).toBe("/assets/boxing/venue/boxing_ring.glb");
    expect(venue.arenaShellGlbUrl).toBe("/assets/boxing/venue/boxing_arena_shell.glb");
    expect(venue.crowdSpectatorsGlbUrl).toBe("/assets/boxing/venue/crowd_spectators.glb");
    expect(venue.cornerCrewGlbUrl).toBe("/assets/boxing/venue/corner_crew.glb");
    expect(venue.refereeRigGlbUrl).toBe("/assets/boxing/characters/referee_rig.glb");
  });

  it("keeps overhead_tactical beneath the jumbotron and aims victory_cam at the actual winner", () => {
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    const ringY = 1.05;
    resolveBroadcastPose({
      selectedRig: "overhead_tactical",
      phase: "fighting",
      elapsedSec: 10,
      playerPos: new THREE.Vector3(-0.7, ringY, 0.8),
      opponentPos: new THREE.Vector3(0.7, ringY, -0.8),
      ringSurfaceY: ringY,
      aspect: 1280 / 720,
      outPos: pos,
      outLook: look,
    });
    // Overhead jumbotron bottom sits around y=5.52m — camera must stay cleanly below it
    expect(pos.y).toBeLessThan(5.45);

    const playerPos = new THREE.Vector3(-1.5, ringY, 1.5);
    const cpuPos = new THREE.Vector3(1.2, ringY, -1.2);
    resolveBroadcastPose({
      selectedRig: "victory_cam",
      phase: "celebration",
      elapsedSec: 4,
      playerPos,
      opponentPos: cpuPos,
      ringSurfaceY: ringY,
      aspect: 1280 / 720,
      outPos: pos,
      outLook: look,
      winnerPos: cpuPos,
    });
    expect(look.x).toBeCloseTo(cpuPos.x, 3);
    expect(look.z).toBeCloseTo(cpuPos.z, 3);
  });
});
