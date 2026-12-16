import * as THREE from 'three';
import { CityLightingPalette } from '../contracts/types';
import { computeTimeOfDayState } from '../sim/interactionSystem';
import { computeSkyGradientPalette } from '../sim/weatherCycle';

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunGlowColor;
  uniform float uSunsetFactor;
  uniform float uSunVisibility;
  varying vec3 vWorldDir;

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = dir.y;
    vec3 col;
    if (h >= 0.0) {
      float t = pow(clamp(h, 0.0, 1.0), 0.62);
      col = mix(uHorizonColor, uZenithColor, t);
    } else {
      float t = pow(clamp(-h * 2.4, 0.0, 1.0), 0.7);
      col = mix(uHorizonColor, uGroundColor, t);
    }

    // Warm atmospheric solar scattering glow near the sun azimuth/elevation
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float halo = pow(sunDot, 10.0) * (0.24 + uSunsetFactor * 0.62) * uSunVisibility;
    float core = pow(sunDot, 110.0) * 0.55 * uSunVisibility;
    col += uSunGlowColor * (halo + core);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Procedural 3D atmospheric sky dome with 3-stop sunset/day/night gradient,
 * glowing solar scattering disc, moon disc, and starfield. Zero external textures.
 */
export class AtmosphereSkyDome {
  public readonly group = new THREE.Group();
  private readonly skyMesh: THREE.Mesh;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly sunMesh: THREE.Mesh;
  private readonly sunMat: THREE.MeshBasicMaterial;
  private readonly moonMesh: THREE.Mesh;
  private readonly moonMat: THREE.MeshBasicMaterial;
  private readonly stars: THREE.Points;
  private readonly starMat: THREE.PointsMaterial;
  private readonly sunDirVec = new THREE.Vector3(0, 1, 0);

  constructor() {
    this.group.name = 'japa:atmosphere_sky_dome';

    // 1. Gradient atmospheric sky dome
    const skyGeo = new THREE.SphereGeometry(148, 24, 16);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenithColor: { value: new THREE.Color(0x6ba6db) },
        uHorizonColor: { value: new THREE.Color(0xcde2f4) },
        uGroundColor: { value: new THREE.Color(0x4c4a45) },
        uSunDir: { value: new THREE.Vector3(0.4, 0.6, -0.6).normalize() },
        uSunGlowColor: { value: new THREE.Color(0xff9c4a) },
        uSunsetFactor: { value: 0.2 },
        uSunVisibility: { value: 1.0 },
      },
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -10;
    this.group.add(this.skyMesh);

    // 2. Solar disc
    const sunGeo = new THREE.CircleGeometry(5.6, 20);
    this.sunMat = new THREE.MeshBasicMaterial({
      color: 0xfff1cc,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      fog: false,
    });
    this.sunMesh = new THREE.Mesh(sunGeo, this.sunMat);
    this.sunMesh.renderOrder = -9;
    this.group.add(this.sunMesh);

    // 3. Lunar disc opposite the sun
    const moonGeo = new THREE.CircleGeometry(3.4, 18);
    this.moonMat = new THREE.MeshBasicMaterial({
      color: 0xdce7f8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.moonMesh = new THREE.Mesh(moonGeo, this.moonMat);
    this.moonMesh.renderOrder = -9;
    this.group.add(this.moonMesh);

    // 4. Deterministic upper-hemisphere starfield for clear midnight skies
    const starCount = 190;
    const starPositions = new Float32Array(starCount * 3);
    let seed = 73191;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < starCount; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(0.14 + rand() * 0.86); // Upper sky hemisphere above buildings
      const r = 138;
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi);
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xeaf2ff,
      size: 1.15,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.stars = new THREE.Points(starGeo, this.starMat);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -9;
    this.group.add(this.stars);
  }

  public update(params: {
    timeOfDay: number;
    lighting: CityLightingPalette;
    rainIntensity: number;
    fogIntensity: number;
    heatHazeIntensity?: number;
    lightningFlash?: number;
    anchorX: number;
    anchorZ: number;
    visible: boolean;
  }): void {
    this.group.visible = params.visible;
    if (!params.visible) return;

    this.group.position.set(params.anchorX, 0, params.anchorZ);

    const heat = params.heatHazeIntensity ?? 0;
    const flash = params.lightningFlash ?? 0;
    const tod = computeTimeOfDayState(params.timeOfDay);
    const sky = computeSkyGradientPalette(
      params.timeOfDay,
      params.lighting,
      params.rainIntensity,
      params.fogIntensity,
      heat,
      flash,
    );

    const elev = tod.sunElevationRad;
    const az = tod.sunAzimuthRad;
    this.sunDirVec.set(
      Math.cos(az) * Math.cos(elev),
      Math.sin(elev),
      Math.sin(az) * Math.cos(elev),
    ).normalize();

    this.skyMat.uniforms.uZenithColor.value.setHex(sky.zenithHex);
    this.skyMat.uniforms.uHorizonColor.value.setHex(sky.horizonHex);
    this.skyMat.uniforms.uGroundColor.value.setHex(sky.groundHex);
    this.skyMat.uniforms.uSunDir.value.copy(this.sunDirVec);
    this.skyMat.uniforms.uSunGlowColor.value.setHex(sky.sunDiscHex);
    this.skyMat.uniforms.uSunsetFactor.value = Math.min(1, tod.sunsetFactor + heat * 0.42);
    this.skyMat.uniforms.uSunVisibility.value = sky.sunDiscOpacity;

    // Position Sun disc & orient toward viewer origin
    const celestialDist = 132;
    this.sunMesh.position.copy(this.sunDirVec).multiplyScalar(celestialDist);
    this.sunMesh.lookAt(params.anchorX, 2, params.anchorZ);
    this.sunMat.color.setHex(sky.sunDiscHex);
    this.sunMat.opacity = sky.sunDiscOpacity;
    this.sunMesh.visible = sky.sunDiscOpacity > 0.03;

    // Position Moon opposite the Sun in the upper sky
    const moonElev = Math.max(0.24, -elev + 0.35);
    const moonAz = az + Math.PI;
    this.moonMesh.position.set(
      Math.cos(moonAz) * Math.cos(moonElev) * celestialDist,
      Math.sin(moonElev) * celestialDist,
      Math.sin(moonAz) * Math.cos(moonElev) * celestialDist,
    );
    this.moonMesh.lookAt(params.anchorX, 2, params.anchorZ);
    this.moonMat.opacity = sky.moonOpacity;
    this.moonMesh.visible = sky.moonOpacity > 0.04;

    this.starMat.opacity = sky.starOpacity;
    this.stars.visible = sky.starOpacity > 0.03;
  }

  public dispose(): void {
    this.skyMesh.geometry.dispose();
    this.skyMat.dispose();
    this.sunMesh.geometry.dispose();
    this.sunMat.dispose();
    this.moonMesh.geometry.dispose();
    this.moonMat.dispose();
    this.stars.geometry.dispose();
    this.starMat.dispose();
  }
}
