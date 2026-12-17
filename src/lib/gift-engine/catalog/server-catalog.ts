import {
  defaultGiftCatalog,
  type GiftCatalogRegistry,
} from "../gifts/catalog/giftCatalog";
import { GIFT_TIER_DURATIONS_MS, type GiftCatalogItem, type GiftTier } from "../gifts/events/types";
import type { ParticlePreset } from "../shared/particles/particleEngine";
import type { GiftSoundKey } from "../shared/audio/soundEngine";

/** Row shape returned by `GET /api/gifts/catalog` (prices are display-only for the picker). */
export interface ServerGiftCatalogRow {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  asset_url: string;
  price_trc?: number | string;
  tier?: number | null;
  animation_key?: string | null;
  category?: string | null;
}

const PARTICLE_PRESETS: readonly ParticlePreset[] = [
  "appreciation", "handshake", "friendship", "star", "fire", "suya",
  "football", "talking-drum", "jollof", "celebration", "trophy", "crown",
];

const TIER_DEFAULT_PRESET: Record<GiftTier, ParticlePreset> = {
  1: "appreciation",
  2: "fire",
  3: "celebration",
  4: "celebration",
};

const TIER_DEFAULT_SOUND: Record<GiftTier, GiftSoundKey> = {
  1: "appreciation",
  2: "fire",
  3: "celebration",
  4: "star",
};

const CATEGORIES = ["respect", "energy", "culture", "celebration", "royalty", "apex"] as const;
const ACCENT_BY_TIER: Record<GiftTier, [string, string]> = {
  1: ["#34D399", "#F5D37B"],
  2: ["#F97316", "#FACC15"],
  3: ["#D4AF37", "#10B981"],
  4: ["#D4AF37", "#38BDF8"],
};

function normaliseTier(value: unknown): GiftTier {
  const n = Number(value);
  return n === 2 || n === 3 || n === 4 ? (n as GiftTier) : 1;
}

function isRasterAsset(url: string): boolean {
  const path = url.split(/[?#]/)[0] ?? "";
  return /\.(webp|png|jpe?g|avif|gif)$/i.test(path) && (url.startsWith("/") || url.startsWith("https://"));
}

/**
 * Builds a presentation entry for a gift an admin added after the engine shipped.
 * Returns `null` when the art is not a safe raster image so nothing unsafe is ever rendered.
 */
export function serverRowToCatalogItem(row: ServerGiftCatalogRow): GiftCatalogItem | null {
  if (!row.slug || !isRasterAsset(row.asset_url)) return null;
  // Apex scenes need bespoke layered art; admin-created gifts top out at Tier 3.
  const tier = Math.min(3, normaliseTier(row.tier)) as GiftTier;
  const animation = PARTICLE_PRESETS.includes(row.animation_key as ParticlePreset)
    ? (row.animation_key as ParticlePreset)
    : TIER_DEFAULT_PRESET[tier];
  const category = (CATEGORIES as readonly string[]).includes(row.category ?? "")
    ? (row.category as GiftCatalogItem["category"])
    : "celebration";
  const [accentHex, secondaryHex] = ACCENT_BY_TIER[tier];
  return {
    id: row.slug,
    name: row.title,
    subtitle: row.title,
    description: row.description ?? "",
    tier,
    durationMs: GIFT_TIER_DURATIONS_MS[tier],
    animationKey: animation,
    soundKey: TIER_DEFAULT_SOUND[tier],
    assetPath: row.asset_url,
    category,
    enabled: true,
    presentation: {
      accentHex,
      secondaryHex,
      stageAura: "spotlight",
      cssAnimationClass: `trc-gift-${animation}`,
      supportsFullTakeover: tier >= 3,
    },
  };
}

/**
 * Registers server-defined gifts the engine does not know yet. Built-in gifts keep their bespoke
 * choreography; the server never overrides them. Deactivated gifts are not disabled here because a
 * gift sent before deactivation must still animate when replayed. Returns the slugs registered.
 */
export function hydrateGiftCatalog(
  rows: readonly ServerGiftCatalogRow[],
  registry: GiftCatalogRegistry = defaultGiftCatalog,
): string[] {
  const added: string[] = [];
  for (const row of rows) {
    if (!row.slug || registry.getById(row.slug, true)) continue;
    const item = serverRowToCatalogItem(row);
    if (!item) continue;
    registry.registerGift(item);
    added.push(item.id);
  }
  return added;
}

let hydration: Promise<string[]> | null = null;

/** Fetches `/api/gifts/catalog` once per page session and registers new gifts. */
export function hydrateGiftCatalogFromServer(): Promise<string[]> {
  if (!hydration) {
    hydration = fetch("/api/gifts/catalog", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { items: [] }))
      .then((json: { items?: ServerGiftCatalogRow[] }) => hydrateGiftCatalog(json.items ?? []))
      .catch(() => {
        hydration = null;
        return [];
      });
  }
  return hydration;
}
