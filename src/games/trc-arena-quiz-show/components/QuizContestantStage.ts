import {
  AnswerOptionId,
  ContestantStageData,
} from '../types/contracts';
import { AnswerOption } from './AnswerOption';
import { AnswerReveal } from './AnswerReveal';
import { BroadcastSponsorTicker } from './BroadcastSponsorTicker';
import { BuzzerControl } from './BuzzerControl';
import { ContestantPodium } from './ContestantPodium';
import { ExplanationPanel } from './ExplanationPanel';
import { HostPresenterOverlay } from './HostPresenterOverlay';
import { QuizQuestionPanel } from './QuizQuestionPanel';
import { StreakMeter } from './StreakMeter';

export interface QuizContestantStageProps {
  data: ContestantStageData;
  lowData: boolean;
  muted: boolean;
  reducedMotion?: boolean;
  onBuzz: () => void;
  onSelectOption: (optionId: AnswerOptionId) => void;
  onActivateAudiencePoll: () => void;
}

const GAME_STATUS_LABELS: Record<ContestantStageData['gameStatus'], string> = {
  STANDBY: 'STUDIO STANDBY',
  QUESTION_ACTIVE: 'QUESTION LIVE',
  BUZZER_OPEN: 'BUZZER OPEN',
  CONTESTANT_BUZZED: 'CONTESTANT BUZZED',
  ANSWER_LOCKED: 'ANSWER LOCKED IN',
  QUESTION_CLOSED: 'QUESTION CLOSED',
  OFFICIAL_REVEAL: 'OFFICIAL REVEAL',
};

const OPTION_IDS: AnswerOptionId[] = ['A', 'B', 'C', 'D'];

/**
 * INDEPENDENT PRIVATE CONTESTANT STAGE
 *
 * Security / Isolation Contract:
 * - Accepts ONLY `ContestantStageData`.
 * - NEVER renders spectator comments, audience messages, usernames, reactions,
 *   or interruptive gift overlays during active competition.
 * - Audience Poll Lifeline displays ONLY sanitized, aggregated A/B/C/D percentages.
 */
export class QuizContestantStage {
  public readonly el: HTMLElement;
  private brandEl: HTMLSpanElement;
  private roundEl: HTMLSpanElement;
  private catEl: HTMLSpanElement;
  private qCounterEl: HTMLSpanElement;
  private statusEl: HTMLSpanElement;
  private lightningBannerEl: HTMLDivElement;
  private breakAckEl: HTMLDivElement;
  private podiumGridEl: HTMLDivElement;
  private optionsGridEl: HTMLDivElement;

  private lifelineCardEl: HTMLDivElement;
  private lifelineStatusEl: HTMLSpanElement;
  private lifelineBtnEl: HTMLButtonElement;
  private lifelineBarsEl: HTMLDivElement;
  private lifelineMetaEl: HTMLDivElement;

  private podiumMap = new Map<string, ContestantPodium>();
  private questionPanel: QuizQuestionPanel;
  private answerOptions: Map<AnswerOptionId, AnswerOption>;
  private buzzerControl: BuzzerControl;
  private answerReveal: AnswerReveal;
  private explanationPanel: ExplanationPanel;
  private streakMeter: StreakMeter;
  private hostOverlay: HostPresenterOverlay;
  private sponsorTicker: BroadcastSponsorTicker;

  private onSelectOption: (id: AnswerOptionId) => void;
  private onActivateAudiencePoll: () => void;

  constructor(callbacks: {
    onBuzz: () => void;
    onSelectOption: (id: AnswerOptionId) => void;
    onActivateAudiencePoll: () => void;
  }) {
    this.onSelectOption = callbacks.onSelectOption;
    this.onActivateAudiencePoll = callbacks.onActivateAudiencePoll;

    this.el = document.createElement('section');
    this.el.className = 'epa-contestant-stage';
    this.el.dataset.stage = 'contestant-private';
    this.el.setAttribute('aria-label', 'Private Contestant Broadcast Stage');

    this.el.innerHTML = `
      <header class="epa-stage-header">
        <div class="epa-stage-header__brand">
          <span class="epa-live-dot"></span>
          <span class="epa-brand-title">EKO PRIME ARENA</span>
          <span class="epa-private-pill">CONTESTANT PRIVATE FEED</span>
          <span class="epa-studio-brand-sig" aria-hidden="true">STUDIO A • CYBER-NEON</span>
        </div>
        <div class="epa-stage-header__meta">
          <span class="epa-meta-chip epa-hdr-cat">LAGOS CULTURE</span>
          <span class="epa-meta-chip epa-hdr-round">ROUND 01</span>
          <span class="epa-meta-chip epa-hdr-qcount">Q01 / 03</span>
          <span class="epa-status-pill epa-hdr-status">STANDBY</span>
        </div>
      </header>

      <div class="epa-lightning-banner is-hidden" role="status" aria-live="polite">
        <span class="epa-lightning-banner__bolt" aria-hidden="true">⚡</span>
        <strong class="epa-lightning-banner__title">LIGHTNING ROUND • 2X MULTIPLIER</strong>
        <span class="epa-lightning-banner__sub">10-Second High-Stakes Race • Double Coins &amp; Streak Surge Active</span>
        <span class="epa-lightning-banner__chip">2X COINS</span>
      </div>

      <div class="epa-break-ack is-hidden" role="status"></div>

      <div class="epa-podium-grid" data-count="4"></div>

      <div class="epa-contestant-main">
        <div class="epa-contestant-left">
          <div class="epa-slot-question"></div>
          <div class="epa-slot-reveal"></div>
          <div class="epa-options-grid" role="group" aria-label="Answer Choices"></div>
          <div class="epa-slot-host-presenter"></div>
          <div class="epa-slot-explanation"></div>
        </div>
        <aside class="epa-contestant-rail">
          <div class="epa-slot-buzzer"></div>
          <div class="epa-slot-streak"></div>
          <div class="epa-lifeline-card" aria-label="Audience Poll Lifeline">
            <div class="epa-lifeline-card__head">
              <span class="epa-lifeline-card__title">📊 AUDIENCE POLL LIFELINE</span>
              <span class="epa-lifeline-card__status">READY</span>
            </div>
            <button type="button" class="epa-lifeline-btn">Activate Audience Poll</button>
            <div class="epa-lifeline-bars is-hidden" aria-live="polite"></div>
            <div class="epa-lifeline-meta is-hidden"></div>
          </div>
          <div class="epa-isolation-seal">
            <span class="epa-isolation-seal__icon" aria-hidden="true">🛡</span>
            <div class="epa-isolation-seal__copy">
              <strong>STAGE ISOLATION ACTIVE</strong>
              <span>Spectator chat &amp; live gifts muted during play</span>
            </div>
          </div>
        </aside>
      </div>

      <div class="epa-slot-sponsor-ticker"></div>
    `;

    this.brandEl = this.el.querySelector('.epa-brand-title') as HTMLSpanElement;
    this.roundEl = this.el.querySelector('.epa-hdr-round') as HTMLSpanElement;
    this.catEl = this.el.querySelector('.epa-hdr-cat') as HTMLSpanElement;
    this.qCounterEl = this.el.querySelector('.epa-hdr-qcount') as HTMLSpanElement;
    this.statusEl = this.el.querySelector('.epa-hdr-status') as HTMLSpanElement;
    this.lightningBannerEl = this.el.querySelector('.epa-lightning-banner') as HTMLDivElement;
    this.breakAckEl = this.el.querySelector('.epa-break-ack') as HTMLDivElement;
    this.podiumGridEl = this.el.querySelector('.epa-podium-grid') as HTMLDivElement;
    this.optionsGridEl = this.el.querySelector('.epa-options-grid') as HTMLDivElement;

    this.lifelineCardEl = this.el.querySelector('.epa-lifeline-card') as HTMLDivElement;
    this.lifelineStatusEl = this.el.querySelector('.epa-lifeline-card__status') as HTMLSpanElement;
    this.lifelineBtnEl = this.el.querySelector('.epa-lifeline-btn') as HTMLButtonElement;
    this.lifelineBarsEl = this.el.querySelector('.epa-lifeline-bars') as HTMLDivElement;
    this.lifelineMetaEl = this.el.querySelector('.epa-lifeline-meta') as HTMLDivElement;

    this.lifelineBtnEl.addEventListener('click', () => {
      this.onActivateAudiencePoll();
    });

    this.questionPanel = new QuizQuestionPanel();
    (this.el.querySelector('.epa-slot-question') as HTMLElement).appendChild(this.questionPanel.el);

    this.answerReveal = new AnswerReveal();
    (this.el.querySelector('.epa-slot-reveal') as HTMLElement).appendChild(this.answerReveal.el);

    this.hostOverlay = new HostPresenterOverlay('contestant');
    (this.el.querySelector('.epa-slot-host-presenter') as HTMLElement).appendChild(this.hostOverlay.el);

    this.explanationPanel = new ExplanationPanel();
    (this.el.querySelector('.epa-slot-explanation') as HTMLElement).appendChild(this.explanationPanel.el);

    this.buzzerControl = new BuzzerControl(callbacks.onBuzz);
    (this.el.querySelector('.epa-slot-buzzer') as HTMLElement).appendChild(this.buzzerControl.el);

    this.streakMeter = new StreakMeter();
    (this.el.querySelector('.epa-slot-streak') as HTMLElement).appendChild(this.streakMeter.el);

    this.sponsorTicker = new BroadcastSponsorTicker();
    (this.el.querySelector('.epa-slot-sponsor-ticker') as HTMLElement).appendChild(this.sponsorTicker.el);

    this.answerOptions = new Map<AnswerOptionId, AnswerOption>();
    OPTION_IDS.forEach((optId) => {
      const opt = new AnswerOption(optId, (chosen) => this.onSelectOption(chosen));
      this.answerOptions.set(optId, opt);
      this.optionsGridEl.appendChild(opt.el);
    });
  }

  public update(props: QuizContestantStageProps): void {
    const { data, lowData, reducedMotion } = props;
    this.el.classList.toggle('is-low-data', lowData);
    this.el.classList.toggle('is-reduced-motion', Boolean(reducedMotion));
    this.el.classList.toggle('is-lightning-round', data.lightningRoundActive);
    this.lightningBannerEl.classList.toggle('is-hidden', !data.lightningRoundActive);

    this.brandEl.textContent = data.brandTitle;
    this.catEl.textContent = `${data.roundCategory.icon} ${data.roundCategory.label}`;
    this.catEl.style.borderColor = data.roundCategory.accentColor;
    this.catEl.style.color = data.roundCategory.accentColor;
    this.roundEl.textContent = data.roundLabel;
    this.qCounterEl.textContent = `Q${String(data.questionNumber).padStart(2, '0')} / ${String(data.totalQuestions).padStart(2, '0')}`;
    this.statusEl.textContent = GAME_STATUS_LABELS[data.gameStatus];
    this.statusEl.dataset.status = data.gameStatus.toLowerCase();

    // Subtle break-only acknowledgement (never shown during active questioning)
    const isBreak = data.gameStatus === 'STANDBY' || data.gameStatus === 'OFFICIAL_REVEAL';
    if (isBreak && data.breakAcknowledgement) {
      this.breakAckEl.textContent = data.breakAcknowledgement;
      this.breakAckEl.classList.remove('is-hidden');
    } else {
      this.breakAckEl.classList.add('is-hidden');
      this.breakAckEl.textContent = '';
    }

    // Sync 4 or 5 contestant podiums
    const activeIds = new Set(data.contestants.map((c) => c.id));
    for (const [id, podium] of this.podiumMap.entries()) {
      if (!activeIds.has(id)) {
        podium.dispose();
        podium.el.remove();
        this.podiumMap.delete(id);
      }
    }
    this.podiumGridEl.dataset.count = String(data.contestants.length);
    data.contestants.forEach((contestant) => {
      let podium = this.podiumMap.get(contestant.id);
      if (!podium) {
        podium = new ContestantPodium(false);
        this.podiumMap.set(contestant.id, podium);
      }
      this.podiumGridEl.appendChild(podium.el);
      podium.update({ contestant, lowData, reducedMotion });
    });

    // Update Question Panel
    this.questionPanel.update({
      question: data.activeQuestion,
      countdown: data.countdown,
      questionNumber: data.questionNumber,
      totalQuestions: data.totalQuestions,
      reducedMotion,
    });

    // Update Answer Options A/B/C/D
    const question = data.activeQuestion;
    const canSelect =
      Boolean(question) &&
      !data.answerLocked &&
      !data.reveal.isRevealed &&
      data.gameStatus !== 'QUESTION_CLOSED' &&
      data.gameStatus !== 'STANDBY';

    if (question) {
      this.optionsGridEl.classList.remove('is-empty');
      question.options.forEach((choice) => {
        const comp = this.answerOptions.get(choice.id);
        if (!comp) return;
        const selected = data.selectedOptionId === choice.id;
        let revealState: 'NONE' | 'CORRECT' | 'INCORRECT' | 'DIMMED' = 'NONE';
        if (data.reveal.isRevealed && data.reveal.correctOptionId) {
          if (choice.id === data.reveal.correctOptionId) {
            revealState = 'CORRECT';
          } else if (selected) {
            revealState = 'INCORRECT';
          } else {
            revealState = 'DIMMED';
          }
        }
        comp.update({
          choice,
          selected,
          locked: data.answerLocked,
          disabled: !canSelect,
          revealState,
          reducedMotion,
        });
      });
    } else {
      this.optionsGridEl.classList.add('is-empty');
      OPTION_IDS.forEach((optId) => {
        const comp = this.answerOptions.get(optId);
        comp?.update({
          choice: { id: optId, text: 'Awaiting studio question...' },
          selected: false,
          locked: false,
          disabled: true,
          revealState: 'NONE',
          reducedMotion,
        });
      });
    }

    // Buzzer Control
    this.buzzerControl.update({
      buzzer: data.buzzer,
      reducedMotion,
    });

    // Streak Meter
    this.streakMeter.update({
      streak: data.streak,
      reducedMotion,
    });

    // Audience Poll Lifeline (sanitized aggregated percentages only)
    const poll = data.audiencePoll;
    const canActivatePoll =
      Boolean(question) &&
      !poll.active &&
      !poll.used &&
      !data.answerLocked &&
      !data.reveal.isRevealed &&
      data.gameStatus !== 'QUESTION_CLOSED' &&
      data.gameStatus !== 'STANDBY';

    this.lifelineCardEl.classList.toggle('is-active', poll.active);
    this.lifelineCardEl.classList.toggle('is-used', poll.used && !poll.active);
    this.lifelineBtnEl.disabled = !canActivatePoll;
    this.lifelineBtnEl.textContent = poll.active
      ? 'Audience Poll Live'
      : poll.used
        ? 'Lifeline Used This Question'
        : 'Use Audience Poll Lifeline';

    this.lifelineStatusEl.textContent = poll.active
      ? 'LIVE POLL'
      : poll.used
        ? 'CAPTURED'
        : 'READY';

    if (poll.active || poll.used) {
      this.lifelineBarsEl.classList.remove('is-hidden');
      this.lifelineMetaEl.classList.remove('is-hidden');
      const maxPct = Math.max(...OPTION_IDS.map((id) => poll.percentages[id] ?? 0));
      this.lifelineBarsEl.innerHTML = OPTION_IDS.map((optId) => {
        const pct = poll.percentages[optId] ?? 0;
        const isTop = pct > 0 && pct === maxPct;
        return `
          <div class="epa-poll-row ${isTop ? 'is-leading' : ''}">
            <span class="epa-poll-row__key">${optId}</span>
            <div class="epa-poll-row__track">
              <div class="epa-poll-row__fill" style="width:${pct}%"></div>
            </div>
            <span class="epa-poll-row__pct">${pct}%</span>
          </div>
        `;
      }).join('');
      this.lifelineMetaEl.textContent = `Aggregated studio pulse • ${poll.totalVotes.toLocaleString()} votes (chat isolated)`;
    } else {
      this.lifelineBarsEl.classList.add('is-hidden');
      this.lifelineMetaEl.classList.add('is-hidden');
      this.lifelineBarsEl.innerHTML = '';
      this.lifelineMetaEl.textContent = '';
    }

    // Reveal Banner & Expandable Explanation
    this.answerReveal.update({
      reveal: data.reveal,
      selectedOptionId: data.selectedOptionId,
      reducedMotion,
    });

    // Animated Host Reaction & Presenter Commentary Lower-Third
    this.hostOverlay.update({
      host: data.hostPresenter,
      lowData,
      reducedMotion,
      variant: 'contestant',
    });

    // Cyber-Neon Broadcast Sponsor Ticker
    this.sponsorTicker.update({
      lightningRoundActive: data.lightningRoundActive,
      lowData,
      reducedMotion,
    });

    this.explanationPanel.update({
      visible: data.reveal.isRevealed,
      title: data.reveal.explanationTitle,
      text: data.reveal.explanationText,
    });
  }

  public dispose(): void {
    this.hostOverlay.dispose();
    for (const podium of this.podiumMap.values()) {
      podium.dispose();
    }
    this.podiumMap.clear();
  }
}
