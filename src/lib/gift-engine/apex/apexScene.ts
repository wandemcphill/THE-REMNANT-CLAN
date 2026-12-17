export type ApexGiftId =
  | 'polar-bear'
  | 'komodo-dragon'
  | 'panda'
  | 'dolphin'
  | 'black-jaguar';

export interface ApexMediaConfig {
  animalPath: string;
  envPath: string;
  alt: string;
  /** Optional soft bottom feathering so water-emerging animals blend into their habitat. */
  featherBottom?: boolean;
}

export const APEX_MEDIA_ASSETS: Record<ApexGiftId, ApexMediaConfig> = {
  'polar-bear': {
    animalPath: '/gift-stage/gifts/tier4/polar-bear-animal.webp',
    envPath: '/gift-stage/gifts/tier4/polar-bear-env.webp',
    alt: 'Frost Monarch — 3D studio roaring arctic polar bear shattering crystal ice with silver salmon',
  },
  'komodo-dragon': {
    animalPath: '/gift-stage/gifts/tier4/komodo-dragon-animal.webp',
    envPath: '/gift-stage/gifts/tier4/komodo-dragon-env.webp',
    alt: 'Komodo Sovereign — 3D studio armored emerald-obsidian Komodo dragon on a volcanic shore',
  },
  panda: {
    animalPath: '/gift-stage/gifts/tier4/panda-animal.webp',
    envPath: '/gift-stage/gifts/tier4/panda-env.webp',
    alt: 'Bamboo Royal — 3D studio giant panda in royal gold collar with emerald bamboo',
  },
  dolphin: {
    animalPath: '/gift-stage/gifts/tier4/dolphin-animal.webp',
    envPath: '/gift-stage/gifts/tier4/dolphin-env.webp',
    alt: 'Celestial Dolphin — 3D studio silver-blue dolphin breaching in crystal water ribbons',
  },
  'black-jaguar': {
    animalPath: '/gift-stage/gifts/tier4/black-jaguar-animal.webp',
    envPath: '/gift-stage/gifts/tier4/black-jaguar-env.webp',
    alt: 'Obsidian Jaguar — 3D studio melanistic black jaguar mid-pounce in a moonlit rainforest',
  },
};

const APEX_IDS = new Set<string>(Object.keys(APEX_MEDIA_ASSETS) as ApexGiftId[]);

export function isApexGift(id: string): id is ApexGiftId {
  return APEX_IDS.has(id);
}

let preloaded = false;
const preloadCache: HTMLImageElement[] = [];

/**
 * Warms the browser image cache for all Tier 4 photorealistic animal & environment
 * layers so the first live broadcast trigger displays instantaneously with zero pop-in.
 */
export function preloadApexAssets(): void {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;
  (Object.values(APEX_MEDIA_ASSETS) as ApexMediaConfig[]).forEach((cfg) => {
    const envImg = new Image();
    envImg.decoding = 'async';
    envImg.src = cfg.envPath;
    preloadCache.push(envImg);

    const animalImg = new Image();
    animalImg.decoding = 'async';
    animalImg.src = cfg.animalPath;
    preloadCache.push(animalImg);
  });
}

/**
 * Builds the layered, transparent-stage-ready photorealistic composition for a Tier 4
 * Apex Exotic gift:
 *  - `.trc-t4-env-portal`: Feathered radial-masked realistic environment with Ken Burns & parallax
 *  - `.trc-t4-rim-ring`: Subtle broadcast gold/accent luminous halo framing the vignette
 *  - `.trc-t4-animal-layer`: Transparent foreground realistic animal cutout breaking out in 3D depth
 *  - `.trc-t4-fg-light`: Atmospheric lighting sweep synced to the gift's impact peak
 */
export function buildApexSceneNode(id: string): HTMLElement | null {
  if (!isApexGift(id)) return null;
  const cfg = APEX_MEDIA_ASSETS[id];

  const scene = document.createElement('div');
  scene.className = `trc-t4-scene trc-t4-scene-${id}`;
  scene.setAttribute('role', 'img');
  scene.setAttribute('aria-label', cfg.alt);

  // 0. Flagship broadcast golden sunburst rays behind the feathered habitat portal
  const rays = document.createElement('div');
  rays.className = 'trc-t4-rays';

  // 1. Feathered environment vignette portal (genuinely transparent outside focal ellipse)
  const envPortal = document.createElement('div');
  envPortal.className = 'trc-t4-env-portal';

  const envImg = document.createElement('img');
  envImg.className = 'trc-t4-env-img';
  envImg.src = cfg.envPath;
  envImg.alt = '';
  envImg.draggable = false;
  envImg.decoding = 'async';

  const envAtmo = document.createElement('div');
  envAtmo.className = 'trc-t4-env-atmo';

  envPortal.appendChild(envImg);
  envPortal.appendChild(envAtmo);

  // 2. Subtle cinematic broadcast accent rim framing the feathered portal
  const rimRing = document.createElement('div');
  rimRing.className = 'trc-t4-rim-ring';

  // 3. Foreground realistic animal cutout (breaks out beyond the portal edge for 3D depth)
  const animalLayer = document.createElement('div');
  animalLayer.className = 'trc-t4-animal-layer';

  const animalImg = document.createElement('img');
  animalImg.className = cfg.featherBottom
    ? 'trc-t4-animal-img trc-t4-animal-feather-bottom'
    : 'trc-t4-animal-img';
  animalImg.src = cfg.animalPath;
  animalImg.alt = cfg.alt;
  animalImg.draggable = false;
  animalImg.decoding = 'async';

  animalLayer.appendChild(animalImg);

  // 4. Foreground atmospheric light/glint overlay synced to impact beats
  const fgLight = document.createElement('div');
  fgLight.className = 'trc-t4-fg-light';

  scene.appendChild(rays);
  scene.appendChild(envPortal);
  scene.appendChild(rimRing);
  scene.appendChild(animalLayer);
  scene.appendChild(fgLight);

  return scene;
}


