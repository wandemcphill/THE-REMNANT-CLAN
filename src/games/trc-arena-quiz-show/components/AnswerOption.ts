import { AnswerChoice, AnswerOptionId } from '../types/contracts';

export interface AnswerOptionProps {
  choice: AnswerChoice;
  selected: boolean;
  locked: boolean;
  disabled: boolean;
  revealState: 'NONE' | 'CORRECT' | 'INCORRECT' | 'DIMMED';
  reducedMotion?: boolean;
}

/**
 * Large, tactile broadcast answer option (A / B / C / D).
 * Supports lock-in shimmer, LOCKED IN badge, and emerald/crimson reveal states.
 */
export class AnswerOption {
  public readonly el: HTMLButtonElement;
  private keyEl: HTMLSpanElement;
  private textEl: HTMLSpanElement;
  private badgeEl: HTMLSpanElement;
  private optionId: AnswerOptionId;
  private onSelect: (id: AnswerOptionId) => void;

  constructor(optionId: AnswerOptionId, onSelect: (id: AnswerOptionId) => void) {
    this.optionId = optionId;
    this.onSelect = onSelect;

    this.el = document.createElement('button');
    this.el.type = 'button';
    this.el.className = 'epa-answer-opt';
    this.el.dataset.option = optionId;
    this.el.innerHTML = `
      <span class="epa-answer-opt__shimmer" aria-hidden="true"></span>
      <span class="epa-answer-opt__key">${optionId}</span>
      <span class="epa-answer-opt__text"></span>
      <span class="epa-answer-opt__badge"></span>
    `;

    this.keyEl = this.el.querySelector('.epa-answer-opt__key') as HTMLSpanElement;
    this.textEl = this.el.querySelector('.epa-answer-opt__text') as HTMLSpanElement;
    this.badgeEl = this.el.querySelector('.epa-answer-opt__badge') as HTMLSpanElement;

    this.el.addEventListener('click', () => {
      if (!this.el.disabled) {
        this.onSelect(this.optionId);
      }
    });
  }

  public update(props: AnswerOptionProps): void {
    const { choice, selected, locked, disabled, revealState, reducedMotion } = props;
    this.optionId = choice.id;
    this.keyEl.textContent = choice.id;
    this.textEl.textContent = choice.text;
    this.el.disabled = disabled || locked;

    this.el.classList.remove(
      'is-selected',
      'is-locked',
      'is-correct',
      'is-incorrect',
      'is-dimmed',
      'is-reduced'
    );

    if (reducedMotion) this.el.classList.add('is-reduced');
    if (selected) this.el.classList.add('is-selected');
    if (locked && selected) this.el.classList.add('is-locked');

    if (revealState === 'CORRECT') {
      this.el.classList.add('is-correct');
      this.badgeEl.textContent = 'CORRECT';
    } else if (revealState === 'INCORRECT') {
      this.el.classList.add('is-incorrect');
      this.badgeEl.textContent = 'INCORRECT';
    } else if (revealState === 'DIMMED') {
      this.el.classList.add('is-dimmed');
      this.badgeEl.textContent = '';
    } else if (locked && selected) {
      this.badgeEl.textContent = 'LOCKED IN';
    } else if (selected) {
      this.badgeEl.textContent = 'SELECTED';
    } else {
      this.badgeEl.textContent = '';
    }
  }
}
