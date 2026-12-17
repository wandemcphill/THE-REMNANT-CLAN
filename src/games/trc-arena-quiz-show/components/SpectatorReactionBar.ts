import { ReactionType } from '../types/contracts';

export interface SpectatorReactionBarProps {
  counts: Record<ReactionType, number>;
  lastReaction: { type: ReactionType; seq: number } | null;
  reducedMotion?: boolean;
}

const REACTION_META: Array<{ type: ReactionType; label: string; icon: string; color: string }> = [
  { type: 'APPLAUSE', label: 'Applause', icon: '👏', color: '#F5C542' },
  { type: 'CELEBRATION', label: 'Celebrate', icon: '🎉', color: '#2CEAA3' },
  { type: 'SURPRISE', label: 'Surprise', icon: '⚡', color: '#FF4D2E' },
  { type: 'ENCOURAGEMENT', label: 'Cheer', icon: '★', color: '#60A5FA' },
];

/**
 * Spectator Quick Reaction Bar.
 * Reflects aggregated audience activity exclusively in the Spectator Broadcast.
 */
export class SpectatorReactionBar {
  public readonly el: HTMLDivElement;
  private countEls = new Map<ReactionType, HTMLSpanElement>();
  private burstLayer: HTMLDivElement;
  private lastSeq = 0;

  constructor(onReaction: (type: ReactionType) => void) {
    this.el = document.createElement('div');
    this.el.className = 'epa-reaction-bar';
    this.el.innerHTML = `<div class="epa-reaction-bar__bursts" aria-hidden="true"></div><div class="epa-reaction-bar__btns"></div>`;

    this.burstLayer = this.el.querySelector('.epa-reaction-bar__bursts') as HTMLDivElement;
    const btnsWrap = this.el.querySelector('.epa-reaction-bar__btns') as HTMLDivElement;

    REACTION_META.forEach((meta) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'epa-reaction-btn';
      btn.dataset.reaction = meta.type;
      btn.style.setProperty('--react-color', meta.color);
      btn.innerHTML = `
        <span class="epa-reaction-btn__icon" aria-hidden="true">${meta.icon}</span>
        <span class="epa-reaction-btn__label">${meta.label}</span>
        <span class="epa-reaction-btn__count">0</span>
      `;
      const countEl = btn.querySelector('.epa-reaction-btn__count') as HTMLSpanElement;
      this.countEls.set(meta.type, countEl);
      btn.addEventListener('click', () => onReaction(meta.type));
      btnsWrap.appendChild(btn);
    });
  }

  public update(props: SpectatorReactionBarProps): void {
    REACTION_META.forEach((meta) => {
      const el = this.countEls.get(meta.type);
      if (el) {
        el.textContent = String(props.counts[meta.type] ?? 0);
      }
    });

    if (props.lastReaction && props.lastReaction.seq > this.lastSeq) {
      this.lastSeq = props.lastReaction.seq;
      if (!props.reducedMotion) {
        const meta = REACTION_META.find((m) => m.type === props.lastReaction?.type);
        if (meta) this.spawnBurst(meta.icon, meta.color);
      }
    }
  }

  private spawnBurst(icon: string, color: string): void {
    const mote = document.createElement('span');
    mote.className = 'epa-reaction-burst';
    mote.textContent = icon;
    mote.style.color = color;
    // Deterministic horizontal offset from sequence number
    const offsetPct = 15 + ((this.lastSeq * 23) % 70);
    mote.style.left = `${offsetPct}%`;
    this.burstLayer.appendChild(mote);
    window.setTimeout(() => mote.remove(), 1100);
  }
}
