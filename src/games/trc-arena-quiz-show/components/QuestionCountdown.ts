import { CountdownState } from '../types/contracts';

export interface QuestionCountdownProps {
  countdown: CountdownState;
  compact?: boolean;
  reducedMotion?: boolean;
}

/**
 * Pure display component for the dramatic radial broadcast countdown timer.
 * Receives supplied time & status; never establishes official answer deadlines.
 */
export class QuestionCountdown {
  public readonly el: HTMLDivElement;
  private circleProgress: SVGCircleElement;
  private valueEl: HTMLSpanElement;
  private labelEl: HTMLSpanElement;
  private circumference: number;

  constructor(compact = false) {
    const size = compact ? 74 : 96;
    const stroke = compact ? 5 : 6;
    const radius = (size - stroke * 2) / 2;
    this.circumference = 2 * Math.PI * radius;

    this.el = document.createElement('div');
    this.el.className = `epa-countdown${compact ? ' is-compact' : ''}`;
    this.el.setAttribute('role', 'timer');
    this.el.setAttribute('aria-live', 'off');

    this.el.innerHTML = `
      <div class="epa-countdown__ring">
        <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true">
          <circle class="epa-countdown__track" cx="${size / 2}" cy="${size / 2}" r="${radius}" stroke-width="${stroke}" />
          <circle class="epa-countdown__progress" cx="${size / 2}" cy="${size / 2}" r="${radius}" stroke-width="${stroke}"
            stroke-dasharray="${this.circumference.toFixed(2)}"
            stroke-dashoffset="0" />
        </svg>
        <div class="epa-countdown__center">
          <span class="epa-countdown__value">20</span>
          <span class="epa-countdown__unit">SEC</span>
        </div>
      </div>
      <span class="epa-countdown__label">CLOCK</span>
    `;

    this.circleProgress = this.el.querySelector('.epa-countdown__progress') as SVGCircleElement;
    this.valueEl = this.el.querySelector('.epa-countdown__value') as HTMLSpanElement;
    this.labelEl = this.el.querySelector('.epa-countdown__label') as HTMLSpanElement;
  }

  public update(props: QuestionCountdownProps): void {
    const { countdown, reducedMotion } = props;
    const total = Math.max(1, countdown.totalSeconds);
    const remaining = Math.max(0, Math.min(total, countdown.remainingSeconds));
    const ratio = remaining / total;
    const offset = this.circumference * (1 - ratio);

    this.circleProgress.style.strokeDashoffset = offset.toFixed(2);
    this.valueEl.textContent = countdown.status === 'EXPIRED' ? '00' : String(Math.ceil(remaining)).padStart(2, '0');
    this.labelEl.textContent = countdown.status === 'EXPIRED' ? 'EXPIRED' : countdown.label || 'LIVE CLOCK';

    this.el.classList.remove('is-idle', 'is-normal', 'is-warning', 'is-critical', 'is-expired', 'is-final-second', 'is-reduced');
    if (reducedMotion) this.el.classList.add('is-reduced');

    switch (countdown.status) {
      case 'EXPIRED':
        this.el.classList.add('is-expired');
        break;
      case 'CRITICAL':
        this.el.classList.add('is-critical');
        if (remaining <= 1.5 && remaining > 0) {
          this.el.classList.add('is-final-second');
        }
        break;
      case 'WARNING':
        this.el.classList.add('is-warning');
        break;
      case 'IDLE':
        this.el.classList.add('is-idle');
        break;
      default:
        this.el.classList.add('is-normal');
        break;
    }
  }
}
