export interface BroadcastSponsorTickerProps {
  lightningRoundActive: boolean;
  lowData: boolean;
  reducedMotion?: boolean;
}

/**
 * TRC stub. The studio prototype scrolled fictional "Lagos cyber-neon" sponsors from its demo
 * fixtures. TRC only shows verified sponsors through its own sponsor-break surfaces, so this keeps
 * the same API (the stages still call `update`) while rendering nothing.
 */
export class BroadcastSponsorTicker {
  public readonly el: HTMLElement;

  constructor() {
    this.el = document.createElement('footer');
    this.el.className = 'epa-sponsor-ticker';
    this.el.hidden = true;
    this.el.setAttribute('aria-hidden', 'true');
  }

  public update(_props: BroadcastSponsorTickerProps): void {
    // Intentionally empty.
  }
}
