import type { TrcContextType } from '../../shared/types';
import type { ParticlePreset } from '../../shared/particles/particleEngine';
import type { GiftSoundKey } from '../../shared/audio/soundEngine';
import { sanitizeDisplayText, sanitizeOptionalPrice } from '../../shared/utilities/sanitize';

export type GiftTier = 1 | 2 | 3 | 4;

export type GiftPresentationMode = 'hero' | 'compact' | 'inline' | 'toast';

export const GIFT_TIER_DURATIONS_MS: Record<GiftTier, number> = {
  1: 1800,
  2: 2600,
  3: 3800,
  4: 4800,
};

export interface GiftPresentationConfig {
  accentHex: string;
  secondaryHex: string;
  stageAura: 'halo' | 'ripple' | 'beam' | 'ember' | 'steam' | 'net-flash' | 'soundwave' | 'spotlight' | 'royal-rays';
  cssAnimationClass: string;
  supportsFullTakeover: boolean;
}

export interface GiftCatalogItem {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  tier: GiftTier;
  durationMs: number;
  animationKey: ParticlePreset;
  soundKey: GiftSoundKey;
  assetPath: string;
  category: 'respect' | 'energy' | 'culture' | 'celebration' | 'royalty' | 'apex';
  /** Tier 4 apex scene id. When set the overlay renders the layered habitat scene instead of art. */
  apexScene?: string;
  enabled: boolean;
  presentation: GiftPresentationConfig;
}

/**
 * Universal Gift Event Contract.
 * Supplied externally by TRC real-time channels or demo simulators.
 * Prices are strictly optional presentation values supplied by the caller.
 */
export interface GiftEvent {
  id: string;
  giftId: string;
  senderId?: string;
  senderName: string;
  recipientId?: string;
  recipientName: string;
  contextType: TrcContextType;
  contextId: string;
  quantity: number;
  comboIndex?: number;
  comboCount?: number;
  priceDisplay?: string;
  createdAt: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface GiftQueueSnapshot {
  contextKey: string;
  activeEvent: GiftEvent | null;
  pendingEvents: readonly GiftEvent[];
  queueLength: number;
  processedCount: number;
  isPlaying: boolean;
}

export interface GiftEventInput {
  id?: string;
  giftId: string;
  senderId?: string;
  senderName: string;
  recipientId?: string;
  recipientName: string;
  contextType: TrcContextType;
  contextId: string;
  quantity?: number;
  comboIndex?: number;
  comboCount?: number;
  priceDisplay?: string;
  createdAt?: string;
  metadata?: Record<string, string | number | boolean>;
}

let eventCounter = 0;

export function createGiftEvent(input: GiftEventInput): GiftEvent {
  eventCounter += 1;
  const safeSender = sanitizeDisplayText(input.senderName, 40) || 'Clan Member';
  const safeRecipient = sanitizeDisplayText(input.recipientName, 40) || 'Stage Host';
  const qty = Number.isFinite(input.quantity) ? Math.max(1, Math.min(999, Math.floor(input.quantity!))) : 1;

  return {
    id:
      input.id && input.id.trim().length > 0
        ? input.id.trim()
        : `trc_gift_${Date.now()}_${eventCounter}`,
    giftId: input.giftId.trim(),
    senderId: input.senderId,
    senderName: safeSender,
    recipientId: input.recipientId,
    recipientName: safeRecipient,
    contextType: input.contextType,
    contextId: sanitizeDisplayText(input.contextId, 64) || 'default',
    quantity: qty,
    comboIndex:
      input.comboIndex !== undefined && input.comboIndex > 0
        ? Math.floor(input.comboIndex)
        : undefined,
    comboCount:
      input.comboCount !== undefined && input.comboCount > 0
        ? Math.floor(input.comboCount)
        : undefined,
    priceDisplay: sanitizeOptionalPrice(input.priceDisplay),
    createdAt: input.createdAt || new Date().toISOString(),
    metadata: input.metadata,
  };
}

export function isValidGiftEvent(event: GiftEvent | null | undefined): event is GiftEvent {
  if (!event) return false;
  return (
    typeof event.id === 'string' &&
    event.id.trim().length > 0 &&
    typeof event.giftId === 'string' &&
    event.giftId.trim().length > 0 &&
    typeof event.senderName === 'string' &&
    typeof event.recipientName === 'string'
  );
}

