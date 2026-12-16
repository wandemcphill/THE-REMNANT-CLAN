import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CITY_CATALOGUE,
  VEHICLE_HANDLING_PROFILES,
  getAvailableCities,
  isCityPlayable,
} from '../contracts/cityCatalogue';
import { deserializeSaveState, serializeSaveState } from '../contracts/localHostAdapter';
import { makeBuildingAABB, resolveCircleVsAABBs } from './collision';
import {
  createVehicleState,
  getVehicleGear,
  getVehicleSpeedKmh,
  stepVehiclePhysics,
} from './vehiclePhysics';
import {
  computeEnvironmentAtmosphere,
  computeTimeOfDayState,
  ENVIRONMENT_PRESETS,
  findNearestInteractable,
} from './interactionSystem';

const TEST_BOUNDS = { minX: -50, maxX: 50, minZ: -50, maxZ: 50 };

test('multi-city catalogue exposes Lagos, London, and Atlanta as playable and gates coming_soon cities', () => {
  const available = getAvailableCities();
  const ids = available.map((c) => c.cityId);
  assert.ok(ids.includes('lagos'));
  assert.ok(ids.includes('london'));
  assert.ok(ids.includes('atlanta'));
  assert.equal(isCityPlayable('tokyo'), false);
  assert.ok(CITY_CATALOGUE.length >= 4);
  for (const city of available) {
    assert.ok(city.buildings.length >= 2, `${city.cityId} must have at least 2 enterable buildings`);
    assert.ok(city.vehicles.length >= 2, `${city.cityId} must have at least 2 drivable vehicles`);
  }
});

test('sedan and bus have distinct handling profiles under identical throttle and steering', () => {
  const sedanProfile = VEHICLE_HANDLING_PROFILES.city_sedan;
  const busProfile = VEHICLE_HANDLING_PROFILES.transit_bus;

  let sedan = createVehicleState('s1', 0, 0, 0);
  let bus = createVehicleState('b1', 0, 0, 0);

  for (let i = 0; i < 40; i++) {
    sedan = stepVehiclePhysics(
      sedan,
      { throttle: 1, brakeReverse: 0, steer: 0.7, handbrake: false },
      sedanProfile,
      0.04,
      [],
      TEST_BOUNDS,
    );
    bus = stepVehiclePhysics(
      bus,
      { throttle: 1, brakeReverse: 0, steer: 0.7, handbrake: false },
      busProfile,
      0.04,
      [],
      TEST_BOUNDS,
    );
  }

  assert.ok(sedan.speed > bus.speed + 2, 'sedan should accelerate faster than transit bus');
  assert.ok(Math.abs(sedan.heading) > Math.abs(bus.heading), 'sedan should steer tighter than bus');
  assert.ok(sedan.wheelSpin > 0, 'wheels must rotate forward when driving');
  assert.equal(getVehicleGear(sedan.speed), 'D');
  assert.ok(getVehicleSpeedKmh(sedan.speed) > 20);
});

test('vehicle braking, reverse, and building collision work cleanly', () => {
  const profile = VEHICLE_HANDLING_PROFILES.city_sedan;
  const wall = [makeBuildingAABB('wall_1', 0, 6, 6, 2)];
  let v = createVehicleState('s1', 0, 0, 0);

  // Drive straight into wall
  let hit = false;
  for (let i = 0; i < 60; i++) {
    v = stepVehiclePhysics(
      v,
      { throttle: 1, brakeReverse: 0, steer: 0, handbrake: false },
      profile,
      0.04,
      wall,
      TEST_BOUNDS,
    );
    if (v.collidedLastStep) hit = true;
  }
  assert.equal(hit, true, 'vehicle should collide with building wall');
  assert.ok(v.z < 5, 'vehicle must not tunnel through wall');

  // Reverse away from wall
  for (let i = 0; i < 30; i++) {
    v = stepVehiclePhysics(
      v,
      { throttle: 0, brakeReverse: 1, steer: 0, handbrake: false },
      profile,
      0.04,
      wall,
      TEST_BOUNDS,
    );
  }
  assert.ok(v.speed < -1, 'vehicle should engage reverse');
  assert.equal(getVehicleGear(v.speed), 'R');
});

test('circle-vs-AABB collision pushes player smoothly outside furniture and buildings', () => {
  const sofa = makeBuildingAABB('sofa_01', 0, 0, 2.4, 1.0);
  const res = resolveCircleVsAABBs(0, 0.7, 0.4, [sofa]);
  assert.equal(res.collided, true);
  assert.deepEqual(res.hitIds, ['sofa_01']);
  assert.ok(res.z >= 0.89, 'player should be pushed clear of sofa edge');
});

test('interaction resolver picks nearest within radius and ignores out-of-range objects', () => {
  const interactables = [
    {
      interactionId: 'japa:lagos:door_1',
      type: 'enter_building' as const,
      label: 'Residence',
      actionVerb: 'Enter',
      position: { x: 2, y: 0, z: 0 },
      radius: 2.5,
    },
    {
      interactionId: 'japa:lagos:sofa_1',
      type: 'sit' as const,
      label: 'Sofa',
      actionVerb: 'Sit',
      position: { x: 0.9, y: 0, z: 0 },
      radius: 2.0,
    },
  ];
  const near = findNearestInteractable({ x: 0, y: 0, z: 0 }, interactables);
  assert.equal(near?.interactionId, 'japa:lagos:sofa_1');

  const far = findNearestInteractable({ x: 25, y: 0, z: 25 }, interactables);
  assert.equal(far, null);
});

test('time of day lighting distinguishes midday, sunset, and night cleanly', () => {
  const noon = computeTimeOfDayState(12.5);
  const sunset = computeTimeOfDayState(18.4);
  const night = computeTimeOfDayState(22.5);

  assert.ok(noon.daylightFactor > 0.9);
  assert.equal(noon.nightLightIntensity, 0);
  assert.ok(sunset.sunsetFactor > 0.85);
  assert.equal(night.daylightFactor, 0);
  assert.ok(night.nightLightIntensity > 0.9);
  assert.equal(noon.formattedClock, '12:30');
});

test('save state adapter serializes and validates city availability on reload', () => {
  const validRaw = serializeSaveState({
    schemaVersion: 1,
    trcUserId: 'trc-001',
    playerCharacterId: 'char-001',
    playerName: 'Kemi Adeyemi',
    cityId: 'london',
    districtId: 'london_shoreditch_terrace',
    activeInteriorBuildingId: null,
    position: { x: -4.2, y: 0, z: 11.5 },
    heading: 1.5,
    timeOfDay: 17.5,
    weather: 'rain',
    fogEnabled: true,
    savedAtIso: '2026-12-15T12:00:00.000Z',
  });
  const loaded = deserializeSaveState(validRaw);
  assert.ok(loaded);
  assert.equal(loaded.cityId, 'london');
  assert.equal(loaded.weather, 'rain');
  assert.equal(loaded.fogEnabled, true);
  assert.equal(loaded.position.x, -4.2);

  // Reject unavailable city in tampered save
  const invalidRaw = validRaw.replace('"london"', '"tokyo"');
  assert.equal(deserializeSaveState(invalidRaw), null);
});

test('environment atmosphere handles golden hour sunset, midnight street lighting, fog, and rain wet roads', () => {
  const golden = ENVIRONMENT_PRESETS.find((p) => p.id === 'golden_hour')!;
  const midnight = ENVIRONMENT_PRESETS.find((p) => p.id === 'midnight')!;
  assert.ok(golden && midnight);

  const goldenTod = computeTimeOfDayState(golden.timeOfDay);
  const midnightTod = computeTimeOfDayState(midnight.timeOfDay);

  assert.ok(goldenTod.sunsetFactor > 0.9, 'golden hour should peak sunset factor');
  assert.equal(midnightTod.formattedClock, '00:00');
  assert.equal(midnightTod.nightLightIntensity, 1);

  const clearNoFog = computeEnvironmentAtmosphere({
    daylightFactor: goldenTod.daylightFactor,
    nightLightIntensity: goldenTod.nightLightIntensity,
    baseFogDay: 0.006,
    baseFogNight: 0.009,
    weather: 'clear',
    fogEnabled: false,
  });
  const rainWithFog = computeEnvironmentAtmosphere({
    daylightFactor: midnightTod.daylightFactor,
    nightLightIntensity: midnightTod.nightLightIntensity,
    baseFogDay: 0.006,
    baseFogNight: 0.009,
    weather: 'rain',
    fogEnabled: true,
  });

  assert.ok(rainWithFog.fogDensity > clearNoFog.fogDensity + 0.02, 'dense fog + rain must raise fog density');
  assert.ok(rainWithFog.roadRoughness < clearNoFog.roadRoughness, 'rain should lower road roughness for wet sheen');
  assert.ok(rainWithFog.streetLampPointIntensity >= 30, 'midnight should ignite streetlamps brightly');
});

test('Ara 3D character presets and city NPC assignments all match valid ara3d PRESET_NAMES', async () => {
  const { PRESET_NAMES } = await import('ara3d');
  const { JAPA_PLAYER_ARA_PRESETS, DEFAULT_PLAYER_ARA_PRESET } = await import('../contracts/cityCatalogue');
  const validSet = new Set(PRESET_NAMES);

  assert.ok(validSet.has(DEFAULT_PLAYER_ARA_PRESET), `Default preset "${DEFAULT_PLAYER_ARA_PRESET}" must exist in ara3d`);
  for (const opt of JAPA_PLAYER_ARA_PRESETS) {
    assert.ok(validSet.has(opt.preset), `Player Ara preset "${opt.preset}" must exist in ara3d PRESET_NAMES`);
  }
  for (const city of getAvailableCities()) {
    for (const npc of city.worldCharacters) {
      assert.ok(validSet.has(npc.araPreset), `NPC "${npc.name}" preset "${npc.araPreset}" must exist in ara3d PRESET_NAMES`);
    }
  }
});

test('Ara 3D input resolver handles preset names, ara3dgen.com share links, random seeds, and pose mapping', async () => {
  const { resolveAraCharacterInput, selectAraPoseMode } = await import('../world/araCharacterBridge');

  const preset = resolveAraCharacterInput('The Female Executive');
  assert.equal(preset.kind, 'preset');
  assert.equal(preset.input, 'The Female Executive');

  const fullUrl = resolveAraCharacterInput('https://ara3dgen.com/app/#c=eyJnZW5kZXIiOjB9');
  assert.equal(fullUrl.kind, 'share_url');
  assert.equal(fullUrl.input, 'https://ara3dgen.com/app/#c=eyJnZW5kZXIiOjB9');

  const hashOnly = resolveAraCharacterInput('#c=abc123');
  assert.equal(hashOnly.kind, 'share_url');
  assert.equal(hashOnly.input, 'https://ara3dgen.com/app/#c=abc123');

  const rand = resolveAraCharacterInput('random:777');
  assert.equal(rand.kind, 'random');
  assert.deepEqual(rand.input, { random: 777, name: 'Citizen #777' });

  assert.equal(selectAraPoseMode('idle'), 'locomotion');
  assert.equal(selectAraPoseMode('walk'), 'locomotion');
  assert.equal(selectAraPoseMode('run'), 'locomotion');
  assert.equal(selectAraPoseMode('walk', 'head_load'), 'head_load_locomotion');
  assert.equal(selectAraPoseMode('idle', 'head_load'), 'head_load_locomotion');
  assert.equal(selectAraPoseMode('sit'), 'sit');
  assert.equal(selectAraPoseMode('sleep'), 'sleep');
  assert.equal(selectAraPoseMode('wave'), 'wave');
  assert.equal(selectAraPoseMode('dance_groove'), 'dance_groove');
  assert.equal(selectAraPoseMode('drive'), 'drive');

  // Verify playerCharacterPreset, carryProp, and expression round-trip cleanly through LocalDevHostAdapter
  const saved = deserializeSaveState(
    serializeSaveState({
      schemaVersion: 1,
      trcUserId: 'trc-001',
      playerCharacterId: 'char-001',
      playerName: 'Kemi Adeyemi',
      cityId: 'lagos',
      districtId: 'lagos_vi_waterfront',
      activeInteriorBuildingId: null,
      position: { x: -7.5, y: 0, z: 16 },
      heading: Math.PI,
      timeOfDay: 16.2,
      weather: 'clear',
      fogEnabled: false,
      playerCharacterPreset: 'The Female Executive',
      playerCarryProp: 'head_load',
      playerExpression: 'happy',
      savedAtIso: '2026-12-15T12:00:00.000Z',
    }),
  );
  assert.equal(saved?.playerCharacterPreset, 'The Female Executive');
  assert.equal(saved?.playerCarryProp, 'head_load');
  assert.equal(saved?.playerExpression, 'happy');
});

test('Ara 3D vehicle alignment grounds chassis to y=0 and computes exact driver seat offset', async () => {
  const { computeAraVehicleAlignment } = await import('../world/araVehicleBridge');
  const aligned = computeAraVehicleAlignment(
    { x: -1.1, y: -0.78, z: -2.4 },
    { x: 0.9, y: 1.02, z: 2.0 },
  );

  // Center X is -0.1 => meshOffset.x = +0.1; minY is -0.78 => meshOffset.y = +0.78; centerZ is -0.2 => meshOffset.z = +0.2
  assert.ok(Math.abs(aligned.meshOffset.x - 0.1) < 1e-6);
  assert.ok(Math.abs(aligned.meshOffset.y - 0.78) < 1e-6);
  assert.ok(Math.abs(aligned.meshOffset.z - 0.2) < 1e-6);
  assert.deepEqual(aligned.driverSeatLocal, aligned.meshOffset);
  assert.ok(aligned.size.x > 1.9 && aligned.size.x < 2.1);
  assert.ok(Math.abs(aligned.exitOffsetLocal.x) > 1.5, 'exit offset should place driver clear of vehicle chassis');
});

test('Ara 3D carried props, expressions, animations, and city vehicle specs all match ara3d catalogue', async () => {
  const { ANIMATIONS, EXPRESSIONS, PROPS } = await import('ara3d');
  const {
    JAPA_CARRY_PROP_OPTIONS,
    JAPA_EXPRESSION_OPTIONS,
    JAPA_PLAYER_ARA_PRESETS,
  } = await import('../contracts/cityCatalogue');
  const { NPC_ARA_CLIPS, PLAYER_ARA_CLIPS } = await import('../world/araCharacterBridge');

  assert.ok(JAPA_PLAYER_ARA_PRESETS.length >= 18, 'expected expanded 18+ specialist citizen presets');

  const validCarried = new Set<string>(PROPS.carried);
  for (const opt of JAPA_CARRY_PROP_OPTIONS) {
    if (opt.id === 'default' || opt.id === 'none') continue;
    assert.ok(validCarried.has(opt.id), `Carry prop "${opt.id}" must exist in ara3d PROPS.carried`);
  }

  const validExprs = new Set<string>(EXPRESSIONS);
  for (const opt of JAPA_EXPRESSION_OPTIONS) {
    assert.ok(validExprs.has(opt.id), `Expression "${opt.id}" must exist in ara3d EXPRESSIONS`);
  }

  const validClips = new Set<string>(ANIMATIONS.map((a: { id: string }) => a.id));
  for (const clip of [...PLAYER_ARA_CLIPS, ...NPC_ARA_CLIPS]) {
    assert.ok(validClips.has(clip), `Animation clip "${clip}" must exist in ara3d ANIMATIONS`);
  }

  for (const city of getAvailableCities()) {
    assert.ok(city.vehicles.length >= 3, `${city.cityId} must have at least 3 Ara 3D vehicles`);
    assert.ok(city.worldCharacters.length >= 4, `${city.cityId} must have at least 4 specialist NPCs`);
    for (const v of city.vehicles) {
      assert.ok(v.araVehicle, `Vehicle "${v.displayName}" must define an araVehicle spec`);
      assert.ok(validClips.has(v.araVehicle.driveClip), `Drive clip "${v.araVehicle.driveClip}" must exist in ara3d ANIMATIONS`);
    }
  }
});

test('Keke tricycle and dispatch motorcycle handling profiles accelerate and turn crisply', () => {
  const kekeProfile = VEHICLE_HANDLING_PROFILES.keke_tricycle;
  const motoProfile = VEHICLE_HANDLING_PROFILES.dispatch_motorcycle;
  assert.ok(kekeProfile && motoProfile);

  let keke = createVehicleState('k1', 0, 0, 0);
  let moto = createVehicleState('m1', 0, 0, 0);

  for (let i = 0; i < 30; i++) {
    keke = stepVehiclePhysics(
      keke,
      { throttle: 1, brakeReverse: 0, steer: 0.6, handbrake: false },
      kekeProfile,
      0.04,
      [],
      TEST_BOUNDS,
    );
    moto = stepVehiclePhysics(
      moto,
      { throttle: 1, brakeReverse: 0, steer: 0.6, handbrake: false },
      motoProfile,
      0.04,
      [],
      TEST_BOUNDS,
    );
  }

  assert.ok(moto.speed > keke.speed, 'motorcycle should out-accelerate keke tricycle');
  assert.ok(Math.abs(keke.heading) > 0.3 && Math.abs(moto.heading) > 0.3, 'both vehicles should turn cleanly');
});


