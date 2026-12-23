/**
 * TRC WHOT ARENA — Standalone Three.js 3D Nigerian Gaming Lounge Scene.
 *
 * Completely decoupled from React state reconciliation (mounts inside a dedicated ref container).
 * Features:
 *  - WebGL 2 PBR studio lighting (RoomEnvironment + ACESFilmicToneMapping + warm key / cool hemisphere)
 *  - Software-WebGL guard (`isSoftwareGl` + `afterDraw()` pacing so headless browsers never stall)
 *  - Architectural Nigerian Gaming Lounge (paneled obsidian walls, Royal Gold ribs, sconces, rug)
 *  - Composite sculpted octagonal Whot Arena Table with themeable felt & brass inlays
 *  - Dynamic 2..6 player table seat layouts with articulated 3D Nigerian avatars & chairs
 *  - Physical 3D wall-mounted Advertising TVs visible from all 6 seats & spectator angles (canvas + VideoTexture)
 *  - Real 3D beveled cards (Market deck, animated Discard arc, raycasted Local Player hand fan)
 *  - Smooth exponentially damped multi-camera choreography (7 camera presets)
 */

import { fontFamily } from '@/games/trc-whot-arena/game/fonts';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HOUSE_AD_CAMPAIGNS, type TRCAdCampaign } from '@/games/trc-whot-arena/game/advertising/adController';
import { loadNigerianAvatar3D, preloadNigerianAvatars, type ArticulatedAvatarInstance } from '@/games/trc-whot-arena/game/avatars/avatarRig3D';
import { getAvatarById, NIGERIAN_AVATAR_REGISTRY, type AvatarAnimationState, type AvatarCustomisationState } from '@/lib/games/whot/avatars/registry';
import {
  SHAPE_LABELS,
  type CardThemeId,
  type PlayableShape,
  type WhotCard,
} from '@/lib/games/whot/cards/catalogue';
import { CARD_HEIGHT, CARD_WIDTH, WhotCard3DFactory } from '@/games/trc-whot-arena/game/cards/cardRenderer3D';
import type { WhotMatchState } from '@/lib/games/whot/engine/whotEngine';
import type { TableThemeId } from '@/lib/games/whot/marketplace/rooms';
import type { GraphicsQualityMode } from '@/games/trc-whot-arena/game/network/trcNetworkAdapter';

export type CameraPresetId =
  | 'title_orbit'
  | 'player_seat'
  | 'full_table'
  | 'opponent_closeup'
  | 'card_play'
  | 'special_reaction'
  | 'tournament_overview';

export interface SeatLayoutSlot {
  seatIndex: number;
  x: number;
  z: number;
  angleRad: number;
}

/**
 * Dynamically arranges 2..6 seats around the gaming table (never a fixed 4-seat table hiding extras).
 */
export function computeDynamicSeatLayout(playerCount: number, radiusX = 2.55, radiusZ = 2.2): SeatLayoutSlot[] {
  const n = Math.max(2, Math.min(6, playerCount));
  const slots: SeatLayoutSlot[] = [];

  // Seat 0 (local player) is always anchored at +Z facing the center (-Z)
  for (let i = 0; i < n; i++) {
    const theta = Math.PI / 2 + (i * Math.PI * 2) / n;
    const x = Math.cos(theta) * radiusX;
    const z = Math.sin(theta) * radiusZ;
    const angleToCenter = Math.atan2(-x, -z);
    slots.push({ seatIndex: i, x, z, angleRad: angleToCenter });
  }
  return slots;
}

const TABLE_FELT_COLORS: Record<TableThemeId, { felt: string; rim: string; trim: string }> = {
  obsidian_gold: { felt: '#122922', rim: '#1B1615', trim: '#F5C542' },
  lagos_emerald: { felt: '#0E3B2E', rim: '#2A1B14', trim: '#2CEAA3' },
  royal_mahogany: { felt: '#3D151B', rim: '#2D1610', trim: '#F5C542' },
  heritage_indigo: { felt: '#15223E', rim: '#1D1917', trim: '#D9A441' },
};

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createFloorTileTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0D0E13';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(245, 197, 66, 0.11)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

function createTableFeltTexture(feltHex: string, trimHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createRadialGradient(512, 512, 60, 512, 512, 512);
  grad.addColorStop(0, feltHex);
  grad.addColorStop(1, '#08110E');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Outer brass ring
  ctx.strokeStyle = trimHex;
  ctx.globalAlpha = 0.52;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(512, 512, 430, 0, Math.PI * 2);
  ctx.stroke();

  // Central Whot discard & market circle
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(512, 512, 175, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle WHOT ARENA center engraving
  ctx.globalAlpha = 0.24;
  ctx.fillStyle = trimHex;
  ctx.font = `700 32px ${fontFamily('display')}, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TRC WHOT ARENA', 512, 305);
  ctx.fillText('LAGOS LOUNGE', 512, 720);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function paintAdTVCanvas(canvas: HTMLCanvasElement, campaign: TRCAdCampaign, activeShape?: PlayableShape): void {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, campaign.secondaryColor);
  grad.addColorStop(1, '#070709');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle accent diagonal stripes
  ctx.fillStyle = campaign.accentColor;
  ctx.globalAlpha = 0.14;
  ctx.beginPath();
  ctx.moveTo(w * 0.65, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h);
  ctx.lineTo(w * 0.48, h);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Top advertiser bar
  ctx.fillStyle = campaign.accentColor;
  ctx.fillRect(48, 44, 14, 42);
  ctx.font = `700 26px ${fontFamily('display')}, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(campaign.advertiserName, 76, 65);

  // Main Headline (clamped cleanly within horizontal safe padding)
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 62px ${fontFamily('display')}, sans-serif`;
  ctx.fillText(campaign.headline, 48, 180, w - 96);

  // Subheadline (clamped cleanly so text never clips on right bezel)
  ctx.fillStyle = '#D4D9E2';
  ctx.font = `500 26px ${fontFamily('sans')}, sans-serif`;
  ctx.fillText(campaign.subheadline, 48, 258, w - 96);

  // Bottom live lounge ticker line
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(0, h - 72, w, 72);
  ctx.fillStyle = campaign.accentColor;
  ctx.font = `600 23px ${fontFamily('mono')}, monospace`;
  const shapeInfo = activeShape ? ` · ACTIVE SHAPE: ${SHAPE_LABELS[activeShape].nigerian.toUpperCase()}` : '';
  ctx.fillText(`${campaign.isHouseCreative ? 'TRC LOUNGE DISPLAY' : 'SPONSORED'}${shapeInfo}`, 48, h - 36, w - 96);
}

interface FlyingCardAnim {
  mesh: THREE.Group;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startRot: THREE.Euler;
  endRot: THREE.Euler;
  elapsed: number;
  duration: number;
}

export interface LoungeSceneCallbacks {
  onPlayCardClick?: (cardId: string) => void;
  onDrawMarketClick?: () => void;
  onCardHoverChange?: (cardId: string | null) => void;
  /** A click on the lounge TV. The app decides whether the current creative is a real sponsor link. */
  onAdScreenClick?: () => void;
}

export class WhotLoungeScene3D {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private isSoftwareGl: boolean;
  private frameId = 0;
  private disposed = false;

  private cardFactory: WhotCard3DFactory;
  private tableGroup = new THREE.Group();
  private tableFeltMesh!: THREE.Mesh;
  private tableFeltTex: THREE.CanvasTexture | null = null;
  private seatsGroup = new THREE.Group();
  private marketGroup = new THREE.Group();
  private discardGroup = new THREE.Group();
  private handGroup = new THREE.Group();
  private opponentHandsGroup = new THREE.Group();
  private animLayerGroup = new THREE.Group();
  private avatars: Map<string, ArticulatedAvatarInstance> = new Map();
  private avatarPlaceholders = new Map<string, THREE.Group>();
  private currentPlayerIdentities: Readonly<Record<string, { username?: string | null; profilePhotoUrl?: string | null }>> = {};
  private chairMeshes: THREE.Object3D[] = [];
  private seatSlots = new Map<string, SeatLayoutSlot>();
  private handBadgeResources: Array<{ texture: THREE.CanvasTexture; material: THREE.SpriteMaterial }> = [];
  private flyingCards: FlyingCardAnim[] = [];

  // Physical 3D Advertising TVs (2 coordinated opposing screens visible from all 6 seats & spectators)
  private adCanvas: HTMLCanvasElement;
  private adCanvasTex: THREE.CanvasTexture;
  private adScreenMat: THREE.MeshStandardMaterial;
  private adScreens: THREE.Mesh[] = [];
  private adClickable = false;
  private adVideoEl: HTMLVideoElement | null = null;
  private adVideoTex: THREE.VideoTexture | null = null;

  // Interactive raycasting
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private interactableCards: { mesh: THREE.Object3D; cardId: string; baseY: number; playable: boolean }[] = [];
  private marketHitMesh!: THREE.Mesh;
  private hoveredCardId: string | null = null;
  private callbacks: LoungeSceneCallbacks;

  // Camera state & exponential damping targets (zero-GC pre-allocated scratch vectors)
  private cameraPreset: CameraPresetId = 'title_orbit';
  private desiredCamPos = new THREE.Vector3(0, 4.1, 6.2);
  private desiredCamLook = new THREE.Vector3(0, 0.9, 0);
  private currentCamLook = new THREE.Vector3(0, 0.9, 0);
  private elapsedTotal = 0;

  // Synced state signature
  private currentCardTheme: CardThemeId = 'classic_nigerian';
  private currentTableTheme: TableThemeId = 'obsidian_gold';
  private lastSyncedSeatSignature = '';
  private lastSyncedDiscardTopId = '';
  private currentMatchState: WhotMatchState | null = null;
  private currentLegalCardIds: Set<string> = new Set();
  private isSpectatorMode = false;
  private lastCampaign: TRCAdCampaign | null = null;

  private resizeObserver: ResizeObserver;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerDownBound: (e: PointerEvent) => void;
  private lastRaycastMs = 0;

  constructor(container: HTMLElement, callbacks: LoungeSceneCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#070709');
    this.scene.fog = new THREE.FogExp2('#070709', 0.036);

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 60);
    this.camera.position.set(0, 4.2, 6.2);
    this.camera.lookAt(0, 0.9, 0);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Mandatory studio PBR environment reflections (RoomEnvironment + PMREMGenerator)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.cardFactory = new WhotCard3DFactory(maxAniso);

    // Physical 3D TV screen texture setup
    this.adCanvas = document.createElement('canvas');
    this.adCanvas.width = 1024;
    this.adCanvas.height = 512;
    this.lastCampaign = HOUSE_AD_CAMPAIGNS[0];
    paintAdTVCanvas(this.adCanvas, this.lastCampaign);
    this.adCanvasTex = new THREE.CanvasTexture(this.adCanvas);
    this.adCanvasTex.colorSpace = THREE.SRGBColorSpace;
    this.adCanvasTex.anisotropy = maxAniso;
    this.adCanvasTex.needsUpdate = true;
    this.adScreenMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.adCanvasTex,
      emissive: 0xffffff,
      emissiveMap: this.adCanvasTex,
      emissiveIntensity: 0.72,
      roughness: 0.14,
      metalness: 0.08,
    });

    this.buildLighting();
    this.buildArchitecturalLounge();
    this.buildGamingTable();
    this.buildAdvertisingTVs();

    this.scene.add(this.tableGroup);
    this.scene.add(this.seatsGroup);
    this.scene.add(this.marketGroup);
    this.scene.add(this.discardGroup);
    this.scene.add(this.handGroup);
    this.scene.add(this.opponentHandsGroup);
    this.scene.add(this.animLayerGroup);

    this.buildIdleTitleShowcase();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Event bindings
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMoveBound);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.tick();
  }

  private buildLighting(): void {
    // Cool hemisphere sky/ground fill vs warm directional key light
    const hemi = new THREE.HemisphereLight('#8CA4D6', '#1A130F', 0.85);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight('#FFE4B8', 1.75);
    key.position.set(3.8, 7.6, 4.2);
    if (!this.isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 1;
      key.shadow.camera.far = 20;
      key.shadow.camera.left = -5.5;
      key.shadow.camera.right = 5.5;
      key.shadow.camera.top = 5.5;
      key.shadow.camera.bottom = -5.5;
      key.shadow.bias = -0.0005;
      key.shadow.normalBias = 0.02;
    }
    this.scene.add(key);

    // Overhead warm chandelier spotlight directly illuminating the Whot cards
    const tablePool = new THREE.PointLight('#F5C542', 4.5, 11, 1.5);
    tablePool.position.set(0, 3.7, 0);
    this.scene.add(tablePool);

    // Subtle emerald & coral lounge accent uplights
    const emeraldFill = new THREE.PointLight('#2CEAA3', 1.6, 12, 1.8);
    emeraldFill.position.set(-5.2, 2.2, -3.5);
    this.scene.add(emeraldFill);

    const coralRim = new THREE.PointLight('#FF4D2E', 1.5, 12, 1.8);
    coralRim.position.set(5.2, 2.2, -3.5);
    this.scene.add(coralRim);

    // Soft frontal fill so seated Ara faces and garment patterns are not lost under the table light.
    const faceFill = new THREE.DirectionalLight('#FFF4E4', 0.55);
    faceFill.position.set(0.4, 2.4, 5.2);
    this.scene.add(faceFill);
  }

  private buildArchitecturalLounge(): void {
    const floorTex = createFloorTileTexture();
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex,
      roughness: 0.34,
      metalness: 0.25,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 48), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Circular woven Nigerian lounge carpet beneath the table (offset Y=+0.02 to prevent Z-fighting)
    const rugMat = new THREE.MeshStandardMaterial({
      color: '#191418',
      roughness: 0.9,
      metalness: 0.02,
    });
    const rug = new THREE.Mesh(new THREE.CylinderGeometry(3.85, 3.85, 0.024, 48), rugMat);
    rug.position.y = 0.014;
    rug.receiveShadow = true;
    this.scene.add(rug);

    const rugGoldTrim = new THREE.Mesh(
      new THREE.TorusGeometry(3.84, 0.025, 8, 64),
      new THREE.MeshStandardMaterial({ color: '#C99C2E', roughness: 0.3, metalness: 0.85 })
    );
    rugGoldTrim.rotation.x = Math.PI / 2;
    rugGoldTrim.position.y = 0.028;
    this.scene.add(rugGoldTrim);

    // Architectural paneled obsidian perimeter wall cylinder with Royal Gold vertical ribs
    const wallMat = new THREE.MeshStandardMaterial({
      color: '#10121A',
      roughness: 0.68,
      metalness: 0.14,
      side: THREE.BackSide,
    });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 9.6, 6.4, 32, 1, true), wallMat);
    wall.position.y = 3.2;
    this.scene.add(wall);

    const goldRibMat = new THREE.MeshStandardMaterial({
      color: '#D4A52B',
      roughness: 0.24,
      metalness: 0.88,
    });
    const sconceGlowMat = new THREE.MeshBasicMaterial({ color: '#FFE6A8' });
    const ribGeo = new THREE.BoxGeometry(0.14, 6.0, 0.24);
    const sconceGeo = new THREE.BoxGeometry(0.18, 0.52, 0.08);

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rx = Math.cos(a) * 9.3;
      const rz = Math.sin(a) * 9.3;
      const rib = new THREE.Mesh(ribGeo, goldRibMat);
      rib.position.set(rx, 3.0, rz);
      rib.lookAt(0, 3.0, 0);
      this.scene.add(rib);

      if (i % 2 === 1) {
        const sconce = new THREE.Mesh(sconceGeo, sconceGlowMat);
        sconce.position.set(Math.cos(a) * 9.1, 2.75, Math.sin(a) * 9.1);
        sconce.lookAt(0, 2.75, 0);
        this.scene.add(sconce);
      }
    }

    // Sculpted overhead gold-ring chandelier above the gaming table
    const chandelierGroup = new THREE.Group();
    chandelierGroup.position.set(0, 4.35, 0);
    const ringOuter = new THREE.Mesh(
      new THREE.TorusGeometry(1.55, 0.045, 12, 48),
      goldRibMat
    );
    ringOuter.rotation.x = Math.PI / 2;
    const ringGlow = new THREE.Mesh(
      new THREE.TorusGeometry(1.48, 0.02, 8, 48),
      sconceGlowMat
    );
    ringGlow.rotation.x = Math.PI / 2;
    ringGlow.position.y = -0.04;
    chandelierGroup.add(ringOuter, ringGlow);
    this.scene.add(chandelierGroup);
  }

  private buildGamingTable(): void {
    const theme = TABLE_FELT_COLORS[this.currentTableTheme];

    // 1. Fluted architectural pedestal base + metallic gold plinth ring
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: '#181412',
      roughness: 0.42,
      metalness: 0.18,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: theme.trim,
      roughness: 0.24,
      metalness: 0.88,
    });

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.2, 0.12, 24), goldMat);
    plinth.position.y = 0.08;
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.72, 0.72, 16), pedestalMat);
    column.position.y = 0.46;
    column.castShadow = true;

    // 2. Sculpted beveled dark walnut outer rim
    const rimMat = new THREE.MeshStandardMaterial({
      color: theme.rim,
      roughness: 0.32,
      metalness: 0.14,
    });
    const outerRim = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 1.92, 0.14, 32), rimMat);
    outerRim.position.y = 0.82;
    outerRim.castShadow = true;
    outerRim.receiveShadow = true;

    // Metallic brass trim collar around rim
    const brassRing = new THREE.Mesh(new THREE.TorusGeometry(2.04, 0.028, 10, 48), goldMat);
    brassRing.rotation.x = Math.PI / 2;
    brassRing.position.y = 0.87;

    // 3. Recessed baize playing felt (offset +0.02 above rim core)
    this.tableFeltTex = createTableFeltTexture(theme.felt, theme.trim);
    const feltMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.tableFeltTex,
      roughness: 0.86,
      metalness: 0.02,
    });
    this.tableFeltMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.78, 1.78, 0.04, 36), feltMat);
    this.tableFeltMesh.position.y = 0.885;
    this.tableFeltMesh.receiveShadow = true;

    // 4. Physical gaming accessories on rim: brass card-holder tray & TRC coin token stack
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.96), goldMat);
    tray.position.set(-0.56, 0.91, -0.02);

    this.tableGroup.add(plinth, column, outerRim, brassRing, this.tableFeltMesh, tray);

    // Market invisible click hitbox sitting over the draw deck
    this.marketHitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(CARD_WIDTH + 0.16, 0.35, CARD_HEIGHT + 0.16),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.marketHitMesh.position.set(-0.56, 1.05, -0.02);
    this.marketHitMesh.name = 'market_deck_hitbox';
    this.scene.add(this.marketHitMesh);
  }

  private buildAdvertisingTVs(): void {
    // Two opposing large physical 3D sports-lounge televisions (front & rear walls)
    // so every seat 0..5 and every spectator camera always has a clear unobstructed sightline!
    const tvPositions: { pos: [number, number, number]; lookY: number }[] = [
      { pos: [0, 2.38, -6.9], lookY: 2.38 },
      { pos: [0, 2.38, 6.9], lookY: 2.38 },
    ];

    const housingMat = new THREE.MeshStandardMaterial({
      color: '#111216',
      roughness: 0.34,
      metalness: 0.58,
    });
    const goldBezelMat = new THREE.MeshStandardMaterial({
      color: '#D4A52B',
      roughness: 0.25,
      metalness: 0.88,
    });

    for (const cfg of tvPositions) {
      const tvGroup = new THREE.Group();
      tvGroup.name = 'physical_3d_advertising_tv';
      tvGroup.position.set(...cfg.pos);
      tvGroup.lookAt(0, cfg.lookY, 0);

      // Wall bracket mount
      const mount = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.65, 0.36), housingMat);
      mount.position.z = -0.22;

      // TV Chassis Housing
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(4.5, 2.38, 0.14), housingMat);

      // Metallic Outer Trim Frame (4 bars)
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(4.56, 0.055, 0.17), goldBezelMat);
      topBar.position.y = 1.19;
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(4.56, 0.055, 0.17), goldBezelMat);
      botBar.position.y = -1.19;
      const leftBar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 2.42, 0.17), goldBezelMat);
      leftBar.position.x = -2.26;
      const rightBar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 2.42, 0.17), goldBezelMat);
      rightBar.position.x = 2.26;

      // Active Display Surface (CanvasTexture or real VideoTexture)
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(4.26, 2.14), this.adScreenMat);
      screen.name = 'whot_ad_screen';
      screen.position.z = 0.082;
      this.adScreens.push(screen);

      tvGroup.add(mount, chassis, topBar, botBar, leftBar, rightBar, screen);
      this.scene.add(tvGroup);
    }
  }

  private buildLoungeChair(x: number, z: number, angleRad: number): THREE.Group {
    const chair = new THREE.Group();
    chair.position.set(x, 0, z);
    chair.rotation.y = angleRad;

    const leatherMat = new THREE.MeshStandardMaterial({
      color: '#1B1D26',
      roughness: 0.44,
      metalness: 0.08,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#C99C2E',
      roughness: 0.28,
      metalness: 0.82,
    });

    const basePedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.28, 0.4, 14), brassMat);
    basePedestal.position.y = 0.2;
    const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.11, 0.62), leatherMat);
    seatCushion.position.y = 0.43;
    const backRest = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.68, 0.12), leatherMat);
    backRest.position.set(0, 0.79, -0.27);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.56), leatherMat);
    armL.position.set(-0.32, 0.59, -0.02);
    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.56), leatherMat);
    armR.position.set(0.32, 0.59, -0.02);

    chair.add(basePedestal, seatCushion, backRest, armL, armR);
    return chair;
  }

  private buildIdleTitleShowcase(): void {
    // Same four Ara characters the title table settles on, so the first seats are not a throwaway cast.
    const demoSeats = [
      { id: 't0', avatarId: 'modern_female_young', displayName: 'Lounge guest 1', kind: 'computer' },
      { id: 't1', avatarId: 'yoruba_male_adewale', displayName: 'Lounge guest 2', kind: 'computer' },
      { id: 't2', avatarId: 'yoruba_female_funmilayo', displayName: 'Lounge guest 3', kind: 'computer' },
      { id: 't3', avatarId: 'hausa_male_ibrahim', displayName: 'Lounge guest 4', kind: 'computer' },
    ];
    preloadNigerianAvatars(demoSeats.map((s) => getAvatarById(s.avatarId)));
    this.rebuildSeats(demoSeats, 0);
    // The other six characters warm up after the title table has started loading.
    window.setTimeout(() => preloadNigerianAvatars(NIGERIAN_AVATAR_REGISTRY), 1200);
    this.renderMarketStack(32);

    // Display a signature Classic Nigerian Whot card fan in the center
    const sampleCard: WhotCard = {
      id: 'whot_01',
      shape: 'whot',
      number: 20,
      isWhot: true,
      basePointValue: 20,
      starDoubleValue: 20,
    };
    const sampleMesh = this.cardFactory.createCardMesh(sampleCard, this.currentCardTheme);
    sampleMesh.rotation.x = -Math.PI / 2;
    sampleMesh.rotation.z = 0.18;
    sampleMesh.position.set(0.36, 0.92, 0);
    this.discardGroup.add(sampleMesh);
  }

  private seatBuildGeneration = 0;
  private desiredAvatarStates = new Map<string, AvatarAnimationState>();
  private reactionHold = new Map<string, number>();
  private localLookUserId: string | null = null;
  private localLook: Partial<AvatarCustomisationState> | undefined;

  /**
   * Live table seats use the member's actual TRC identity, not a generated full-body character.
   * The sprite is a lightweight 3D billboard; its face image is optional and falls back to initials.
   */
  private createAvatarPlaceholder(player: { id: string; avatarId: string; displayName: string; kind: string }, slot: SeatLayoutSlot): THREE.Group {
    const spec = getAvatarById(player.avatarId);
    const identity = this.currentPlayerIdentities[player.id] ?? {};
    const isMember = player.kind !== "computer";
    const username = identity.username?.trim().replace(/^@/, "") || "";
    const displayLabel = player.displayName?.trim() || "TRC member";
    const label = isMember ? (username ? "@" + username : displayLabel) : displayLabel;
    const photoUrl = identity.profilePhotoUrl ?? "";
    const accent = spec?.visualPalette.accentHex ?? "#D4A359";
    const root = new THREE.Group();
    root.position.set(slot.x, 0.82, slot.z);
    root.rotation.y = slot.angleRad;

    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 360;
    const ctx = canvas.getContext("2d");
    if (!ctx) return root;

    const photo = new Image();
    photo.crossOrigin = "anonymous";
    let photoReady = false;
    const paint = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "rgba(9, 16, 19, 0.96)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.roundRect(12, 12, 296, 336, 34);
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.arc(160, 142, 94, 0, Math.PI * 2);
      ctx.clip();
      if (photoReady) {
        ctx.drawImage(photo, 66, 48, 188, 188);
      } else {
        ctx.fillStyle = "#24332e";
        ctx.fillRect(66, 48, 188, 188);
        ctx.fillStyle = "#F4E9D0";
        ctx.font = "bold 72px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText((username || displayLabel).slice(0, 2).toUpperCase(), 160, 142);
      }
      ctx.restore();

      ctx.fillStyle = "#F8F7F3";
      ctx.font = "bold 26px sans-serif";
      ctx.textAlign = "center";
      const clipped = label.length > 19 ? label.slice(0, 18) + "…" : label;
      ctx.fillText(clipped, 160, 292, 266);
      ctx.fillStyle = accent;
      ctx.font = "bold 15px sans-serif";
      ctx.fillText(isMember ? "TRC MEMBER" : "COMPUTER", 160, 322);
    };
    paint();

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(this.renderer.capabilities.getMaxAnisotropy(), 4);
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
    const badge = new THREE.Sprite(material);
    badge.scale.set(0.92, 1.04, 1);
    root.add(badge);

    if (isMember && photoUrl.startsWith("https://")) {
      photo.onload = () => {
        if (this.disposed || !root.parent) return;
        photoReady = true;
        paint();
        texture.needsUpdate = true;
      };
      photo.onerror = () => {
        // Initials are deliberately retained when a profile photo is unavailable or blocked by CORS.
      };
      photo.src = photoUrl;
    }
    return root;
  }

  private disposeAvatarPlaceholder(root: THREE.Group): void {
    root.traverse((object) => {
      if ((object as THREE.Sprite).isSprite) {
        const sprite = object as THREE.Sprite;
        sprite.material.map?.dispose();
        sprite.material.dispose();
      }
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach((material) => {
        if (material instanceof THREE.MeshBasicMaterial || material instanceof THREE.MeshStandardMaterial) {
          material.map?.dispose();
        }
        material.dispose();
      });
    });
  }

  private rebuildSeats(players: readonly { id: string; avatarId: string; displayName: string; kind: string }[], localSeatIndex: number): void {
    const gen = ++this.seatBuildGeneration;

    // Dispose previous seat avatars & chairs
    this.avatars.forEach((a) => {
      this.seatsGroup.remove(a.root);
      a.dispose();
    });
    this.avatars.clear();
    this.avatarPlaceholders.forEach((placeholder) => {
      this.seatsGroup.remove(placeholder);
      this.disposeAvatarPlaceholder(placeholder);
    });
    this.avatarPlaceholders.clear();
    this.chairMeshes.forEach((c) => this.seatsGroup.remove(c));
    this.chairMeshes = [];
    this.seatSlots.clear();

    const layout = computeDynamicSeatLayout(players.length);
    preloadNigerianAvatars(players.map((player) => getAvatarById(player.avatarId)));
    players.forEach((p, idx) => {
      // Shift layout so localSeatIndex is always at slot 0 (+Z)
      const relativeSlot = (idx - localSeatIndex + players.length) % players.length;
      const slot = layout[relativeSlot];
      this.seatSlots.set(p.id, slot);
      const chair = this.buildLoungeChair(slot.x, slot.z, slot.angleRad);
      this.seatsGroup.add(chair);
      this.chairMeshes.push(chair);

      const identityBadge = this.createAvatarPlaceholder(p, slot);
      this.seatsGroup.add(identityBadge);
      this.avatarPlaceholders.set(p.id, identityBadge);
    });
  }

  private renderMarketStack(remainingCount: number): void {
    this.marketGroup.clear();
    const layers = Math.max(1, Math.min(12, Math.ceil(remainingCount / 4)));
    for (let i = 0; i < layers; i++) {
      const cardMesh = this.cardFactory.createCardMesh(null, this.currentCardTheme, { faceDown: true });
      cardMesh.rotation.x = -Math.PI / 2;
      cardMesh.position.set(-0.56, 0.935 + i * 0.014, -0.02);
      this.marketGroup.add(cardMesh);
    }
  }

  private renderDiscardPile(discardPile: readonly WhotCard[]): void {
    this.discardGroup.clear();
    const visibleSlice = discardPile.slice(-5);
    visibleSlice.forEach((card, idx) => {
      const mesh = this.cardFactory.createCardMesh(card, this.currentCardTheme);
      mesh.rotation.x = -Math.PI / 2;
      const jitter = ((idx * 17) % 7 - 3) * 0.065;
      mesh.rotation.z = jitter;
      mesh.position.set(0.36 + jitter * 0.08, 0.925 + idx * 0.015, jitter * 0.06);
      this.discardGroup.add(mesh);
    });
  }

  private renderLocalPlayerHand(hand: readonly WhotCard[], playableIds: ReadonlySet<string>): void {
    this.handGroup.clear();
    this.interactableCards = [];
    if (this.isSpectatorMode || this.cameraPreset === 'title_orbit' || hand.length === 0) return;

    const count = hand.length;
    const maxSpread = Math.min(1.65, count * 0.24);
    const step = count > 1 ? maxSpread / (count - 1) : 0;

    hand.forEach((card, idx) => {
      const playable = playableIds.has(card.id);
      const mesh = this.cardFactory.createCardMesh(card, this.currentCardTheme, {
        faceDown: false,
        highlightLegal: playable,
      });
      const x = count > 1 ? -maxSpread / 2 + idx * step : 0;
      const normalized = count > 1 ? (idx / (count - 1)) * 2 - 1 : 0;
      const y = 1.09 + (playable ? 0.045 : 0) - Math.abs(normalized) * 0.025;
      const z = 1.48 + Math.abs(normalized) * 0.08;

      mesh.position.set(x, y, z);
      mesh.rotation.set(-0.74, -normalized * 0.1, -normalized * 0.06);
      mesh.scale.setScalar(0.54);
      this.handGroup.add(mesh);
      this.interactableCards.push({ mesh, cardId: card.id, baseY: y, playable });
    });
  }

  private createHandCountBadge(count: number): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(9, 12, 18, 0.96)';
    ctx.strokeStyle = '#F5C542';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(4, 4, 120, 56, 18);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 36px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(count), 64, 33);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
    this.handBadgeResources.push({ texture, material });
    const badge = new THREE.Sprite(material);
    badge.scale.set(0.30, 0.15, 1);
    badge.position.set(0, 0.23, 0.10);
    return badge;
  }

  /**
   * Opponent hands are rendered exclusively as card backs. Online player and spectator
   * projections contain opaque placeholder cards, so hand.length is a safe public count.
   */
  private renderOpponentHands(state: WhotMatchState, localSeatIdx: number): void {
    this.opponentHandsGroup.clear();
    for (const resource of this.handBadgeResources) {
      resource.material.dispose();
      resource.texture.dispose();
    }
    this.handBadgeResources = [];
    if (this.cameraPreset === 'title_orbit') return;

    const layout = computeDynamicSeatLayout(state.players.length);
    state.players.forEach((player, idx) => {
      if (!this.isSpectatorMode && idx === localSeatIdx) return;
      const relativeSlot = (idx - localSeatIdx + state.players.length) % state.players.length;
      const slot = layout[relativeSlot];
      const handCount = player.hand.length;
      const seatHand = new THREE.Group();
      seatHand.position.set(slot.x * 0.58, 0.95, slot.z * 0.58);
      seatHand.rotation.y = slot.angleRad;

      const visibleCards = Math.min(handCount, 6);
      for (let i = 0; i < visibleCards; i++) {
        const back = this.cardFactory.createCardMesh(null, this.currentCardTheme, { faceDown: true });
        back.rotation.x = -Math.PI / 2;
        back.position.set((i - (visibleCards - 1) / 2) * 0.15, 0.012 + i * 0.003, 0);
        back.scale.setScalar(0.30);
        seatHand.add(back);
      }
      seatHand.add(this.createHandCountBadge(handCount));
      this.opponentHandsGroup.add(seatHand);
    });
  }

  private spawnCardFlightAnimation(card: WhotCard, playerId?: string): void {
    const mesh = this.cardFactory.createCardMesh(card, this.currentCardTheme);
    const slot = playerId ? this.seatSlots.get(playerId) : undefined;
    const startPos = new THREE.Vector3(slot ? slot.x * 0.58 : 0, 1.32, slot ? slot.z * 0.58 : 1.4);
    const endPos = new THREE.Vector3(0.36, 1.0, 0);
    mesh.position.copy(startPos);
    this.animLayerGroup.add(mesh);
    this.flyingCards.push({
      mesh,
      startPos,
      endPos,
      startRot: new THREE.Euler(-0.35, 0, slot?.angleRad ?? 0),
      endRot: new THREE.Euler(-Math.PI / 2, 0, 0),
      elapsed: 0,
      duration: 0.80,
    });
  }

  // -------------------------------------------------------------------------
  // Public Scene Control API
  // -------------------------------------------------------------------------

  setTableTheme(themeId: TableThemeId): void {
    if (this.currentTableTheme === themeId) return;
    this.currentTableTheme = themeId;
    const cfg = TABLE_FELT_COLORS[themeId];
    if (this.tableFeltTex) this.tableFeltTex.dispose();
    this.tableFeltTex = createTableFeltTexture(cfg.felt, cfg.trim);
    const mat = this.tableFeltMesh.material as THREE.MeshStandardMaterial;
    mat.map = this.tableFeltTex;
    mat.needsUpdate = true;
  }

  setCardTheme(themeId: CardThemeId): void {
    if (this.currentCardTheme === themeId) return;
    this.currentCardTheme = themeId;
    if (this.currentMatchState) {
      this.syncMatchState(this.currentMatchState, Array.from(this.currentLegalCardIds), this.isSpectatorMode);
    }
  }

  /** Online matches: every seat is human, so the viewer's own seat is identified by user id. */
  private localPlayerId: string | null = null;

  setLocalPlayerId(id: string | null): void {
    if (this.localPlayerId === id) return;
    this.localPlayerId = id;
    this.lastSyncedSeatSignature = '';
    if (this.currentMatchState) {
      this.syncMatchState(this.currentMatchState, Array.from(this.currentLegalCardIds), this.isSpectatorMode);
    }
  }

  private localSeatIndexOf(state: { players: readonly { id: string; kind: string }[] }): number {
    if (this.localPlayerId) {
      const idx = state.players.findIndex((p) => p.id === this.localPlayerId);
      if (idx >= 0) return idx;
    }
    return Math.max(0, state.players.findIndex((p) => p.kind === 'human'));
  }

  setGraphicsQuality(mode: GraphicsQualityMode): void {
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    if (mode === 'low') {
      this.renderer.setPixelRatio(Math.min(dpr, 1));
      this.renderer.shadowMap.enabled = false;
    } else if (mode === 'balanced') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
      this.renderer.shadowMap.enabled = true;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 2));
      this.renderer.shadowMap.enabled = true;
    }
  }

  setCameraPreset(preset: CameraPresetId): void {
    this.cameraPreset = preset;
    this.updateCameraTargets();
    if (this.isSoftwareGl && preset !== 'title_orbit') {
      this.camera.position.copy(this.desiredCamPos);
      this.currentCamLook.copy(this.desiredCamLook);
    }
    this.updateLocalSeatVisibility();
    if (this.currentMatchState) {
      const localSeatIdx = this.isSpectatorMode
        ? 0
        : this.localSeatIndexOf(this.currentMatchState);
      const localPlayer = this.currentMatchState.players[localSeatIdx];
      this.renderLocalPlayerHand(
        this.isSpectatorMode ? [] : localPlayer?.hand ?? [],
        this.currentLegalCardIds
      );
      this.renderOpponentHands(this.currentMatchState, localSeatIdx);
    }
  }

  private updateLocalSeatVisibility(): void {
    const hideNearSeat = this.cameraPreset === 'player_seat' && !this.isSpectatorMode;
    if (this.chairMeshes[0]) {
      this.chairMeshes[0].visible = !hideNearSeat;
    }
    if (this.currentMatchState) {
      const localSeatIdx = this.isSpectatorMode
        ? 0
        : this.localSeatIndexOf(this.currentMatchState);
      const localId = this.currentMatchState.players[localSeatIdx]?.id;
      const localAvatar = localId ? this.avatars.get(localId) : undefined;
      if (localAvatar) {
        localAvatar.root.visible = !hideNearSeat;
      }
      const localPlaceholder = localId ? this.avatarPlaceholders.get(localId) : undefined;
      if (localPlaceholder) {
        localPlaceholder.visible = !hideNearSeat;
      }
    }
  }

  /** The signed-in (or practice) player's Ara look: skin, cloth and height from the studio. */
  setLocalAvatarLook(userId: string, custom?: Partial<AvatarCustomisationState>): void {
    const changed = this.localLookUserId !== userId || JSON.stringify(this.localLook ?? null) !== JSON.stringify(custom ?? null);
    this.localLookUserId = userId;
    this.localLook = custom;
    if (!changed) return;
    const av = this.avatars.get(userId);
    if (av) av.applyCustomisation(custom);
  }

  setAvatarReaction(playerId: string, animState: AvatarAnimationState): void {
    this.reactionHold.set(playerId, performance.now() + 1600);
    this.desiredAvatarStates.set(playerId, animState);
    const av = this.avatars.get(playerId);
    if (av) av.setAnimationState(animState);
  }

  /** Sponsor creatives with a real link are clickable. House promos are not. */
  setAdClickable(on: boolean): void {
    this.adClickable = on;
  }

  updateAdCampaign(campaign: TRCAdCampaign, videoMuted = true): void {
    this.lastCampaign = campaign;

    // Stop any previous HTML5 video texture if switching back to static
    if (campaign.creativeType === 'video' && campaign.assetUrl) {
      try {
        if (!this.adVideoEl) {
          this.adVideoEl = document.createElement('video');
          this.adVideoEl.crossOrigin = 'anonymous';
          this.adVideoEl.loop = true;
          this.adVideoEl.playsInline = true;
        }
        this.adVideoEl.muted = videoMuted;
        this.adVideoEl.src = campaign.assetUrl;
        void this.adVideoEl.play().catch(() => {
          // Graceful static fallback on video autoplay/source failure
          paintAdTVCanvas(this.adCanvas, campaign, this.currentMatchState?.activeShape);
          this.adCanvasTex.needsUpdate = true;
          this.adScreenMat.map = this.adCanvasTex;
          this.adScreenMat.emissiveMap = this.adCanvasTex;
          this.adScreenMat.needsUpdate = true;
        });
        this.adVideoTex?.dispose();
        this.adVideoTex = new THREE.VideoTexture(this.adVideoEl);
        this.adVideoTex.colorSpace = THREE.SRGBColorSpace;
        this.adScreenMat.map = this.adVideoTex;
        this.adScreenMat.emissiveMap = this.adVideoTex;
        this.adScreenMat.needsUpdate = true;
        return;
      } catch {
        // Fallback to static canvas
      }
    }

    paintAdTVCanvas(this.adCanvas, campaign, this.currentMatchState?.activeShape);
    this.adCanvasTex.needsUpdate = true;
    this.adScreenMat.map = this.adCanvasTex;
    this.adScreenMat.emissiveMap = this.adCanvasTex;
    this.adScreenMat.needsUpdate = true;
  }

  syncMatchState(
    state: WhotMatchState,
    legalCardIds: readonly string[],
    spectatorMode = false,
    identities: Readonly<Record<string, { username?: string | null; profilePhotoUrl?: string | null }>> = this.currentPlayerIdentities
  ): void {
    this.currentPlayerIdentities = identities;
    this.currentMatchState = state;
    this.currentLegalCardIds = new Set(legalCardIds);
    this.isSpectatorMode = spectatorMode;

    const localSeatIdx = spectatorMode
      ? 0
      : this.localSeatIndexOf(state);
    const sig = state.players.map((p) => {
      const identity = identities[p.id];
      return `${p.id}:${p.avatarId}:${identity?.username ?? ""}:${identity?.profilePhotoUrl ?? ""}`;
    }).join('|') + `@${localSeatIdx}`;
    if (sig !== this.lastSyncedSeatSignature) {
      this.lastSyncedSeatSignature = sig;
      this.rebuildSeats(state.players, localSeatIdx);
    }

    // Update avatar emotional animations from live match phase
    state.players.forEach((p, idx) => {
      const targetAnim: AvatarAnimationState =
        state.phase === 'match_over' || state.phase === 'round_over'
          ? p.id === state.roundWinnerId
            ? 'victory'
            : 'disappointed'
          : 'seated_idle';
      const holdingReaction = performance.now() < (this.reactionHold.get(p.id) ?? 0) && targetAnim === 'seated_idle';
      if (!holdingReaction && this.desiredAvatarStates.get(p.id) !== targetAnim) {
        this.desiredAvatarStates.set(p.id, targetAnim);
        const av = this.avatars.get(p.id);
        if (av) av.setAnimationState(targetAnim);
      }
    });

    // Spawn smooth 3D flight arc when a new card lands on discard
    const topDiscard = state.discardPile[state.discardPile.length - 1];
    if (topDiscard && topDiscard.id !== this.lastSyncedDiscardTopId && this.lastSyncedDiscardTopId !== '') {
      const lastCardPlay = [...state.events].reverse().find((event) => event.type === 'CardPlayed');
      this.spawnCardFlightAnimation(topDiscard, lastCardPlay?.actorId ?? this.localPlayerId ?? undefined);
    }
    this.lastSyncedDiscardTopId = topDiscard?.id ?? '';

    this.renderMarketStack(state.drawPile.length);
    this.renderDiscardPile(state.discardPile);

    // Strictly hide private cards in Spectator Mode
    const localPlayer = state.players[localSeatIdx];
    this.updateLocalSeatVisibility();
    this.renderLocalPlayerHand(
      spectatorMode ? [] : localPlayer?.hand ?? [],
      this.currentLegalCardIds
    );
    this.renderOpponentHands(state, localSeatIdx);

    // Refresh TV ticker with active shape
    if (this.lastCampaign) {
      paintAdTVCanvas(this.adCanvas, this.lastCampaign, state.activeShape);
      this.adCanvasTex.needsUpdate = true;
    }
  }

  private updateCameraTargets(): void {
    switch (this.cameraPreset) {
      case 'player_seat':
        this.desiredCamPos.set(0, 3.05, 4.15);
        this.desiredCamLook.set(0, 0.92, -0.35);
        break;
      case 'full_table':
        this.desiredCamPos.set(0, 4.75, 5.4);
        this.desiredCamLook.set(0, 0.9, -0.2);
        break;
      case 'opponent_closeup':
        this.desiredCamPos.set(1.6, 2.25, 1.9);
        this.desiredCamLook.set(0, 1.45, -2.1);
        break;
      case 'card_play':
        this.desiredCamPos.set(0.35, 2.55, 1.85);
        this.desiredCamLook.set(0.15, 0.95, 0);
        break;
      case 'special_reaction':
        this.desiredCamPos.set(-2.3, 2.4, 2.6);
        this.desiredCamLook.set(0, 1.25, -0.5);
        break;
      case 'tournament_overview':
        this.desiredCamPos.set(4.9, 5.3, 5.1);
        this.desiredCamLook.set(0, 1.15, -0.4);
        break;
      case 'title_orbit':
      default:
        break;
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    const now = performance.now();
    if (now - this.lastRaycastMs < 32) return;
    this.lastRaycastMs = now;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const meshes = this.interactableCards.map((c) => c.mesh);
    const hits = this.raycaster.intersectObjects(meshes, true);

    let foundCardId: string | null = null;
    if (hits.length > 0) {
      let obj: THREE.Object3D | null = hits[0].object;
      while (obj && !obj.name.startsWith('card_')) {
        obj = obj.parent;
      }
      if (obj) {
        foundCardId = obj.name.replace(/^card_/, '');
      }
    }

    const adHit = this.adClickable && !foundCardId && this.adScreens.length > 0 && this.raycaster.intersectObjects(this.adScreens, false).length > 0;
    if (foundCardId !== this.hoveredCardId) {
      this.hoveredCardId = foundCardId;
      this.callbacks.onCardHoverChange?.(foundCardId);
    }
    this.renderer.domElement.style.cursor = foundCardId || adHit ? 'pointer' : 'default';
  }

  private handlePointerDown(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // Check hand cards first
    const cardMeshes = this.interactableCards.map((c) => c.mesh);
    const cardHits = this.raycaster.intersectObjects(cardMeshes, true);
    if (cardHits.length > 0) {
      let obj: THREE.Object3D | null = cardHits[0].object;
      while (obj && !obj.name.startsWith('card_')) obj = obj.parent;
      if (obj) {
        const cardId = obj.name.replace(/^card_/, '');
        this.callbacks.onPlayCardClick?.(cardId);
        return;
      }
    }

    // Check 3D Market deck click
    const marketHits = this.raycaster.intersectObject(this.marketHitMesh, false);
    if (marketHits.length > 0) {
      this.callbacks.onDrawMarketClick?.();
      return;
    }

    if (this.adClickable && this.adScreens.length > 0 && this.raycaster.intersectObjects(this.adScreens, false).length > 0) {
      this.callbacks.onAdScreenClick?.();
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    this.elapsedTotal += dt;

    // 1. Update camera orbit or damped preset transition
    if (this.cameraPreset === 'title_orbit') {
      const angle = this.elapsedTotal * 0.16;
      this.desiredCamPos.set(Math.sin(angle) * 5.8, 3.65, Math.cos(angle) * 5.8);
      this.desiredCamLook.set(0, 1.15, -0.3);
    }

    const camAlpha = 1 - Math.exp(-5.5 * dt);
    this.camera.position.lerp(this.desiredCamPos, camAlpha);
    this.currentCamLook.lerp(this.desiredCamLook, camAlpha);

    this.camera.lookAt(this.currentCamLook);

    // 2. Smooth hover lift on local player's 3D cards
    for (const item of this.interactableCards) {
      const targetY = item.baseY + (this.hoveredCardId === item.cardId ? 0.12 : 0);
      item.mesh.position.y = THREE.MathUtils.lerp(item.mesh.position.y, targetY, 1 - Math.exp(-14 * dt));
    }

    // 3. Advance 3D card flight arcs
    for (let i = this.flyingCards.length - 1; i >= 0; i--) {
      const anim = this.flyingCards[i];
      anim.elapsed += dt;
      const t = Math.min(1, anim.elapsed / anim.duration);
      const eased = 1 - Math.pow(1 - t, 3);
      anim.mesh.position.lerpVectors(anim.startPos, anim.endPos, eased);
      anim.mesh.position.y += Math.sin(t * Math.PI) * 0.55;
      anim.mesh.rotation.x = THREE.MathUtils.lerp(anim.startRot.x, anim.endRot.x, eased);
      anim.mesh.rotation.z = THREE.MathUtils.lerp(anim.startRot.z, anim.endRot.z, eased);
      if (t >= 1) {
        this.animLayerGroup.remove(anim.mesh);
        this.flyingCards.splice(i, 1);
      }
    }

    // 4. Advance independent avatar animations
    this.avatars.forEach((av) => av.update(dt, this.elapsedTotal));

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMoveBound);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    this.avatars.forEach((a) => a.dispose());
    this.avatars.clear();
    this.avatarPlaceholders.forEach((placeholder) => this.disposeAvatarPlaceholder(placeholder));
    this.avatarPlaceholders.clear();
    this.seatSlots.clear();
    this.opponentHandsGroup.clear();
    for (const resource of this.handBadgeResources) {
      resource.material.dispose();
      resource.texture.dispose();
    }
    this.handBadgeResources = [];
    this.cardFactory.dispose();
    this.tableFeltTex?.dispose();
    this.adCanvasTex.dispose();
    this.adVideoTex?.dispose();
    this.adScreenMat.dispose();
    if (this.adVideoEl) {
      this.adVideoEl.pause();
      this.adVideoEl.src = '';
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
