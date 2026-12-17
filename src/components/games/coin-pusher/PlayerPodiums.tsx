'use client';

import * as THREE from 'three';
import type { TRCPlayerProfile } from '@/lib/games/coin-pusher/types';
import type { ProceduralTextureRegistry } from './textures';

export interface PlayerPodiumsAssembly {
  group: THREE.Group;
  syncPlayers: (players: TRCPlayerProfile[], activePlayerId: string) => void;
  triggerBuzzerPress: (playerId: string) => void;
  setVisible: (visible: boolean) => void;
  update: (elapsed: number) => void;
  dispose: () => void;
}

interface PodiumUnit {
  root: THREE.Group;
  rimMat: THREE.MeshStandardMaterial;
  buzzerMat: THREE.MeshStandardMaterial;
  buzzerDome: THREE.Mesh;
  screenCanvas: HTMLCanvasElement;
  screenCtx: CanvasRenderingContext2D;
  screenTexture: THREE.CanvasTexture;
  playerId: string;
  isActive: boolean;
  pressFlash: number;
  lastKey: string;
}

/**
 * Builds reusable flanking television game-show player podiums in a curved studio
 * arc around the central Drop Zone cabinet. Adapts dynamically to any player count
 * (displays up to 4 on-stage flanking podiums and rotates/highlights the active
 * player cleanly when larger player counts are configured).
 */
export function createPlayerPodiums(
  textures: ProceduralTextureRegistry,
  lowData: boolean,
): PlayerPodiumsAssembly {
  const group = new THREE.Group();
  group.name = 'PlayerPodiums';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const podiumUnits: PodiumUnit[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Shared podium geometries & base materials
  const bodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f1522,
      metalness: 0.72,
      roughness: 0.36,
      bumpMap: textures.brushedMetalBump,
      bumpScale: 0.006,
    }),
  );
  const deskTopMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x161f30,
      metalness: 0.55,
      roughness: 0.28,
    }),
  );
  const goldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.94,
      roughness: 0.18,
    }),
  );
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    }),
  );

  const baseGeo = trackGeo(new THREE.CylinderGeometry(0.68, 0.78, 0.14, lowData ? 16 : 28));
  const columnGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.56, 1.18, lowData ? 16 : 28));
  const deskGeo = trackGeo(new THREE.CylinderGeometry(0.66, 0.52, 0.14, lowData ? 16 : 28));
  const rimGeo = trackGeo(new THREE.TorusGeometry(0.66, 0.026, 8, lowData ? 20 : 32));
  rimGeo.rotateX(Math.PI / 2);
  const buzzerBaseGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.17, 0.05, 18));
  const buzzerDomeGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.12, 0.055, 18));
  const screenGeo = trackGeo(new THREE.PlaneGeometry(0.86, 0.58));
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(1.9, 1.9));

  const createUnit = (): PodiumUnit => {
    const root = new THREE.Group();

    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.012;
    root.add(contactShadow);

    const base = new THREE.Mesh(baseGeo, bodyMat);
    base.position.y = 0.07;
    base.receiveShadow = true;
    root.add(base);

    const column = new THREE.Mesh(columnGeo, bodyMat);
    column.position.y = 0.72;
    column.castShadow = !lowData;
    column.receiveShadow = true;
    root.add(column);

    const desk = new THREE.Mesh(deskGeo, deskTopMat);
    desk.position.y = 1.36;
    desk.castShadow = !lowData;
    root.add(desk);

    const rimMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x1d4ed8,
        emissiveIntensity: 0.75,
        roughness: 0.2,
      }),
    );
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.y = 1.43;
    root.add(rim);

    // Physical mini-buzzer mounted atop player podium
    const buzzerBase = new THREE.Mesh(buzzerBaseGeo, goldMat);
    buzzerBase.position.set(0, 1.45, 0.14);
    root.add(buzzerBase);

    const buzzerMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd4af37,
        emissive: 0xd4af37,
        emissiveIntensity: 0.35,
        roughness: 0.18,
        metalness: 0.4,
      }),
    );
    const buzzerDome = new THREE.Mesh(buzzerDomeGeo, buzzerMat);
    buzzerDome.position.set(0, 1.49, 0.14);
    root.add(buzzerDome);

    // Front illuminated player score & name broadcast screen
    const screenCanvas = document.createElement('canvas');
    screenCanvas.width = lowData ? 256 : 512;
    screenCanvas.height = lowData ? 172 : 344;
    const screenCtx = screenCanvas.getContext('2d')!;
    const screenTexture = new THREE.CanvasTexture(screenCanvas);
    screenTexture.colorSpace = THREE.SRGBColorSpace;

    const screenMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: screenTexture,
        emissive: 0xffffff,
        emissiveMap: screenTexture,
        emissiveIntensity: 0.62,
        roughness: 0.25,
        metalness: 0.15,
      }),
    );
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.set(0, 0.84, 0.54);
    root.add(screenMesh);

    group.add(root);
    return {
      root,
      rimMat,
      buzzerMat,
      buzzerDome,
      screenCanvas,
      screenCtx,
      screenTexture,
      playerId: '',
      isActive: false,
      pressFlash: 0,
      lastKey: '',
    };
  };

  // Pre-create 4 reusable flanking podium slots (left-outer, left-inner, right-inner, right-outer)
  for (let i = 0; i < 4; i++) {
    podiumUnits.push(createUnit());
  }

  const drawScreen = (unit: PodiumUnit, player: TRCPlayerProfile, isActive: boolean) => {
    const key = `${player.playerId}|${player.displayName}|${player.score}|${isActive ? 1 : 0}`;
    if (unit.lastKey === key) return;
    unit.lastKey = key;

    const { screenCanvas: c, screenCtx: ctx } = unit;
    const w = c.width;
    const h = c.height;

    ctx.fillStyle = isActive ? '#101A2E' : '#090D16';
    ctx.fillRect(0, 0, w, h);

    // Metallic border
    ctx.strokeStyle = isActive ? '#D4AF37' : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = Math.max(3, w * 0.015);
    ctx.strokeRect(w * 0.03, h * 0.04, w * 0.94, h * 0.92);

    // Avatar monogram badge
    const badgeR = h * 0.14;
    ctx.beginPath();
    ctx.arc(w * 0.18, h * 0.27, badgeR, 0, Math.PI * 2);
    ctx.fillStyle = isActive ? '#D4AF37' : '#1E293B';
    ctx.fill();
    ctx.fillStyle = isActive ? '#07090E' : '#E2E8F0';
    ctx.font = `700 ${Math.round(h * 0.13)}px "Chakra Petch", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(player.initials, w * 0.18, h * 0.27);

    // Player name
    ctx.fillStyle = isActive ? '#FDE68A' : '#CBD5E1';
    ctx.font = `700 ${Math.round(h * 0.13)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    const shortName =
      player.displayName.length > 13 ? `${player.displayName.slice(0, 12)}…` : player.displayName;
    ctx.fillText(shortName, w * 0.33, h * 0.24);

    // Active turn / AI label
    ctx.fillStyle = isActive ? '#38BDF8' : player.isComputer ? '#F59E0B' : '#64748B';
    ctx.font = `600 ${Math.round(h * 0.082)}px "Chakra Petch", sans-serif`;
    const subLabel = isActive
      ? player.isComputer
        ? 'CPU ACTIVE'
        : 'ACTIVE TURN'
      : player.isComputer
        ? `CPU · ${(player.difficulty ?? 'normal').toUpperCase()}`
        : `PLAYER ${player.orderIndex + 1}`;
    ctx.fillText(subLabel, w * 0.33, h * 0.38);

    // Score readout
    ctx.fillStyle = isActive ? '#FFFFFF' : '#94A3B8';
    ctx.font = `700 ${Math.round(h * 0.34)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(player.score)}`, w * 0.5, h * 0.72);

    ctx.fillStyle = isActive ? '#D4AF37' : '#64748B';
    ctx.font = `600 ${Math.round(h * 0.085)}px "Chakra Petch", sans-serif`;
    ctx.fillText('POINTS', w * 0.5, h * 0.90);

    unit.screenTexture.needsUpdate = true;
  };

  // Layout coordinates flanking the central machine cleanly without blocking front camera
  const layouts: Record<number, Array<{ x: number; z: number; rotY: number }>> = {
    1: [{ x: -4.1, z: 1.55, rotY: 0.42 }],
    2: [
      { x: -4.15, z: 1.55, rotY: 0.42 },
      { x: 4.15, z: 1.55, rotY: -0.42 },
    ],
    3: [
      { x: -4.15, z: 1.55, rotY: 0.42 },
      { x: 4.15, z: 1.55, rotY: -0.42 },
      { x: -5.45, z: 2.55, rotY: 0.58 },
    ],
    4: [
      { x: -4.15, z: 1.55, rotY: 0.42 },
      { x: 4.15, z: 1.55, rotY: -0.42 },
      { x: -5.55, z: 2.65, rotY: 0.58 },
      { x: 5.55, z: 2.65, rotY: -0.58 },
    ],
  };

  return {
    group,
    syncPlayers: (players, activePlayerId) => {
      // If more than 4 players exist, rotate window so active player is always featured on stage
      let visiblePlayers = players;
      if (players.length > 4) {
        const activeIdx = Math.max(0, players.findIndex((p) => p.playerId === activePlayerId));
        const start = Math.max(0, Math.min(players.length - 4, activeIdx - 1));
        visiblePlayers = players.slice(start, start + 4);
      }

      const slotCount = Math.min(4, Math.max(1, visiblePlayers.length));
      const coords = layouts[slotCount];

      for (let i = 0; i < podiumUnits.length; i++) {
        const unit = podiumUnits[i];
        const player = visiblePlayers[i];
        if (!player) {
          unit.root.visible = false;
          unit.isActive = false;
          unit.playerId = '';
          continue;
        }
        unit.root.visible = true;
        unit.playerId = player.playerId;
        const pos = coords[i];
        unit.root.position.set(pos.x, 0, pos.z);
        unit.root.rotation.y = pos.rotY;

        const isActive = player.playerId === activePlayerId;
        unit.isActive = isActive;
        unit.rimMat.color.setHex(isActive ? 0xf5d061 : player.isComputer ? 0x0ea5e9 : 0x2563eb);
        unit.rimMat.emissive.setHex(isActive ? 0xd4af37 : 0x1e3a8a);
        unit.rimMat.emissiveIntensity = isActive ? 2.1 : 0.45;
        unit.buzzerMat.emissive.setHex(isActive ? 0xf5d061 : 0x1e293b);
        unit.buzzerMat.emissiveIntensity = isActive ? 1.85 : 0.15;

        drawScreen(unit, player, isActive);
      }
    },
    triggerBuzzerPress: (playerId) => {
      for (const unit of podiumUnits) {
        if (unit.root.visible && unit.playerId === playerId) {
          unit.pressFlash = 1.0;
        }
      }
    },
    setVisible: (visible) => {
      group.visible = visible;
    },
    update: (elapsed) => {
      for (const unit of podiumUnits) {
        if (!unit.root.visible) continue;
        if (unit.pressFlash > 0.01) {
          unit.pressFlash = Math.max(0, unit.pressFlash - 0.06);
          unit.buzzerDome.position.y = 1.49 - unit.pressFlash * 0.032;
          unit.buzzerMat.emissiveIntensity = 1.8 + unit.pressFlash * 2.4;
          unit.rimMat.emissiveIntensity = 2.0 + unit.pressFlash * 1.4;
        } else {
          unit.buzzerDome.position.y = 1.49;
          if (unit.isActive) {
            unit.rimMat.emissiveIntensity = 1.9 + Math.sin(elapsed * 3.2) * 0.35;
            unit.buzzerMat.emissiveIntensity = 1.6 + Math.sin(elapsed * 4.0) * 0.3;
          }
        }
      }
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      podiumUnits.forEach((u) => u.screenTexture.dispose());
    },
  };
}
