/**
 * TRC ARENA — PENALTY CLASH
 * Regulation 3D Football Pitch Builder
 */

import * as THREE from 'three';
import { GOAL_DIMENSIONS, TRC_PALETTE } from '../types';

export interface BuiltPitch {
  group: THREE.Group;
  cornerFlagCloths: THREE.Mesh[];
  dispose: () => void;
}

function createPitchTexture(lowData: boolean): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const width = lowData ? 512 : 1024;
  const height = lowData ? 512 : 1024;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#184b26';
  ctx.fillRect(0, 0, width, height);

  // Alternating mowed stripes
  const stripeCount = 18;
  const stripeH = height / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1f6132' : '#154824';
    ctx.fillRect(0, i * stripeH, width, stripeH);
  }

  const vStripes = 12;
  const vW = width / vStripes;
  for (let i = 0; i < vStripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.025)';
    ctx.fillRect(i * vW, 0, vW, height);
  }

  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const grainCount = lowData ? 6000 : 14000;
  for (let i = 0; i < grainCount; i++) {
    const gx = nextRand() * width;
    const gy = nextRand() * height;
    ctx.fillStyle = nextRand() > 0.5 ? 'rgba(130, 215, 115, 0.08)' : 'rgba(6, 26, 12, 0.1)';
    ctx.fillRect(gx, gy, 2, 3);
  }

  const uFromX = (x: number) => ((x + 34) / 68) * width;
  const vFromZ = (z: number) => (z / 105) * height;

  const wearGoal = ctx.createRadialGradient(
    uFromX(0),
    vFromZ(1.2),
    width * 0.004,
    uFromX(0),
    vFromZ(1.2),
    width * 0.06,
  );
  wearGoal.addColorStop(0, 'rgba(92, 78, 48, 0.24)');
  wearGoal.addColorStop(1, 'rgba(92, 78, 48, 0)');
  ctx.fillStyle = wearGoal;
  ctx.fillRect(0, 0, width, height * 0.12);

  // Crisp regulation chalk pitch lines
  ctx.strokeStyle = 'rgba(244, 248, 252, 0.95)';
  ctx.fillStyle = 'rgba(244, 248, 252, 0.96)';
  ctx.lineWidth = Math.max(2.2, (0.16 / 68) * width);

  const xMin = uFromX(-33.8);
  const xMax = uFromX(33.8);
  const zMin = vFromZ(0.08);
  const zMax = vFromZ(104.8);
  ctx.strokeRect(xMin, zMin, xMax - xMin, zMax - zMin);
  ctx.strokeRect(uFromX(-20.16), zMin, uFromX(20.16) - uFromX(-20.16), vFromZ(16.5) - zMin);
  ctx.strokeRect(uFromX(-9.16), zMin, uFromX(9.16) - uFromX(-9.16), vFromZ(5.5) - zMin);

  ctx.beginPath();
  ctx.arc(uFromX(0), vFromZ(11.0), Math.max(3, (0.17 / 68) * width), 0, Math.PI * 2);
  ctx.fill();

  const arcRadiusX = (9.15 / 68) * width;
  const arcRadiusY = (9.15 / 105) * height;
  const halfAngle = Math.acos((16.5 - 11.0) / 9.15);
  ctx.beginPath();
  ctx.ellipse(
    uFromX(0),
    vFromZ(11.0),
    arcRadiusX,
    arcRadiusY,
    0,
    Math.PI * 0.5 - halfAngle,
    Math.PI * 0.5 + halfAngle,
  );
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(xMin, vFromZ(52.5));
  ctx.lineTo(xMax, vFromZ(52.5));
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(uFromX(0), vFromZ(52.5), arcRadiusX, arcRadiusY, 0, 0, Math.PI * 2);
  ctx.stroke();

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6000; i++) {
    const v = 96 + Math.floor(nextRand() * 64);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(nextRand() * 256, nextRand() * 256, 2, 2);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(22, 34);
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

export function buildFootballPitch(
  renderer: THREE.WebGLRenderer,
  lowData: boolean,
): BuiltPitch {
  const group = new THREE.Group();
  group.name = 'TRCFootballPitch';

  const disposables: { dispose: () => void }[] = [];
  const maxAniso = lowData ? 2 : Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const { map: pitchMap, bumpMap: pitchBump } = createPitchTexture(lowData);
  pitchMap.anisotropy = maxAniso;
  disposables.push(pitchMap, pitchBump);

  const pitchGeo = new THREE.PlaneGeometry(68, 105, 1, 1);
  pitchGeo.rotateX(-Math.PI / 2);
  const pitchMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: pitchMap,
    bumpMap: pitchBump,
    bumpScale: 0.032,
    roughness: 0.86,
    metalness: 0.02,
  });
  const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
  pitchMesh.position.set(0, 0, 52.5);
  pitchMesh.receiveShadow = true;
  group.add(pitchMesh);
  disposables.push(pitchGeo, pitchMat);

  const apronGeo = new THREE.PlaneGeometry(98, 138, 1, 1);
  apronGeo.rotateX(-Math.PI / 2);
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x133820,
    bumpMap: pitchBump,
    bumpScale: 0.02,
    roughness: 0.92,
    metalness: 0.0,
  });
  const apronMesh = new THREE.Mesh(apronGeo, apronMat);
  apronMesh.position.set(0, -0.025, 52.5);
  apronMesh.receiveShadow = true;
  group.add(apronMesh);
  disposables.push(apronGeo, apronMat);

  const trackGeo = new THREE.PlaneGeometry(180, 210, 1, 1);
  trackGeo.rotateX(-Math.PI / 2);
  const trackMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d12,
    roughness: 0.88,
    metalness: 0.08,
  });
  const trackMesh = new THREE.Mesh(trackGeo, trackMat);
  trackMesh.position.set(0, -0.055, 52.5);
  group.add(trackMesh);
  disposables.push(trackGeo, trackMat);

  // Elevated 3D Penalty Spot Chalk Marker & Goal Line
  const spotGeo = new THREE.CircleGeometry(0.16, 20);
  spotGeo.rotateX(-Math.PI / 2);
  const spotMat = new THREE.MeshStandardMaterial({
    color: 0xf7f9fc,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const spotMesh = new THREE.Mesh(spotGeo, spotMat);
  spotMesh.position.set(0, 0.012, GOAL_DIMENSIONS.penaltySpotZ);
  group.add(spotMesh);

  const goalLineGeo = new THREE.PlaneGeometry(67.6, 0.14);
  goalLineGeo.rotateX(-Math.PI / 2);
  const goalLineMesh = new THREE.Mesh(goalLineGeo, spotMat);
  goalLineMesh.position.set(0, 0.014, 0);
  group.add(goalLineMesh);
  disposables.push(spotGeo, spotMat, goalLineGeo);

  // Corner Flags
  const cornerFlagCloths: THREE.Mesh[] = [];
  const poleGeo = new THREE.CylinderGeometry(0.025, 0.028, 1.55, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xf5f7fa, roughness: 0.35, metalness: 0.2 });
  const clothGeo = new THREE.PlaneGeometry(0.45, 0.32, 4, 2);
  clothGeo.translate(0.225, 0, 0);
  const clothMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(TRC_PALETTE.royalGold),
    emissive: new THREE.Color(TRC_PALETTE.royalGold),
    emissiveIntensity: 0.14,
    roughness: 0.6,
    side: THREE.DoubleSide,
  });
  disposables.push(poleGeo, poleMat, clothGeo, clothMat);

  for (const cx of [-33.8, 33.8]) {
    const flagGroup = new THREE.Group();
    flagGroup.position.set(cx, 0, 0.08);
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 0.775;
    const cloth = new THREE.Mesh(clothGeo, clothMat);
    cloth.position.set(0, 1.38, 0);
    flagGroup.add(pole, cloth);
    group.add(flagGroup);
    cornerFlagCloths.push(cloth);
  }

  return {
    group,
    cornerFlagCloths,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
