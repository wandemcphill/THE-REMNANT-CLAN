/**
 * TRC ARENA — PENALTY CLASH
 * Complete 3D Scene Builder (TRC-DANFO Mixamo + Stadium GLB + Procedural Goal, Ball, Lighting & Trophy)
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildFootballPitch, type BuiltPitch } from '../stadium/PitchBuilder';
import { buildNightStadium, type BuiltStadium } from '../stadium/StadiumBuilder';
import { buildFootballGoal, type BuiltGoal } from '../stadium/GoalBuilder';
import { buildStadiumCrowd, type BuiltCrowd } from '../stadium/CrowdBuilder';
import { buildStadiumLighting, type BuiltLighting } from './LightingController';
import { BallController } from './BallController';
import { CameraController } from './CameraController';
import { ShooterCharacter } from '../characters/ShooterCharacter';
import { GoalkeeperCharacter } from '../characters/GoalkeeperCharacter';
import { buildTrophyCeremonyRig, type BuiltTrophyProp } from '../tournaments/TrophyCeremony';
import type { PenaltyClashData } from '../types';

export interface BuiltPenaltyScene {
  renderer: THREE.WebGLRenderer;
  composer: EffectComposer | null;
  scene: THREE.Scene;
  camera: CameraController;
  pitch: BuiltPitch;
  stadium: BuiltStadium;
  goal: BuiltGoal;
  crowd: BuiltCrowd;
  lighting: BuiltLighting;
  ball: BallController;
  shooter: ShooterCharacter;
  goalkeeper: GoalkeeperCharacter;
  trophyCeremony: BuiltTrophyProp;
  isSoftwareGl: boolean;
  renderFrame: () => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    const lose = gl.getExtension('WEBGL_lose_context');
    lose?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

export function buildPenaltyClashScene(
  container: HTMLElement,
  initialData: PenaltyClashData,
  lowData: boolean,
): BuiltPenaltyScene {
  const isSoftwareGl = detectSoftwareWebGL();
  const width = Math.max(1, container.clientWidth || window.innerWidth);
  const height = Math.max(1, container.clientHeight || window.innerHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && !lowData,
    powerPreference: 'high-performance',
    alpha: false,
    stencil: false,
  });
  renderer.setPixelRatio(
    isSoftwareGl ? 1 : lowData ? Math.min(1.25, window.devicePixelRatio) : Math.min(2, window.devicePixelRatio),
  );
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = !isSoftwareGl && !lowData;
  if (renderer.shadowMap.enabled) {
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new CameraController(width / height);

  const lighting = buildStadiumLighting(
    scene,
    renderer,
    lowData,
    isSoftwareGl,
    initialData.environment ?? { timeOfDay: 'night', season: 'summer' },
  );
  const pitch = buildFootballPitch(renderer, lowData);
  const stadium = buildNightStadium(renderer, lowData, isSoftwareGl);
  const goal = buildFootballGoal(renderer, lowData);
  const crowd = buildStadiumCrowd(lowData);
  const ball = new BallController(lowData, initialData.ballSkin ?? 'black_white');
  const shooter = new ShooterCharacter(initialData.shooter);
  const goalkeeper = new GoalkeeperCharacter(initialData.goalkeeper);
  const trophyCeremony = buildTrophyCeremonyRig(lowData);

  scene.add(
    lighting.group,
    pitch.group,
    stadium.group,
    goal.group,
    crowd.group,
    ball.group,
    shooter.group,
    goalkeeper.group,
    trophyCeremony.group,
  );

  let composer: EffectComposer | null = null;
  if (!isSoftwareGl && !lowData) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera.camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.22, 0.55, 0.92);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }

  return {
    renderer,
    composer,
    scene,
    camera,
    pitch,
    stadium,
    goal,
    crowd,
    lighting,
    ball,
    shooter,
    goalkeeper,
    trophyCeremony,
    isSoftwareGl,
    renderFrame: () => {
      if (composer) composer.render();
      else renderer.render(scene, camera.camera);
    },
    resize: (w: number, h: number) => {
      if (w <= 0 || h <= 0) return;
      camera.setAspect(w, h);
      renderer.setSize(w, h, false);
      composer?.setSize(w, h);
    },
    dispose: () => {
      composer?.dispose();
      trophyCeremony.dispose();
      shooter.dispose();
      goalkeeper.dispose();
      ball.dispose();
      goal.dispose();
      crowd.dispose();
      stadium.dispose();
      pitch.dispose();
      lighting.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
