/**
 * TRC ARENA — PENALTY CLASH
 * Realistic FIFA-Regulation 3D Football Goal (7.32m x 2.44m x 2.2m)
 * + Physically Subdivided Deformable 3D Net Geometry
 * + Nine-Zone (0-8) Spatial 3D Target Selection System
 */

import * as THREE from 'three';
import {
  GOAL_DIMENSIONS,
  PENALTY_ZONE_METADATA,
  TRC_PALETTE,
  type PenaltyZone,
} from '../types';

export interface NetPanelData {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  restPositions: Float32Array;
  velocities: Float32Array;
  pinnedMask: Uint8Array;
  panelType: 'back' | 'top' | 'left' | 'right';
}

export interface TargetZoneMeshEntry {
  zone: PenaltyZone;
  hitMesh: THREE.Mesh;
  visualGroup: THREE.Group;
  fillMaterial: THREE.MeshBasicMaterial;
  borderMaterial: THREE.LineBasicMaterial;
  labelSprite: THREE.Sprite;
}

export interface BuiltGoal {
  group: THREE.Group;
  netPanels: NetPanelData[];
  targetZonesGroup: THREE.Group;
  targetZoneEntries: TargetZoneMeshEntry[];
  targetHitMeshes: THREE.Mesh[];
  dispose: () => void;
}

function createNetCordTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(244, 247, 252, 0.96)';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';

  const step = 64;
  for (let x = -size; x <= size * 2; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x + size, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }

  ctx.fillStyle = '#ffffff';
  for (let y = 0; y <= size; y += step / 2) {
    for (let x = 0; x <= size; x += step / 2) {
      ctx.beginPath();
      ctx.arc(x, y, 6.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createZoneLabelTexture(zoneNumber: number, shortCode: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  ctx.fillStyle = 'rgba(7, 7, 9, 0.78)';
  ctx.beginPath();
  ctx.roundRect(28, 22, 200, 84, 10);
  ctx.fill();

  ctx.strokeStyle = 'rgba(245, 197, 66, 0.75)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#F5C542';
  ctx.font = '700 44px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(shortCode, 104, 65);

  ctx.fillStyle = '#F4F6FA';
  ctx.font = '700 28px "JetBrains Mono", monospace';
  ctx.fillText(`0${zoneNumber + 1}`, 182, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildFootballGoal(
  renderer: THREE.WebGLRenderer,
  lowData: boolean,
): BuiltGoal {
  const group = new THREE.Group();
  group.name = 'TRCFootballGoal';

  const disposables: { dispose: () => void }[] = [];
  const { width, height, depth, postRadius } = GOAL_DIMENSIONS;
  const halfW = width / 2;

  const postMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f6fa,
    roughness: 0.24,
    metalness: 0.35,
    clearcoat: 0.65,
    clearcoatRoughness: 0.2,
  });
  const stanchionMat = new THREE.MeshStandardMaterial({
    color: 0x202530,
    roughness: 0.42,
    metalness: 0.78,
  });
  const accentRingMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(TRC_PALETTE.royalGold),
    roughness: 0.3,
    metalness: 0.85,
  });
  disposables.push(postMat, stanchionMat, accentRingMat);

  const postGeo = new THREE.CylinderGeometry(postRadius, postRadius, height, 18);
  const leftPost = new THREE.Mesh(postGeo, postMat);
  leftPost.position.set(-halfW, height / 2, 0);
  leftPost.castShadow = true;
  leftPost.receiveShadow = true;

  const rightPost = new THREE.Mesh(postGeo, postMat);
  rightPost.position.set(halfW, height / 2, 0);
  rightPost.castShadow = true;
  rightPost.receiveShadow = true;

  const crossbarGeo = new THREE.CylinderGeometry(postRadius, postRadius, width, 18);
  crossbarGeo.rotateZ(Math.PI / 2);
  const crossbar = new THREE.Mesh(crossbarGeo, postMat);
  crossbar.position.set(0, height, 0);
  crossbar.castShadow = true;

  const cornerGeo = new THREE.SphereGeometry(postRadius * 1.03, 14, 10);
  const topLeftCorner = new THREE.Mesh(cornerGeo, postMat);
  topLeftCorner.position.set(-halfW, height, 0);
  const topRightCorner = new THREE.Mesh(cornerGeo, postMat);
  topRightCorner.position.set(halfW, height, 0);

  const collarGeo = new THREE.CylinderGeometry(postRadius * 1.35, postRadius * 1.45, 0.08, 14);
  const leftCollar = new THREE.Mesh(collarGeo, accentRingMat);
  leftCollar.position.set(-halfW, 0.04, 0);
  const rightCollar = new THREE.Mesh(collarGeo, accentRingMat);
  rightCollar.position.set(halfW, 0.04, 0);

  group.add(leftPost, rightPost, crossbar, topLeftCorner, topRightCorner, leftCollar, rightCollar);
  disposables.push(postGeo, crossbarGeo, cornerGeo, collarGeo);

  for (const side of [-1, 1]) {
    const sx = side * halfW;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, height, 0),
      new THREE.Vector3(sx, height - 0.04, -depth * 0.72),
      new THREE.Vector3(sx, height * 0.55, -depth),
      new THREE.Vector3(sx, 0.05, -depth),
    ]);
    const tubeGeo = new THREE.TubeGeometry(curve, 16, 0.036, 8, false);
    const stanchion = new THREE.Mesh(tubeGeo, stanchionMat);
    group.add(stanchion);
    disposables.push(tubeGeo);

    const sideBaseGeo = new THREE.CylinderGeometry(0.034, 0.034, depth, 8);
    sideBaseGeo.rotateX(Math.PI / 2);
    const sideBase = new THREE.Mesh(sideBaseGeo, stanchionMat);
    sideBase.position.set(sx, 0.035, -depth / 2);
    group.add(sideBase);
    disposables.push(sideBaseGeo);

    const tensionPoleGeo = new THREE.CylinderGeometry(0.03, 0.038, height + 0.55, 8);
    const tensionPole = new THREE.Mesh(tensionPoleGeo, stanchionMat);
    tensionPole.position.set(sx * 1.06, (height + 0.55) / 2, -depth - 0.35);
    group.add(tensionPole);
    disposables.push(tensionPoleGeo);
  }

  const rearBarGeo = new THREE.CylinderGeometry(0.034, 0.034, width, 10);
  rearBarGeo.rotateZ(Math.PI / 2);
  const rearGroundBar = new THREE.Mesh(rearBarGeo, stanchionMat);
  rearGroundBar.position.set(0, 0.035, -depth);
  const rearTopBar = new THREE.Mesh(rearBarGeo, stanchionMat);
  rearTopBar.position.set(0, height - 0.04, -depth * 0.78);
  group.add(rearGroundBar, rearTopBar);
  disposables.push(rearBarGeo);

  // Net clip hooks along crossbar
  const clipGeo = new THREE.TorusGeometry(0.024, 0.008, 6, 10);
  const clipCount = 15;
  const clipInst = new THREE.InstancedMesh(clipGeo, stanchionMat, clipCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < clipCount; i++) {
    const t = i / (clipCount - 1);
    dummy.position.set(-halfW + 0.2 + t * (width - 0.4), height - 0.055, -0.04);
    dummy.rotation.set(0, Math.PI / 2, 0);
    dummy.updateMatrix();
    clipInst.setMatrixAt(i, dummy.matrix);
  }
  clipInst.instanceMatrix.needsUpdate = true;
  clipInst.computeBoundingSphere();
  group.add(clipInst);
  disposables.push(clipGeo);

  // Deformable 3D Goal Net Panels
  const proceduralCordTex = createNetCordTexture();
  proceduralCordTex.anisotropy = lowData ? 2 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
  disposables.push(proceduralCordTex);

  const makeNetMaterial = (repX: number, repY: number) => {
    const clonedTex = proceduralCordTex.clone();
    clonedTex.wrapS = THREE.RepeatWrapping;
    clonedTex.wrapT = THREE.RepeatWrapping;
    clonedTex.repeat.set(repX, repY);
    clonedTex.needsUpdate = true;
    disposables.push(clonedTex);

    const mat = new THREE.MeshStandardMaterial({
      color: 0xf4f7fc,
      map: clonedTex,
      alphaMap: clonedTex,
      transparent: true,
      alphaTest: 0.12,
      opacity: 0.92,
      roughness: 0.72,
      metalness: 0.05,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    disposables.push(mat);
    return mat;
  };

  const netPanels: NetPanelData[] = [];

  const registerNetPanel = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    panelType: NetPanelData['panelType'],
    position: THREE.Vector3,
    rotation: THREE.Euler,
    isPinnedFn: (x: number, y: number, z: number) => boolean,
  ) => {
    const m = new THREE.Matrix4().compose(
      position,
      new THREE.Quaternion().setFromEuler(rotation),
      new THREE.Vector3(1, 1, 1),
    );
    geometry.applyMatrix4(m);

    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const count = posAttr.count;
    const restPositions = new Float32Array(posAttr.array.length);
    restPositions.set(posAttr.array as Float32Array);
    const velocities = new Float32Array(posAttr.array.length);
    const pinnedMask = new Uint8Array(count);

    for (let i = 0; i < count; i++) {
      const vx = restPositions[i * 3];
      const vy = restPositions[i * 3 + 1];
      const vz = restPositions[i * 3 + 2];
      pinnedMask[i] = isPinnedFn(vx, vy, vz) ? 1 : 0;
    }

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `GoalNet_${panelType}`;
    mesh.renderOrder = 2;
    group.add(mesh);
    disposables.push(geometry);

    netPanels.push({
      mesh,
      geometry,
      restPositions,
      velocities,
      pinnedMask,
      panelType,
    });
  };

  const segW = lowData ? 14 : 24;
  const segH = lowData ? 8 : 12;
  const segD = lowData ? 6 : 8;

  const backGeo = new THREE.PlaneGeometry(width, height, segW, segH);
  const backPos = backGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < backPos.count; i++) {
    const py = backPos.getY(i);
    const normY = (py + height / 2) / height;
    backPos.setZ(i, normY * 0.28);
  }
  backGeo.computeVertexNormals();
  registerNetPanel(
    backGeo,
    makeNetMaterial(18, 7),
    'back',
    new THREE.Vector3(0, height / 2, -depth + 0.04),
    new THREE.Euler(0, 0, 0),
    (x, y) => Math.abs(x) >= halfW - 0.08 || y <= 0.08 || y >= height - 0.08,
  );

  const topGeo = new THREE.PlaneGeometry(width, depth - 0.25, segW, segD);
  registerNetPanel(
    topGeo,
    makeNetMaterial(18, 5),
    'top',
    new THREE.Vector3(0, height - 0.02, -(depth - 0.25) / 2),
    new THREE.Euler(Math.PI / 2, 0, 0),
    (x, _y, z) => Math.abs(x) >= halfW - 0.08 || z >= -0.06 || z <= -(depth - 0.3),
  );

  const leftGeo = new THREE.PlaneGeometry(depth, height, segD, segH);
  registerNetPanel(
    leftGeo,
    makeNetMaterial(6, 7),
    'left',
    new THREE.Vector3(-halfW + 0.02, height / 2, -depth / 2),
    new THREE.Euler(0, Math.PI / 2, 0),
    (_x, y, z) => y <= 0.08 || y >= height - 0.08 || z >= -0.06 || z <= -depth + 0.08,
  );

  const rightGeo = new THREE.PlaneGeometry(depth, height, segD, segH);
  registerNetPanel(
    rightGeo,
    makeNetMaterial(6, 7),
    'right',
    new THREE.Vector3(halfW - 0.02, height / 2, -depth / 2),
    new THREE.Euler(0, -Math.PI / 2, 0),
    (_x, y, z) => y <= 0.08 || y >= height - 0.08 || z >= -0.06 || z <= -depth + 0.08,
  );

  // Nine-Zone Spatial Target Grid inside the 3D goal plane
  const targetZonesGroup = new THREE.Group();
  targetZonesGroup.name = 'NineZoneTargetGrid';
  group.add(targetZonesGroup);

  const targetZoneEntries: TargetZoneMeshEntry[] = [];
  const targetHitMeshes: THREE.Mesh[] = [];

  for (const meta of PENALTY_ZONE_METADATA) {
    const cellGroup = new THREE.Group();
    cellGroup.position.set(meta.worldCenter.x, meta.worldCenter.y, meta.worldCenter.z);

    const planeGeo = new THREE.PlaneGeometry(meta.width, meta.height);
    const fillMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(TRC_PALETTE.royalGold),
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const hitMesh = new THREE.Mesh(planeGeo, fillMaterial);
    hitMesh.userData.penaltyZone = meta.zone;
    hitMesh.name = `TargetZone_${meta.zone}_${meta.shortCode}`;
    hitMesh.renderOrder = 5;
    cellGroup.add(hitMesh);

    const edgesGeo = new THREE.EdgesGeometry(planeGeo);
    const borderMaterial = new THREE.LineBasicMaterial({
      color: new THREE.Color(TRC_PALETTE.royalGold),
      transparent: true,
      opacity: 0.42,
    });
    const borderLines = new THREE.LineSegments(edgesGeo, borderMaterial);
    borderLines.position.z = 0.01;
    borderLines.renderOrder = 6;
    cellGroup.add(borderLines);

    const labelTex = createZoneLabelTexture(meta.zone, meta.shortCode);
    const spriteMat = new THREE.SpriteMaterial({
      map: labelTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const labelSprite = new THREE.Sprite(spriteMat);
    labelSprite.scale.set(0.76, 0.38, 1);
    labelSprite.position.set(0, 0, 0.03);
    labelSprite.renderOrder = 7;
    cellGroup.add(labelSprite);

    targetZonesGroup.add(cellGroup);
    targetHitMeshes.push(hitMesh);
    targetZoneEntries.push({
      zone: meta.zone,
      hitMesh,
      visualGroup: cellGroup,
      fillMaterial,
      borderMaterial,
      labelSprite,
    });

    disposables.push(planeGeo, fillMaterial, edgesGeo, borderMaterial, labelTex, spriteMat);
  }

  return {
    group,
    netPanels,
    targetZonesGroup,
    targetZoneEntries,
    targetHitMeshes,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
