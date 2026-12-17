import { ContestantPublicProfile } from '../types/contracts';

export interface ContestantPodiumProps {
  contestant: ContestantPublicProfile;
  lowData?: boolean;
  reducedMotion?: boolean;
  compact?: boolean;
}

const STATUS_LABELS: Record<ContestantPublicProfile['status'], string> = {
  ON_TURN: 'ON TURN',
  BUZZED_IN: 'BUZZED IN',
  ELIMINATED: 'ELIMINATED',
  WAITING: 'STANDBY',
};

/**
 * Broadcast Contestant Podium Card.
 * Animates supplied score updates and displays floating deltas (+100) without
 * ever calculating official competition bonuses itself.
 */
export class ContestantPodium {
  public readonly el: HTMLDivElement;
  private avatarEl: HTMLImageElement;
  private codeEl: HTMLSpanElement;
  private nameEl: HTMLDivElement;
  private cityEl: HTMLDivElement;
  private scoreEl: HTMLSpanElement;
  private statusEl: HTMLSpanElement;
  private deltaLayerEl: HTMLDivElement;
  private lightningEl: HTMLDivElement;

  private displayedScore = 0;
  private targetScore = 0;
  private lastDeltaSeq = 0;
  private animRaf: number | null = null;
  private disposed = false;

  constructor(compact = false) {
    this.el = document.createElement('div');
    this.el.className = `epa-podium${compact ? ' is-compact' : ''}`;
    this.el.innerHTML = `
      <div class="epa-podium__lightning" aria-hidden="true"></div>
      <div class="epa-podium__shutter" aria-hidden="true"></div>
      <div class="epa-podium__top">
        <div class="epa-podium__avatar-wrap">
          <img class="epa-podium__avatar" alt="" loading="lazy" />
          <span class="epa-podium__code"></span>
        </div>
        <div class="epa-podium__meta">
          <div class="epa-podium__name"></div>
          <div class="epa-podium__city"></div>
          <span class="epa-podium__status"></span>
        </div>
      </div>
      <div class="epa-podium__score-bar">
        <span class="epa-podium__score-label">SCORE</span>
        <span class="epa-podium__score-val">0</span>
        <div class="epa-podium__delta-layer" aria-live="polite"></div>
      </div>
    `;

    this.avatarEl = this.el.querySelector('.epa-podium__avatar') as HTMLImageElement;
    this.codeEl = this.el.querySelector('.epa-podium__code') as HTMLSpanElement;
    this.nameEl = this.el.querySelector('.epa-podium__name') as HTMLDivElement;
    this.cityEl = this.el.querySelector('.epa-podium__city') as HTMLDivElement;
    this.scoreEl = this.el.querySelector('.epa-podium__score-val') as HTMLSpanElement;
    this.statusEl = this.el.querySelector('.epa-podium__status') as HTMLSpanElement;
    this.deltaLayerEl = this.el.querySelector('.epa-podium__delta-layer') as HTMLDivElement;
    this.lightningEl = this.el.querySelector('.epa-podium__lightning') as HTMLDivElement;
  }

  public update(props: ContestantPodiumProps): void {
    const { contestant, reducedMotion } = props;

    if (this.avatarEl.getAttribute('src') !== contestant.avatar) {
      this.avatarEl.src = contestant.avatar;
      this.avatarEl.alt = contestant.name;
    }

    this.codeEl.textContent = contestant.code;
    this.nameEl.textContent = contestant.name;
    this.cityEl.textContent = contestant.city;
    this.statusEl.textContent = STATUS_LABELS[contestant.status];

    this.el.classList.remove('status-on-turn', 'status-buzzed-in', 'status-eliminated', 'status-waiting', 'is-local');
    if (contestant.isLocalContestant) this.el.classList.add('is-local');

    if (contestant.status === 'ON_TURN') {
      this.el.classList.add('status-on-turn');
    } else if (contestant.status === 'BUZZED_IN') {
      this.el.classList.add('status-buzzed-in');
      this.lightningEl.classList.remove('is-striking');
      void this.lightningEl.offsetWidth;
      this.lightningEl.classList.add('is-striking');
    } else if (contestant.status === 'ELIMINATED') {
      this.el.classList.add('status-eliminated');
    } else {
      this.el.classList.add('status-waiting');
    }

    // Score update animation
    if (this.displayedScore === 0 && this.targetScore === 0 && contestant.score > 0 && contestant.scoreDeltaSeq === 0) {
      this.displayedScore = contestant.score;
      this.targetScore = contestant.score;
      this.scoreEl.textContent = this.displayedScore.toLocaleString();
    } else if (contestant.score !== this.targetScore) {
      this.targetScore = contestant.score;
      if (reducedMotion) {
        this.displayedScore = this.targetScore;
        this.scoreEl.textContent = this.displayedScore.toLocaleString();
      } else {
        this.animateScoreCounter();
      }
    }

    // Floating score delta badge
    if (contestant.scoreDelta !== null && contestant.scoreDeltaSeq > this.lastDeltaSeq) {
      this.lastDeltaSeq = contestant.scoreDeltaSeq;
      this.spawnDelta(contestant.scoreDelta, Boolean(reducedMotion));
    }
  }

  private animateScoreCounter(): void {
    if (this.animRaf !== null) {
      window.cancelAnimationFrame(this.animRaf);
    }
    const startVal = this.displayedScore;
    const endVal = this.targetScore;
    const duration = 520;
    const startTime = performance.now();

    const step = (now: number) => {
      if (this.disposed) return;
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      this.displayedScore = Math.round(startVal + (endVal - startVal) * eased);
      this.scoreEl.textContent = this.displayedScore.toLocaleString();
      if (t < 1) {
        this.animRaf = window.requestAnimationFrame(step);
      } else {
        this.animRaf = null;
      }
    };
    this.animRaf = window.requestAnimationFrame(step);
  }

  private spawnDelta(delta: number, reducedMotion: boolean): void {
    const badge = document.createElement('span');
    const isPositive = delta >= 0;
    badge.className = `epa-podium__delta ${isPositive ? 'is-pos' : 'is-neg'}${reducedMotion ? ' is-reduced' : ''}`;
    badge.textContent = `${isPositive ? '+' : ''}${delta}`;
    this.deltaLayerEl.appendChild(badge);
    window.setTimeout(() => {
      badge.remove();
    }, 1500);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.animRaf !== null) {
      window.cancelAnimationFrame(this.animRaf);
      this.animRaf = null;
    }
  }
}
