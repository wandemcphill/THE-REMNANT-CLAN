import { StreakData } from '../types/contracts';

export interface StreakMeterProps {
  streak: StreakData;
  reducedMotion?: boolean;
}

/**
 * Animated Streak Flame Meter.
 * Displays supplied streak count & multiplier (e.g. x3 STREAK BONUS).
 * Never calculates or awards official competition bonuses.
 */
export class StreakMeter {
  public readonly el: HTMLDivElement;
  private labelEl: HTMLSpanElement;
  private countEl: HTMLSpanElement;
  private fillEl: HTMLDivElement;
  private flameEl: HTMLSpanElement;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'epa-streak';
    this.el.innerHTML = `
      <div class="epa-streak__head">
        <span class="epa-streak__flame" aria-hidden="true">🔥</span>
        <span class="epa-streak__label">STREAK READY</span>
        <span class="epa-streak__count">0</span>
      </div>
      <div class="epa-streak__track">
        <div class="epa-streak__fill"></div>
      </div>
    `;

    this.flameEl = this.el.querySelector('.epa-streak__flame') as HTMLSpanElement;
    this.labelEl = this.el.querySelector('.epa-streak__label') as HTMLSpanElement;
    this.countEl = this.el.querySelector('.epa-streak__count') as HTMLSpanElement;
    this.fillEl = this.el.querySelector('.epa-streak__fill') as HTMLDivElement;
  }

  public update(props: StreakMeterProps): void {
    const { streak, reducedMotion } = props;
    const pct = Math.min(100, Math.max(0, (streak.current / 5) * 100));
    this.fillEl.style.width = `${pct}%`;
    this.labelEl.textContent = streak.active ? streak.label : 'STREAK STANDBY';
    this.countEl.textContent = `${streak.current} IN A ROW`;

    this.el.classList.toggle('is-active', streak.active && streak.current > 0);
    this.el.classList.toggle('is-blazing', streak.active && streak.current >= 3);
    this.el.classList.toggle('is-reduced', Boolean(reducedMotion));
    this.flameEl.style.transform = streak.current >= 3 && !reducedMotion ? 'scale(1.18)' : 'scale(1)';
  }
}
