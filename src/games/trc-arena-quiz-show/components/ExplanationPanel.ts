export interface ExplanationPanelProps {
  visible: boolean;
  title: string;
  text: string;
}

/**
 * Expandable DID YOU KNOW? / Official Explanation Panel.
 * Rendered only after official question reveal.
 */
export class ExplanationPanel {
  public readonly el: HTMLDivElement;
  private toggleBtn: HTMLButtonElement;
  private titleEl: HTMLSpanElement;
  private caretEl: HTMLSpanElement;
  private bodyEl: HTMLDivElement;
  private expanded = true;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'epa-explanation is-hidden is-expanded';
    this.el.innerHTML = `
      <button type="button" class="epa-explanation__toggle" aria-expanded="true">
        <span class="epa-explanation__kicker">DID YOU KNOW?</span>
        <span class="epa-explanation__caret">▾</span>
      </button>
      <div class="epa-explanation__body"></div>
    `;

    this.toggleBtn = this.el.querySelector('.epa-explanation__toggle') as HTMLButtonElement;
    this.titleEl = this.el.querySelector('.epa-explanation__kicker') as HTMLSpanElement;
    this.caretEl = this.el.querySelector('.epa-explanation__caret') as HTMLSpanElement;
    this.bodyEl = this.el.querySelector('.epa-explanation__body') as HTMLDivElement;

    this.toggleBtn.addEventListener('click', () => {
      this.expanded = !this.expanded;
      this.syncExpanded();
    });
  }

  private syncExpanded(): void {
    this.el.classList.toggle('is-expanded', this.expanded);
    this.toggleBtn.setAttribute('aria-expanded', String(this.expanded));
    this.caretEl.textContent = this.expanded ? '▾' : '▸';
  }

  public update(props: ExplanationPanelProps): void {
    if (!props.visible || !props.text) {
      this.el.classList.add('is-hidden');
      this.bodyEl.textContent = '';
      return;
    }
    this.el.classList.remove('is-hidden');
    this.titleEl.textContent = props.title || 'DID YOU KNOW?';
    this.bodyEl.textContent = props.text;
    this.syncExpanded();
  }
}
