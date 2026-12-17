/**
 * TRC ARENA — PENALTY CLASH
 * Real-Time Spring-Deformable 3D Goal Net Physics Controller
 * Applies localized radial impulse + damped spring oscillation across all 4 subdivided net panels
 * when the football strikes the net, keeping perimeter vertices pinned cleanly to goalposts/frame.
 */

import * as THREE from 'three';
import type { NetPanelData } from '../stadium/GoalBuilder';
import type { Vec3Tuple } from '../types';

export class GoalNetController {
  private readonly panels: NetPanelData[];
  private activeEnergy = 0;

  constructor(panels: NetPanelData[]) {
    this.panels = panels;
  }

  /**
   * Injects a physical impact impulse into the 3D net vertices near `impactPos`.
   */
  public applyImpact(impactPos: Vec3Tuple, direction: Vec3Tuple, intensity = 1.4): void {
    const ix = impactPos.x;
    const iy = impactPos.y;
    const iz = impactPos.z;
    const radius = 2.05;
    const radiusSq = radius * radius;
    const strength = 5.4 * Math.max(0.5, intensity);

    for (const panel of this.panels) {
      const posAttr = panel.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const vel = panel.velocities;
      const pinned = panel.pinnedMask;
      const count = posAttr.count;

      for (let i = 0; i < count; i++) {
        if (pinned[i]) continue;
        const idx = i * 3;
        const dx = arr[idx] - ix;
        const dy = arr[idx + 1] - iy;
        const dz = arr[idx + 2] - iz;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq > radiusSq) continue;

        const falloff = Math.cos((Math.sqrt(distSq) / radius) * (Math.PI * 0.5));
        const f = falloff * falloff * strength;

        // Primary bulge in ball travel direction (predominantly -Z into back of net) + slight radial bloom
        vel[idx] += (direction.x * 0.55 + dx * 0.25) * f;
        vel[idx + 1] += (direction.y * 0.45 + dy * 0.2) * f;
        vel[idx + 2] += (Math.min(-0.65, direction.z) * 1.15) * f;
      }
    }

    this.activeEnergy = 1.0;
  }

  /**
   * Steps damped Hooke's law spring-mass wave propagation across unpinned net vertices.
   */
  public update(dt: number, elapsed: number): void {
    const clampedDt = Math.min(0.033, Math.max(0, dt));
    if (clampedDt <= 0) return;

    // Gentle stadium night breeze when calm + lively spring ripple after ball impact
    const stiffness = 34.0;
    const damping = 4.6;
    const breezeAmp = 0.008;

    let maxDisp = 0;

    for (const panel of this.panels) {
      const posAttr = panel.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const rest = panel.restPositions;
      const vel = panel.velocities;
      const pinned = panel.pinnedMask;
      const count = posAttr.count;

      for (let i = 0; i < count; i++) {
        if (pinned[i]) continue;
        const idx = i * 3;

        const rx = rest[idx];
        const ry = rest[idx + 1];
        const rz = rest[idx + 2];

        const breezeZ = Math.sin(elapsed * 2.1 + rx * 0.8 + ry * 0.6) * breezeAmp;
        const dx = arr[idx] - rx;
        const dy = arr[idx + 1] - ry;
        const dz = arr[idx + 2] - (rz + breezeZ);

        // Spring restoring force + exponential velocity damping
        const ax = -stiffness * dx - damping * vel[idx];
        const ay = -stiffness * dy - damping * vel[idx + 1];
        const az = -stiffness * dz - damping * vel[idx + 2];

        vel[idx] += ax * clampedDt;
        vel[idx + 1] += ay * clampedDt;
        vel[idx + 2] += az * clampedDt;

        arr[idx] += vel[idx] * clampedDt;
        arr[idx + 1] += vel[idx + 1] * clampedDt;
        arr[idx + 2] += vel[idx + 2] * clampedDt;

        // Clamp max bulge so net never tears unrealistically
        const offZ = arr[idx + 2] - rz;
        if (offZ < -0.92) arr[idx + 2] = rz - 0.92;
        else if (offZ > 0.42) arr[idx + 2] = rz + 0.42;

        const disp = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
        if (disp > maxDisp) maxDisp = disp;
      }

      posAttr.needsUpdate = true;
      if (this.activeEnergy > 0.02) {
        panel.geometry.computeVertexNormals();
      }
    }

    this.activeEnergy = Math.max(0, Math.min(1, maxDisp * 2.5));
  }

  public reset(): void {
    this.activeEnergy = 0;
    for (const panel of this.panels) {
      const posAttr = panel.geometry.attributes.position as THREE.BufferAttribute;
      (posAttr.array as Float32Array).set(panel.restPositions);
      panel.velocities.fill(0);
      posAttr.needsUpdate = true;
      panel.geometry.computeVertexNormals();
    }
  }
}
