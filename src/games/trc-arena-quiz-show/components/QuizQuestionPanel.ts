import { ActiveQuestionPayload, CountdownState } from '../types/contracts';
import { QuestionCountdown } from './QuestionCountdown';

export interface QuizQuestionPanelProps {
  question: ActiveQuestionPayload | null;
  countdown: CountdownState;
  questionNumber: number;
  totalQuestions: number;
  reducedMotion?: boolean;
}

/**
 * Private Contestant Question Presentation Panel.
 * Displays supplied question text, category, difficulty, and synchronized countdown.
 */
export class QuizQuestionPanel {
  public readonly el: HTMLElement;
  private categoryEl: HTMLSpanElement;
  private difficultyEl: HTMLSpanElement;
  private counterEl: HTMLSpanElement;
  private textEl: HTMLHeadingElement;
  private countdownComp: QuestionCountdown;

  constructor() {
    this.el = document.createElement('section');
    this.el.className = 'epa-question-panel';
    this.el.setAttribute('aria-label', 'Active Quiz Question');

    this.el.innerHTML = `
      <div class="epa-question-panel__body">
        <div class="epa-question-panel__meta">
          <span class="epa-badge epa-badge--gold epa-q-cat">STANDBY</span>
          <span class="epa-badge epa-badge--outline epa-q-diff">PRIME</span>
          <span class="epa-q-counter">Q01 / 10</span>
        </div>
        <h2 class="epa-question-panel__text">Awaiting studio control to load the next question...</h2>
      </div>
      <div class="epa-question-panel__timer-slot"></div>
    `;

    this.categoryEl = this.el.querySelector('.epa-q-cat') as HTMLSpanElement;
    this.difficultyEl = this.el.querySelector('.epa-q-diff') as HTMLSpanElement;
    this.counterEl = this.el.querySelector('.epa-q-counter') as HTMLSpanElement;
    this.textEl = this.el.querySelector('.epa-question-panel__text') as HTMLHeadingElement;

    this.countdownComp = new QuestionCountdown(false);
    const slot = this.el.querySelector('.epa-question-panel__timer-slot') as HTMLDivElement;
    slot.appendChild(this.countdownComp.el);
  }

  public update(props: QuizQuestionPanelProps): void {
    const { question, countdown, questionNumber, totalQuestions, reducedMotion } = props;

    this.counterEl.textContent = `Q${String(questionNumber).padStart(2, '0')} / ${String(totalQuestions).padStart(2, '0')}`;

    if (question) {
      this.categoryEl.textContent = question.category;
      this.difficultyEl.textContent = question.difficulty;
      this.difficultyEl.dataset.tier = question.difficulty.toLowerCase();
      this.textEl.textContent = question.text;
      this.el.classList.remove('is-standby');
    } else {
      this.categoryEl.textContent = 'STUDIO STANDBY';
      this.difficultyEl.textContent = 'READY';
      this.textEl.textContent = 'Standing by for the next official broadcast question.';
      this.el.classList.add('is-standby');
    }

    this.countdownComp.update({ countdown, reducedMotion });
  }
}
