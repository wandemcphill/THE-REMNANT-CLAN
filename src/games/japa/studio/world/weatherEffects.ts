import * as THREE from 'three';

const HEAT_SHIMMER_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 pos = position;
    // Gentle vertical thermal convection ripple across the air-wave ribbon
    float wave = sin(pos.x * 0.45 + uTime * 2.4) * cos(pos.y * 1.15 - uTime * 3.1);
    pos.z += wave * 0.22 * uIntensity;
    pos.x += sin(pos.y * 1.8 - uTime * 2.8) * 0.14 * uIntensity;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const HEAT_SHIMMER_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    // Rising sinusoidal thermal mirage bands
    float bandA = sin(vUv.y * 22.0 - uTime * 5.2 + sin(vUv.x * 9.0 + uTime * 1.7) * 1.4);
    float bandB = sin(vUv.y * 37.0 - uTime * 7.6 - vUv.x * 6.0);
    float shimmer = 0.5 + 0.5 * (bandA * 0.62 + bandB * 0.38);
    shimmer = smoothstep(0.28, 0.92, shimmer);

    // Soft elliptical fade so ribbon edges never look boxy
    float edgeX = smoothstep(0.0, 0.22, vUv.x) * (1.0 - smoothstep(0.78, 1.0, vUv.x));
    float edgeY = smoothstep(0.0, 0.26, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
    float alpha = shimmer * edgeX * edgeY * uIntensity * 0.23;

    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

function createRadialSoftTexture(
  size: number,
  stops: readonly [number, string][],
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const cy = size * 0.5;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, cx);
    for (const [offset, color] of stops) {
      grad.addColorStop(offset, color);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createFogPuffTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const lobes: readonly [number, number, number, number][] = [
      [0.5, 0.5, 0.46, 0.34],
      [0.36, 0.46, 0.32, 0.24],
      [0.64, 0.52, 0.34, 0.22],
      [0.52, 0.38, 0.28, 0.18],
    ];
    for (const [lx, ly, r, a] of lobes) {
      const grad = ctx.createRadialGradient(
        lx * size,
        ly * size,
        0,
        lx * size,
        ly * size,
        r * size,
      );
      grad.addColorStop(0, `rgba(255,255,255,${a})`);
      grad.addColorStop(0.55, `rgba(235,242,248,${a * 0.45})`);
      grad.addColorStop(1, 'rgba(220,232,242,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface WeatherEffectsUpdateInput {
  dt: number;
  elapsed: number;
  anchorX: number;
  anchorZ: number;
  rainIntensity: number;
  stormIntensity: number;
  fogIntensity: number;
  heatHazeIntensity: number;
  lightningFlash: number;
  windGust: number;
  daylightFactor: number;
  sunsetFactor: number;
  visible: boolean;
}

/**
 * Procedural 3D regional weather particle & shader rig for JAPA:
 * - Lagos Tropical Rainstorm: wind-slanted rain streaks, street splash bursts, & sky sheet-lightning flash
 * - London Fog: drifting layered volumetric mist puffs across street level
 * - Atlanta Heat Haze: rising GLSL thermal mirage ribbons & backlit golden convection dust motes
 */
export class WeatherEffectsSystem {
  public readonly group = new THREE.Group();

  // 1. Tropical rainstorm streaks & ground splash bursts
  private readonly rainCount = 460;
  private readonly rainPositions: Float32Array;
  private readonly rainLines: THREE.LineSegments;
  private readonly rainMat: THREE.LineBasicMaterial;

  private readonly splashCount = 170;
  private readonly splashPositions: Float32Array;
  private readonly splashVelocities: Float32Array;
  private readonly splashAges: Float32Array;
  private readonly splashPoints: THREE.Points;
  private readonly splashMat: THREE.PointsMaterial;
  private readonly splashTex: THREE.CanvasTexture;

  private readonly lightningSheet: THREE.Mesh;
  private readonly lightningMat: THREE.MeshBasicMaterial;

  // 2. London drifting volumetric fog banks
  private readonly fogCount = 96;
  private readonly fogPositions: Float32Array;
  private readonly fogDriftSpeeds: Float32Array;
  private readonly fogPoints: THREE.Points;
  private readonly fogMat: THREE.PointsMaterial;
  private readonly fogTex: THREE.CanvasTexture;

  // 3. Atlanta thermal heat-haze shimmer ribbons & rising backlit dust motes
  private readonly heatShimmerGroup = new THREE.Group();
  private readonly heatShimmerMat: THREE.ShaderMaterial;
  private readonly heatShimmerGeo: THREE.PlaneGeometry;

  private readonly moteCount = 170;
  private readonly motePositions: Float32Array;
  private readonly motePhases: Float32Array;
  private readonly motePoints: THREE.Points;
  private readonly moteMat: THREE.PointsMaterial;
  private readonly moteTex: THREE.CanvasTexture;

  private readonly tmpColorA = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();

  constructor() {
    this.group.name = 'japa:weather_effects';

    // --- 1A. Tropical rain streaks ---
    this.rainPositions = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) {
      const rx = (Math.random() - 0.5) * 42;
      const ry = Math.random() * 19;
      const rz = (Math.random() - 0.5) * 42;
      const idx = i * 6;
      this.rainPositions[idx] = rx + 0.14;
      this.rainPositions[idx + 1] = ry + 0.85;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx;
      this.rainPositions[idx + 4] = ry;
      this.rainPositions[idx + 5] = rz;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xd0e2f6,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    this.group.add(this.rainLines);

    // --- 1B. Rain surface splashes ---
    this.splashPositions = new Float32Array(this.splashCount * 3);
    this.splashVelocities = new Float32Array(this.splashCount * 3);
    this.splashAges = new Float32Array(this.splashCount);
    for (let i = 0; i < this.splashCount; i++) {
      this.resetSplash(i, Math.random());
    }
    const splashGeo = new THREE.BufferGeometry();
    splashGeo.setAttribute('position', new THREE.BufferAttribute(this.splashPositions, 3));
    this.splashTex = createRadialSoftTexture(32, [
      [0, 'rgba(230,244,255,0.95)'],
      [0.45, 'rgba(185,214,242,0.55)'],
      [1, 'rgba(185,214,242,0)'],
    ]);
    this.splashMat = new THREE.PointsMaterial({
      color: 0xd8ecff,
      map: this.splashTex,
      size: 0.34,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.splashPoints = new THREE.Points(splashGeo, this.splashMat);
    this.splashPoints.visible = false;
    this.splashPoints.frustumCulled = false;
    this.group.add(this.splashPoints);

    // --- 1C. Overhead tropical storm sheet-lightning glow ---
    const lightningGeo = new THREE.PlaneGeometry(140, 140);
    this.lightningMat = new THREE.MeshBasicMaterial({
      color: 0xdbeeff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.lightningSheet = new THREE.Mesh(lightningGeo, this.lightningMat);
    this.lightningSheet.rotation.x = Math.PI * 0.5;
    this.lightningSheet.position.y = 32;
    this.lightningSheet.visible = false;
    this.lightningSheet.frustumCulled = false;
    this.group.add(this.lightningSheet);

    // --- 2. London drifting volumetric fog banks ---
    this.fogPositions = new Float32Array(this.fogCount * 3);
    this.fogDriftSpeeds = new Float32Array(this.fogCount);
    for (let i = 0; i < this.fogCount; i++) {
      this.fogPositions[i * 3] = (Math.random() - 0.5) * 56;
      this.fogPositions[i * 3 + 1] = 1.0 + Math.random() * 7.8;
      this.fogPositions[i * 3 + 2] = (Math.random() - 0.5) * 64;
      this.fogDriftSpeeds[i] = 0.65 + Math.random() * 1.15;
    }
    const fogGeo = new THREE.BufferGeometry();
    fogGeo.setAttribute('position', new THREE.BufferAttribute(this.fogPositions, 3));
    this.fogTex = createFogPuffTexture();
    this.fogMat = new THREE.PointsMaterial({
      color: 0xd4dee6,
      map: this.fogTex,
      size: 13.5,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.fogPoints = new THREE.Points(fogGeo, this.fogMat);
    this.fogPoints.visible = false;
    this.fogPoints.frustumCulled = false;
    this.fogPoints.renderOrder = 3;
    this.group.add(this.fogPoints);

    // --- 3A. Atlanta thermal heat-haze shimmer ribbons ---
    this.heatShimmerGeo = new THREE.PlaneGeometry(18, 4.2, 16, 8);
    this.heatShimmerMat = new THREE.ShaderMaterial({
      vertexShader: HEAT_SHIMMER_VERTEX,
      fragmentShader: HEAT_SHIMMER_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0 },
        uColor: { value: new THREE.Color(0xffc978) },
      },
    });
    const ribbonConfigs: readonly { x: number; y: number; z: number; rotY: number; scaleX: number }[] = [
      { x: 0, y: 2.1, z: -12, rotY: 0, scaleX: 1.05 },
      { x: -1.5, y: 2.2, z: -26, rotY: 0.08, scaleX: 1.25 },
      { x: 1.8, y: 2.2, z: 12, rotY: -0.06, scaleX: 1.05 },
      { x: 0, y: 2.3, z: 26, rotY: 0.04, scaleX: 1.25 },
      { x: -7.5, y: 2.0, z: -4, rotY: Math.PI * 0.46, scaleX: 1.15 },
      { x: 7.5, y: 2.0, z: 4, rotY: -Math.PI * 0.46, scaleX: 1.15 },
    ];
    for (const cfg of ribbonConfigs) {
      const m = new THREE.Mesh(this.heatShimmerGeo, this.heatShimmerMat);
      m.position.set(cfg.x, cfg.y, cfg.z);
      m.rotation.y = cfg.rotY;
      m.scale.set(cfg.scaleX, 1, 1);
      m.frustumCulled = false;
      m.renderOrder = 4;
      this.heatShimmerGroup.add(m);
    }
    this.heatShimmerGroup.visible = false;
    this.group.add(this.heatShimmerGroup);

    // --- 3B. Atlanta backlit golden thermal dust & pollen motes ---
    this.motePositions = new Float32Array(this.moteCount * 3);
    this.motePhases = new Float32Array(this.moteCount);
    for (let i = 0; i < this.moteCount; i++) {
      this.motePositions[i * 3] = (Math.random() - 0.5) * 34;
      this.motePositions[i * 3 + 1] = 0.4 + Math.random() * 9.5;
      this.motePositions[i * 3 + 2] = (Math.random() - 0.5) * 34;
      this.motePhases[i] = Math.random() * Math.PI * 2;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(this.motePositions, 3));
    this.moteTex = createRadialSoftTexture(32, [
      [0, 'rgba(255,244,205,1)'],
      [0.45, 'rgba(255,200,110,0.72)'],
      [1, 'rgba(255,175,75,0)'],
    ]);
    this.moteMat = new THREE.PointsMaterial({
      color: 0xffd58a,
      map: this.moteTex,
      size: 0.32,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.motePoints = new THREE.Points(moteGeo, this.moteMat);
    this.motePoints.visible = false;
    this.motePoints.frustumCulled = false;
    this.motePoints.renderOrder = 4;
    this.group.add(this.motePoints);
  }

  private resetSplash(i: number, initialAge = 0): void {
    const idx = i * 3;
    this.splashPositions[idx] = (Math.random() - 0.5) * 28;
    this.splashPositions[idx + 1] = 0.08;
    this.splashPositions[idx + 2] = (Math.random() - 0.5) * 28;
    const angle = Math.random() * Math.PI * 2;
    const radial = 0.6 + Math.random() * 1.1;
    this.splashVelocities[idx] = Math.cos(angle) * radial;
    this.splashVelocities[idx + 1] = 1.6 + Math.random() * 1.6;
    this.splashVelocities[idx + 2] = Math.sin(angle) * radial;
    this.splashAges[i] = initialAge * 0.45;
  }

  public update(input: WeatherEffectsUpdateInput): void {
    this.group.visible = input.visible;
    if (!input.visible) return;

    this.group.position.set(input.anchorX, 0, input.anchorZ);
    const dt = Math.min(Math.max(input.dt, 0.001), 0.1);

    // 1. Update Tropical Rainstorm streaks, surface splashes, & lightning glow
    const showRain = input.rainIntensity > 0.03;
    this.rainLines.visible = showRain;
    this.splashPoints.visible = showRain;

    if (showRain) {
      const stormBoost = 0.65 + input.stormIntensity * 0.65;
      const windX = (-1.9 - input.stormIntensity * 3.8 + input.windGust * 1.45) * dt;
      const windZ = (-0.5 - input.stormIntensity * 1.1) * dt;
      const dropSpeed = (22 + input.stormIntensity * 11) * dt;
      const streakLen = 0.72 + input.stormIntensity * 0.48;
      const streakSlantX = 0.16 + input.stormIntensity * 0.24 - input.windGust * 0.06;

      this.rainMat.opacity = (0.48 + input.stormIntensity * 0.24) * input.rainIntensity;
      this.rainMat.color
        .setHex(0xb8cde4)
        .lerp(this.tmpColorA.setHex(0xf2f8ff), input.lightningFlash * 0.75);

      const arr = this.rainPositions;
      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 6;
        let xBottom = arr[idx + 3] + windX;
        let yBottom = arr[idx + 4] - dropSpeed;
        let zBottom = arr[idx + 5] + windZ;

        if (yBottom < 0.04) {
          yBottom = 16 + Math.random() * 4;
          xBottom = (Math.random() - 0.5) * 42;
          zBottom = (Math.random() - 0.5) * 42;
        } else {
          if (xBottom < -21) xBottom += 42;
          else if (xBottom > 21) xBottom -= 42;
          if (zBottom < -21) zBottom += 42;
          else if (zBottom > 21) zBottom -= 42;
        }

        arr[idx] = xBottom + streakSlantX;
        arr[idx + 1] = yBottom + streakLen;
        arr[idx + 2] = zBottom + 0.04;
        arr[idx + 3] = xBottom;
        arr[idx + 4] = yBottom;
        arr[idx + 5] = zBottom;
      }
      (this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

      // Update surface splash droplets
      this.splashMat.opacity = 0.52 * input.rainIntensity * stormBoost;
      const sPos = this.splashPositions;
      const sVel = this.splashVelocities;
      for (let i = 0; i < this.splashCount; i++) {
        this.splashAges[i] += dt * (1.2 + input.stormIntensity * 0.65);
        const idx = i * 3;
        sVel[idx + 1] -= 9.5 * dt;
        sPos[idx] += sVel[idx] * dt;
        sPos[idx + 1] += sVel[idx + 1] * dt;
        sPos[idx + 2] += sVel[idx + 2] * dt;
        if (this.splashAges[i] > 0.42 || sPos[idx + 1] < 0.04) {
          this.resetSplash(i, 0);
        }
      }
      (this.splashPoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }

    const showLightning = input.lightningFlash > 0.04;
    this.lightningSheet.visible = showLightning;
    if (showLightning) {
      this.lightningMat.opacity = input.lightningFlash * 0.34;
    }

    // 2. Update London drifting volumetric fog banks
    const showFog = input.fogIntensity > 0.03;
    this.fogPoints.visible = showFog;
    if (showFog) {
      this.tmpColorA.setHex(0x283649).lerp(this.tmpColorB.setHex(0xd4dde5), input.daylightFactor);
      if (input.sunsetFactor > 0.25) {
        this.tmpColorA.lerp(this.tmpColorB.setHex(0xd6aa8c), input.sunsetFactor * 0.42);
      }
      this.fogMat.color.copy(this.tmpColorA);
      this.fogMat.opacity = 0.44 * input.fogIntensity;

      const fPos = this.fogPositions;
      for (let i = 0; i < this.fogCount; i++) {
        const idx = i * 3;
        const drift = this.fogDriftSpeeds[i] * dt;
        fPos[idx] += drift * 0.55;
        fPos[idx + 1] += Math.sin(input.elapsed * 0.45 + i) * 0.14 * dt;
        fPos[idx + 2] += drift * 0.85;

        if (fPos[idx] > 28) fPos[idx] -= 56;
        if (fPos[idx + 2] > 32) fPos[idx + 2] -= 64;
        if (fPos[idx + 1] < 0.9) fPos[idx + 1] = 0.9;
        if (fPos[idx + 1] > 9.0) fPos[idx + 1] = 9.0;
      }
      (this.fogPoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }

    // 3. Update Atlanta thermal heat-haze shimmer ribbons & rising backlit dust motes
    const showHeat = input.heatHazeIntensity > 0.03;
    this.heatShimmerGroup.visible = showHeat;
    this.motePoints.visible = showHeat;
    if (showHeat) {
      const sunStrength = 0.42 + input.daylightFactor * 0.58;
      this.heatShimmerMat.uniforms.uTime.value = input.elapsed;
      this.heatShimmerMat.uniforms.uIntensity.value = input.heatHazeIntensity * sunStrength;
      this.tmpColorA.setHex(0xffc978).lerp(this.tmpColorB.setHex(0xff8e47), input.sunsetFactor * 0.65);
      this.heatShimmerMat.uniforms.uColor.value.copy(this.tmpColorA);

      this.moteMat.opacity = 0.68 * input.heatHazeIntensity * sunStrength;
      this.moteMat.color.copy(this.tmpColorA);
      const mPos = this.motePositions;
      for (let i = 0; i < this.moteCount; i++) {
        const idx = i * 3;
        const phase = this.motePhases[i];
        mPos[idx] += Math.sin(input.elapsed * 0.9 + phase) * 0.55 * dt;
        mPos[idx + 1] += (0.48 + (i % 5) * 0.12) * dt;
        mPos[idx + 2] += Math.cos(input.elapsed * 0.75 + phase) * 0.45 * dt;
        if (mPos[idx + 1] > 10.2) {
          mPos[idx + 1] = 0.35 + Math.random() * 0.9;
          mPos[idx] = (Math.random() - 0.5) * 34;
          mPos[idx + 2] = (Math.random() - 0.5) * 34;
        }
      }
      (this.motePoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public dispose(): void {
    this.rainLines.geometry.dispose();
    this.rainMat.dispose();
    this.splashPoints.geometry.dispose();
    this.splashMat.dispose();
    this.splashTex.dispose();
    this.lightningSheet.geometry.dispose();
    this.lightningMat.dispose();
    this.fogPoints.geometry.dispose();
    this.fogMat.dispose();
    this.fogTex.dispose();
    this.heatShimmerGeo.dispose();
    this.heatShimmerMat.dispose();
    this.motePoints.geometry.dispose();
    this.moteMat.dispose();
    this.moteTex.dispose();
  }
}
