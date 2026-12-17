import { GIFT_TIER_DURATIONS_MS, type GiftCatalogItem, type GiftTier } from '../events/types';

/**
 * Data-driven 12-gift TRC catalogue manifest.
 * Zero SVG gifts: flagship gifts use studio 3D raster renders with real-time
 * luminance-screen transparency; companion gifts use high-gloss procedural 3D
 * HTML5 Canvas rendering. Zero hardcoded coin prices.
 */
export const INITIAL_GIFT_CATALOG: readonly GiftCatalogItem[] = [
  // TIER 1 — QUICK POP AND SLIDE (1.8 seconds)
  {
    id: 'appreciation',
    name: 'Appreciation',
    subtitle: 'Gratitude Emblem',
    description: 'A faceted 3D violet-and-gold crystal heart crest materialising with a brilliant glint and halo.',
    tier: 1,
    durationMs: GIFT_TIER_DURATIONS_MS[1],
    animationKey: 'appreciation',
    soundKey: 'appreciation',
    assetPath: 'canvas://appreciation',
    category: 'respect',
    enabled: true,
    presentation: {
      accentHex: '#A78BFA',
      secondaryHex: '#D4AF37',
      stageAura: 'halo',
      cssAnimationClass: 'trc-gift-appreciation',
      supportsFullTakeover: false,
    },
  },
  {
    id: 'handshake',
    name: 'Handshake',
    subtitle: 'Respect Handshake',
    description: 'Emerald-and-gold 3D respect emblem joining with a pulse and golden energy shockwave.',
    tier: 1,
    durationMs: GIFT_TIER_DURATIONS_MS[1],
    animationKey: 'handshake',
    soundKey: 'handshake',
    assetPath: 'canvas://handshake',
    category: 'respect',
    enabled: true,
    presentation: {
      accentHex: '#10B981',
      secondaryHex: '#D4AF37',
      stageAura: 'ripple',
      cssAnimationClass: 'trc-gift-handshake',
      supportsFullTakeover: false,
    },
  },
  {
    id: 'friendship',
    name: 'Friendship',
    subtitle: 'Clan Bond',
    description: 'Intertwined 3D metallic gold and indigo torus rings locking together with a synchronised glow.',
    tier: 1,
    durationMs: GIFT_TIER_DURATIONS_MS[1],
    animationKey: 'friendship',
    soundKey: 'friendship',
    assetPath: 'canvas://friendship',
    category: 'respect',
    enabled: true,
    presentation: {
      accentHex: '#6366F1',
      secondaryHex: '#D4AF37',
      stageAura: 'halo',
      cssAnimationClass: 'trc-gift-friendship',
      supportsFullTakeover: false,
    },
  },
  {
    id: 'star',
    name: 'Star',
    subtitle: 'Rising Star',
    description: 'A dimensional 3D golden star spinning with metallic sheen, radiant beam, and sparkling highlights.',
    tier: 1,
    durationMs: GIFT_TIER_DURATIONS_MS[1],
    animationKey: 'star',
    soundKey: 'star',
    assetPath: 'canvas://star',
    category: 'energy',
    enabled: true,
    presentation: {
      accentHex: '#F59E0B',
      secondaryHex: '#FDE68A',
      stageAura: 'beam',
      cssAnimationClass: 'trc-gift-star',
      supportsFullTakeover: false,
    },
  },

  // TIER 2 — MID-STAGE PARTICLE BURST (2.6 seconds)
  {
    id: 'fire',
    name: 'Fire',
    subtitle: 'Arena Fire',
    description: 'A blazing coral-and-gold volumetric ember column rising across the stage with roaring sparks.',
    tier: 2,
    durationMs: GIFT_TIER_DURATIONS_MS[2],
    animationKey: 'fire',
    soundKey: 'fire',
    assetPath: 'canvas://fire',
    category: 'energy',
    enabled: true,
    presentation: {
      accentHex: '#FB7185',
      secondaryHex: '#F59E0B',
      stageAura: 'ember',
      cssAnimationClass: 'trc-gift-fire',
      supportsFullTakeover: false,
    },
  },
  {
    id: 'suya',
    name: 'Suya',
    subtitle: 'Spicy Suya Grill',
    description: 'A sizzling 3D golden suya skewer with glowing coals, aromatic smoke swirls, and warm sparks.',
    tier: 2,
    durationMs: GIFT_TIER_DURATIONS_MS[2],
    animationKey: 'suya',
    soundKey: 'suya',
    assetPath: 'canvas://suya',
    category: 'culture',
    enabled: true,
    presentation: {
      accentHex: '#EA580C',
      secondaryHex: '#FDE047',
      stageAura: 'steam',
      cssAnimationClass: 'trc-gift-suya',
      supportsFullTakeover: false,
    },
  },
  {
    id: 'football',
    name: 'Football',
    subtitle: 'Top-Corner Strike',
    description: 'A 3D emerald-and-gold championship football curving across the stage into the top corner with a dramatic net flash.',
    tier: 2,
    durationMs: GIFT_TIER_DURATIONS_MS[2],
    animationKey: 'football',
    soundKey: 'football',
    assetPath: '/gift-engine/gifts/top-corner-football.webp',
    category: 'energy',
    enabled: true,
    presentation: {
      accentHex: '#10B981',
      secondaryHex: '#FDE047',
      stageAura: 'net-flash',
      cssAnimationClass: 'trc-gift-football',
      supportsFullTakeover: false,
    },
  },
  {
    id: 'talking-drum',
    name: 'Talking Drum',
    subtitle: 'Gangan',
    description: '3D carved mahogany and gold West African talking drum pulsing with expanding golden soundwaves.',
    tier: 2,
    durationMs: GIFT_TIER_DURATIONS_MS[2],
    animationKey: 'talking-drum',
    soundKey: 'talking-drum',
    assetPath: '/gift-engine/gifts/talking-drum.webp',
    category: 'culture',
    enabled: true,
    presentation: {
      accentHex: '#D4AF37',
      secondaryHex: '#10B981',
      stageAura: 'soundwave',
      cssAnimationClass: 'trc-gift-drum',
      supportsFullTakeover: false,
    },
  },

  // TIER 3 — FULL-STAGE TIKTOK HERO TAKEOVER (3.8 seconds)
  {
    id: 'jollof',
    name: 'Jollof',
    subtitle: 'Party Jollof Pot',
    description: '3D ornate Nigerian party-jollof cauldron with levitating golden lid, aroma swirls, and stage confetti.',
    tier: 3,
    durationMs: GIFT_TIER_DURATIONS_MS[3],
    animationKey: 'jollof',
    soundKey: 'jollof',
    assetPath: '/gift-engine/gifts/party-jollof.webp',
    category: 'culture',
    enabled: true,
    presentation: {
      accentHex: '#EA580C',
      secondaryHex: '#D4AF37',
      stageAura: 'steam',
      cssAnimationClass: 'trc-gift-jollof',
      supportsFullTakeover: true,
    },
  },
  {
    id: 'celebration',
    name: 'Celebration',
    subtitle: 'Owambe Spray Shower',
    description: '3D emerald-and-gold Owambe hand fan with sweeping concert spotlights and festive spray confetti.',
    tier: 3,
    durationMs: GIFT_TIER_DURATIONS_MS[3],
    animationKey: 'celebration',
    soundKey: 'celebration',
    assetPath: '/gift-engine/gifts/owambe-spray.webp',
    category: 'celebration',
    enabled: true,
    presentation: {
      accentHex: '#10B981',
      secondaryHex: '#D4AF37',
      stageAura: 'spotlight',
      cssAnimationClass: 'trc-gift-celebration',
      supportsFullTakeover: true,
    },
  },
  {
    id: 'trophy',
    name: 'Trophy',
    subtitle: 'Champion Cup',
    description: '3D sculpted metallic gold championship trophy rising with a fireworks halo and radiant reflections.',
    tier: 3,
    durationMs: GIFT_TIER_DURATIONS_MS[3],
    animationKey: 'trophy',
    soundKey: 'trophy',
    assetPath: '/gift-engine/gifts/champion-trophy.webp',
    category: 'royalty',
    enabled: true,
    presentation: {
      accentHex: '#D4AF37',
      secondaryHex: '#10B981',
      stageAura: 'spotlight',
      cssAnimationClass: 'trc-gift-trophy',
      supportsFullTakeover: true,
    },
  },
  {
    id: 'crown',
    name: 'Crown',
    subtitle: 'Royal Crown Rain',
    description: '3D jewelled royal crown descending through volumetric god-rays, glowing gems, and celebratory rain.',
    tier: 3,
    durationMs: GIFT_TIER_DURATIONS_MS[3],
    animationKey: 'crown',
    soundKey: 'crown',
    assetPath: '/gift-engine/gifts/royal-crown.webp',
    category: 'royalty',
    enabled: true,
    presentation: {
      accentHex: '#D4AF37',
      secondaryHex: '#6366F1',
      stageAura: 'royal-rays',
      cssAnimationClass: 'trc-gift-crown',
      supportsFullTakeover: true,
    },
  },

  // TIER 4 — APEX 3D SCENES (4.8 seconds). Layered habitat + animal choreography (apex scene).
  {
    id: 'panda',
    name: 'Bamboo Royal',
    subtitle: 'Giant Panda',
    description: 'Studio giant panda in a royal gold collar with emerald jade bamboo.',
    tier: 4,
    durationMs: GIFT_TIER_DURATIONS_MS[4],
    animationKey: 'celebration',
    soundKey: 'friendship',
    assetPath: '/gift-stage/gifts/tier4/panda-animal.webp',
    category: 'apex',
    enabled: true,
    apexScene: 'panda',
    presentation: {
      accentHex: '#F5C84C',
      secondaryHex: '#10B981',
      stageAura: 'spotlight',
      cssAnimationClass: 'trc-gift-apex',
      supportsFullTakeover: true,
    },
  },
  {
    id: 'dolphin',
    name: 'Celestial Dolphin',
    subtitle: 'Crystal Breach',
    description: 'Silver-blue dolphin breaching through luminous crystal water ribbons.',
    tier: 4,
    durationMs: GIFT_TIER_DURATIONS_MS[4],
    animationKey: 'celebration',
    soundKey: 'handshake',
    assetPath: '/gift-stage/gifts/tier4/dolphin-animal.webp',
    category: 'apex',
    enabled: true,
    apexScene: 'dolphin',
    presentation: {
      accentHex: '#22D3EE',
      secondaryHex: '#F5C84C',
      stageAura: 'spotlight',
      cssAnimationClass: 'trc-gift-apex',
      supportsFullTakeover: true,
    },
  },
  {
    id: 'komodo-dragon',
    name: 'Komodo Sovereign',
    subtitle: 'Emerald Dragon',
    description: 'Armoured emerald-obsidian Komodo dragon with a golden crest.',
    tier: 4,
    durationMs: GIFT_TIER_DURATIONS_MS[4],
    animationKey: 'celebration',
    soundKey: 'fire',
    assetPath: '/gift-stage/gifts/tier4/komodo-dragon-animal.webp',
    category: 'apex',
    enabled: true,
    apexScene: 'komodo-dragon',
    presentation: {
      accentHex: '#10B981',
      secondaryHex: '#F97316',
      stageAura: 'spotlight',
      cssAnimationClass: 'trc-gift-apex',
      supportsFullTakeover: true,
    },
  },
  {
    id: 'polar-bear',
    name: 'Frost Monarch',
    subtitle: 'Arctic Roar',
    description: 'Roaring arctic polar bear shattering crystal ice with a silver salmon.',
    tier: 4,
    durationMs: GIFT_TIER_DURATIONS_MS[4],
    animationKey: 'celebration',
    soundKey: 'star',
    assetPath: '/gift-stage/gifts/tier4/polar-bear-animal.webp',
    category: 'apex',
    enabled: true,
    apexScene: 'polar-bear',
    presentation: {
      accentHex: '#38BDF8',
      secondaryHex: '#F5C84C',
      stageAura: 'spotlight',
      cssAnimationClass: 'trc-gift-apex',
      supportsFullTakeover: true,
    },
  },
  {
    id: 'black-jaguar',
    name: 'Obsidian Jaguar',
    subtitle: 'Night Pounce',
    description: 'Melanistic black jaguar mid-pounce with gilded emerald rim light.',
    tier: 4,
    durationMs: GIFT_TIER_DURATIONS_MS[4],
    animationKey: 'celebration',
    soundKey: 'fire',
    assetPath: '/gift-stage/gifts/tier4/black-jaguar-animal.webp',
    category: 'apex',
    enabled: true,
    apexScene: 'black-jaguar',
    presentation: {
      accentHex: '#D4AF37',
      secondaryHex: '#10B981',
      stageAura: 'spotlight',
      cssAnimationClass: 'trc-gift-apex',
      supportsFullTakeover: true,
    },
  },
];

/**
 * Runtime extensible gift catalogue registry.
 * Supports server-supplied manifests, dynamic gift registration, and active/inactive toggling.
 */
export class GiftCatalogRegistry {
  private items: Map<string, GiftCatalogItem>;

  constructor(initialItems: readonly GiftCatalogItem[] = INITIAL_GIFT_CATALOG) {
    this.items = new Map(initialItems.map((item) => [item.id, { ...item }]));
  }

  public getAll(includeDisabled = false): GiftCatalogItem[] {
    const all = Array.from(this.items.values());
    return includeDisabled ? all : all.filter((g) => g.enabled);
  }

  public getById(id: string, includeDisabled = false): GiftCatalogItem | undefined {
    const found = this.items.get(id);
    if (!found) return undefined;
    if (!includeDisabled && !found.enabled) return undefined;
    return found;
  }

  public getByTier(tier: GiftTier, includeDisabled = false): GiftCatalogItem[] {
    return this.getAll(includeDisabled).filter((g) => g.tier === tier);
  }

  public registerGift(item: GiftCatalogItem): void {
    this.items.set(item.id, { ...item });
  }

  public replaceCatalog(items: readonly GiftCatalogItem[]): void {
    this.items = new Map(items.map((item) => [item.id, { ...item }]));
  }

  public setEnabled(giftId: string, enabled: boolean): boolean {
    const existing = this.items.get(giftId);
    if (!existing) return false;
    this.items.set(giftId, { ...existing, enabled });
    return true;
  }
}

export const defaultGiftCatalog = new GiftCatalogRegistry(INITIAL_GIFT_CATALOG);


