import { HostPresenterState, HostReactionState } from '../types/contracts';

export interface HostPresenterOverlayProps {
  host: HostPresenterState;
  lowData: boolean;
  reducedMotion?: boolean;
  variant?: 'contestant' | 'spectator';
}

const REACTION_EMBLEMS: Record<HostReactionState, string> = {
  IDLE_PRESENTING: '🎙',
  QUESTION_REVEAL: '✦',
  CORRECT_CELEBRATION: '★',
  LIGHTNING_STREAK: '⚡',
};

/**
 * ANIMATED STUDIO HOST REACTION & LOWER-THIRD COMMENTARY OVERLAY
 *
 * Renders the original Lagos cyber-neon broadcast host ("Femi Adeola")
 * with expressive animated states:
 * - IDLE_PRESENTING: subtle broadcast breathing + live audio equalizer
 * - QUESTION_REVEAL: dramatic spotlight sweep + gesture ring expansion
 * - CORRECT_CELEBRATION: energetic emerald & gold celebration + sparkle burst
 * - LIGHTNING_STREAK: electrified gold/cyan surge reaction + voltage arcs
 *
 * Strictly displays only the `HostPresenterState` supplied by the caller so
 * Spectator Broadcast View never receives private active question data.
 */
export class HostPresenterOverlay {
  public readonly el: HTMLElement;
  private avatarImgEl: HTMLImageElement;
  private emblemEl: HTMLSpanElement;
  private hostNameEl: HTMLSpanElement;
  private hostRoleEl: HTMLSpanElement;
  private badgeEl: HTMLSpanElement;
  private headlineEl: HTMLDivElement;
  private commentaryEl: HTMLParagraphElement;
  private streakPillEl: HTMLSpanElement;
  private fxLayerEl: HTMLDivElement;

  private lastReactionSeq = -1;
  private pulseTimeoutId: number | null = null;

  constructor(variant: 'contestant' | 'spectator' = 'contestant') {
    this.el = document.createElement('section');
    this.el.className = `epa-host-overlay epa-host-overlay--${variant}`;
    this.el.setAttribute('aria-label', 'Live Studio Host Commentary');
    this.el.setAttribute('aria-live', 'polite');
    this.el.dataset.reaction = 'idle_presenting';
    this.el.dataset.tone = 'gold';

    this.el.innerHTML = `
      <div class="epa-host-beam" aria-hidden="true"></div>
      <div class="epa-host-avatar-stage" aria-hidden="true">
        <div class="epa-host-spotlight"></div>
        <div class="epa-host-ring epa-host-ring--outer"></div>
        <div class="epa-host-ring epa-host-ring--inner"></div>
        <div class="epa-host-avatar-frame">
          <img class="epa-host-avatar-img" src="/quiz-show/avatars/host.webp" alt="MC Zuri — Studio Host">
        </div>
        <span class="epa-host-emblem">🎙</span>
        <div class="epa-host-fx-layer">
          <span class="epa-host-spark" style="--spark-deg:18deg; --spark-delay:0s"></span>
          <span class="epa-host-spark" style="--spark-deg:74deg; --spark-delay:0.06s"></span>
          <span class="epa-host-spark" style="--spark-deg:136deg; --spark-delay:0.1s"></span>
          <span class="epa-host-spark" style="--spark-deg:202deg; --spark-delay:0.04s"></span>
          <span class="epa-host-spark" style="--spark-deg:268deg; --spark-delay:0.09s"></span>
          <span class="epa-host-spark" style="--spark-deg:324deg; --spark-delay:0.02s"></span>
        </div>
      </div>

      <div class="epa-host-chyron">
        <div class="epa-host-chyron__top">
          <div class="epa-host-identity">
            <span class="epa-host-name">MC ZURI</span>
            <span class="epa-host-role">STUDIO HOST • LAGOS</span>
          </div>
          <div class="epa-host-eq" aria-hidden="true">
            <span class="epa-host-eq__bar"></span>
            <span class="epa-host-eq__bar"></span>
            <span class="epa-host-eq__bar"></span>
            <span class="epa-host-eq__bar"></span>
          </div>
          <span class="epa-host-streak-pill is-hidden">⚡ x2 SURGE</span>
          <span class="epa-host-badge">ON AIR • PRESENTING</span>
        </div>
        <div class="epa-host-headline">STUDIO A LIVE BROADCAST</div>
        <p class="epa-host-commentary"></p>
      </div>
    `;

    this.avatarImgEl = this.el.querySelector('.epa-host-avatar-img') as HTMLImageElement;
    this.emblemEl = this.el.querySelector('.epa-host-emblem') as HTMLSpanElement;
    this.hostNameEl = this.el.querySelector('.epa-host-name') as HTMLSpanElement;
    this.hostRoleEl = this.el.querySelector('.epa-host-role') as HTMLSpanElement;
    this.badgeEl = this.el.querySelector('.epa-host-badge') as HTMLSpanElement;
    this.headlineEl = this.el.querySelector('.epa-host-headline') as HTMLDivElement;
    this.commentaryEl = this.el.querySelector('.epa-host-commentary') as HTMLParagraphElement;
    this.streakPillEl = this.el.querySelector('.epa-host-streak-pill') as HTMLSpanElement;
    this.fxLayerEl = this.el.querySelector('.epa-host-fx-layer') as HTMLDivElement;
  }

  public update(props: HostPresenterOverlayProps): void {
    const { host, lowData, reducedMotion } = props;
    const isReduced = Boolean(reducedMotion);

    this.el.classList.toggle('is-low-data', lowData);
    this.el.classList.toggle('is-reduced', isReduced);
    this.el.dataset.reaction = host.reaction.toLowerCase();
    this.el.dataset.tone = host.accentTone;

    if (this.avatarImgEl.getAttribute('src') !== host.hostAvatar) {
      this.avatarImgEl.src = host.hostAvatar;
    }
    this.emblemEl.textContent = REACTION_EMBLEMS[host.reaction];
    this.hostNameEl.textContent = host.hostName.toUpperCase();
    this.hostRoleEl.textContent = host.hostRole;
    this.badgeEl.textContent = host.badgeLabel;
    this.headlineEl.textContent = host.headline;
    this.commentaryEl.textContent = host.commentary;

    if (host.reaction === 'LIGHTNING_STREAK' && host.streakLevel >= 2) {
      this.streakPillEl.textContent = `⚡ x${host.streakLevel} SURGE`;
      this.streakPillEl.classList.remove('is-hidden');
    } else {
      this.streakPillEl.classList.add('is-hidden');
    }

    // Trigger crisp one-shot reaction cue when reactionSeq advances
    if (host.reactionSeq !== this.lastReactionSeq) {
      this.lastReactionSeq = host.reactionSeq;
      if (!isReduced && !lowData && host.reaction !== 'IDLE_PRESENTING') {
        this.el.classList.remove('is-cue-active');
        this.fxLayerEl.classList.remove('is-bursting');
        // Force reflow to restart CSS keyframe burst deterministically
        void this.el.offsetWidth;
        this.el.classList.add('is-cue-active');
        this.fxLayerEl.classList.add('is-bursting');
        if (this.pulseTimeoutId !== null) {
          window.clearTimeout(this.pulseTimeoutId);
        }
        this.pulseTimeoutId = window.setTimeout(() => {
          this.el.classList.remove('is-cue-active');
          this.fxLayerEl.classList.remove('is-bursting');
          this.pulseTimeoutId = null;
        }, 1250);
      } else {
        this.el.classList.remove('is-cue-active');
        this.fxLayerEl.classList.remove('is-bursting');
      }
    }
  }

  public dispose(): void {
    if (this.pulseTimeoutId !== null) {
      window.clearTimeout(this.pulseTimeoutId);
      this.pulseTimeoutId = null;
    }
  }
}
