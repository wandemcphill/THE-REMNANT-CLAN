import * as THREE from "three";
import {
  resolveBroadcastPose,
  type BroadcastCameraRig,
} from "./BoxingBroadcastDirector";

export class BoxingCameraController {
  readonly camera: THREE.PerspectiveCamera;
  selectedRig: BroadcastCameraRig = "auto";
  private elapsedSec = 0;
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly currentLook = new THREE.Vector3(0, 2.25, 0);
  private shakeIntensity = 0;
  private zoomPunch = 0;

  constructor(aspect = 16 / 9) {
    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.15, 95);
    this.camera.position.set(3.2, 2.9, 3.6);
  }

  resize(width: number, height: number): void {
    const safeH = Math.max(1, height);
    const aspect = Math.max(0.35, width / safeH);
    this.camera.aspect = aspect;
    // Adaptive FOV: wider vertical/horizontal coverage on portrait mobile (e.g. 390x844) so both boxers stay framed
    this.camera.fov = aspect < 0.75 ? 50 : aspect > 1.7 ? 38 : 42;
    this.camera.updateProjectionMatrix();
  }

  triggerImpactShake(strength: number): void {
    this.shakeIntensity = Math.min(0.24, Math.max(this.shakeIntensity, strength));
    if (strength >= 0.12) {
      this.zoomPunch = Math.min(0.42, Math.max(this.zoomPunch, strength * 2.1));
    }
  }

  update(params: {
    dt: number;
    playerPos: THREE.Vector3;
    opponentPos: THREE.Vector3;
    ringSurfaceY: number;
    phase: "entrance" | "fighting" | "knockdown" | "round_break" | "celebration";
    winnerPos?: THREE.Vector3;
  }): void {
    const { dt, playerPos, opponentPos, ringSurfaceY, phase, winnerPos } = params;
    this.elapsedSec += dt;
    this.zoomPunch *= Math.exp(-dt * 5.2);

    resolveBroadcastPose({
      selectedRig: this.selectedRig,
      phase,
      elapsedSec: this.elapsedSec,
      playerPos,
      opponentPos,
      ringSurfaceY,
      aspect: this.camera.aspect,
      outPos: this.desiredPos,
      outLook: this.desiredLook,
      zoomPunch: this.zoomPunch,
      winnerPos,
    });

    const damp = phase === "knockdown" ? 6.0 : 6.8;
    const alpha = 1 - Math.exp(-Math.min(0.1, dt) * damp);
    this.camera.position.lerp(this.desiredPos, alpha);
    this.currentLook.lerp(this.desiredLook, alpha);

    if (this.shakeIntensity > 0.002) {
      const rx = (Math.random() - 0.5) * this.shakeIntensity;
      const ry = (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.x += rx;
      this.camera.position.y += ry;
      this.shakeIntensity *= Math.exp(-dt * 12.5);
    }

    this.camera.lookAt(this.currentLook);
  }
}
