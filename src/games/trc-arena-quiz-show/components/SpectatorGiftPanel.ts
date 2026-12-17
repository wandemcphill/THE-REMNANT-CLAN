import { GiftCatalogueItem, GiftRecipient } from '../types/contracts';

export interface SpectatorGiftRequest {
  giftId: string;
  recipientId: string;
  quantity: number;
}

export interface SpectatorGiftPanelProps {
  catalogue: GiftCatalogueItem[];
  recipients: GiftRecipient[];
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
 * Interactive Spectator Gift Catalogue & Simulated Presentation Trigger.
 * Never processes payments or deducts real coins.
 */
export class SpectatorGiftPanel {
  public readonly el: HTMLElement;
  private toggleBtn: HTMLButtonElement;
  private drawerEl: HTMLDivElement;
  private recipientSelectEl: HTMLSelectElement;
  private catalogueGridEl: HTMLDivElement;
  private previewEl: HTMLDivElement;
  private sendBtn: HTMLButtonElement;

  private isOpen = false;
  private selectedGiftId: string | null = null;
  private selectedRecipientId: string | null = null;
  private catalogue: GiftCatalogueItem[] = [];
  private recipients: GiftRecipient[] = [];
  private onGiftRequest: (req: SpectatorGiftRequest) => void;

  constructor(onGiftRequest: (req: SpectatorGiftRequest) => void) {
    this.onGiftRequest = onGiftRequest;
    this.el = document.createElement('section');
    this.el.className = 'epa-gift-panel';
    this.el.setAttribute('aria-label', 'Spectator Simulated Gifting');

    this.el.innerHTML = `
      <div class="epa-gift-panel__bar">
        <div class="epa-gift-panel__summary">
          <span class="epa-gift-panel__title">AUDIENCE TRIBUTES</span>
          <span class="epa-sim-tag">SIMULATED • NO REAL COINS</span>
        </div>
        <button type="button" class="epa-btn epa-btn--gold epa-gift-toggle">OPEN GIFT CATALOGUE</button>
      </div>
      <div class="epa-gift-drawer is-hidden">
        <div class="epa-gift-row">
          <label class="epa-gift-label" for="epa-gift-recipient">ELIGIBLE RECIPIENT</label>
          <select id="epa-gift-recipient" class="epa-gift-select"></select>
        </div>
        <div class="epa-gift-grid"></div>
        <div class="epa-gift-footer">
          <div class="epa-gift-preview">Select a tribute to preview</div>
          <button type="button" class="epa-btn epa-btn--emerald epa-gift-send">SEND SIMULATED GIFT</button>
        </div>
      </div>
    `;

    this.toggleBtn = this.el.querySelector('.epa-gift-toggle') as HTMLButtonElement;
    this.drawerEl = this.el.querySelector('.epa-gift-drawer') as HTMLDivElement;
    this.recipientSelectEl = this.el.querySelector('.epa-gift-select') as HTMLSelectElement;
    this.catalogueGridEl = this.el.querySelector('.epa-gift-grid') as HTMLDivElement;
    this.previewEl = this.el.querySelector('.epa-gift-preview') as HTMLDivElement;
    this.sendBtn = this.el.querySelector('.epa-gift-send') as HTMLButtonElement;

    this.toggleBtn.addEventListener('click', () => {
      this.isOpen = !this.isOpen;
      this.drawerEl.classList.toggle('is-hidden', !this.isOpen);
      this.toggleBtn.textContent = this.isOpen ? 'CLOSE CATALOGUE' : 'OPEN GIFT CATALOGUE';
    });

    this.recipientSelectEl.addEventListener('change', () => {
      this.selectedRecipientId = this.recipientSelectEl.value;
      this.updatePreview();
    });

    this.sendBtn.addEventListener('click', () => {
      if (!this.selectedGiftId || !this.selectedRecipientId) return;
      const recipient = this.recipients.find((r) => r.id === this.selectedRecipientId);
      if (!recipient || !recipient.eligible) return;
      this.onGiftRequest({
        giftId: this.selectedGiftId,
        recipientId: this.selectedRecipientId,
        quantity: 1,
      });
    });
  }

  public update(props: SpectatorGiftPanelProps): void {
    this.catalogue = props.catalogue;
    this.recipients = props.recipients;

    if (!this.selectedGiftId && this.catalogue.length > 0) {
      this.selectedGiftId = this.catalogue[0].giftId;
    }

    const firstEligible = this.recipients.find((r) => r.eligible);
    if (!this.selectedRecipientId || !this.recipients.some((r) => r.id === this.selectedRecipientId && r.eligible)) {
      this.selectedRecipientId = firstEligible ? firstEligible.id : null;
    }

    // Populate recipients dropdown (showing ineligible recipients disabled with reason)
    this.recipientSelectEl.innerHTML = '';
    this.recipients.forEach((rec) => {
      const opt = document.createElement('option');
      opt.value = rec.id;
      opt.disabled = !rec.eligible;
      opt.selected = rec.id === this.selectedRecipientId;
      opt.textContent = rec.eligible
        ? `${rec.name} — ${rec.role}`
        : `${rec.name} (Ineligible: ${rec.ineligibleReason || 'Unavailable'})`;
      this.recipientSelectEl.appendChild(opt);
    });

    // Populate catalogue cards
    this.catalogueGridEl.innerHTML = '';
    this.catalogue.forEach((item) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `epa-gift-card${item.giftId === this.selectedGiftId ? ' is-selected' : ''}`;
      card.style.setProperty('--gift-accent', item.accentColor);
      card.innerHTML = `
        <span class="epa-gift-card__icon" aria-hidden="true">${GIFT_ICONS[item.iconKey]}</span>
        <span class="epa-gift-card__name"></span>
        <span class="epa-gift-card__badge"></span>
      `;
      (card.querySelector('.epa-gift-card__name') as HTMLSpanElement).textContent = item.name;
      (card.querySelector('.epa-gift-card__badge') as HTMLSpanElement).textContent = item.simulatedBadge;
      card.addEventListener('click', () => {
        this.selectedGiftId = item.giftId;
        this.update(props);
      });
      this.catalogueGridEl.appendChild(card);
    });

    this.updatePreview();
  }

  private updatePreview(): void {
    const gift = this.catalogue.find((g) => g.giftId === this.selectedGiftId);
    const rec = this.recipients.find((r) => r.id === this.selectedRecipientId && r.eligible);
    if (gift && rec) {
      this.previewEl.textContent = `Preview: ${gift.name} → ${rec.name} (${gift.tagline})`;
      this.sendBtn.disabled = false;
    } else {
      this.previewEl.textContent = 'Select an eligible recipient and tribute.';
      this.sendBtn.disabled = true;
    }
  }
}
