import * as THREE from 'three';
import { AraDriveClipId, VehicleSpawnConfig } from '../contracts/types';
import type { LoadedAraVehicle } from './araVehicleBridge';

export interface VehicleVisualRig {
  vehicleId: string;
  assetId: string;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  fallbackBody: THREE.Group;
  fallbackWheelsGroup: THREE.Group;
  frontWheelPivots: THREE.Group[];
  wheelSpinMeshes: THREE.Object3D[];
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  driverSeatLocal: THREE.Vector3;
  exitOffsetLocal: THREE.Vector3;
  driveClip: AraDriveClipId;
  hasAraModel: boolean;
  araVehicle: LoadedAraVehicle | null;
}

function createWheelAssembly(radius: number, width: number): { pivot: THREE.Group; spin: THREE.Group } {
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  pivot.add(spin);

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c20,
    roughness: 0.88,
    metalness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xc9d0d8,
    roughness: 0.25,
    metalness: 0.85,
  });

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 18), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  spin.add(tire);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.02, 12), rimMat);
  hub.rotation.z = Math.PI / 2;
  spin.add(hub);

  // Spoke bar so wheel rotation is visibly unmistakable
  const spoke = new THREE.Mesh(new THREE.BoxGeometry(width + 0.03, radius * 1.05, 0.055), rimMat);
  const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(width + 0.03, 0.055, radius * 1.05), rimMat);
  spin.add(spoke, spoke2);

  return { pivot, spin };
}

export function createVehicleRig(
  config: VehicleSpawnConfig,
  contactShadowMap: THREE.Texture,
): VehicleVisualRig {
  const root = new THREE.Group();
  root.name = config.vehicleId;

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const fallbackBody = new THREE.Group();
  bodyGroup.add(fallbackBody);

  const fallbackWheelsGroup = new THREE.Group();
  root.add(fallbackWheelsGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: config.colorHex,
    roughness: 0.26,
    metalness: 0.42,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: config.accentHex,
    roughness: 0.4,
    metalness: 0.35,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1d2026,
    roughness: 0.72,
    metalness: 0.18,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x203242,
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.72,
    clearcoat: 1.0,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff5db,
    emissive: 0xffe4a0,
    emissiveIntensity: 0.5,
    roughness: 0.15,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0x9c1616,
    emissive: 0xe62222,
    emissiveIntensity: 0.4,
    roughness: 0.2,
  });

  const isDoubleDecker = config.assetId === 'veh:london_doubledecker_v1';
  const isDanfo = config.assetId === 'veh:lagos_danfo_v1';
  const isKorope = config.assetId === 'veh:lagos_korope_v1';
  const isSuv = config.assetId === 'veh:us_suv_v1';
  const isKeke = config.assetId === 'veh:lagos_keke_v1';
  const isMotorcycle = config.assetId === 'veh:dispatch_moto_v1';

  const frontWheelPivots: THREE.Group[] = [];
  const wheelSpinMeshes: THREE.Object3D[] = [];

  let shadowW = 2.4;
  let shadowL = 5.0;
  let wheelRadius = 0.36;
  let wheelWidth = 0.24;
  let trackX = 0.88;
  let frontZ = 1.42;
  let rearZ = -1.36;
  let driverSeatLocal = new THREE.Vector3(0.42, 0.55, 0.15);
  let exitOffsetLocal = new THREE.Vector3(1.55, 0, 0.1);

  if (isKeke) {
    shadowW = 1.65;
    shadowL = 2.85;
    wheelRadius = 0.24;
    wheelWidth = 0.16;
    trackX = 0.6;
    frontZ = 1.0;
    rearZ = -0.82;
    driverSeatLocal = new THREE.Vector3(0, 0.42, 0.25);
    exitOffsetLocal = new THREE.Vector3(1.25, 0, 0.15);

    const lowerTub = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.58, 2.38), paintMat);
    lowerTub.position.set(0, 0.52, -0.05);
    lowerTub.castShadow = true;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.82, 1.85), accentMat);
    canopy.position.set(0, 1.24, -0.18);
    canopy.castShadow = true;
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.55, 0.08), glassMat);
    windshield.position.set(0, 1.15, 0.84);
    windshield.rotation.x = -0.22;
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), headlightMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, 0.65, 1.16);
    fallbackBody.add(lowerTub, canopy, windshield, hl);
  } else if (isMotorcycle) {
    shadowW = 1.05;
    shadowL = 2.45;
    wheelRadius = 0.31;
    wheelWidth = 0.14;
    trackX = 0;
    frontZ = 0.78;
    rearZ = -0.76;
    driverSeatLocal = new THREE.Vector3(0, 0.48, -0.05);
    exitOffsetLocal = new THREE.Vector3(1.05, 0, 0);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 1.55), paintMat);
    frame.position.set(0, 0.68, 0);
    frame.castShadow = true;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.78), trimMat);
    seat.position.set(0, 0.92, -0.18);
    const handlebar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.06, 0.06), trimMat);
    handlebar.position.set(0, 1.08, 0.52);
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10), headlightMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, 0.94, 0.78);
    fallbackBody.add(frame, seat, handlebar, hl);

    if (config.araVehicle?.deliveryBox) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.48, 0.54), accentMat);
      box.position.set(0, 1.18, -0.68);
      box.castShadow = true;
      fallbackBody.add(box);
    }
  } else if (isDoubleDecker) {
    shadowW = 2.9;
    shadowL = 7.4;
    wheelRadius = 0.48;
    wheelWidth = 0.3;
    trackX = 1.12;
    frontZ = 2.15;
    rearZ = -2.1;
    driverSeatLocal = new THREE.Vector3(-0.65, 1.05, 2.4);
    exitOffsetLocal = new THREE.Vector3(-1.85, 0, 1.4);

    // Lower deck hull
    const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(2.38, 1.75, 6.7), paintMat);
    lowerHull.position.y = 1.32;
    lowerHull.castShadow = true;
    lowerHull.receiveShadow = true;
    fallbackBody.add(lowerHull);

    // Cream London stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.41, 0.22, 6.72), accentMat);
    stripe.position.y = 2.24;
    fallbackBody.add(stripe);

    // Upper deck hull
    const upperHull = new THREE.Mesh(new THREE.BoxGeometry(2.34, 1.55, 6.5), paintMat);
    upperHull.position.y = 3.12;
    upperHull.castShadow = true;
    fallbackBody.add(upperHull);

    // Rounded roof cap
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.18, 6.3), paintMat);
    roof.position.y = 3.95;
    fallbackBody.add(roof);

    // Panoramic window bands (lower + upper)
    const lowerGlass = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.72, 6.2), glassMat);
    lowerGlass.position.y = 1.58;
    const upperGlass = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.72, 6.1), glassMat);
    upperGlass.position.y = 3.18;
    fallbackBody.add(lowerGlass, upperGlass);

    // Destination LED sign
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.28, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x151515, emissive: 0xffb326, emissiveIntensity: 0.75 }),
    );
    sign.position.set(0, 2.48, 3.36);
    fallbackBody.add(sign);

    // Bumpers & lights
    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.28, 0.22), trimMat);
    fBumper.position.set(0, 0.56, 3.38);
    const rBumper = fBumper.clone();
    rBumper.position.z = -3.38;
    fallbackBody.add(fBumper, rBumper);

    [-0.82, 0.82].forEach((x) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.08), headlightMat);
      hl.position.set(x, 0.88, 3.36);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.08), taillightMat);
      tl.position.set(x, 0.92, -3.36);
      fallbackBody.add(hl, tl);
    });
  } else if (isKorope) {
    shadowW = 1.9;
    shadowL = 3.95;
    wheelRadius = 0.3;
    wheelWidth = 0.2;
    trackX = 0.72;
    frontZ = 1.18;
    rearZ = -1.16;
    driverSeatLocal = new THREE.Vector3(0.38, 0.72, 0.85);
    exitOffsetLocal = new THREE.Vector3(1.38, 0, 0.45);

    // Compact Lagos Korope minibus silhouette while real korope-bus.glb loads
    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.92, 3.6), paintMat);
    lowerBody.position.y = 0.78;
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    const upperCabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.68, 3.25), paintMat);
    upperCabin.position.set(0, 1.54, -0.05);
    upperCabin.castShadow = true;
    const windowBand = new THREE.Mesh(new THREE.BoxGeometry(1.53, 0.46, 2.95), glassMat);
    windowBand.position.set(0, 1.52, 0.04);
    fallbackBody.add(lowerBody, upperCabin, windowBand);
  } else if (isDanfo) {
    shadowW = 2.65;
    shadowL = 6.3;
    wheelRadius = 0.42;
    wheelWidth = 0.26;
    trackX = 1.02;
    frontZ = 1.85;
    rearZ = -1.75;
    driverSeatLocal = new THREE.Vector3(0.55, 0.85, 1.7);
    exitOffsetLocal = new THREE.Vector3(1.75, 0, 0.8);

    // Classic Lagos Danfo yellow commuter minibus with twin black horizontal stripes
    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(2.12, 1.15, 5.75), paintMat);
    lowerBody.position.y = 1.02;
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    fallbackBody.add(lowerBody);

    const blackBand1 = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.14, 5.78), accentMat);
    blackBand1.position.y = 0.96;
    const blackBand2 = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.11, 5.78), accentMat);
    blackBand2.position.y = 1.2;
    fallbackBody.add(blackBand1, blackBand2);

    const upperCabin = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.95, 5.3), paintMat);
    upperCabin.position.set(0, 2.02, -0.1);
    upperCabin.castShadow = true;
    fallbackBody.add(upperCabin);

    const windowBand = new THREE.Mesh(new THREE.BoxGeometry(2.07, 0.62, 4.95), glassMat);
    windowBand.position.set(0, 1.98, 0.02);
    fallbackBody.add(windowBand);

    const roofRack = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 3.8), trimMat);
    roofRack.position.set(0, 2.54, -0.2);
    fallbackBody.add(roofRack);

    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.24, 0.2), trimMat);
    fBumper.position.set(0, 0.5, 2.9);
    const rBumper = fBumper.clone();
    rBumper.position.z = -2.9;
    fallbackBody.add(fBumper, rBumper);

    [-0.72, 0.72].forEach((x) => {
      const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 12), headlightMat);
      hl.rotation.x = Math.PI / 2;
      hl.position.set(x, 0.85, 2.88);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.08), taillightMat);
      tl.position.set(x, 0.88, -2.88);
      fallbackBody.add(hl, tl);
    });
  } else if (isSuv) {
    shadowW = 2.55;
    shadowL = 5.3;
    wheelRadius = 0.4;
    wheelWidth = 0.27;
    trackX = 0.98;
    frontZ = 1.52;
    rearZ = -1.48;
    driverSeatLocal = new THREE.Vector3(0.48, 0.72, 0.15);
    exitOffsetLocal = new THREE.Vector3(1.65, 0, 0.15);

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.76, 4.82), paintMat);
    chassis.position.y = 0.82;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    fallbackBody.add(chassis);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.68, 2.9), paintMat);
    cabin.position.set(0, 1.5, -0.32);
    cabin.castShadow = true;
    fallbackBody.add(cabin);

    const greenhouse = new THREE.Mesh(new THREE.BoxGeometry(1.91, 0.5, 2.65), glassMat);
    greenhouse.position.set(0, 1.48, -0.26);
    fallbackBody.add(greenhouse);

    // Roof rails
    [-0.74, 0.74].forEach((x) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 2.4), accentMat);
      rail.position.set(x, 1.88, -0.35);
      fallbackBody.add(rail);
    });

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.34, 0.08), trimMat);
    grille.position.set(0, 0.84, 2.42);
    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.22, 0.2), trimMat);
    fBumper.position.set(0, 0.48, 2.42);
    const rBumper = fBumper.clone();
    rBumper.position.z = -2.42;
    fallbackBody.add(grille, fBumper, rBumper);

    [-0.74, 0.74].forEach((x) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), headlightMat);
      hl.position.set(x, 0.9, 2.42);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.08), taillightMat);
      tl.position.set(x, 0.94, -2.42);
      fallbackBody.add(hl, tl);
    });
  } else {
    // 4-Door Urban Sedan (12+ part composite)
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.6, 4.46), paintMat);
    chassis.position.y = 0.66;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    fallbackBody.add(chassis);

    // Sculpted hood taper
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.16, 1.4), paintMat);
    hood.position.set(0, 0.98, 1.38);
    hood.rotation.x = 0.06;
    fallbackBody.add(hood);

    // Cabin greenhouse
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.56, 2.15), paintMat);
    cabin.position.set(0, 1.2, -0.14);
    cabin.castShadow = true;
    fallbackBody.add(cabin);

    // Sloped front windshield + rear glass + side windows
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.69, 0.42, 1.9), glassMat);
    sideGlass.position.set(0, 1.2, -0.14);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.5, 0.08), glassMat);
    windshield.position.set(0, 1.18, 0.94);
    windshield.rotation.x = -0.46;
    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.48, 0.08), glassMat);
    rearGlass.position.set(0, 1.18, -1.2);
    rearGlass.rotation.x = 0.42;
    fallbackBody.add(sideGlass, windshield, rearGlass);

    // Side mirrors
    [-0.98, 0.98].forEach((x) => {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.14), paintMat);
      mirror.position.set(x, 1.02, 0.65);
      fallbackBody.add(mirror);
    });

    // Grille & bumpers
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.24, 0.08), trimMat);
    grille.position.set(0, 0.64, 2.24);
    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.2, 0.18), trimMat);
    fBumper.position.set(0, 0.4, 2.22);
    const rBumper = fBumper.clone();
    rBumper.position.z = -2.22;
    fallbackBody.add(grille, fBumper, rBumper);

    [-0.68, 0.68].forEach((x) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), headlightMat);
      hl.position.set(x, 0.72, 2.23);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.08), taillightMat);
      tl.position.set(x, 0.76, -2.23);
      fallbackBody.add(hl, tl);
    });
  }

  // Mount articulated fallback wheels (2 for motorcycle, 3 for keke, 4 for cars/buses)
  const wheelPositions: Array<{ x: number; z: number; isFront: boolean }> = isMotorcycle
    ? [
        { x: 0, z: frontZ, isFront: true },
        { x: 0, z: rearZ, isFront: false },
      ]
    : isKeke
      ? [
          { x: 0, z: frontZ, isFront: true },
          { x: trackX, z: rearZ, isFront: false },
          { x: -trackX, z: rearZ, isFront: false },
        ]
      : [
          { x: trackX, z: frontZ, isFront: true },
          { x: -trackX, z: frontZ, isFront: true },
          { x: trackX, z: rearZ, isFront: false },
          { x: -trackX, z: rearZ, isFront: false },
        ];

  for (const wp of wheelPositions) {
    const { pivot, spin } = createWheelAssembly(wheelRadius, wheelWidth);
    pivot.position.set(wp.x, wheelRadius, wp.z);
    fallbackWheelsGroup.add(pivot);
    if (wp.isFront) frontWheelPivots.push(pivot);
    wheelSpinMeshes.push(spin);
  }

  // Ground contact shadow plane
  const shadowGeo = new THREE.PlaneGeometry(shadowW, shadowL);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowMap,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 0.025;
  root.add(shadow);

  return {
    vehicleId: config.vehicleId,
    assetId: config.assetId,
    root,
    bodyGroup,
    fallbackBody,
    fallbackWheelsGroup,
    frontWheelPivots,
    wheelSpinMeshes,
    headlightMat,
    taillightMat,
    driverSeatLocal,
    exitOffsetLocal,
    driveClip: config.araVehicle?.driveClip ?? 'drive_car',
    hasAraModel: false,
    araVehicle: null,
  };
}

/**
 * Hot-swaps a vehicle's visual chassis to a real Ara 3D vehicle GLB while updating
 * the millimeter-aligned driver seat and exit offsets so the Ara driver sits visibly inside.
 */
export function attachAraVehicleToRig(
  rig: VehicleVisualRig,
  araVehicle: LoadedAraVehicle,
): void {
  if (rig.araVehicle) {
    rig.araVehicle.dispose();
    rig.araVehicle = null;
  }
  rig.araVehicle = araVehicle;
  rig.hasAraModel = true;
  rig.fallbackBody.visible = false;
  rig.fallbackWheelsGroup.visible = false;
  rig.driverSeatLocal.copy(araVehicle.driverSeatLocal);
  rig.exitOffsetLocal.copy(araVehicle.exitOffsetLocal);
  rig.bodyGroup.add(araVehicle.scene);
}

/** Swaps the block chassis for a textured vehicle mesh and aligns seat/exit offsets cleanly. */
export function attachStaticBodyMesh(rig: VehicleVisualRig, mesh: THREE.Group): void {
  rig.hasAraModel = true;
  rig.fallbackBody.visible = false;
  rig.fallbackWheelsGroup.visible = false;
  mesh.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mesh);
  if (Number.isFinite(box.max.y) && box.max.y > 0.6) {
    const halfWidth = Math.max(0.65, (box.max.x - box.min.x) * 0.5);
    rig.exitOffsetLocal.set(halfWidth + 0.62, 0, rig.exitOffsetLocal.z);
    if (rig.assetId === 'veh:lagos_korope_v1') {
      rig.driverSeatLocal.set(0.36, Math.min(0.72, box.max.y * 0.38), Math.max(0.55, box.max.z * 0.46));
    }
  }
  rig.bodyGroup.add(mesh);
}
