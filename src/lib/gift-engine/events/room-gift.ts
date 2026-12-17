import { defaultGiftCatalog, type GiftCatalogRegistry } from '../gifts/catalog/giftCatalog';
import { createGiftEvent, type GiftEvent } from '../gifts/events/types';
import type { TrcContextType } from '../shared/types';

/**
 * Verified gift broadcast, emitted by the server after `trc_send_simple_gift` succeeds
 * (see `src/lib/gifts/room-gift-broadcast.ts`). All fields beyond the original six are optional so
 * older publishers keep working.
 */
export interface RoomGiftPayload {
  id: string;
  senderUserId?: string;
  senderName: string;
  recipientUserId?: string;
  recipientName: string;
  kind: 'simple_appreciation' | 'sticker_pack_gift';
  title: string;
  priceTrc: number;
  assetUrl: string | null;
  sentAtMs?: number;
  /** Catalogue slug of the gift (preferred over asset/title resolution). */
  giftSlug?: string;
  /** Server-built combo position and size for the same sender + gift + context. */
  comboIndex?: number;
  comboCount?: number;
  quantity?: number;
}

/** Sticker-pack gifts have no bespoke animation, so they use the Tier 1 gratitude pop. */
export const STICKER_PACK_FALLBACK_GIFT = 'appreciation';

/**
 * Extracts a gift slug from an asset URL such as `/gifts/trc/star.svg`,
 * `/gift-engine/gifts/royal-crown.webp` or `/gift-stage/gifts/tier4/panda-animal.webp`.
 */
export function slugFromAssetUrl(assetUrl: string | null | undefined): string | null {
  if (!assetUrl) return null;
  const clean = assetUrl.split(/[?#]/)[0] ?? '';
  const base = clean.split('/').pop() ?? '';
  const stem = base.replace(/\.[a-z0-9]+$/i, '').replace(/-animal$/, '');
  return stem || null;
}

function normalise(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Resolves a TRC catalogue gift (slug, asset URL or display title) to an engine gift id. */
export function resolveEngineGiftId(
  input: { slug?: string | null; assetUrl?: string | null; title?: string | null },
  catalog: GiftCatalogRegistry = defaultGiftCatalog,
): string | null {
  const candidates = [input.slug, slugFromAssetUrl(input.assetUrl)].filter((v): v is string => Boolean(v));
  for (const candidate of candidates) {
    if (catalog.getById(candidate)) return candidate;
  }
  if (input.title) {
    const wanted = normalise(input.title);
    const match = catalog
      .getAll()
      .find((g) => normalise(g.name) === wanted || normalise(g.id) === wanted);
    if (match) return match.id;
  }
  return null;
}

export function formatPriceBadge(priceTrc: number): string | undefined {
  if (!Number.isFinite(priceTrc) || priceTrc <= 0) return undefined;
  return `${Math.round(priceTrc).toLocaleString('en-US')} TRC`;
}

/**
 * Converts a verified room gift broadcast into an engine `GiftEvent`.
 * Unknown gifts fall back to the Tier 1 pop so a verified gift is never silently dropped.
 * The price shown is the server-supplied `priceTrc`: the engine never invents prices.
 */
export function roomGiftToGiftEvent(
  payload: RoomGiftPayload,
  context: { contextType: TrcContextType; contextId: string },
  catalog: GiftCatalogRegistry = defaultGiftCatalog,
): GiftEvent {
  const resolved =
    payload.kind === 'sticker_pack_gift'
      ? STICKER_PACK_FALLBACK_GIFT
      : resolveEngineGiftId(
          { slug: payload.giftSlug, assetUrl: payload.assetUrl, title: payload.title },
          catalog,
        );
  return createGiftEvent({
    id: `room-gift-${payload.id}`,
    giftId: resolved ?? STICKER_PACK_FALLBACK_GIFT,
    senderId: payload.senderUserId,
    senderName: payload.senderName || 'Player',
    recipientId: payload.recipientUserId,
    recipientName: payload.recipientName || 'Player',
    contextType: context.contextType,
    contextId: context.contextId,
    quantity: payload.quantity,
    comboIndex: payload.comboIndex,
    comboCount: payload.comboCount,
    priceDisplay: formatPriceBadge(payload.priceTrc),
    createdAt: payload.sentAtMs ? new Date(payload.sentAtMs).toISOString() : undefined,
  });
}
