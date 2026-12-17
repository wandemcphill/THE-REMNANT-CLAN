/**
 * TRC ARENA — PENALTY CLASH
 * 3D Match Football Controller with 8 Procedural Cosmetic Ball Skins & Deterministic Trajectory
 * Zero external image dependencies — generates sharp panel/seam PBR textures directly in Three.js.
 */

import * as THREE from 'three';
import {
  GOAL_DIMENSIONS,
  TRC_PALETTE,
  getBallSkinSpec,
  type AuthorisedRevealPayload,
  type BallSkinId,
  type CustomBallConfig,
  type CustomBallPattern,
  type Vec3Tuple,
} from '../types';

export function evaluateWaypointCurve(waypoints: readonly Vec3Tuple[], uRaw: number): Vec3Tuple {
  const n = waypoints.length;
  if (n === 0) return { x: 0, y: GOAL_DIMENSIONS.ballRadius, z: GOAL_DIMENSIONS.penaltySpotZ };
  if (n === 1) return { ...waypoints[0] };

  const u = Math.max(0, Math.min(1, uRaw));
  const scaled = u * (n - 1);
  const idx = Math.min(n - 2, Math.floor(scaled));
  const t = scaled - idx;

  const p0 = waypoints[Math.max(0, idx - 1)];
  const p1 = waypoints[idx];
  const p2 = waypoints[idx + 1];
  const p3 = waypoints[Math.min(n - 1, idx + 2)];

  const t2 = t * t;
  const t3 = t2 * t;

  const catmull = (v0: number, v1: number, v2: number, v3: number) =>
    0.5 *
    (2 * v1 +
      (-v0 + v2) * t +
      (2 * v0 - 5 * v1 + 4 * v2 - v3) * t2 +
      (-v0 + 3 * v1 - 3 * v2 + v3) * t3);

  return {
    x: catmull(p0.x, p1.x, p2.x, p3.x),
    y: Math.max(GOAL_DIMENSIONS.ballRadius, catmull(p0.y, p1.y, p2.y, p3.y)),
    z: catmull(p0.z, p1.z, p2.z, p3.z),
  };
}

export function sampleBallAtTimeline(
  reveal: AuthorisedRevealPayload,
  t: number,
): {
  position: Vec3Tuple;
  phase: 'spot' | 'flight' | 'post_impact';
  flightProgress: number;
} {
  const contactTime = reveal.timing.approachDurationSec + reveal.timing.kickSwingDurationSec * 0.55;
  const flightDur = Math.max(0.15, reveal.ballTrajectory.flightDurationSec);
  const postDur = Math.max(0.25, reveal.ballTrajectory.postImpactDurationSec);
  const impactTime = contactTime + flightDur;

  if (t <= contactTime) {
    const start = reveal.ballTrajectory.waypoints[0] ?? {
      x: 0,
      y: GOAL_DIMENSIONS.ballRadius,
      z: GOAL_DIMENSIONS.penaltySpotZ,
    };
    return { position: { ...start }, phase: 'spot', flightProgress: 0 };
  }

  if (t <= impactTime) {
    const u = (t - contactTime) / flightDur;
    return {
      position: evaluateWaypointCurve(reveal.ballTrajectory.waypoints, u),
      phase: 'flight',
      flightProgress: Math.min(1, Math.max(0, u)),
    };
  }

  const uPost = Math.min(1, (t - impactTime) / postDur);
  return {
    position: evaluateWaypointCurve(reveal.ballTrajectory.postImpactWaypoints, uPost),
    phase: 'post_impact',
    flightProgress: 1,
  };
}

function createProceduralFootballAlbedo(
  skinId: BallSkinId,
  customBall?: CustomBallConfig | null,
): THREE.CanvasTexture {
  const useCustom = Boolean(customBall?.enabled);
  const spec = useCustom && customBall ? customBall : getBallSkinSpec(skinId);
  const pattern: CustomBallPattern = useCustom && customBall ? customBall.pattern : 'pentagon';
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = spec.baseHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle leather grain
  ctx.fillStyle = 'rgba(0,0,0,0.035)';
  for (let i = 0; i < 1200; i++) {
    ctx.fillRect((i * 73) % w, (i * 137) % h, 2, 2);
  }

  const drawPolygon = (cx: number, cy: number, r: number, sides: number, fill: string, star = false) => {
    ctx.beginPath();
    const total = star ? sides * 2 : sides;
    for (let k = 0; k < total; k++) {
      const ang = -Math.PI / 2 + (k * Math.PI * 2) / total;
      const rad = star && k % 2 === 1 ? r * 0.46 : r;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = spec.seamHex;
    ctx.lineWidth = 3;
    ctx.stroke();
  };

  // Polar bands
  ctx.fillStyle = spec.panelHex;
  ctx.fillRect(0, 0, w, 24);
  ctx.fillRect(0, h - 24, w, 24);

  const cols = 6;
  const stepX = w / cols;

  if (pattern === 'rings') {
    // Sleek pro tournament concentric speed rings + diagonal stripes
    ctx.strokeStyle = spec.panelHex;
    ctx.lineWidth = 14;
    for (let i = 0; i < cols; i++) {
      const cx = i * stepX + stepX * 0.5;
      ctx.beginPath();
      ctx.arc(cx, h * 0.5, 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = spec.accentHex;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, h * 0.5, 19, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = spec.panelHex;
      ctx.lineWidth = 14;
    }
  } else {
    const isStar = pattern === 'star_burst';
    for (let i = 0; i <= cols; i++) {
      drawPolygon(i * stepX, h * 0.3, isStar ? 30 : 26, 5, spec.panelHex, isStar);
      drawPolygon(i * stepX + stepX * 0.5, h * 0.7, isStar ? 30 : 26, 5, spec.panelHex, isStar);
      ctx.strokeStyle = spec.accentHex;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(i * stepX + 18, h * 0.48);
      ctx.lineTo(i * stepX + stepX * 0.5, h * 0.54);
      ctx.lineTo(i * stepX + stepX - 18, h * 0.48);
      ctx.stroke();
    }
  }

  // Seam grid lines connecting panels
  ctx.strokeStyle = spec.seamHex;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.5);
  ctx.lineTo(w, h * 0.5);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createBallSeamBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#9a9a9a';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#303030';
  ctx.lineWidth = 2.5;
  for (let x = 0; x < 256; x += 32) {
    for (let y = 0; y < 128; y += 32) {
      ctx.beginPath();
      ctx.arc(x + 16, y + 16, 14, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export class BallController {
  public readonly group = new THREE.Group();
  public readonly ballMesh: THREE.Mesh;
  private readonly ballMaterial: THREE.MeshPhysicalMaterial;
  private currentBallSignature: string;
  private currentAlbedoTex: THREE.CanvasTexture;
  private readonly shadowMesh: THREE.Mesh;
  private readonly trailLine: THREE.Line;
  private readonly trailPositions: Float32Array;
  private readonly trailPoints = 22;
  private readonly disposables: { dispose: () => void }[] = [];

  private readonly spotPos = new THREE.Vector3(0, GOAL_DIMENSIONS.ballRadius, GOAL_DIMENSIONS.penaltySpotZ);

  constructor(lowData: boolean, initialSkin: BallSkinId = 'black_white') {
    this.group.name = 'TRCMatchFootball';
    this.currentBallSignature = initialSkin;
    this.currentAlbedoTex = createProceduralFootballAlbedo(initialSkin, null);
    const bumpTex = createBallSeamBumpTexture();

    const ballGeo = new THREE.SphereGeometry(
      GOAL_DIMENSIONS.ballRadius,
      lowData ? 18 : 32,
      lowData ? 14 : 24,
    );
    this.ballMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: this.currentAlbedoTex,
      bumpMap: bumpTex,
      bumpScale: 0.009,
      roughness: 0.34,
      metalness: 0.05,
      clearcoat: 0.45,
      clearcoatRoughness: 0.25,
    });
    this.ballMesh = new THREE.Mesh(ballGeo, this.ballMaterial);
    this.ballMesh.castShadow = true;
    this.ballMesh.receiveShadow = true;
    this.ballMesh.position.copy(this.spotPos);
    this.group.add(this.ballMesh);

    const shadowGeo = new THREE.CircleGeometry(GOAL_DIMENSIONS.ballRadius * 1.45, 20);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x050806,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowMesh.position.set(this.spotPos.x, 0.018, this.spotPos.z);
    this.group.add(this.shadowMesh);

    this.trailPositions = new Float32Array(this.trailPoints * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    const trailMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(TRC_PALETTE.royalGold),
      transparent: true,
      opacity: 0.65,
    });
    this.trailLine = new THREE.Line(trailGeo, trailMat);
    this.trailLine.visible = false;
    this.trailLine.frustumCulled = false;
    this.group.add(this.trailLine);

    this.disposables.push(bumpTex, ballGeo, this.ballMaterial, shadowGeo, shadowMat, trailGeo, trailMat);
  }

  public setBallSkin(skinId: BallSkinId, customBall?: CustomBallConfig | null): void {
    const sig = customBall?.enabled ? JSON.stringify(customBall) : skinId;
    if (sig === this.currentBallSignature) return;
    this.currentBallSignature = sig;
    const nextTex = createProceduralFootballAlbedo(skinId, customBall);
    this.ballMaterial.map = nextTex;
    this.ballMaterial.needsUpdate = true;
    this.currentAlbedoTex.dispose();
    this.currentAlbedoTex = nextTex;
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public reset(): void {
    this.ballMesh.position.copy(this.spotPos);
    this.ballMesh.rotation.set(0, 0, 0);
    this.shadowMesh.position.set(this.spotPos.x, 0.018, this.spotPos.z);
    this.shadowMesh.scale.setScalar(1);
    (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = 0.48;
    this.trailLine.visible = false;
  }

  public updateReveal(t: number, reveal: AuthorisedRevealPayload): void {
    const sample = sampleBallAtTimeline(reveal, t);
    this.ballMesh.position.set(sample.position.x, sample.position.y, sample.position.z);

    const altitude = Math.max(0, sample.position.y - GOAL_DIMENSIONS.ballRadius);
    const shadowScale = 1 + Math.min(1.6, altitude * 0.45);
    this.shadowMesh.position.set(sample.position.x, 0.018, sample.position.z);
    this.shadowMesh.scale.setScalar(shadowScale);
    (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0.08, 0.48 - altitude * 0.14);

    const contactTime = reveal.timing.approachDurationSec + reveal.timing.kickSwingDurationSec * 0.55;
    const spinElapsed = Math.max(0, t - contactTime);
    const spinDamp = sample.phase === 'post_impact' ? 0.55 : 1.0;
    this.ballMesh.rotation.set(
      reveal.ballTrajectory.spin.axisX * spinElapsed * spinDamp,
      reveal.ballTrajectory.spin.axisY * spinElapsed * spinDamp,
      reveal.ballTrajectory.spin.axisZ * spinElapsed * spinDamp,
    );

    if (
      sample.phase === 'flight' ||
      (sample.phase === 'post_impact' && t < contactTime + reveal.ballTrajectory.flightDurationSec + 0.35)
    ) {
      this.trailLine.visible = true;
      const mat = this.trailLine.material as THREE.LineBasicMaterial;
      mat.color.set(
        reveal.officialOutcome === 'SAVE' && sample.phase === 'post_impact'
          ? TRC_PALETTE.emerald
          : TRC_PALETTE.royalGold,
      );
      mat.opacity = sample.phase === 'flight' ? 0.72 : 0.35;

      const flightDur = Math.max(0.15, reveal.ballTrajectory.flightDurationSec);
      const uHead = Math.min(1, (t - contactTime) / flightDur);
      for (let i = 0; i < this.trailPoints; i++) {
        const frac = i / (this.trailPoints - 1);
        const uSample = Math.max(0, uHead - (1 - frac) * 0.34);
        const pt = evaluateWaypointCurve(reveal.ballTrajectory.waypoints, uSample);
        this.trailPositions[i * 3] = pt.x;
        this.trailPositions[i * 3 + 1] = pt.y;
        this.trailPositions[i * 3 + 2] = pt.z;
      }
      (this.trailLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    } else {
      this.trailLine.visible = false;
    }
  }

  public getWorldPosition(target: THREE.Vector3): THREE.Vector3 {
    return target.copy(this.ballMesh.position);
  }

  public dispose(): void {
    this.currentAlbedoTex.dispose();
    for (const d of this.disposables) d.dispose();
  }
}
