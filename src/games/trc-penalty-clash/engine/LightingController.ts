/**
 * TRC ARENA — PENALTY CLASH
 * Dynamic Time-of-Day (Morning / Day / Night) & Seasonal (Summer / Winter) 3D Lighting Controller
 * Updates real Three.js sky dome, directional sun/floodlights, hemisphere bounce, fog,
 * and subtle non-obstructive winter snowfall particles.
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TRC_PALETTE, type StadiumEnvironmentConfig } from '../types';

export interface BuiltLighting {
  group: THREE.Group;
  setEnvironment: (env: StadiumEnvironmentConfig) => void;
  setOutcomePulse: (active: boolean, outcome?: 'GOAL' | 'SAVE') => void;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

function createSkyTexture(env: StadiumEnvironmentConfig): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);

  if (env.timeOfDay === 'morning') {
    if (env.season === 'winter') {
      grad.addColorStop(0.0, '#2a4168');
      grad.addColorStop(0.4, '#6d88ad');
      grad.addColorStop(0.68, '#d4b8a8');
      grad.addColorStop(0.84, '#f0cda6');
      grad.addColorStop(1.0, '#3a4654');
    } else {
      grad.addColorStop(0.0, '#1f4178');
      grad.addColorStop(0.38, '#4e7eb5');
      grad.addColorStop(0.66, '#e39e68');
      grad.addColorStop(0.82, '#ffd089');
      grad.addColorStop(1.0, '#3e3d3a');
    }
  } else if (env.timeOfDay === 'day') {
    if (env.season === 'winter') {
      grad.addColorStop(0.0, '#4f739e');
      grad.addColorStop(0.45, '#89a8c9');
      grad.addColorStop(0.76, '#c7d8e8');
      grad.addColorStop(1.0, '#6a7c8f');
    } else {
      grad.addColorStop(0.0, '#1864bf');
      grad.addColorStop(0.45, '#4da0eb');
      grad.addColorStop(0.78, '#b6ddf7');
      grad.addColorStop(1.0, '#4f7d64');
    }
  } else {
    // Night
    if (env.season === 'winter') {
      grad.addColorStop(0.0, '#040812');
      grad.addColorStop(0.4, '#0c1729');
      grad.addColorStop(0.72, '#1a2c47');
      grad.addColorStop(1.0, '#090e18');
    } else {
      grad.addColorStop(0.0, '#04060d');
      grad.addColorStop(0.38, '#091020');
      grad.addColorStop(0.7, '#152038');
      grad.addColorStop(1.0, '#080b12');
    }
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildStadiumLighting(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  lowData: boolean,
  isSoftwareGl: boolean,
  initialEnv: StadiumEnvironmentConfig = { timeOfDay: 'night', season: 'summer' },
): BuiltLighting {
  const group = new THREE.Group();
  group.name = 'TRCStadiumLighting';
  const disposables: { dispose: () => void }[] = [];

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envRT = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.68;
  roomEnv.dispose();
  pmrem.dispose();
  disposables.push(envRT);

  // Sky Dome
  let currentSkyTex = createSkyTexture(initialEnv);
  const skyGeo = new THREE.SphereGeometry(220, 24, 16);
  const skyMat = new THREE.MeshBasicMaterial({
    map: currentSkyTex,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.name = 'StadiumSkyDome';
  group.add(skyMesh);
  disposables.push(skyGeo, skyMat);

  // Lights
  const hemi = new THREE.HemisphereLight(0xb9d0ff, 0x1e4028, 0.95);
  hemi.position.set(0, 40, 0);
  group.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xf6f9ff, 2.35);
  keyLight.position.set(-22, 32, 24);
  keyLight.target.position.set(0, 1.0, 5.5);
  if (!isSoftwareGl && !lowData) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 6;
    keyLight.shadow.camera.far = 85;
    keyLight.shadow.camera.left = -18;
    keyLight.shadow.camera.right = 18;
    keyLight.shadow.camera.top = 18;
    keyLight.shadow.camera.bottom = -14;
    keyLight.shadow.bias = -0.0005;
  }
  group.add(keyLight, keyLight.target);

  const fillLight = new THREE.DirectionalLight(0xdce8ff, 1.3);
  fillLight.position.set(24, 26, 18);
  fillLight.target.position.set(0, 1.2, 4.0);
  group.add(fillLight, fillLight.target);

  const rimLight = new THREE.DirectionalLight(0xfff1d6, 1.05);
  rimLight.position.set(0, 16, -24);
  rimLight.target.position.set(0, 1.4, 2.0);
  group.add(rimLight, rimLight.target);

  const goalMouthLight = new THREE.PointLight(0xfff6e5, 16, 22, 1.5);
  goalMouthLight.position.set(0, 5.4, 1.4);
  group.add(goalMouthLight);

  const spotLight = new THREE.PointLight(0xf5f9ff, 14, 20, 1.5);
  spotLight.position.set(0, 5.8, 11.4);
  group.add(spotLight);

  // Subtle non-obstructive winter snowfall particles (placed gently around outer upper pitch/stands)
  const snowCount = lowData ? 160 : 380;
  const snowPositions = new Float32Array(snowCount * 3);
  let seed = 7771;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < snowCount; i++) {
    snowPositions[i * 3] = (nextRand() - 0.5) * 44;
    snowPositions[i * 3 + 1] = 2.6 + nextRand() * 18;
    snowPositions[i * 3 + 2] = -8 + nextRand() * 34;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  const snowMat = new THREE.PointsMaterial({
    color: 0xeaf4ff,
    size: 0.12,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.visible = initialEnv.season === 'winter';
  group.add(snowPoints);
  disposables.push(snowGeo, snowMat);

  let currentEnv: StadiumEnvironmentConfig = { ...initialEnv };
  let pulseMode: 'none' | 'GOAL' | 'SAVE' = 'none';

  const applyEnvironment = (env: StadiumEnvironmentConfig) => {
    currentEnv = { ...env };
    const nextTex = createSkyTexture(env);
    skyMat.map = nextTex;
    skyMat.needsUpdate = true;
    currentSkyTex.dispose();
    currentSkyTex = nextTex;

    const isWinter = env.season === 'winter';
    snowPoints.visible = isWinter;

    if (env.timeOfDay === 'morning') {
      scene.background = new THREE.Color(isWinter ? '#5d7391' : '#8098b8');
      scene.fog = new THREE.FogExp2(isWinter ? '#899fb8' : '#b89f8e', lowData ? 0.004 : 0.0052);
      hemi.color.setHex(isWinter ? 0xd0e2f7 : 0xffe4c4);
      hemi.groundColor.setHex(isWinter ? 0x2c4238 : 0x2c5230);
      hemi.intensity = 1.15;
      keyLight.color.setHex(isWinter ? 0xffe9d2 : 0xffd09c);
      keyLight.position.set(-34, 15, 22); // Low sunrise angle casting warm natural shadows
      keyLight.intensity = 2.6;
      fillLight.color.setHex(0xb8d4f4);
      fillLight.intensity = 1.0;
      rimLight.color.setHex(0xffe1b8);
      rimLight.intensity = 1.1;
      goalMouthLight.intensity = 6;
      spotLight.intensity = 5;
      scene.environmentIntensity = 0.78;
      renderer.toneMappingExposure = 1.08;
    } else if (env.timeOfDay === 'day') {
      scene.background = new THREE.Color(isWinter ? '#7d9ab8' : '#58a0df');
      scene.fog = new THREE.FogExp2(isWinter ? '#9fb5cc' : '#94c5e8', lowData ? 0.003 : 0.0042);
      hemi.color.setHex(isWinter ? 0xdfeafa : 0xd6ecff);
      hemi.groundColor.setHex(isWinter ? 0x2f4d3b : 0x2b6132);
      hemi.intensity = 1.3;
      keyLight.color.setHex(isWinter ? 0xf2f7ff : 0xfff8ea);
      keyLight.position.set(-18, 42, 20); // High bright daylight sun
      keyLight.intensity = 2.75;
      fillLight.color.setHex(0xd4e8ff);
      fillLight.intensity = 1.15;
      rimLight.color.setHex(0xffffff);
      rimLight.intensity = 0.85;
      goalMouthLight.intensity = 2;
      spotLight.intensity = 2;
      scene.environmentIntensity = 0.88;
      renderer.toneMappingExposure = 1.04;
    } else {
      // Night floodlit stadium
      scene.background = new THREE.Color(isWinter ? '#060c18' : '#070a12');
      scene.fog = new THREE.FogExp2(isWinter ? '#101d33' : '#0b1120', lowData ? 0.0052 : 0.0065);
      hemi.color.setHex(isWinter ? 0xa9c8f2 : 0xb9d0ff);
      hemi.groundColor.setHex(isWinter ? 0x193129 : 0x1b3a24);
      hemi.intensity = 0.96;
      keyLight.color.setHex(isWinter ? 0xe5f0ff : 0xf6f9ff);
      keyLight.position.set(-22, 32, 24);
      keyLight.intensity = 2.4;
      fillLight.color.setHex(isWinter ? 0xc2daf8 : 0xdce8ff);
      fillLight.intensity = 1.35;
      rimLight.color.setHex(0xfff1d6);
      rimLight.intensity = 1.1;
      goalMouthLight.intensity = 18;
      spotLight.intensity = 16;
      scene.environmentIntensity = 0.68;
      renderer.toneMappingExposure = 1.12;
    }
  };

  applyEnvironment(initialEnv);

  return {
    group,
    setEnvironment: (env) => {
      if (env.timeOfDay === currentEnv.timeOfDay && env.season === currentEnv.season) return;
      applyEnvironment(env);
    },
    setOutcomePulse: (active, outcome) => {
      if (!active) {
        pulseMode = 'none';
        goalMouthLight.color.setHex(0xfff6e5);
        goalMouthLight.intensity = currentEnv.timeOfDay === 'night' ? 18 : 6;
      } else if (outcome === 'SAVE') {
        pulseMode = 'SAVE';
        goalMouthLight.color.set(TRC_PALETTE.emerald);
      } else {
        pulseMode = 'GOAL';
        goalMouthLight.color.set(TRC_PALETTE.royalGold);
      }
    },
    update: (dt, elapsed) => {
      if (pulseMode === 'GOAL') {
        goalMouthLight.intensity = 24 + Math.sin(elapsed * 14) * 10;
      } else if (pulseMode === 'SAVE') {
        goalMouthLight.intensity = 22 + Math.sin(elapsed * 10) * 8;
      }

      if (snowPoints.visible) {
        const pos = snowGeo.attributes.position as THREE.BufferAttribute;
        const arr = pos.array as Float32Array;
        const fall = Math.min(0.1, dt) * 1.65;
        for (let i = 0; i < snowCount; i++) {
          arr[i * 3] += Math.sin(elapsed * 0.9 + i) * dt * 0.28;
          arr[i * 3 + 1] -= fall;
          if (arr[i * 3 + 1] < 2.2) {
            arr[i * 3 + 1] = 19.5;
          }
        }
        pos.needsUpdate = true;
      }
    },
    dispose: () => {
      scene.environment = null;
      currentSkyTex.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
