/**
 * TRC ARENA — PENALTY CLASH
 * Efficient 3D InstancedMesh Crowd Builder with Animated Goal/Save Eruption
 */

import * as THREE from 'three';

export interface BuiltCrowd {
  group: THREE.Group;
  setReaction: (mode: 'idle' | 'tense' | 'goal' | 'save') => void;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

interface SpectatorRecord {
  x: number;
  y: number;
  z: number;
  rotY: number;
  phase: number;
  scaleY: number;
  scaleX: number;
}

export function buildStadiumCrowd(lowData: boolean): BuiltCrowd {
  const group = new THREE.Group();
  group.name = 'TRCStadiumCrowd';

  let seed = 90210;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const records: SpectatorRecord[] = [];
  const stepFactor = lowData ? 2.4 : 1.3;

  const populateStand = (params: {
    tierCount: number;
    seatsPerRow: number;
    rowSpacing: number;
    risePerRow: number;
    startOrigin: THREE.Vector3;
    alongDir: THREE.Vector3;
    backDir: THREE.Vector3;
    faceAngle: number;
    spanWidth: number;
  }) => {
    const { tierCount, seatsPerRow, rowSpacing, risePerRow, startOrigin, alongDir, backDir, faceAngle, spanWidth } = params;
    const effectiveSeats = Math.max(8, Math.floor(seatsPerRow / stepFactor));
    for (let r = 0; r < tierCount; r++) {
      for (let s = 0; s < effectiveSeats; s++) {
        if (s % 12 === 6) continue;
        const u = (s / (effectiveSeats - 1) - 0.5) * spanWidth + (rand() - 0.5) * 0.25;
        const depthOffset = r * rowSpacing;
        records.push({
          x: startOrigin.x + alongDir.x * u + backDir.x * depthOffset,
          y: startOrigin.y + r * risePerRow,
          z: startOrigin.z + alongDir.z * u + backDir.z * depthOffset,
          rotY: faceAngle + (rand() - 0.5) * 0.25,
          phase: rand() * Math.PI * 2,
          scaleY: 0.9 + rand() * 0.22,
          scaleX: 0.88 + rand() * 0.24,
        });
      }
    }
  };

  // North Stand behind the goal (primary hero backdrop)
  populateStand({
    tierCount: 9,
    seatsPerRow: 52,
    rowSpacing: 1.08,
    risePerRow: 0.65,
    startOrigin: new THREE.Vector3(0, 1.9, -11.6),
    alongDir: new THREE.Vector3(1, 0, 0),
    backDir: new THREE.Vector3(0, 0, -1),
    faceAngle: 0,
    spanWidth: 68,
  });
  populateStand({
    tierCount: 7,
    seatsPerRow: 46,
    rowSpacing: 1.18,
    risePerRow: 0.74,
    startOrigin: new THREE.Vector3(0, 9.9, -22.2),
    alongDir: new THREE.Vector3(1, 0, 0),
    backDir: new THREE.Vector3(0, 0, -1),
    faceAngle: 0,
    spanWidth: 72,
  });

  // West & East Flank Stands
  populateStand({
    tierCount: 7,
    seatsPerRow: 34,
    rowSpacing: 1.15,
    risePerRow: 0.68,
    startOrigin: new THREE.Vector3(-42.5, 1.9, 22),
    alongDir: new THREE.Vector3(0, 0, 1),
    backDir: new THREE.Vector3(-1, 0, 0),
    faceAngle: Math.PI / 2,
    spanWidth: 60,
  });
  populateStand({
    tierCount: 7,
    seatsPerRow: 34,
    rowSpacing: 1.15,
    risePerRow: 0.68,
    startOrigin: new THREE.Vector3(42.5, 1.9, 22),
    alongDir: new THREE.Vector3(0, 0, 1),
    backDir: new THREE.Vector3(1, 0, 0),
    faceAngle: -Math.PI / 2,
    spanWidth: 60,
  });

  const count = records.length;

  const torsoGeo = new THREE.CylinderGeometry(0.19, 0.24, 0.68, 5);
  torsoGeo.translate(0, 0.34, 0);
  const headGeo = new THREE.IcosahedronGeometry(0.135, 0);
  headGeo.translate(0, 0.84, 0);

  const torsoMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.05,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.75,
    metalness: 0.02,
  });

  const torsoInst = new THREE.InstancedMesh(torsoGeo, torsoMat, count);
  const headInst = new THREE.InstancedMesh(headGeo, headMat, count);
  torsoInst.frustumCulled = false;
  headInst.frustumCulled = false;

  const jerseyPalette = [
    new THREE.Color('#161b26'),
    new THREE.Color('#1f2636'),
    new THREE.Color('#273145'),
    new THREE.Color('#F5C542'),
    new THREE.Color('#d4a124'),
    new THREE.Color('#e5e9f0'),
    new THREE.Color('#FF4D2E'),
    new THREE.Color('#2CEAA3'),
    new THREE.Color('#154337'),
  ];
  const skinPalette = [
    new THREE.Color('#5a3925'),
    new THREE.Color('#7a4e33'),
    new THREE.Color('#9c6b49'),
    new THREE.Color('#c89874'),
    new THREE.Color('#e2bc9b'),
  ];

  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const rec = records[i];
    dummy.position.set(rec.x, rec.y, rec.z);
    dummy.rotation.set(0, rec.rotY, 0);
    dummy.scale.set(rec.scaleX, rec.scaleY, rec.scaleX);
    dummy.updateMatrix();
    torsoInst.setMatrixAt(i, dummy.matrix);
    headInst.setMatrixAt(i, dummy.matrix);
    torsoInst.setColorAt(i, jerseyPalette[Math.floor(rand() * jerseyPalette.length)]);
    headInst.setColorAt(i, skinPalette[Math.floor(rand() * skinPalette.length)]);
  }
  torsoInst.instanceMatrix.needsUpdate = true;
  headInst.instanceMatrix.needsUpdate = true;
  if (torsoInst.instanceColor) torsoInst.instanceColor.needsUpdate = true;
  if (headInst.instanceColor) headInst.instanceColor.needsUpdate = true;
  torsoInst.computeBoundingSphere();
  headInst.computeBoundingSphere();

  group.add(torsoInst, headInst);

  const flashCanvas = document.createElement('canvas');
  flashCanvas.width = 64;
  flashCanvas.height = 64;
  const fCtx = flashCanvas.getContext('2d')!;
  const grad = fCtx.createRadialGradient(32, 32, 1, 32, 32, 30);
  grad.addColorStop(0.0, 'rgba(255, 252, 240, 1)');
  grad.addColorStop(0.28, 'rgba(255, 244, 200, 0.72)');
  grad.addColorStop(0.65, 'rgba(245, 197, 66, 0.16)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  fCtx.fillStyle = grad;
  fCtx.fillRect(0, 0, 64, 64);
  const flashTex = new THREE.CanvasTexture(flashCanvas);
  flashTex.needsUpdate = true;

  const flashCount = lowData ? 20 : 54;
  const flashGeo = new THREE.PlaneGeometry(0.75, 0.75);
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: flashTex,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flashInst = new THREE.InstancedMesh(flashGeo, flashMat, flashCount);
  flashInst.frustumCulled = false;
  const flashCoords: { x: number; y: number; z: number; phase: number }[] = [];
  for (let i = 0; i < flashCount; i++) {
    const rec = records[Math.floor((i / flashCount) * count)] || records[0];
    flashCoords.push({ x: rec.x, y: rec.y + 1.15, z: rec.z + 0.5, phase: rand() * 10 });
    dummy.position.set(0, -100, 0);
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    flashInst.setMatrixAt(i, dummy.matrix);
  }
  flashInst.instanceMatrix.needsUpdate = true;
  group.add(flashInst);

  let reactionMode: 'idle' | 'tense' | 'goal' | 'save' = 'idle';
  let reactionEnergy = 0;
  let updateAccum = 0;

  return {
    group,
    setReaction: (mode) => {
      reactionMode = mode;
      if (mode === 'goal') reactionEnergy = 1.0;
      else if (mode === 'save') reactionEnergy = 0.78;
      else if (mode === 'tense') reactionEnergy = 0.25;
      else reactionEnergy = 0.08;
    },
    update: (dt, elapsed) => {
      const targetEnergy =
        reactionMode === 'goal' ? 0.95 : reactionMode === 'save' ? 0.68 : reactionMode === 'tense' ? 0.22 : 0.07;
      reactionEnergy += (targetEnergy - reactionEnergy) * (1 - Math.exp(-3.0 * dt));

      updateAccum += dt;
      if (updateAccum < 0.05) return;
      updateAccum = 0;

      const freq = reactionMode === 'goal' ? 9.5 : reactionMode === 'save' ? 7.0 : 2.2;
      const amp = reactionEnergy * 0.42;

      for (let i = 0; i < count; i++) {
        const rec = records[i];
        const wave = Math.sin(elapsed * freq + rec.phase + rec.x * 0.09);
        const hop = reactionEnergy > 0.35 ? Math.max(0, wave) * amp : wave * 0.03;

        dummy.position.set(rec.x, rec.y + hop, rec.z);
        dummy.rotation.set(0, rec.rotY, wave * reactionEnergy * 0.08);
        dummy.scale.set(rec.scaleX, rec.scaleY + hop * 0.12, rec.scaleX);
        dummy.updateMatrix();
        torsoInst.setMatrixAt(i, dummy.matrix);
        headInst.setMatrixAt(i, dummy.matrix);
      }
      torsoInst.instanceMatrix.needsUpdate = true;
      headInst.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < flashCount; i++) {
        const fc = flashCoords[i];
        const pulse = Math.sin(elapsed * 14 + fc.phase * 7.3);
        const threshold = reactionEnergy > 0.5 ? 0.86 : 0.985;
        if (pulse > threshold) {
          const s = (pulse - threshold) / (1 - threshold);
          dummy.position.set(fc.x, fc.y, fc.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(0.6 + s * 0.9);
        } else {
          dummy.position.set(0, -100, 0);
          dummy.scale.setScalar(0);
        }
        dummy.updateMatrix();
        flashInst.setMatrixAt(i, dummy.matrix);
      }
      flashInst.instanceMatrix.needsUpdate = true;
    },
    dispose: () => {
      torsoGeo.dispose();
      headGeo.dispose();
      torsoMat.dispose();
      headMat.dispose();
      flashGeo.dispose();
      flashMat.dispose();
      flashTex.dispose();
    },
  };
}
