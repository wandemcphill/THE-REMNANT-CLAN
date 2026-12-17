import type { TrcGiftCatalogueItem, TrcGiftEngineEvent } from './types';

/**
 * Adapter contract for the external TRC twelve-gift animation engine.
 * This prototype intentionally does NOT recreate gift artwork or a duplicate
 * gifting library. Mount the external TRC renderer via `registerExternalGiftRenderer`.
 */
export interface ExternalTrcGiftRenderer {
  engineId: string;
  playGiftEvent: (
    event: TrcGiftEngineEvent,
    container: HTMLElement | null,
    options: { lowData: boolean; muted: boolean },
  ) => void;
  stop: () => void;
}

let registeredRenderer: ExternalTrcGiftRenderer | null = null;

export function registerExternalGiftRenderer(
  renderer: ExternalTrcGiftRenderer | null,
): void {
  registeredRenderer = renderer;
}

export function getExternalGiftRenderer(): ExternalTrcGiftRenderer | null {
  return registeredRenderer;
}

export interface NormalizedGiftDisplayPayload {
  eventId: string;
  giftId: string;
  senderName: string;
  recipientName: string;
  quantity: number;
  comboLabel: string | null;
  priceBadge: string;
  giftName: string;
  tierLabel: string;
  accent: 'gold' | 'coral' | 'emerald';
  usesExternalEngine: boolean;
  isSimulated: true;
}

export function adaptGiftEventForDisplay(
  event: TrcGiftEngineEvent,
  catalogueItem: TrcGiftCatalogueItem,
): NormalizedGiftDisplayPayload {
  return {
    eventId: event.eventId,
    giftId: event.giftId,
    senderName: event.senderName,
    recipientName: event.recipientName,
    quantity: event.quantity,
    comboLabel:
      event.comboCount && event.comboCount > 1 ? `×${event.comboCount} streak` : null,
    priceBadge: event.dynamicPriceBadge ?? catalogueItem.displayBadge,
    giftName: catalogueItem.name,
    tierLabel: catalogueItem.tierLabel,
    accent: catalogueItem.accent,
    usesExternalEngine: registeredRenderer !== null,
    isSimulated: true,
  };
}
