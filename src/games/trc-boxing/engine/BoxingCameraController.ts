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
  private readonly currentLook = new THREE.Vector3(0, 2.2, 0);
  private shakeIntensity = 0;

  constructor(aspect = 16 / 9) {
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.15, 65);
    this.camera.position.set(2.8, 2.7, 3.2);
  }

  resize(width: number, height: number): void {
    const safeH = Math.max(1, height);
    const aspect = Math.max(0.35, width / safeH);
    this.camera.aspect = aspect;
    // Adaptive FOV: wider vertical & horizontal sweep on portrait mobile (e.g. 360x800) so both fighters remain framed
    this.camera.fov = aspect < 0.75 ? 48 : aspect > 1.7 ? 36 : 40;
    this.camera.updateProjectionMatrix();
  }

  triggerImpactShake(strength: number): void {
    this.shakeIntensity = Math.min(0.24, Math.max(this.shakeIntensity, strength));
  }

  update(params: {
    dt: number;
    playerPos: THREE.Vector3;
    opponentPos: THREE.Vector3;
    ringSurfaceY: number;
    phase: "entrance" | "fighting" | "knockdown" | "round_break" | "celebration";
  }): void {
    const { dt, playerPos, opponentPos, ringSurfaceY, phase } = params;
    this.elapsedSec += dt;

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
    });

    const alpha = 1 - Math.exp(-Math.min(0.1, dt) * 7.5);
    this.camera.position.lerp(this.desiredPos, alpha);
    this.currentLook.lerp(this.desiredLook, alpha);

    if (this.shakeIntensity > 0.002) {
      const rx = (Math.random() - 0.5) * this.shakeIntensity;
      const ry = (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.x += rx;
      this.camera.position.y += ry;
      this.shakeIntensity *= Math.exp(-dt * 12);
    }

    this.camera.lookAt(this.currentLook);
  }
}
