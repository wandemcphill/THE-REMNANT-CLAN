import { AnswerOptionId, ContestantRevealPayload } from '../types/contracts';

export interface AnswerRevealProps {
  reveal: ContestantRevealPayload;
  selectedOptionId: AnswerOptionId | null;
  reducedMotion?: boolean;
}

/**
 * Broadcast Answer Reveal Banner.
 * Displays Emerald spotlight for correct answer and controlled crimson shake for incorrect.
 */
export class AnswerReveal {
  public readonly el: HTMLDivElement;
  private iconEl: HTMLSpanElement;
  private headlineEl: HTMLDivElement;
  private detailEl: HTMLDivElement;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'epa-reveal-banner is-hidden';
    this.el.setAttribute('role', 'status');
    this.el.setAttribute('aria-live', 'polite');

    this.el.innerHTML = `
      <span class="epa-reveal-banner__icon" aria-hidden="true"></span>
      <div class="epa-reveal-banner__copy">
        <div class="epa-reveal-banner__headline"></div>
        <div class="epa-reveal-banner__detail"></div>
      </div>
    `;

    this.iconEl = this.el.querySelector('.epa-reveal-banner__icon') as HTMLSpanElement;
    this.headlineEl = this.el.querySelector('.epa-reveal-banner__headline') as HTMLDivElement;
    this.detailEl = this.el.querySelector('.epa-reveal-banner__detail') as HTMLDivElement;
  }

  public update(props: AnswerRevealProps): void {
    const { reveal, selectedOptionId, reducedMotion } = props;
    this.el.classList.remove('is-hidden', 'is-correct', 'is-incorrect', 'is-neutral', 'is-reduced');
    if (reducedMotion) this.el.classList.add('is-reduced');

    if (!reveal.isRevealed || !reveal.correctOptionId) {
      this.el.classList.add('is-hidden');
      return;
    }

    if (reveal.contestantResult === 'CORRECT') {
      this.el.classList.add('is-correct');
      this.iconEl.textContent = '✓';
      this.headlineEl.textContent = 'OFFICIAL REVEAL — CORRECT ANSWER!';
      this.detailEl.textContent = `Option ${reveal.correctOptionId} confirmed by studio adjudication.`;
    } else if (reveal.contestantResult === 'INCORRECT') {
      this.el.classList.add('is-incorrect');
      this.iconEl.textContent = '✕';
      this.headlineEl.textContent = 'OFFICIAL REVEAL — INCORRECT SELECTION';
      this.detailEl.textContent = `You selected ${selectedOptionId || '—'}. Official correct answer: Option ${reveal.correctOptionId}.`;
    } else {
      this.el.classList.add('is-neutral');
      this.iconEl.textContent = '★';
      this.headlineEl.textContent = `OFFICIAL ANSWER: OPTION ${reveal.correctOptionId}`;
      this.detailEl.textContent = 'Question officially closed by studio control.';
    }
  }
}
