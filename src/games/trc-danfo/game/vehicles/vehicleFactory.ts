/**
 * TRC Danfo — Composite 3D Procedural Vehicle Models
 *
 * Distinct multi-part THREE.Group rigs (8-16 parts each) with:
 * - Authentic Keke Napep (3 wheels, curved front cowl, canopy, handlebar, rear bench)
 * - White Korope (7-seater commercial minibus, blue/green Lagos trim, sliding door, cockpit)
 * - Yellow Danfo (classic VW T3/LT boxy Lagos minibus with twin black stripes, sliding door, wipers, full interior)
 * - Lagos Mass Transit Bus (32-seater high-capacity bus)
 * - Traffic AI vehicles (sedans, SUVs, Okada motorcycles, delivery trucks)
 *
 * All pivoted bottom-center flush with y = 0 + soft radial contact shadow.
 */

import * as THREE from 'three';
import type { VehicleClassId } from '../../types';
import type { MaterialLibrary } from '../assets/proceduralMaterials';

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group; // Pitches/rolls on suspension
  wheels: THREE.Object3D[];
  frontWheelPivots: THREE.Object3D[];
  steeringWheel: THREE.Object3D;
  slidingDoor?: THREE.Object3D;
  slidingDoorClosedZ?: number;
  wipers: THREE.Object3D[];
  headlightMeshes: THREE.Mesh[];
  brakeLightMeshes: THREE.Mesh[];
  leftIndicatorMeshes: THREE.Mesh[];
  rightIndicatorMeshes: THREE.Mesh[];
  driverSeatAnchor: THREE.Vector3;
  conductorAnchor: THREE.Vector3;
  passengerSeatAnchors: THREE.Vector3[];
  doorEntryOffset: THREE.Vector3;
  cockpitCameraOffset: THREE.Vector3;
  passengerCameraOffset: THREE.Vector3;
  chaseCameraDistance: number;
  chaseCameraHeight: number;
}

function createWheelMesh(
  radius: number,
  width: number,
  mats: MaterialLibrary,
): THREE.Group {
  const wheel = new THREE.Group();
  const tyre = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 16),
    mats.rubberTyre,
  );
  tyre.rotation.z = Math.PI / 2;
  tyre.castShadow = true;
  wheel.add(tyre);

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.02, 12),
    mats.alloyRim,
  );
  rim.rotation.z = Math.PI / 2;
  wheel.add(rim);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width + 0.05, 8),
    mats.darkChassis,
  );
  hub.rotation.z = Math.PI / 2;
  wheel.add(hub);

  return wheel;
}

function addContactShadow(root: THREE.Group, width: number, length: number, mats: MaterialLibrary) {
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.45, length * 1.25), mats.contactShadow);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  shadow.userData.__trcContactShadow = true;
  root.add(shadow);
}

/**
 * 1. KEKE NAPEP — Authentic 3-wheeled Lagos Bajaji commercial tricycle
 */
function buildKekeNapep(mats: MaterialLibrary): VehicleRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  addContactShadow(root, 1.5, 2.8, mats);

  const wheelRadius = 0.24;
  const wheels: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Object3D[] = [];

  // Single front steered wheel + fork
  const frontPivot = new THREE.Group();
  frontPivot.position.set(0, wheelRadius, 0.98);
  const fWheel = createWheelMesh(wheelRadius, 0.14, mats);
  frontPivot.add(fWheel);
  const mudguard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.36), mats.kekeYellow);
  mudguard.position.set(0, 0.24, 0.04);
  frontPivot.add(mudguard);
  root.add(frontPivot);
  wheels.push(fWheel);
  frontWheelPivots.push(frontPivot);

  // Two rear wheels
  for (const sx of [-0.56, 0.56]) {
    const rw = createWheelMesh(wheelRadius, 0.16, mats);
    rw.position.set(sx, wheelRadius, -0.82);
    root.add(rw);
    wheels.push(rw);
  }

  // Chassis floorboard
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.12, 2.2), mats.darkChassis);
  floor.position.set(0, 0.32, -0.05);
  floor.castShadow = true;
  bodyGroup.add(floor);

  // Rounded front cowl & engine nose
  const frontCowl = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.68, 0.65), mats.kekeYellow);
  frontCowl.position.set(0, 0.72, 0.85);
  frontCowl.castShadow = true;
  bodyGroup.add(frontCowl);

  // Tapered front nose fairing
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.48, 0.62, 12), mats.kekeYellow);
  nose.position.set(0, 0.68, 1.12);
  bodyGroup.add(nose);

  // Side lower body panels (open entry sides authentic to Keke)
  const rearTub = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.72, 1.02), mats.kekeYellow);
  rearTub.position.set(0, 0.72, -0.68);
  rearTub.castShadow = true;
  bodyGroup.add(rearTub);

  // Black bumper & rear trim
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.1, 0.12), mats.chromeTrim);
  frontBumper.position.set(0, 0.36, 1.32);
  bodyGroup.add(frontBumper);

  // Curved windshield frame + glass
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.56, 0.05), mats.vehicleGlass);
  windshield.position.set(0, 1.3, 0.72);
  windshield.rotation.x = -0.18;
  bodyGroup.add(windshield);

  // Steel roof support posts (4 pillars)
  const postGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.74, 8);
  const posts: [number, number][] = [
    [-0.54, 0.65],
    [0.54, 0.65],
    [-0.58, -1.1],
    [0.58, -1.1],
  ];
  for (const [px, pz] of posts) {
    const p = new THREE.Mesh(postGeo, mats.darkChassis);
    p.position.set(px, 1.38, pz);
    bodyGroup.add(p);
  }

  // Iconic green/yellow Keke canvas canopy roof
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.16, 1.98), mats.kekeGreenCanopy);
  canopy.position.set(0, 1.72, -0.18);
  canopy.castShadow = true;
  bodyGroup.add(canopy);

  // Interior: driver seat, dashboard & handlebar steering
  const driverSeat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.44), mats.interiorFabric);
  driverSeat.position.set(0, 0.54, 0.28);
  bodyGroup.add(driverSeat);

  const rearBench = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.28, 0.48), mats.interiorFabric);
  rearBench.position.set(0, 0.58, -0.68);
  bodyGroup.add(rearBench);

  const rearBackrest = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.56, 0.12), mats.interiorFabric);
  rearBackrest.position.set(0, 0.92, -0.92);
  bodyGroup.add(rearBackrest);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0, 0.96, 0.66);
  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.62, 8), mats.chromeTrim);
  handlebar.rotation.z = Math.PI / 2;
  steeringWheel.add(handlebar);
  bodyGroup.add(steeringWheel);

  // Wiper
  const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.36, 0.03), mats.darkChassis);
  wiper.position.set(0, 1.08, 0.78);
  bodyGroup.add(wiper);

  // Headlight & brake lights
  const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 12), mats.headlightOff);
  hl.rotation.x = Math.PI / 2;
  hl.position.set(0, 0.74, 1.38);
  bodyGroup.add(hl);

  const brakeLightMeshes: THREE.Mesh[] = [];
  const leftIndicatorMeshes: THREE.Mesh[] = [];
  const rightIndicatorMeshes: THREE.Mesh[] = [];
  for (const sx of [-0.46, 0.46]) {
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.05), mats.taillightNormal);
    bl.position.set(sx, 0.64, -1.21);
    bodyGroup.add(bl);
    brakeLightMeshes.push(bl);

    const ind = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.06), mats.indicatorAmber);
    ind.position.set(sx * 1.05, 0.76, 1.18);
    bodyGroup.add(ind);
    if (sx < 0) leftIndicatorMeshes.push(ind);
    else rightIndicatorMeshes.push(ind);
  }

  return {
    root,
    bodyGroup,
    wheels,
    frontWheelPivots,
    steeringWheel,
    wipers: [wiper],
    headlightMeshes: [hl],
    brakeLightMeshes,
    leftIndicatorMeshes,
    rightIndicatorMeshes,
    driverSeatAnchor: new THREE.Vector3(0, 0.48, 0.25),
    conductorAnchor: new THREE.Vector3(0.85, 0, -0.3),
    passengerSeatAnchors: [
      new THREE.Vector3(-0.36, 0.56, -0.66),
      new THREE.Vector3(0, 0.56, -0.66),
      new THREE.Vector3(0.36, 0.56, -0.66),
    ],
    doorEntryOffset: new THREE.Vector3(1.15, 0, -0.25),
    cockpitCameraOffset: new THREE.Vector3(0, 1.32, 0.22),
    passengerCameraOffset: new THREE.Vector3(0, 1.28, -0.58),
    chaseCameraDistance: 6.2,
    chaseCameraHeight: 2.8,
  };
}

/**
 * Shared commercial van/minibus helper for White Korope, Yellow Danfo, and Lagos Transit Bus
 */
function buildMinibusChassis(
  spec: {
    width: number;
    height: number;
    length: number;
    wheelRadius: number;
    primaryMat: THREE.Material;
    stripeMat?: THREE.Material;
    isDanfo?: boolean;
    isTransit?: boolean;
    seatRows: number;
  },
  mats: MaterialLibrary,
): VehicleRig {
  const { width, height, length, wheelRadius, primaryMat, stripeMat, isDanfo, isTransit, seatRows } =
    spec;
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  addContactShadow(root, width, length, mats);

  const wheels: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Object3D[] = [];
  const wheelZFront = length * 0.32;
  const wheelZRear = -length * 0.31;
  const wheelX = width * 0.47;

  // Front wheels with steering pivots
  for (const sx of [-wheelX, wheelX]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx, wheelRadius, wheelZFront);
    const w = createWheelMesh(wheelRadius, isTransit ? 0.34 : 0.24, mats);
    pivot.add(w);
    root.add(pivot);
    wheels.push(w);
    frontWheelPivots.push(pivot);
  }
  // Rear wheels
  for (const sx of [-wheelX, wheelX]) {
    const w = createWheelMesh(wheelRadius, isTransit ? 0.36 : 0.25, mats);
    w.position.set(sx, wheelRadius, wheelZRear);
    root.add(w);
    wheels.push(w);
  }

  const floorY = wheelRadius + 0.14;
  const lowerH = (height - floorY) * 0.46;
  const upperH = (height - floorY) * 0.44;

  // Underbody chassis
  const underbody = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.94, 0.16, length * 0.96),
    mats.darkChassis,
  );
  underbody.position.set(0, floorY, 0);
  bodyGroup.add(underbody);

  // Lower hull panels (left, front, rear; right side leaves gap for sliding passenger door)
  const frontLower = new THREE.Mesh(
    new THREE.BoxGeometry(width, lowerH, length * 0.32),
    primaryMat,
  );
  frontLower.position.set(0, floorY + lowerH * 0.5, length * 0.34);
  frontLower.castShadow = true;
  frontLower.receiveShadow = true;
  bodyGroup.add(frontLower);

  const rearLower = new THREE.Mesh(
    new THREE.BoxGeometry(width, lowerH, length * 0.44),
    primaryMat,
  );
  rearLower.position.set(0, floorY + lowerH * 0.5, -length * 0.28);
  rearLower.castShadow = true;
  rearLower.receiveShadow = true;
  bodyGroup.add(rearLower);

  const leftCenterLower = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, lowerH, length * 0.28),
    primaryMat,
  );
  leftCenterLower.position.set(-width * 0.5 + 0.07, floorY + lowerH * 0.5, length * 0.06);
  bodyGroup.add(leftCenterLower);

  // Functional sliding passenger door on right (+X) side
  const doorLength = length * 0.28;
  const slidingDoor = new THREE.Group();
  const doorLower = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, lowerH, doorLength),
    primaryMat,
  );
  doorLower.position.set(0, floorY + lowerH * 0.5, 0);
  slidingDoor.add(doorLower);

  const doorGlass = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, upperH * 0.85, doorLength * 0.86),
    mats.vehicleGlass,
  );
  doorGlass.position.set(0, floorY + lowerH + upperH * 0.46, 0);
  slidingDoor.add(doorGlass);

  if (stripeMat) {
    const doorStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.14, doorLength + 0.01),
      stripeMat,
    );
    doorStripe.position.set(0, floorY + lowerH * 0.62, 0);
    slidingDoor.add(doorStripe);
    if (isDanfo) {
      const doorStripe2 = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.09, doorLength + 0.01),
        stripeMat,
      );
      doorStripe2.position.set(0, floorY + lowerH * 0.34, 0);
      slidingDoor.add(doorStripe2);
    }
  }

  const slidingDoorClosedZ = length * 0.06;
  slidingDoor.position.set(width * 0.5 - 0.04, 0, slidingDoorClosedZ);
  bodyGroup.add(slidingDoor);

  // Iconic twin black stripes for Yellow Danfo (or commercial trim for Korope/Transit)
  if (stripeMat) {
    const stripeFront = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.03, 0.14, length * 0.33),
      stripeMat,
    );
    stripeFront.position.set(0, floorY + lowerH * 0.62, length * 0.34);
    bodyGroup.add(stripeFront);

    const stripeRear = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.03, 0.14, length * 0.45),
      stripeMat,
    );
    stripeRear.position.set(0, floorY + lowerH * 0.62, -length * 0.28);
    bodyGroup.add(stripeRear);

    if (isDanfo) {
      const stripe2F = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.03, 0.09, length * 0.33),
        stripeMat,
      );
      stripe2F.position.set(0, floorY + lowerH * 0.34, length * 0.34);
      bodyGroup.add(stripe2F);

      const stripe2R = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.03, 0.09, length * 0.45),
        stripeMat,
      );
      stripe2R.position.set(0, floorY + lowerH * 0.34, -length * 0.28);
      bodyGroup.add(stripe2R);
    }
  }

  // Window pillars around greenhouse
  const windowY = floorY + lowerH + upperH * 0.5;
  const pillarGeo = new THREE.BoxGeometry(0.1, upperH, 0.12);
  const pillarZCoords = [length * 0.47, length * 0.2, -length * 0.08, -length * 0.47];
  for (const pz of pillarZCoords) {
    for (const sx of [-width * 0.47, width * 0.47]) {
      const pillar = new THREE.Mesh(pillarGeo, primaryMat);
      pillar.position.set(sx, windowY, pz);
      bodyGroup.add(pillar);
    }
  }

  // Translucent windows so interior seating, driver, and passengers are genuinely visible!
  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.88, upperH * 0.88, 0.06),
    mats.vehicleGlass,
  );
  windshield.position.set(0, windowY, length * 0.49);
  windshield.rotation.x = -0.09;
  bodyGroup.add(windshield);

  const rearGlass = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.84, upperH * 0.78, 0.06),
    mats.vehicleGlass,
  );
  rearGlass.position.set(0, windowY, -length * 0.49);
  bodyGroup.add(rearGlass);

  const leftGlass = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, upperH * 0.82, length * 0.86),
    mats.vehicleGlass,
  );
  leftGlass.position.set(-width * 0.48, windowY, 0);
  bodyGroup.add(leftGlass);

  const rightRearGlass = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, upperH * 0.82, length * 0.42),
    mats.vehicleGlass,
  );
  rightRearGlass.position.set(width * 0.48, windowY, -length * 0.26);
  bodyGroup.add(rightRearGlass);

  // Roof cap + authentic Lagos roof rack/vent or AC pods
  const roofY = floorY + lowerH + upperH + 0.08;
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.96, 0.16, length * 0.96),
    primaryMat,
  );
  roof.position.set(0, roofY, 0);
  roof.castShadow = true;
  bodyGroup.add(roof);

  if (isDanfo) {
    // Classic Lagos Danfo roof ventilation scoop, black rail & readable destination route board
    const railL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, length * 0.75), mats.darkChassis);
    railL.position.set(-width * 0.4, roofY + 0.11, -0.1);
    const railR = railL.clone();
    railR.position.x = width * 0.4;
    const routeBoardCanvas = document.createElement('canvas');
    routeBoardCanvas.width = 512;
    routeBoardCanvas.height = 96;
    const rbCtx = routeBoardCanvas.getContext('2d');
    if (rbCtx) {
      rbCtx.fillStyle = '#141820';
      rbCtx.fillRect(0, 0, 512, 96);
      rbCtx.fillStyle = '#f4b806';
      rbCtx.fillRect(0, 0, 512, 10);
      rbCtx.fillRect(0, 86, 512, 10);
      rbCtx.fillStyle = '#f8fafc';
      rbCtx.font = '800 36px "Barlow Condensed", sans-serif';
      rbCtx.textAlign = 'center';
      rbCtx.fillText('OSHODI · IKEJA · AGEGE', 256, 60);
    }
    const rbTex = new THREE.CanvasTexture(routeBoardCanvas);
    rbTex.colorSpace = THREE.SRGBColorSpace;
    const rbMat = new THREE.MeshStandardMaterial({ map: rbTex, roughness: 0.4 });
    const frontRouteBoard = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.24, 0.08), rbMat);
    frontRouteBoard.position.set(0, roofY + 0.02, length * 0.48 + 0.02);
    const rearRouteBoard = frontRouteBoard.clone();
    rearRouteBoard.position.z = -length * 0.48 - 0.02;
    rearRouteBoard.rotation.y = Math.PI;
    bodyGroup.add(railL, railR, frontRouteBoard, rearRouteBoard);
  } else if (isTransit) {
    const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 2.8), mats.koropeWhite);
    acPod.position.set(0, roofY + 0.18, 0.4);
    bodyGroup.add(acPod);
  }

  // Front grille, heavy Lagos steel bumpers, and side mirrors
  const grille = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.76, lowerH * 0.34, 0.08),
    mats.darkChassis,
  );
  grille.position.set(0, floorY + lowerH * 0.48, length * 0.5 + 0.02);
  bodyGroup.add(grille);

  const bumperF = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.08, 0.18, 0.18),
    mats.darkChassis,
  );
  bumperF.position.set(0, floorY + 0.12, length * 0.5 + 0.06);
  bodyGroup.add(bumperF);

  const bumperR = bumperF.clone();
  bumperR.position.z = -length * 0.5 - 0.05;
  bodyGroup.add(bumperR);

  for (const sx of [-1, 1]) {
    const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.04), mats.darkChassis);
    mirrorArm.position.set(sx * (width * 0.5 + 0.08), windowY - 0.12, length * 0.44);
    const mirrorHead = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.12), mats.darkChassis);
    mirrorHead.position.set(sx * (width * 0.5 + 0.18), windowY - 0.12, length * 0.43);
    bodyGroup.add(mirrorArm, mirrorHead);
  }

  // Detailed Interior: Dashboard, Steering Wheel, Driver Seat, Passenger Benches
  const dash = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.88, 0.38, 0.48),
    mats.dashboardPlastic,
  );
  dash.position.set(0, floorY + 0.66, length * 0.37);
  bodyGroup.add(dash);

  // Left-hand drive (Nigerian right-side traffic!)
  const driverX = -width * 0.26;
  const driverZ = length * 0.2;
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(driverX, floorY + 0.82, length * 0.3);
  const wheelTorus = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 8, 16), mats.darkChassis);
  wheelTorus.rotation.x = 0.55;
  steeringWheel.add(wheelTorus);
  const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.03), mats.darkChassis);
  spoke.rotation.x = 0.55;
  steeringWheel.add(spoke);
  bodyGroup.add(steeringWheel);

  const driverSeat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, 0.46), mats.interiorFabric);
  driverSeat.position.set(driverX, floorY + 0.32, driverZ);
  bodyGroup.add(driverSeat);

  const passengerSeatAnchors: THREE.Vector3[] = [];
  const startRowZ = length * 0.04;
  const endRowZ = -length * 0.36;
  for (let r = 0; r < seatRows; r++) {
    const rz = seatRows === 1 ? -0.4 : THREE.MathUtils.lerp(startRowZ, endRowZ, r / (seatRows - 1));
    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.78, 0.24, 0.42),
      mats.interiorFabric,
    );
    bench.position.set(-width * 0.04, floorY + 0.34, rz);
    bodyGroup.add(bench);

    const seatsPerRow = isTransit ? 4 : isDanfo ? 4 : 3;
    for (let s = 0; s < seatsPerRow; s++) {
      const sx = THREE.MathUtils.lerp(-width * 0.32, width * 0.26, s / Math.max(1, seatsPerRow - 1));
      passengerSeatAnchors.push(new THREE.Vector3(sx, floorY + 0.36, rz));
    }
  }

  // Animated windshield wipers
  const wipers: THREE.Object3D[] = [];
  for (const wx of [-width * 0.22, width * 0.16]) {
    const wiperPivot = new THREE.Group();
    wiperPivot.position.set(wx, floorY + lowerH + 0.05, length * 0.51);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.44, 0.03), mats.darkChassis);
    blade.position.y = 0.2;
    wiperPivot.add(blade);
    bodyGroup.add(wiperPivot);
    wipers.push(wiperPivot);
  }

  // Headlights, brake lights & indicators
  const headlightMeshes: THREE.Mesh[] = [];
  const brakeLightMeshes: THREE.Mesh[] = [];
  const leftIndicatorMeshes: THREE.Mesh[] = [];
  const rightIndicatorMeshes: THREE.Mesh[] = [];

  for (const sx of [-width * 0.34, width * 0.34]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.06), mats.headlightOff);
    hl.position.set(sx, floorY + lowerH * 0.52, length * 0.5 + 0.03);
    bodyGroup.add(hl);
    headlightMeshes.push(hl);

    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.06), mats.taillightNormal);
    bl.position.set(sx, floorY + lowerH * 0.48, -length * 0.5 - 0.02);
    bodyGroup.add(bl);
    brakeLightMeshes.push(bl);

    const indF = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.06), mats.indicatorAmber);
    indF.position.set(sx * 1.24, floorY + lowerH * 0.52, length * 0.5 + 0.03);
    bodyGroup.add(indF);
    if (sx < 0) leftIndicatorMeshes.push(indF);
    else rightIndicatorMeshes.push(indF);
  }

  return {
    root,
    bodyGroup,
    wheels,
    frontWheelPivots,
    steeringWheel,
    slidingDoor,
    slidingDoorClosedZ,
    wipers,
    headlightMeshes,
    brakeLightMeshes,
    leftIndicatorMeshes,
    rightIndicatorMeshes,
    driverSeatAnchor: new THREE.Vector3(driverX, floorY + 0.34, driverZ),
    conductorAnchor: new THREE.Vector3(width * 0.42, floorY + 0.06, length * 0.06),
    passengerSeatAnchors,
    doorEntryOffset: new THREE.Vector3(width * 0.5 + 0.85, 0, length * 0.06),
    cockpitCameraOffset: new THREE.Vector3(driverX, floorY + 1.24, isDanfo ? driverZ + 0.85 : driverZ + 0.35),
    passengerCameraOffset: new THREE.Vector3(0.1, floorY + 1.15, -length * 0.16),
    chaseCameraDistance: isTransit ? 11.2 : isDanfo ? 8.2 : 7.0,
    chaseCameraHeight: isTransit ? 4.4 : isDanfo ? 3.5 : 3.1,
  };
}

export function createCommercialVehicleRig(
  classId: VehicleClassId,
  mats: MaterialLibrary,
): VehicleRig {
  switch (classId) {
    case 'keke_napep':
      return buildKekeNapep(mats);
    case 'white_korope':
      return buildMinibusChassis(
        {
          width: 1.66,
          height: 1.96,
          length: 3.72,
          wheelRadius: 0.32,
          primaryMat: mats.koropeWhite,
          stripeMat: mats.koropeTrim,
          seatRows: 2,
        },
        mats,
      );
    case 'yellow_danfo':
      return buildMinibusChassis(
        {
          width: 1.98,
          height: 2.32,
          length: 4.88,
          wheelRadius: 0.38,
          primaryMat: mats.danfoYellow,
          stripeMat: mats.danfoBlackStripe,
          isDanfo: true,
          seatRows: 3,
        },
        mats,
      );
    case 'lagos_transit':
      return buildMinibusChassis(
        {
          width: 2.42,
          height: 2.96,
          length: 8.2,
          wheelRadius: 0.48,
          primaryMat: mats.transitBlue,
          stripeMat: mats.koropeWhite,
          isTransit: true,
          seatRows: 6,
        },
        mats,
      );
  }
}

/**
 * Builds distinct Lagos AI Traffic vehicles (Private sedans, SUVs, commercial Danfo/Korope, Okada motorcycles, trucks)
 */
export function createTrafficVehicleMesh(
  kind: 'sedan' | 'suv' | 'sports' | 'danfo' | 'korope' | 'keke' | 'bus' | 'okada' | 'bicycle' | 'truck',
  colorHex: number,
  mats: MaterialLibrary,
): THREE.Group {
  if (kind === 'danfo') return createCommercialVehicleRig('yellow_danfo', mats).root;
  if (kind === 'korope') return createCommercialVehicleRig('white_korope', mats).root;
  if (kind === 'keke') return createCommercialVehicleRig('keke_napep', mats).root;
  if (kind === 'bus') return createCommercialVehicleRig('lagos_transit', mats).root;

  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.36,
    metalness: 0.25,
  });

  if (kind === 'okada' || kind === 'bicycle') {
    addContactShadow(g, 0.8, 1.9, mats);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.45, 1.45), paint);
    frame.position.set(0, 0.56, 0);
    g.add(frame);
    const fw = createWheelMesh(0.28, 0.1, mats);
    fw.position.set(0, 0.28, 0.65);
    const rw = createWheelMesh(0.28, 0.12, mats);
    rw.position.set(0, 0.28, -0.62);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.05), mats.chromeTrim);
    bar.position.set(0, 0.96, 0.42);
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.08), mats.headlightOn);
    hl.position.set(0, 0.86, 0.68);
    g.add(fw, rw, bar, hl);
    return g;
  }

  const isTruck = kind === 'truck';
  const isSuv = kind === 'suv';
  const w = isTruck ? 2.3 : isSuv ? 1.92 : 1.78;
  const len = isTruck ? 6.4 : isSuv ? 4.5 : 4.25;
  const hLower = isTruck ? 0.95 : isSuv ? 0.66 : 0.52;
  const wheelR = isTruck ? 0.46 : isSuv ? 0.36 : 0.31;

  addContactShadow(g, w, len, mats);

  const lower = new THREE.Mesh(new THREE.BoxGeometry(w, hLower, len), paint);
  lower.position.set(0, wheelR + hLower * 0.5, 0);
  lower.castShadow = true;
  g.add(lower);

  if (isTruck) {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 1.1, 1.8), paint);
    cab.position.set(0, wheelR + hLower + 0.55, len * 0.32);
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(w, 1.85, len * 0.66), mats.koropeWhite);
    cargo.position.set(0, wheelR + hLower + 0.92, -len * 0.16);
    g.add(cab, cargo);
  } else {
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.86, isSuv ? 0.64 : 0.52, len * (isSuv ? 0.62 : 0.5)),
      paint,
    );
    cabin.position.set(0, wheelR + hLower + (isSuv ? 0.32 : 0.25), -0.15);
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.88, isSuv ? 0.48 : 0.38, len * (isSuv ? 0.56 : 0.44)),
      mats.vehicleGlass,
    );
    glass.position.copy(cabin.position);
    g.add(cabin, glass);
  }

  for (const sx of [-w * 0.47, w * 0.47]) {
    for (const sz of [len * 0.31, -len * 0.31]) {
      const wh = createWheelMesh(wheelR, 0.22, mats);
      wh.position.set(sx, wheelR, sz);
      g.add(wh);
    }
  }

  for (const sx of [-w * 0.34, w * 0.34]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.05), mats.headlightOn);
    hl.position.set(sx, wheelR + hLower * 0.55, len * 0.5 + 0.02);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.05), mats.taillightNormal);
    tl.position.set(sx, wheelR + hLower * 0.55, -len * 0.5 - 0.02);
    g.add(hl, tl);
  }

  return g;
}
