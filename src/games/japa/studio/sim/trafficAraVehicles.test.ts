import { test } from 'vitest';
import assert from './vitestAssert';
import * as THREE from 'three';
import { CITY_CATALOGUE, VEHICLE_HANDLING_PROFILES } from '../contracts/cityCatalogue';
import { AraVehicleSpec } from '../contracts/types';
import { getTrafficFleet } from './trafficCirculation';
import {
  AraVehiclePrototypeCache,
  getAraVehicleCacheKey,
  resolveTrafficAraVehicleSpec,
  resolveVehicleHandlingProfileId,
} from './trafficAraSpecs';
import {
  buildAraVehiclePrototypeFromScene,
  cloneAraVehiclePrototype,
} from '../world/araVehicleBridge';
import { attachAraVehicleToRig, createVehicleRig } from '../world/vehicles';
import { disposeTrafficSubtree } from '../world/trafficManager';

test('resolveVehicleHandlingProfileId selects matching handling profile from assetId', () => {
  assert.equal(resolveVehicleHandlingProfileId('veh:lagos_danfo_v1'), 'transit_bus');
  assert.equal(resolveVehicleHandlingProfileId('veh:london_doubledecker_v1'), 'transit_bus');
  assert.equal(resolveVehicleHandlingProfileId('veh:us_suv_v1'), 'urban_suv');
  assert.equal(resolveVehicleHandlingProfileId('veh:lagos_keke_v1'), 'keke_tricycle');
  assert.equal(resolveVehicleHandlingProfileId('veh:dispatch_moto_v1'), 'dispatch_motorcycle');
  assert.equal(resolveVehicleHandlingProfileId('veh:sedan_city_v1'), 'city_sedan');
  assert.equal(resolveVehicleHandlingProfileId('veh:unknown_future_v1'), 'city_sedan');

  for (const cityId of ['lagos', 'london', 'atlanta'] as const) {
    for (const tpl of getTrafficFleet(cityId)) {
      const profileId = resolveVehicleHandlingProfileId(tpl.assetId);
      assert.ok(
        profileId in VEHICLE_HANDLING_PROFILES,
        `Profile ${profileId} for ${tpl.templateId} (${tpl.assetId}) must exist in VEHICLE_HANDLING_PROFILES`,
      );
    }
  }
});

test('resolveTrafficAraVehicleSpec maps all traffic templates across Lagos, London, and Atlanta to drivable Ara equivalents', () => {
  const lagosFleet = getTrafficFleet('lagos');
  const londonFleet = getTrafficFleet('london');
  const atlantaFleet = getTrafficFleet('atlanta');

  const byId = (
    fleet: ReturnType<typeof getTrafficFleet>,
    templateId: string,
  ) => {
    const found = fleet.find((t) => t.templateId === templateId);
    assert.ok(found, `Expected template ${templateId}`);
    return found;
  };

  // Lagos Danfo matches drivable Lagos Danfo cache key exactly
  const danfoSpec = resolveTrafficAraVehicleSpec({
    cityId: 'lagos',
    ...byId(lagosFleet, 'lagos_danfo'),
  });
  assert.equal(danfoSpec.vehicle, 'suv');
  assert.equal(danfoSpec.body, 'danfo');
  assert.equal(danfoSpec.color, '#f2c22e');
  assert.equal(danfoSpec.accentColor, '#1b1b1b');
  assert.equal(danfoSpec.driveClip, 'drive_suv');
  const lagosCity = CITY_CATALOGUE.find((c) => c.cityId === 'lagos')!;
  const drivableDanfo = lagosCity.vehicles.find((v) => v.vehicleId === 'lagos_danfo_01')!;
  assert.equal(
    getAraVehicleCacheKey(danfoSpec),
    getAraVehicleCacheKey(drivableDanfo.araVehicle!),
    'Traffic Danfo should share cache key with drivable Lagos Danfo',
  );

  // Lagos Keke Napep
  const kekeSpec = resolveTrafficAraVehicleSpec({
    cityId: 'lagos',
    ...byId(lagosFleet, 'lagos_keke'),
  });
  assert.equal(kekeSpec.vehicle, 'motorcycle');
  assert.equal(kekeSpec.body, 'keke');
  assert.equal(kekeSpec.driveClip, 'ride_motorcycle');

  // London Red Bus matches drivable Route 38 Red Bus cache key exactly
  const busSpec = resolveTrafficAraVehicleSpec({
    cityId: 'london',
    ...byId(londonFleet, 'london_red_bus'),
  });
  assert.equal(busSpec.vehicle, 'suv');
  assert.equal(busSpec.body, 'bus');
  assert.equal(busSpec.color, '#b82222');
  assert.equal(busSpec.accentColor, '#e6dfd3');
  const londonCity = CITY_CATALOGUE.find((c) => c.cityId === 'london')!;
  const drivableBus = londonCity.vehicles.find((v) => v.vehicleId === 'london_bus_01')!;
  assert.equal(
    getAraVehicleCacheKey(busSpec),
    getAraVehicleCacheKey(drivableBus.araVehicle!),
    'Traffic London Red Bus should share cache key with drivable Route 38 Red Bus',
  );

  // London Black Cab & Shoreditch Saloon
  const cabSpec = resolveTrafficAraVehicleSpec({
    cityId: 'london',
    ...byId(londonFleet, 'london_black_cab'),
  });
  assert.equal(cabSpec.vehicle, 'sports_car');
  assert.equal(cabSpec.body, 'saloon');
  assert.equal(cabSpec.livery, 'taxi');
  assert.equal(cabSpec.driveClip, 'drive_sports_car');

  const saloonSpec = resolveTrafficAraVehicleSpec({
    cityId: 'london',
    ...byId(londonFleet, 'london_saloon_green'),
  });
  assert.equal(saloonSpec.vehicle, 'sports_car');
  assert.equal(saloonSpec.body, 'saloon');
  assert.equal(saloonSpec.livery, undefined);

  // Atlanta Peachtree Muscle Coupe, Rideshare Sedan, and SUV
  const muscleSpec = resolveTrafficAraVehicleSpec({
    cityId: 'atlanta',
    ...byId(atlantaFleet, 'atlanta_sedan_crimson'),
  });
  assert.equal(muscleSpec.vehicle, 'sports_car');
  assert.equal(muscleSpec.body, 'muscle');
  assert.equal(muscleSpec.variant, 'sport');
  assert.equal(muscleSpec.livery, 'stripes');
  assert.equal(muscleSpec.driveClip, 'drive_sports_car');

  const pearlSedanSpec = resolveTrafficAraVehicleSpec({
    cityId: 'atlanta',
    ...byId(atlantaFleet, 'atlanta_sedan_pearl'),
  });
  assert.equal(pearlSedanSpec.vehicle, 'car');
  assert.equal(pearlSedanSpec.body, undefined);

  const suvSpec = resolveTrafficAraVehicleSpec({
    cityId: 'atlanta',
    ...byId(atlantaFleet, 'atlanta_suv_navy'),
  });
  assert.equal(suvSpec.vehicle, 'suv');
  assert.equal(suvSpec.body, undefined);
  assert.equal(suvSpec.driveClip, 'drive_suv');
});

test('AraVehiclePrototypeCache builds each spec once, clones per caller, and caps concurrent builds', async () => {
  let active = 0;
  let peakActive = 0;
  const buildCounts = new Map<string, number>();

  const cache = new AraVehiclePrototypeCache<{ id: string }, { cloneId: number; protoId: string }, number>({
    maxConcurrentBuilds: 2,
    buildPrototype: async (spec) => {
      active++;
      peakActive = Math.max(peakActive, active);
      const key = getAraVehicleCacheKey(spec);
      buildCounts.set(key, (buildCounts.get(key) ?? 0) + 1);
      await new Promise((resolve) => setTimeout(resolve, 15));
      active--;
      return { id: key };
    },
    clonePrototype: (proto, _spec, instanceTag) => ({
      cloneId: instanceTag,
      protoId: proto.id,
    }),
  });

  const danfo: AraVehicleSpec = {
    vehicle: 'suv',
    body: 'danfo',
    color: '#f2c22e',
    accentColor: '#1b1b1b',
    driveClip: 'drive_suv',
  };
  const bus: AraVehicleSpec = {
    vehicle: 'suv',
    body: 'bus',
    color: '#b82222',
    accentColor: '#e6dfd3',
    driveClip: 'drive_suv',
  };
  const keke: AraVehicleSpec = {
    vehicle: 'motorcycle',
    body: 'keke',
    color: '#2c8a4b',
    accentColor: '#f2c22e',
    driveClip: 'ride_motorcycle',
  };
  const cab: AraVehicleSpec = {
    vehicle: 'sports_car',
    body: 'saloon',
    color: '#1a1e24',
    accentColor: '#c9d0d8',
    livery: 'taxi',
    driveClip: 'drive_sports_car',
  };
  const muscle: AraVehicleSpec = {
    vehicle: 'sports_car',
    body: 'muscle',
    color: '#a42b26',
    accentColor: '#1d2026',
    variant: 'sport',
    livery: 'stripes',
    driveClip: 'drive_sports_car',
  };

  // Fire 8 concurrent requests across 5 unique specs (3 duplicate Danfos + 2 duplicate Buses)
  const clones = await Promise.all([
    cache.acquireClone(danfo, 1),
    cache.acquireClone(danfo, 2),
    cache.acquireClone(bus, 3),
    cache.acquireClone(keke, 4),
    cache.acquireClone(cab, 5),
    cache.acquireClone(muscle, 6),
    cache.acquireClone(bus, 7),
    cache.acquireClone(danfo, 8),
  ]);

  assert.equal(cache.size, 5, 'Should cache exactly 5 unique vehicle prototypes');
  assert.equal(peakActive, 2, 'Concurrent builds must never exceed maxConcurrentBuilds (2)');
  assert.equal(cache.inFlightBuilds, 0);
  assert.equal(cache.queuedBuilds, 0);

  for (const [key, count] of buildCounts.entries()) {
    assert.equal(count, 1, `Spec ${key} must be built exactly once, got ${count}`);
  }

  // Duplicate callers receive distinct clone instances backed by the same prototype
  assert.notEqual(clones[0], clones[1]);
  assert.equal(clones[0].protoId, clones[1].protoId);
  assert.equal(clones[0].cloneId, 1);
  assert.equal(clones[1].cloneId, 2);

  // Subsequent request hits cache immediately with zero extra builds
  const laterDanfo = await cache.acquireClone(danfo, 99);
  assert.equal(laterDanfo.protoId, clones[0].protoId);
  assert.equal(buildCounts.get(getAraVehicleCacheKey(danfo)), 1);
});

test('cloned Ara vehicle meshes stay outside traffic & district disposal paths while procedural fallbacks dispose cleanly', () => {
  // Build a real Three.js prototype mesh with disposal counters
  const protoGeo = new THREE.BoxGeometry(1.9, 1.5, 4.2);
  const protoMat = new THREE.MeshStandardMaterial({ color: 0xf2c22e });
  let protoGeoDisposals = 0;
  let protoMatDisposals = 0;
  const origGeoDispose = protoGeo.dispose.bind(protoGeo);
  const origMatDispose = protoMat.dispose.bind(protoMat);
  protoGeo.dispose = () => {
    protoGeoDisposals++;
    origGeoDispose();
  };
  protoMat.dispose = () => {
    protoMatDisposals++;
    origMatDispose();
  };

  const rawScene = new THREE.Group();
  const bodyMesh = new THREE.Mesh(protoGeo, protoMat);
  bodyMesh.position.set(0, 0.75, 0);
  rawScene.add(bodyMesh);

  const proto = buildAraVehiclePrototypeFromScene(rawScene);
  const spec: AraVehicleSpec = {
    vehicle: 'suv',
    body: 'danfo',
    color: '#f2c22e',
    accentColor: '#1b1b1b',
    driveClip: 'drive_suv',
  };

  const cloneA = cloneAraVehiclePrototype(proto, spec, false);
  const cloneB = cloneAraVehiclePrototype(proto, spec, false);

  assert.notEqual(cloneA.scene, cloneB.scene, 'Each vehicle must receive its own cloned Group');
  assert.equal(cloneA.isSharedPrototypeClone, true);
  assert.equal(cloneA.scene.userData.sharedAssetMesh, true);

  let taggedMeshCount = 0;
  cloneA.scene.traverse((obj) => {
    assert.equal(obj.userData.sharedAssetMesh, true, 'Every cloned node must be tagged sharedAssetMesh');
    if ((obj as THREE.Mesh).isMesh) {
      taggedMeshCount++;
      assert.equal((obj as THREE.Mesh).geometry, protoGeo, 'Clone should share cached prototype geometry');
      assert.equal((obj as THREE.Mesh).material, protoMat, 'Clone should share cached prototype material');
    }
  });
  assert.equal(taggedMeshCount, 1);

  // Mount onto a real procedural rig (instant fallback -> Ara hot-swap)
  const contactShadowTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  const rig = createVehicleRig(
    {
      vehicleId: 'traffic_danfo_1',
      assetId: 'veh:lagos_danfo_v1',
      profileId: resolveVehicleHandlingProfileId('veh:lagos_danfo_v1'),
      displayName: 'Danfo Commuter',
      colorHex: 0xf2c22e,
      accentHex: 0x1b1b1b,
      position: { x: 2, y: 0, z: 10 },
      heading: Math.PI,
      ownershipStatus: 'city_transit',
      araVehicle: spec,
    },
    contactShadowTex,
  );

  // Instant procedural fallback is visible before Ara attaches
  assert.equal(rig.hasAraModel, false);
  assert.equal(rig.fallbackBody.visible, true);

  // Hot-swap to cached Ara clone
  attachAraVehicleToRig(rig, cloneA);
  assert.equal(rig.hasAraModel, true);
  assert.equal(rig.fallbackBody.visible, false);
  assert.equal(cloneA.scene.parent, rig.bodyGroup);

  // Even if district/traffic dispose runs BEFORE detaching cloneA, sharedAssetMesh protects cached GPU buffers
  disposeTrafficSubtree(rig.root);
  cloneA.dispose();

  assert.equal(cloneA.scene.parent, null, 'cloneA.dispose() should detach the clone from its parent rig');
  assert.equal(protoGeoDisposals, 0, 'Cached Ara prototype geometry must NEVER be disposed');
  assert.equal(protoMatDisposals, 0, 'Cached Ara prototype material must NEVER be disposed');

  // Sibling cloneB remains completely intact for other traffic vehicles or future city reloads
  let cloneBValid = false;
  cloneB.scene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      cloneBValid = (obj as THREE.Mesh).geometry === protoGeo && (obj as THREE.Mesh).material === protoMat;
    }
  });
  assert.equal(cloneBValid, true);
  contactShadowTex.dispose();
});
