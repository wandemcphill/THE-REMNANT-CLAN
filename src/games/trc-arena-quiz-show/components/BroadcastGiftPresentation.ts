import { GiftCatalogueItem, GiftPresentationEvent } from '../types/contracts';

export type ExternalGiftRenderer = (
  container: HTMLElement,
  event: GiftPresentationEvent,
  options: { lowData: boolean; reducedMotion: boolean }
) => void;

export interface BroadcastGiftPresentationProps {
  activeGift: GiftPresentationEvent | null;
  queueLength: number;
  isPublicRevealActive: boolean;
  lowData: boolean;
  reducedMotion?: boolean;
}

const GIFT_ICONS: Record<GiftCatalogueItem['iconKey'], string> = {
  crown: '👑',
  spark: '⚡',
  drum: '🥁',
  trophy: '🏆',
  star: '✦',
  comet: '☄',
};

/**
 * REUSABLE BROADCAST GIFT PRESENTATION ADAPTER (SPECTATOR-ONLY)
 *
 * Designed so an external gift animation library can plug into
 * `registerGiftRenderer(...)` without rewriting spectator broadcast layouts.
 * Renders a cinematic 3D-perspective spatial gift tribute by default, while
 * respecting queue deferral during Public Reveal, Low-Data, and Reduced Motion.
 */
export class BroadcastGiftPresentation {
  public readonly el: HTMLDivElement;
  private cardHostEl: HTMLDivElement;
  private queueBadgeEl: HTMLSpanElement;
  private externalRenderer: ExternalGiftRenderer | null = null;
  private lastEventId: string | null = null;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'epa-gift-adapter';
    this.el.setAttribute('aria-live', 'polite');
    this.el.innerHTML = `
      <div class="epa-gift-adapter__header">
        <span class="epa-gift-adapter__label">3D BROADCAST GIFT ADAPTER</span>
        <span class="epa-gift-adapter__queue">QUEUE: 0</span>
      </div>
      <div class="epa-gift-adapter__stage"></div>
    `;

    this.cardHostEl = this.el.querySelector('.epa-gift-adapter__stage') as HTMLDivElement;
    this.queueBadgeEl = this.el.querySelector('.epa-gift-adapter__queue') as HTMLSpanElement;
  }

  /**
   * Plug in an external gift animation module renderer.
   */
  public registerGiftRenderer(renderer: ExternalGiftRenderer): void {
    this.externalRenderer = renderer;
  }

  public update(props: BroadcastGiftPresentationProps): void {
    const { activeGift, queueLength, isPublicRevealActive, lowData, reducedMotion } = props;

    this.queueBadgeEl.textContent = isPublicRevealActive && queueLength > 0
      ? `QUEUED DURING REVEAL: ${queueLength}`
      : `QUEUE: ${queueLength}`;

    this.el.classList.toggle('is-deferred', isPublicRevealActive);

    if (!activeGift || isPublicRevealActive) {
      if (this.lastEventId !== null) {
        this.lastEventId = null;
      }
      this.cardHostEl.innerHTML = isPublicRevealActive && (activeGift || queueLength > 0)
        ? `<div class="epa-gift-adapter__idle">Gift animation queued while official reveal is on air</div>`
        : `<div class="epa-gift-adapter__idle">Ready for simulated spectator tributes • 3D adapter slot active</div>`;
      return;
    }

    if (this.lastEventId === activeGift.eventId) {
      return;
    }
    this.lastEventId = activeGift.eventId;
    this.cardHostEl.innerHTML = '';

    if (this.externalRenderer) {
      this.externalRenderer(this.cardHostEl, activeGift, {
        lowData,
        reducedMotion: Boolean(reducedMotion),
      });
      return;
    }

    // Cinematic 3D-perspective spatial gift tribute presentation
    const sparkCount = lowData || reducedMotion ? 0 : 8;
    let sparksHtml = '';
    for (let i = 0; i < sparkCount; i++) {
      const deg = i * 45;
      sparksHtml += `<span class="epa-gift-3d-spark" style="--spark-deg:${deg}deg;--spark-delay:${i * 0.04}s"></span>`;
    }

    const banner = document.createElement('div');
    banner.className = `epa-gift-banner epa-gift-banner--3d${reducedMotion ? ' is-reduced' : ''}${lowData ? ' is-low-data' : ''}`;
    banner.style.setProperty('--gift-accent', activeGift.giftAccent);
    banner.innerHTML = `
      <div class="epa-gift-3d-beam" aria-hidden="true"></div>
      <div class="epa-gift-3d-pedestal" aria-hidden="true">
        <div class="epa-gift-3d-ring"></div>
        <div class="epa-gift-3d-emblem">${GIFT_ICONS[activeGift.giftIconKey]}</div>
        ${sparksHtml}
      </div>
      <div class="epa-gift-banner__info">
        <div class="epa-gift-banner__kicker">3D LIVE STAGE TRIBUTE</div>
        <div class="epa-gift-banner__top">
          <strong class="epa-gift-banner__sender"></strong>
          <span class="epa-gift-banner__verb">sent</span>
          <strong class="epa-gift-banner__gift"></strong>
        </div>
        <div class="epa-gift-banner__sub"></div>
      </div>
      <div class="epa-gift-banner__badges">
        <span class="epa-gift-banner__qty">x${activeGift.quantity}</span>
        ${activeGift.comboCount && activeGift.comboCount > 1 ? `<span class="epa-gift-banner__combo">COMBO x${activeGift.comboCount}</span>` : ''}
        ${activeGift.dynamicPriceBadge ? `<span class="epa-gift-banner__price">${activeGift.dynamicPriceBadge}</span>` : ''}
      </div>
    `;

    (banner.querySelector('.epa-gift-banner__sender') as HTMLElement).textContent = activeGift.senderName;
    (banner.querySelector('.epa-gift-banner__gift') as HTMLElement).textContent = activeGift.giftName;
    (banner.querySelector('.epa-gift-banner__sub') as HTMLElement).textContent =
      `To ${activeGift.recipientName} • SIMULATED TRIBUTE (NO REAL COINS)`;

    this.cardHostEl.appendChild(banner);
  }
}
