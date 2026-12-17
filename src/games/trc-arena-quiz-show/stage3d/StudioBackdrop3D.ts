import * as THREE from 'three';
import { DemoViewMode, StageFxEvent } from '../types/contracts';

interface CoinParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rotSpeed: number;
  life: number;
  maxLife: number;
}

export class StudioBackdrop3D {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private timer: THREE.Timer;
  private rafId: number | null = null;
  private disposed = false;
  private paused = false;
  private lowData = false;
  private reducedMotion = false;
  private elapsed = 0;

  private targetCamPos = new THREE.Vector3(0, 4.4, 12.2);
  private targetLookAt = new THREE.Vector3(0, 1.8, 0);
  private currentLookAt = new THREE.Vector3(0, 1.8, 0);

  // Subtle pointer parallax (damped, disabled in reducedMotion/lowData)
  private pointerTargetX = 0;
  private pointerTargetY = 0;
  private pointerX = 0;
  private pointerY = 0;

  private kineticRingOuter: THREE.Mesh | null = null;
  private kineticRingInner: THREE.Mesh | null = null;
  private sweepBeams: THREE.Mesh[] = [];
  private floorPools: THREE.Mesh[] = [];
  private dustPoints: THREE.Points | null = null;
  private accentLight: THREE.PointLight | null = null;
  private themeSpotLight: THREE.PointLight | null = null;
  private themeColor = new THREE.Color('#F5C542');
  private accentFlash = 0;
  private lightningLines: THREE.Line[] = [];
  private lightningTimer = 0;
  private giftWaveRing: THREE.Mesh | null = null;
  private giftWaveTimer = 0;

  private coinParticles: CoinParticle[] = [];
  private coinGeo: THREE.CylinderGeometry;
  private coinMat: THREE.MeshStandardMaterial;
  private disposableTextures: THREE.Texture[] = [];

  private resizeHandler: () => void;
  private pointerMoveHandler: (e: PointerEvent) => void;
  private contextLostHandler: (e: Event) => void;
  private contextRestoredHandler: () => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#070709');
    this.scene.fog = new THREE.FogExp2('#070709', 0.032);

    this.camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 80);
    this.camera.position.copy(this.targetCamPos);
    this.camera.lookAt(this.targetLookAt);

    this.timer = new THREE.Timer();

    this.coinGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.04, 12);
    this.coinMat = new THREE.MeshStandardMaterial({
      color: '#F5C542',
      emissive: '#7A5408',
      emissiveIntensity: 0.65,
      metalness: 0.9,
      roughness: 0.22,
    });

    this.initRenderer();
    this.buildStudioStage();

    this.resizeHandler = () => this.resize();
    this.pointerMoveHandler = (e: PointerEvent) => {
      if (this.reducedMotion || this.lowData) return;
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      this.pointerTargetX = Math.max(-1, Math.min(1, nx));
      this.pointerTargetY = Math.max(-1, Math.min(1, ny));
    };
    this.contextLostHandler = (e: Event) => {
      e.preventDefault();
      this.paused = true;
    };
    this.contextRestoredHandler = () => {
      this.paused = false;
    };

    window.addEventListener('resize', this.resizeHandler);
    window.addEventListener('pointermove', this.pointerMoveHandler, { passive: true });
    this.canvas.addEventListener('webglcontextlost', this.contextLostHandler);
    this.canvas.addEventListener('webglcontextrestored', this.contextRestoredHandler);

    this.resize();
    this.startLoop();
  }

  private initRenderer(): void {
    try {
      const renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.2;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      this.renderer = renderer;
    } catch {
      this.renderer = null;
    }
  }

  private createReflectiveFloorTexture(): THREE.CanvasTexture {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(size / 2, size / 2, 24, size / 2, size / 2, size / 2);
      grad.addColorStop(0, '#1B2030');
      grad.addColorStop(0.55, '#0F121B');
      grad.addColorStop(1, '#08090E');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Subtle architectural grid lines
      ctx.strokeStyle = 'rgba(245, 197, 66, 0.08)';
      ctx.lineWidth = 1;
      const step = 32;
      for (let i = 0; i <= size; i += step) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(size, i);
        ctx.stroke();
      }

      // Concentric polished studio sheen rings
      ctx.strokeStyle = 'rgba(245, 197, 66, 0.16)';
      ctx.lineWidth = 2;
      [96, 168, 226].forEach((r) => {
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
        ctx.stroke();
      });
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.disposableTextures.push(tex);
    return tex;
  }

  private createBeamGradientTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
      grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.34)');
      grad.addColorStop(0.8, 'rgba(255, 255, 255, 0.08)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 256);
    }
    const tex = new THREE.CanvasTexture(c);
    this.disposableTextures.push(tex);
    return tex;
  }

  private createFloorPoolTexture(): THREE.CanvasTexture {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.52)');
      grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.16)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(c);
    this.disposableTextures.push(tex);
    return tex;
  }

  private buildStudioStage(): void {
    // Rich multi-point television studio lighting
    const hemi = new THREE.HemisphereLight('#475680', '#0A0B10', 1.45);
    this.scene.add(hemi);

    const keyDir = new THREE.DirectionalLight('#FFE7AD', 2.6);
    keyDir.position.set(6, 13, 9);
    keyDir.castShadow = true;
    keyDir.shadow.mapSize.set(1024, 1024);
    keyDir.shadow.camera.near = 1;
    keyDir.shadow.camera.far = 36;
    const d = 14;
    keyDir.shadow.camera.left = -d;
    keyDir.shadow.camera.right = d;
    keyDir.shadow.camera.top = d;
    keyDir.shadow.camera.bottom = -d;
    this.scene.add(keyDir);

    const rimEmerald = new THREE.PointLight('#2CEAA3', 30, 30, 1.45);
    rimEmerald.position.set(-7.8, 5.6, -3.2);
    this.scene.add(rimEmerald);

    const rimCoral = new THREE.PointLight('#FF4D2E', 26, 28, 1.45);
    rimCoral.position.set(7.8, 5.2, -3.2);
    this.scene.add(rimCoral);

    this.accentLight = new THREE.PointLight('#F5C542', 38, 34, 1.35);
    this.accentLight.position.set(0, 6.6, 2.5);
    this.scene.add(this.accentLight);

    this.themeSpotLight = new THREE.PointLight('#F5C542', 24, 28, 1.5);
    this.themeSpotLight.position.set(0, 3.8, -5.2);
    this.scene.add(this.themeSpotLight);

    // Reflective obsidian hexagonal broadcast deck
    const floorTex = this.createReflectiveFloorTexture();
    const floorMat = new THREE.MeshPhysicalMaterial({
      map: floorTex,
      color: '#141824',
      metalness: 0.86,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(10.2, 11.0, 0.45, 6), floorMat);
    deck.position.set(0, -0.25, -1.5);
    deck.receiveShadow = true;
    this.scene.add(deck);

    // Outer reflective studio apron so wide camera angles stay grounded
    const apronMat = new THREE.MeshStandardMaterial({
      color: '#090B10',
      metalness: 0.78,
      roughness: 0.26,
    });
    const apron = new THREE.Mesh(new THREE.CircleGeometry(24, 32), apronMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(0, -0.47, -2);
    apron.receiveShadow = true;
    this.scene.add(apron);

    // Glowing Royal Gold floor inlay rings
    const goldEmissiveMat = new THREE.MeshStandardMaterial({
      color: '#F5C542',
      emissive: '#F5C542',
      emissiveIntensity: 1.25,
      metalness: 0.88,
      roughness: 0.18,
    });
    const ring1 = new THREE.Mesh(new THREE.RingGeometry(6.2, 6.4, 6), goldEmissiveMat);
    ring1.rotation.x = -Math.PI / 2;
    ring1.position.set(0, 0.012, -1.5);
    this.scene.add(ring1);

    const ring2 = new THREE.Mesh(new THREE.RingGeometry(3.4, 3.55, 6), goldEmissiveMat);
    ring2.rotation.x = -Math.PI / 2;
    ring2.position.set(0, 0.018, -1.5);
    this.scene.add(ring2);

    // Kinetic broadcast arches behind stage
    const archMat = new THREE.MeshStandardMaterial({
      color: '#1A1E2B',
      metalness: 0.9,
      roughness: 0.2,
    });
    this.kineticRingOuter = new THREE.Mesh(
      new THREE.TorusGeometry(7.0, 0.14, 14, 56, Math.PI * 1.22),
      goldEmissiveMat
    );
    this.kineticRingOuter.position.set(0, 2.5, -7.2);
    this.kineticRingOuter.rotation.z = -0.28;
    this.scene.add(this.kineticRingOuter);

    this.kineticRingInner = new THREE.Mesh(
      new THREE.TorusGeometry(5.2, 0.18, 12, 40),
      archMat
    );
    this.kineticRingInner.position.set(0, 2.8, -7.8);
    this.scene.add(this.kineticRingInner);

    // Overhead curved broadcast lighting truss with spotlight housings
    const trussGeo = new THREE.TorusGeometry(8.6, 0.14, 8, 40, Math.PI * 0.72);
    const truss = new THREE.Mesh(trussGeo, archMat);
    truss.position.set(0, 1.4, -4.6);
    truss.rotation.z = Math.PI * 0.14;
    this.scene.add(truss);

    // Metallic studio pillars framing Lagos broadcast stage
    const pillarGeo = new THREE.BoxGeometry(0.68, 12.0, 0.68);
    const pillarStripeGeo = new THREE.BoxGeometry(0.14, 11.2, 0.72);
    const pillarXs = [-9.6, -6.0, 6.0, 9.6];
    pillarXs.forEach((px, idx) => {
      const pillar = new THREE.Mesh(pillarGeo, archMat);
      pillar.position.set(px, 5.4, -8.8 + Math.abs(idx - 1.5) * 0.9);
      pillar.castShadow = true;
      this.scene.add(pillar);

      const stripeMat = new THREE.MeshBasicMaterial({
        color: idx === 1 || idx === 2 ? '#F5C542' : '#2CEAA3',
      });
      const stripe = new THREE.Mesh(pillarStripeGeo, stripeMat);
      stripe.position.copy(pillar.position);
      this.scene.add(stripe);
    });

    // Soft-edged volumetric spotlight cones + synced reflective floor light pools
    const beamTex = this.createBeamGradientTexture();
    const poolTex = this.createFloorPoolTexture();
    const beamColors = ['#F5C542', '#2CEAA3', '#F5C542', '#FF4D2E'];
    const beamXs = [-6.6, -2.4, 2.4, 6.6];
    beamXs.forEach((bx, idx) => {
      const beamGeo = new THREE.ConeGeometry(2.35, 14.0, 20, 1, true);
      const beamMat = new THREE.MeshBasicMaterial({
        color: beamColors[idx],
        alphaMap: beamTex,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(bx, 6.5, -4.5);
      beam.rotation.z = bx * 0.04;
      this.scene.add(beam);
      this.sweepBeams.push(beam);

      // Spotlight fixture head at the top of the beam
      const lamp = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.34, 0.55, 10),
        archMat
      );
      lamp.position.set(bx, 11.8, -4.5);
      this.scene.add(lamp);

      // Floor spotlight pool
      const poolGeo = new THREE.PlaneGeometry(5.2, 5.2);
      const poolMat = new THREE.MeshBasicMaterial({
        color: beamColors[idx],
        alphaMap: poolTex,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const pool = new THREE.Mesh(poolGeo, poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(bx * 0.72, 0.025, -2.6);
      this.scene.add(pool);
      this.floorPools.push(pool);
    });

    // Subtle atmospheric gold dust motes
    const dustCount = 110;
    const positions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      // Deterministic golden-ratio spiral distribution
      const t = i / dustCount;
      const angle = i * 2.3999632;
      const radius = 2.2 + t * 10.0;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = 0.5 + ((i * 7) % 10) * 0.88;
      positions[i * 3 + 2] = Math.sin(angle) * radius - 3.0;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: '#F5C542',
      size: 0.08,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.dustPoints);
  }

  public setViewMode(mode: DemoViewMode): void {
    if (mode === 'contestant') {
      this.targetCamPos.set(0, 3.8, 10.6);
      this.targetLookAt.set(0, 1.9, -1.5);
    } else if (mode === 'spectator') {
      this.targetCamPos.set(0.95, 5.3, 13.8);
      this.targetLookAt.set(0, 1.6, -2.0);
    } else {
      this.targetCamPos.set(-1.4, 4.6, 12.6);
      this.targetLookAt.set(0, 1.7, -1.5);
    }
  }

  public setSettings(lowData: boolean, reducedMotion: boolean): void {
    this.lowData = lowData;
    this.reducedMotion = reducedMotion;
    this.canvas.style.opacity = lowData ? '0.28' : '1';
    if (reducedMotion || lowData) {
      this.pointerTargetX = 0;
      this.pointerTargetY = 0;
    }
    if (this.dustPoints) {
      this.dustPoints.visible = !lowData;
    }
  }

  public triggerFx(event: StageFxEvent): void {
    if (event.type === 'VIEW_CHANGE' && event.accent) {
      this.themeColor.set(event.accent);
      if (this.themeSpotLight) {
        this.themeSpotLight.color.copy(this.themeColor);
      }
    }

    if (this.lowData && this.reducedMotion) return;

    if (event.type === 'BUZZ') {
      this.flashAccent('#FF4D2E', 70);
      this.spawnLightningArcs();
    } else if (event.type === 'CORRECT' || event.type === 'SCORE_BURST') {
      this.flashAccent('#2CEAA3', 64);
      this.spawnGoldCoinBurst(event.type === 'CORRECT' ? 22 : 14);
    } else if (event.type === 'INCORRECT') {
      this.flashAccent('#FF4D2E', 56);
    } else if (event.type === 'GIFT') {
      const accent = event.accent || '#F5C542';
      this.flashAccent(accent, 66);
      this.spawnGoldCoinBurst(18);
      this.spawnGiftWaveRing(accent);
    } else if (event.type === 'REVEAL') {
      this.flashAccent('#F5C542', 56);
    }
  }

  private spawnGiftWaveRing(accentHex: string): void {
    if (this.lowData) return;
    if (this.giftWaveRing) {
      this.scene.remove(this.giftWaveRing);
      this.giftWaveRing.geometry.dispose();
      (this.giftWaveRing.material as THREE.Material).dispose();
      this.giftWaveRing = null;
    }
    const geo = new THREE.TorusGeometry(1.4, 0.09, 12, 48);
    const mat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(geo, mat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.35, -2.0);
    this.scene.add(ring);
    this.giftWaveRing = ring;
    this.giftWaveTimer = 1.15;
  }

  private flashAccent(colorHex: string, intensity: number): void {
    if (!this.accentLight) return;
    this.accentLight.color.set(colorHex);
    this.accentLight.intensity = intensity;
    this.accentFlash = 1.0;
  }

  private spawnGoldCoinBurst(count: number): void {
    if (this.lowData) return;
    const actualCount = this.reducedMotion ? Math.min(6, count) : count;
    for (let i = 0; i < actualCount; i++) {
      const mesh = new THREE.Mesh(this.coinGeo, this.coinMat);
      const angle = (i / actualCount) * Math.PI * 2;
      const spread = 1.2 + (i % 4) * 0.45;
      mesh.position.set(Math.cos(angle) * 0.8, 1.4, -2.0 + Math.sin(angle) * 0.5);
      mesh.rotation.x = Math.PI * 0.5;
      this.scene.add(mesh);

      this.coinParticles.push({
        mesh,
        vx: Math.cos(angle) * spread * 2.1,
        vy: 3.4 + (i % 5) * 0.65,
        vz: Math.sin(angle) * spread * 1.4 + 1.1,
        rotSpeed: 5.5 + (i % 3) * 2.2,
        life: 0,
        maxLife: 1.55,
      });
    }
  }

  private spawnLightningArcs(): void {
    this.clearLightning();
    const arcCount = this.reducedMotion ? 1 : 3;
    const mat = new THREE.LineBasicMaterial({
      color: '#F5C542',
      transparent: true,
      opacity: 0.95,
    });

    for (let a = 0; a < arcCount; a++) {
      const pts: THREE.Vector3[] = [];
      const startX = (a - 1) * 3.6;
      const segments = 9;
      for (let s = 0; s <= segments; s++) {
        const t = s / segments;
        const jag = s === 0 || s === segments ? 0 : (s % 2 === 0 ? 1 : -1) * (0.45 + a * 0.14);
        pts.push(
          new THREE.Vector3(
            startX * (1 - t) + jag,
            8.2 * (1 - t) + 0.4,
            -3.8 + t * 2.4
          )
        );
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(geo, mat);
      this.scene.add(line);
      this.lightningLines.push(line);
    }
    this.lightningTimer = 0.42;
  }

  private clearLightning(): void {
    for (const line of this.lightningLines) {
      this.scene.remove(line);
      line.geometry.dispose();
    }
    this.lightningLines = [];
  }

  public resize(): void {
    if (!this.renderer || this.disposed) return;
    const parent = this.canvas.parentElement;
    const width = Math.max(1, parent ? parent.clientWidth : window.innerWidth);
    const height = Math.max(1, parent ? parent.clientHeight : window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  public step(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    this.elapsed += safeDt;

    const motionScale = this.reducedMotion ? 0.1 : this.lowData ? 0.35 : 1.0;

    // Smooth pointer parallax damping
    const pAlpha = Math.min(1, safeDt * 4.0);
    this.pointerX += (this.pointerTargetX - this.pointerX) * pAlpha;
    this.pointerY += (this.pointerTargetY - this.pointerY) * pAlpha;

    // Smooth studio crane camera interpolation + parallax offset
    const lerpAlpha = Math.min(1, safeDt * 3.2);
    const desiredCamX = this.targetCamPos.x + this.pointerX * 0.65 * motionScale;
    const desiredCamY = this.targetCamPos.y - this.pointerY * 0.32 * motionScale;
    this.camera.position.x += (desiredCamX - this.camera.position.x) * lerpAlpha;
    this.camera.position.y += (desiredCamY - this.camera.position.y) * lerpAlpha;
    this.camera.position.z += (this.targetCamPos.z - this.camera.position.z) * lerpAlpha;
    this.currentLookAt.lerp(this.targetLookAt, lerpAlpha);

    const swayX = Math.sin(this.elapsed * 0.35) * 0.38 * motionScale;
    const swayY = Math.cos(this.elapsed * 0.25) * 0.14 * motionScale;
    this.camera.lookAt(
      this.currentLookAt.x + swayX,
      this.currentLookAt.y + swayY,
      this.currentLookAt.z
    );

    if (this.kineticRingOuter) {
      this.kineticRingOuter.rotation.z = -0.28 + Math.sin(this.elapsed * 0.4) * 0.08 * motionScale;
    }
    if (this.kineticRingInner) {
      this.kineticRingInner.rotation.z += safeDt * 0.18 * motionScale;
    }
    if (this.dustPoints) {
      this.dustPoints.rotation.y += safeDt * 0.04 * motionScale;
    }

    this.sweepBeams.forEach((beam, idx) => {
      const phase = this.elapsed * (0.45 + idx * 0.12) * motionScale + idx * 1.4;
      const swing = Math.sin(phase) * 0.26;
      beam.rotation.z = swing;
      const pool = this.floorPools[idx];
      if (pool) {
        pool.position.x = beam.position.x * 0.72 + Math.sin(phase) * 2.2;
      }
    });

    if (this.accentFlash > 0 && this.accentLight) {
      this.accentFlash = Math.max(0, this.accentFlash - safeDt * 1.6);
      this.accentLight.intensity = 38 + this.accentFlash * 32;
      if (this.accentFlash === 0) {
        this.accentLight.color.set('#F5C542');
      }
    }

    if (this.lightningTimer > 0) {
      this.lightningTimer = Math.max(0, this.lightningTimer - safeDt);
      if (this.lightningTimer === 0) {
        this.clearLightning();
      }
    }

    if (this.giftWaveRing && this.giftWaveTimer > 0) {
      this.giftWaveTimer = Math.max(0, this.giftWaveTimer - safeDt);
      const progress = 1 - this.giftWaveTimer / 1.15;
      const scale = 1 + progress * 3.4;
      this.giftWaveRing.scale.set(scale, scale, 1);
      this.giftWaveRing.position.y = 0.35 + progress * 3.2;
      const mat = this.giftWaveRing.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 0.9 * (1 - progress));
      if (this.giftWaveTimer === 0) {
        this.scene.remove(this.giftWaveRing);
        this.giftWaveRing.geometry.dispose();
        mat.dispose();
        this.giftWaveRing = null;
      }
    }

    // Update 3D gold-coin score burst particles
    for (let i = this.coinParticles.length - 1; i >= 0; i--) {
      const p = this.coinParticles[i];
      p.life += safeDt;
      p.vy -= 7.8 * safeDt;
      p.mesh.position.x += p.vx * safeDt;
      p.mesh.position.y += p.vy * safeDt;
      p.mesh.position.z += p.vz * safeDt;
      p.mesh.rotation.z += p.rotSpeed * safeDt;
      p.mesh.rotation.y += p.rotSpeed * 0.7 * safeDt;

      if (p.life >= p.maxLife || p.mesh.position.y < -1.5) {
        this.scene.remove(p.mesh);
        this.coinParticles.splice(i, 1);
      }
    }
  }

  public renderFrame(): void {
    if (!this.renderer || this.disposed) return;
    this.renderer.render(this.scene, this.camera);
  }

  private startLoop(): void {
    const tick = (time: number) => {
      if (this.disposed) return;
      this.rafId = window.requestAnimationFrame(tick);
      this.timer.update(time);
      if (this.paused) return;
      const dt = this.timer.getDelta();
      this.step(dt);
      this.renderFrame();
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.resizeHandler);
    window.removeEventListener('pointermove', this.pointerMoveHandler);
    this.canvas.removeEventListener('webglcontextlost', this.contextLostHandler);
    this.canvas.removeEventListener('webglcontextrestored', this.contextRestoredHandler);
    this.clearLightning();
    if (this.giftWaveRing) {
      this.scene.remove(this.giftWaveRing);
      this.giftWaveRing.geometry.dispose();
      (this.giftWaveRing.material as THREE.Material).dispose();
      this.giftWaveRing = null;
    }
    for (const p of this.coinParticles) {
      this.scene.remove(p.mesh);
    }
    this.coinParticles = [];
    for (const tex of this.disposableTextures) {
      tex.dispose();
    }
    this.disposableTextures = [];
    this.coinGeo.dispose();
    this.coinMat.dispose();
    this.renderer?.dispose();
    this.renderer = null;
  }
}
