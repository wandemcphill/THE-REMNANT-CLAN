import { BuzzerState } from '../types/contracts';

export interface BuzzerControlProps {
  buzzer: BuzzerState;
  reducedMotion?: boolean;
}

/**
 * Tactile BUZZ IN! broadcast podium control.
 * Illuminates when enabled, triggers lightning-surge press animation,
 * and rejects repeated presses when locked.
 */
export class BuzzerControl {
  public readonly el: HTMLDivElement;
  private btnEl: HTMLButtonElement;
  private titleEl: HTMLSpanElement;
  private subEl: HTMLSpanElement;
  private onBuzz: () => void;
  private lastBuzzSeq = 0;

  constructor(onBuzz: () => void) {
    this.onBuzz = onBuzz;
    this.el = document.createElement('div');
    this.el.className = 'epa-buzzer-wrap';
    this.el.innerHTML = `
      <button type="button" class="epa-buzzer-btn">
        <span class="epa-buzzer-btn__bolt" aria-hidden="true">⚡</span>
        <span class="epa-buzzer-btn__copy">
          <span class="epa-buzzer-btn__title">BUZZ IN!</span>
          <span class="epa-buzzer-btn__sub">READY FOR STAGE SIGNAL</span>
        </span>
      </button>
    `;

    this.btnEl = this.el.querySelector('.epa-buzzer-btn') as HTMLButtonElement;
    this.titleEl = this.el.querySelector('.epa-buzzer-btn__title') as HTMLSpanElement;
    this.subEl = this.el.querySelector('.epa-buzzer-btn__sub') as HTMLSpanElement;

    this.btnEl.addEventListener('click', () => {
      if (this.btnEl.disabled) return;
      this.btnEl.classList.remove('is-pressed');
      void this.btnEl.offsetWidth;
      this.btnEl.classList.add('is-pressed');
      this.onBuzz();
    });
  }

  public update(props: BuzzerControlProps): void {
    const { buzzer, reducedMotion } = props;
    this.btnEl.disabled = !buzzer.enabled;

    this.btnEl.classList.remove('is-ready', 'is-locked', 'is-buzzed', 'is-reduced');
    if (reducedMotion) this.btnEl.classList.add('is-reduced');

    if (buzzer.buzzedContestantId) {
      this.btnEl.classList.add('is-buzzed');
      this.titleEl.textContent = `${buzzer.buzzedContestantName || 'CONTESTANT'} BUZZED!`;
      this.subEl.textContent = buzzer.buzzTimestampLabel
        ? `SIGNAL LOCKED • ${buzzer.buzzTimestampLabel}`
        : 'BUZZER LOCKED';
      if (buzzer.buzzSeq > this.lastBuzzSeq) {
        this.lastBuzzSeq = buzzer.buzzSeq;
        this.btnEl.classList.remove('is-pressed');
        void this.btnEl.offsetWidth;
        this.btnEl.classList.add('is-pressed');
      }
    } else if (buzzer.enabled) {
      this.btnEl.classList.add('is-ready');
      this.titleEl.textContent = 'BUZZ IN!';
      this.subEl.textContent = 'LIVE • TAP OR PRESS SPACE';
    } else {
      this.btnEl.classList.add('is-locked');
      this.titleEl.textContent = 'BUZZER LOCKED';
      this.subEl.textContent = buzzer.lockedReason || 'WAITING FOR STUDIO CUE';
    }
  }
}
