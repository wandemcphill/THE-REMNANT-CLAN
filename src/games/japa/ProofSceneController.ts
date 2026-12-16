/**
 * JAPA Phase 0 Three.js proof scene.
 * Metres, +Y up, feet at y=0. Ara Mixamo-rig characters + CC0 interior props.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { tryResolveAsset } from '@/lib/japa/contract';

export type ProofHudState = {
  status: string;
  inInterior: boolean;
  cityId: string;
  characterAssetId: string;
  position: { x: number; y: number; z: number; yaw: number };
};

const CHARACTER_CANDIDATES = [
  'japa.character.ara_adult_female_01',
  'japa.character.ara_adult_male_01',
];

const FURNITURE_IDS = [
  'japa.furniture_appliance.sofa_01',
  'japa.furniture_appliance.woodentable_01',
  'japa.furniture_appliance.woodenchair_01',
  'japa.furniture_appliance.television_01',
];

const EXTERIOR_UPGRADE_IDS = [
  'japa.architecture.quaternius_downtown_building_small',
  'japa.road_infrastructure.quaternius_downtown_street_2lane',
  'japa.street_object.quaternius_downtown_bollard',
  'japa.automobile.ara_car',
  'japa.architecture.mint_low_poly_warehouse',
  'japa.architecture.mint_auto_repair_garage',
  'japa.architecture.mint_grain_silo',
];

export class ProofSceneController {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private player = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private actions: Record<string, THREE.AnimationAction> = {};
  private keys = new Set<string>();
  private yaw = 0;
  private inInterior = false;
  private exteriorGroup = new THREE.Group();
  private interiorGroup = new THREE.Group();
  private doorZone = new THREE.Box3(
    new THREE.Vector3(-1.2, 0, 4.2),
    new THREE.Vector3(1.2, 2.5, 5.8),
  );
  private animId = 0;
  private disposed = false;
  private characterAssetId = CHARACTER_CANDIDATES[0];
  private cityId = 'lagos';
  private onHud: (s: ProofHudState) => void;

  constructor(
    private container: HTMLElement,
    opts: { cityId?: string; characterAssetId?: string; onHud: (s: ProofHudState) => void },
  ) {
    this.onHud = opts.onHud;
    if (opts.cityId) this.cityId = opts.cityId;
    if (opts.characterAssetId) this.characterAssetId = opts.characterAssetId;

    this.camera = new THREE.PerspectiveCamera(
      55,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.1,
      200,
    );
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x87a0b8);
    this.scene.fog = new THREE.Fog(0x87a0b8, 25, 80);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.1));
    const sun = new THREE.DirectionalLight(0xfff2dd, 1.2);
    sun.position.set(8, 18, 6);
    this.scene.add(sun);

    this.buildExterior();
    this.buildInteriorShell();
    this.scene.add(this.exteriorGroup);
    this.scene.add(this.interiorGroup);
    this.interiorGroup.visible = false;

    this.player.position.set(0, 0, 8);
    this.scene.add(this.player);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);

    void this.bootstrapAssets();
    this.loop();
  }

  private emit(status: string) {
    this.onHud({
      status,
      inInterior: this.inInterior,
      cityId: this.cityId,
      characterAssetId: this.characterAssetId,
      position: {
        x: this.player.position.x,
        y: this.player.position.y,
        z: this.player.position.z,
        yaw: this.yaw,
      },
    });
  }

  private buildExterior() {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshStandardMaterial({ color: 0x5a6b4a, roughness: 0.9 }),
    );
    ground.rotation.x = -Math.PI / 2;
    this.exteriorGroup.add(ground);

    const walk = new THREE.Mesh(
      new THREE.BoxGeometry(4, 0.05, 16),
      new THREE.MeshStandardMaterial({ color: 0x6d6d6d }),
    );
    walk.position.set(0, 0.03, 4);
    this.exteriorGroup.add(walk);

    const facade = new THREE.Mesh(
      new THREE.BoxGeometry(8, 4, 0.4),
      new THREE.MeshStandardMaterial({ color: 0xc4b39a }),
    );
    facade.position.set(0, 2, 0);
    this.exteriorGroup.add(facade);

    const door = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 2.2, 0.15),
      new THREE.MeshStandardMaterial({ color: 0x4a3424 }),
    );
    door.position.set(0, 1.1, 0.3);
    this.exteriorGroup.add(door);

    const label = this.makeSprite('ENTER [E]', 0x111111);
    label.position.set(0, 2.6, 0.5);
    this.exteriorGroup.add(label);
  }

  private buildInteriorShell() {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 8),
      new THREE.MeshStandardMaterial({ color: 0xd9cbb0 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.01, -4);
    this.interiorGroup.add(floor);

    const walls = new THREE.Mesh(
      new THREE.BoxGeometry(10, 3, 8),
      new THREE.MeshStandardMaterial({
        color: 0xeee6d8,
        side: THREE.BackSide,
        transparent: true,
        opacity: 0.95,
      }),
    );
    walls.position.set(0, 1.5, -4);
    this.interiorGroup.add(walls);

    const exit = this.makeSprite('EXIT [E]', 0x111111);
    exit.position.set(0, 2.2, -0.5);
    this.interiorGroup.add(exit);
  }

  private makeSprite(text: string, color: number) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, 128, 40);
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.2, 0.55, 1);
    return sprite;
  }

  private async bootstrapAssets() {
    this.emit('Loading character…');
    const loader = new GLTFLoader();

    let loadedCharacter = false;
    for (const id of [
      this.characterAssetId,
      ...CHARACTER_CANDIDATES.filter((c) => c !== this.characterAssetId),
    ]) {
      const soft = tryResolveAsset(id);
      if (!soft.ok) continue;
      try {
        const gltf = await loader.loadAsync(soft.asset.runtimeUrl);
        while (this.player.children.length) this.player.remove(this.player.children[0]);
        this.player.add(gltf.scene);
        this.characterAssetId = id;
        if (gltf.animations?.length) {
          this.mixer = new THREE.AnimationMixer(gltf.scene);
          for (const clip of gltf.animations) {
            const key = clip.name.toLowerCase();
            this.actions[key] = this.mixer.clipAction(clip);
          }
          const idle =
            Object.entries(this.actions).find(([n]) => n.includes('idle'))?.[1] ||
            Object.values(this.actions)[0];
          idle?.play();
        }
        loadedCharacter = true;
        break;
      } catch {
        /* try next */
      }
    }

    if (!loadedCharacter) {
      const fallback = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.35, 1.1, 4, 8),
        new THREE.MeshStandardMaterial({ color: 0x2f6fed }),
      );
      fallback.position.y = 0.9;
      this.player.add(fallback);
      this.emit('Ara GLB missing — capsule placeholder. Place approved character assets.');
    } else {
      this.emit('WASD move · E enter/exit · character loaded');
    }

    // Downtown MegaKit exterior upgrades + Ara vehicle + interior furniture
    for (const id of [...EXTERIOR_UPGRADE_IDS, ...FURNITURE_IDS]) {
      const soft = tryResolveAsset(id);
      if (!soft.ok) continue;
      try {
        const gltf = await loader.loadAsync(soft.asset.runtimeUrl);
        const root = gltf.scene;
        root.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            (o as THREE.Mesh).castShadow = false;
          }
        });
        if (id.includes('downtown_building_small')) {
          root.position.set(-10, 0, -6);
          this.exteriorGroup.add(root);
        } else if (id.includes('downtown_street_2lane')) {
          root.position.set(0, 0, 12);
          this.exteriorGroup.add(root);
        } else if (id.includes('downtown_bollard')) {
          root.position.set(2.5, 0, 6);
          this.exteriorGroup.add(root);
        } else if (id.includes('ara_car')) {
          root.position.set(5, 0, 10);
          root.rotation.y = Math.PI * 0.5;
          this.exteriorGroup.add(root);
        } else if (id.includes('mint_low_poly_warehouse')) {
          root.position.set(14, 0, -8);
          root.scale.setScalar(0.35);
          this.exteriorGroup.add(root);
        } else if (id.includes('mint_auto_repair_garage')) {
          root.position.set(18, 0, 4);
          root.scale.setScalar(0.3);
          root.rotation.y = -Math.PI / 2;
          this.exteriorGroup.add(root);
        } else if (id.includes('mint_grain_silo')) {
          root.position.set(-16, 0, 2);
          root.scale.setScalar(0.25);
          this.exteriorGroup.add(root);
        } else if (FURNITURE_IDS.includes(id)) {
          const idx = FURNITURE_IDS.indexOf(id);
          root.position.set(-2 + idx * 1.5, 0, -4.5);
          this.interiorGroup.add(root);
        }
      } catch {
        /* skip failed prop */
      }
    }
  }

  private onKeyDown = (e: KeyboardEvent) => {
    this.keys.add(e.code);
    if (e.code === 'KeyE') this.toggleInterior();
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onResize = () => {
    const w = this.container.clientWidth;
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private toggleInterior() {
    const nearDoor = this.doorZone.containsPoint(this.player.position);
    if (!nearDoor && !this.inInterior) {
      this.emit('Move closer to the door, then press E');
      return;
    }
    this.inInterior = !this.inInterior;
    this.exteriorGroup.visible = !this.inInterior;
    this.interiorGroup.visible = this.inInterior;
    this.scene.background = new THREE.Color(this.inInterior ? 0x2a2a32 : 0x87a0b8);
    if (this.inInterior) {
      this.player.position.set(0, 0, -1.5);
    } else {
      this.player.position.set(0, 0, 5);
    }
    this.emit(this.inInterior ? 'Inside proof interior' : 'Outside proof facade');
  }

  private loop = () => {
    if (this.disposed) return;
    this.animId = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);

    let forward = 0;
    let turn = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) turn += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) turn -= 1;

    this.yaw += turn * 1.8 * dt;
    this.player.rotation.y = this.yaw;
    if (forward !== 0) {
      const speed = this.keys.has('ShiftLeft') ? 4.2 : 2.2;
      this.player.position.x += Math.sin(this.yaw) * forward * speed * dt;
      this.player.position.z += Math.cos(this.yaw) * forward * speed * dt;
      const walk =
        Object.entries(this.actions).find(([n]) => n.includes('walk'))?.[1] ||
        Object.entries(this.actions).find(([n]) => n.includes('run'))?.[1];
      if (walk && !walk.isRunning()) {
        Object.values(this.actions).forEach((a) => a.stop());
        walk.reset().play();
      }
    } else {
      const idle =
        Object.entries(this.actions).find(([n]) => n.includes('idle'))?.[1] ||
        Object.values(this.actions)[0];
      if (idle && !idle.isRunning()) {
        Object.values(this.actions).forEach((a) => a.fadeOut(0.2));
        idle.reset().fadeIn(0.2).play();
      }
    }

    this.mixer?.update(dt);

    const camOffset = new THREE.Vector3(0, 1.6, 4.2).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      this.yaw,
    );
    this.camera.position.copy(this.player.position).add(camOffset);
    this.camera.lookAt(
      this.player.position.x,
      this.player.position.y + 1.2,
      this.player.position.z,
    );

    this.renderer.render(this.scene, this.camera);
  };

  getSavePose() {
    return {
      x: this.player.position.x,
      y: this.player.position.y,
      z: this.player.position.z,
      yaw: this.yaw,
      inInterior: this.inInterior,
      characterAssetId: this.characterAssetId,
      cityId: this.cityId,
    };
  }

  applySavePose(pose: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    inInterior?: boolean;
  }) {
    this.player.position.set(pose.x, pose.y, pose.z);
    this.yaw = pose.yaw;
    this.player.rotation.y = this.yaw;
    if (typeof pose.inInterior === 'boolean' && pose.inInterior !== this.inInterior) {
      this.inInterior = pose.inInterior;
      this.exteriorGroup.visible = !this.inInterior;
      this.interiorGroup.visible = this.inInterior;
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.animId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
