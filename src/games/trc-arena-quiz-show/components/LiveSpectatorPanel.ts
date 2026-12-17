import { SpectatorMember, TopSupporter } from '../types/contracts';

export interface LiveSpectatorPanelProps {
  spectatorCount: number;
  spectators: SpectatorMember[];
  topSupporters: TopSupporter[];
}

/**
 * Live Spectator Presence & Top Supporters Panel (Spectator Broadcast ONLY).
 */
export class LiveSpectatorPanel {
  public readonly el: HTMLElement;
  private countEl: HTMLSpanElement;
  private avatarListEl: HTMLDivElement;
  private supporterListEl: HTMLDivElement;

  constructor() {
    this.el = document.createElement('section');
    this.el.className = 'epa-spec-presence';
    this.el.setAttribute('aria-label', 'Live Spectators');
    this.el.innerHTML = `
      <div class="epa-panel-head">
        <div class="epa-panel-head__left">
          <span class="epa-live-dot"></span>
          <span class="epa-panel-title">LIVE AUDIENCE</span>
        </div>
        <span class="epa-spec-count">0 WATCHING</span>
      </div>
      <div class="epa-spec-avatars"></div>
      <div class="epa-supporters">
        <div class="epa-supporters__title">TOP SUPPORTERS</div>
        <div class="epa-supporters__list"></div>
      </div>
    `;

    this.countEl = this.el.querySelector('.epa-spec-count') as HTMLSpanElement;
    this.avatarListEl = this.el.querySelector('.epa-spec-avatars') as HTMLDivElement;
    this.supporterListEl = this.el.querySelector('.epa-supporters__list') as HTMLDivElement;
  }

  public update(props: LiveSpectatorPanelProps): void {
    this.countEl.textContent = `${props.spectatorCount.toLocaleString()} WATCHING`;

    this.avatarListEl.innerHTML = '';
    props.spectators.forEach((sp) => {
      const chip = document.createElement('div');
      chip.className = 'epa-spec-chip';
      chip.title = `${sp.name} (${sp.tier})`;
      chip.innerHTML = `
        <span class="epa-spec-chip__avatar" style="border-color:${sp.badgeColor}">${sp.initials}</span>
        <span class="epa-spec-chip__dot${sp.online ? ' is-on' : ''}"></span>
        <span class="epa-spec-chip__name"></span>
      `;
      (chip.querySelector('.epa-spec-chip__name') as HTMLSpanElement).textContent = sp.name;
      this.avatarListEl.appendChild(chip);
    });

    this.supporterListEl.innerHTML = '';
    props.topSupporters.forEach((sup) => {
      const row = document.createElement('div');
      row.className = 'epa-supporter-row';
      row.innerHTML = `
        <span class="epa-supporter-row__rank">#${sup.rank}</span>
        <span class="epa-supporter-row__name"></span>
        <span class="epa-supporter-row__pts"></span>
      `;
      (row.querySelector('.epa-supporter-row__name') as HTMLSpanElement).textContent = sup.name;
      (row.querySelector('.epa-supporter-row__pts') as HTMLSpanElement).textContent = sup.pointsLabel;
      this.supporterListEl.appendChild(row);
    });
  }
}
