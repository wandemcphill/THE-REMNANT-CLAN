import {
  AnswerOptionId,
  ReactionType,
  SpectatorSafeData,
} from '../types/contracts';
import { BroadcastGiftPresentation } from './BroadcastGiftPresentation';
import { BroadcastSponsorTicker } from './BroadcastSponsorTicker';
import { ContestantPodium } from './ContestantPodium';
import { ExplanationPanel } from './ExplanationPanel';
import { HostPresenterOverlay } from './HostPresenterOverlay';
import { LiveSpectatorPanel } from './LiveSpectatorPanel';
import { QuestionCountdown } from './QuestionCountdown';
import { SpectatorCommentFeed } from './SpectatorCommentFeed';
import { SpectatorGiftPanel, SpectatorGiftRequest } from './SpectatorGiftPanel';
import { SpectatorReactionBar } from './SpectatorReactionBar';

export interface QuizSpectatorStageProps {
  data: SpectatorSafeData;
  lowData: boolean;
  muted: boolean;
  reducedMotion?: boolean;
  onReaction: (type: ReactionType) => void;
  onGiftRequest: (req: SpectatorGiftRequest) => void;
  onPostComment: (text: string) => void;
  onCastPollVote: (optionId: AnswerOptionId) => void;
}

const PHASE_BADGES: Record<SpectatorSafeData['broadcastPhase'], string> = {
  STANDBY: 'PRE-SHOW BROADCAST',
  ACTIVE_ANSWERING: 'ANSWERING LIVE • QUESTION SEALED',
  ANSWERS_LOCKED: 'ANSWERS LOCKED • AWAITING REVEAL',
  PUBLIC_REVEAL: 'OFFICIAL PUBLIC REVEAL',
};

const OPTION_IDS: AnswerOptionId[] = ['A', 'B', 'C', 'D'];

/** Contestant names are user-controlled in TRC; escape anything interpolated into innerHTML. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * INDEPENDENT PUBLIC SPECTATOR BROADCAST STAGE
 *
 * Security / Information-Separation Rule:
 * - Receives ONLY `SpectatorSafeData`.
 * - Displays the public round category/theme, but during `ACTIVE_ANSWERING` or
 *   `ANSWERS_LOCKED`, `data.publicReveal` is `null` and ZERO question text,
 *   answer option copy, or correct-answer DOM nodes exist.
 * - Audience Poll Lifeline allows spectators to cast blind A/B/C/D votes while
 *   keeping the active question text and option labels sealed until reveal.
 */
export class QuizSpectatorStage {
  public readonly el: HTMLElement;
  private brandEl: HTMLSpanElement;
  private catEl: HTMLSpanElement;
  private roundEl: HTMLSpanElement;
  private qCounterEl: HTMLSpanElement;
  private phaseEl: HTMLSpanElement;
  private cameraEl: HTMLSpanElement;
  private liveCountEl: HTMLSpanElement;
  private lightningBannerEl: HTMLDivElement;
  private podiumGridEl: HTMLDivElement;
  private stageCenterEl: HTMLDivElement;
  private audiencePollEl: HTMLDivElement;

  private podiumMap = new Map<string, ContestantPodium>();
  private countdownComp: QuestionCountdown;
  private explanationPanel: ExplanationPanel;
  private liveSpectatorPanel: LiveSpectatorPanel;
  private commentFeed: SpectatorCommentFeed;
  private reactionBar: SpectatorReactionBar;
  private giftPanel: SpectatorGiftPanel;
  private hostOverlay: HostPresenterOverlay;
  private sponsorTicker: BroadcastSponsorTicker;
  public readonly giftPresentation: BroadcastGiftPresentation;

  private onCastPollVote: (optionId: AnswerOptionId) => void;
  private lastPhase: SpectatorSafeData['broadcastPhase'] | null = null;
  private lastRevealKey: string | null = null;
  private lastPollKey: string | null = null;

  constructor(callbacks: {
    onReaction: (type: ReactionType) => void;
    onGiftRequest: (req: SpectatorGiftRequest) => void;
    onPostComment: (text: string) => void;
    onCastPollVote: (optionId: AnswerOptionId) => void;
  }) {
    this.onCastPollVote = callbacks.onCastPollVote;

    this.el = document.createElement('section');
    this.el.className = 'epa-spectator-stage';
    this.el.dataset.stage = 'spectator-public';
    this.el.setAttribute('aria-label', 'Public Spectator Broadcast Stage');

    this.el.innerHTML = `
      <header class="epa-stage-header epa-stage-header--broadcast">
        <div class="epa-stage-header__brand">
          <span class="epa-live-dot"></span>
          <span class="epa-brand-title">EKO PRIME ARENA</span>
          <span class="epa-broadcast-pill">LIVE SPECTATOR BROADCAST</span>
          <span class="epa-studio-brand-sig" aria-hidden="true">STUDIO A • CYBER-NEON</span>
        </div>
        <div class="epa-stage-header__meta">
          <span class="epa-meta-chip epa-hdr-cat">LAGOS CULTURE</span>
          <span class="epa-meta-chip epa-spec-cam">CAM 01 • WIDE STAGE</span>
          <span class="epa-meta-chip epa-hdr-round">ROUND 01</span>
          <span class="epa-meta-chip epa-hdr-qcount">Q01 / 03</span>
          <span class="epa-meta-chip epa-spec-viewers">4,842 LIVE</span>
          <span class="epa-status-pill epa-hdr-phase">LIVE</span>
        </div>
      </header>

      <div class="epa-lightning-banner is-hidden" role="status" aria-live="polite">
        <span class="epa-lightning-banner__bolt" aria-hidden="true">⚡</span>
        <strong class="epa-lightning-banner__title">LIGHTNING ROUND • 2X MULTIPLIER</strong>
        <span class="epa-lightning-banner__sub">10-Second High-Stakes Broadcast Race • Double Coin Multipliers Active</span>
        <span class="epa-lightning-banner__chip">2X COINS</span>
      </div>

      <div class="epa-spectator-layout">
        <div class="epa-spectator-broadcast-col">
          <div class="epa-broadcast-viewport">
            <div class="epa-broadcast-viewport__top">
              <div class="epa-broadcast-stage-center"></div>
              <div class="epa-broadcast-clock-slot"></div>
            </div>
            <div class="epa-podium-grid epa-podium-grid--spectator" data-count="4"></div>
            <div class="epa-slot-host-presenter"></div>
          </div>

          <div class="epa-slot-gift-adapter"></div>
          <div class="epa-slot-audience-poll"></div>
          <div class="epa-slot-reactions"></div>
          <div class="epa-slot-gift-panel"></div>
        </div>

        <aside class="epa-spectator-community-col">
          <div class="epa-slot-presence"></div>
          <div class="epa-slot-comments"></div>
        </aside>
      </div>

      <div class="epa-slot-sponsor-ticker"></div>
    `;

    this.brandEl = this.el.querySelector('.epa-brand-title') as HTMLSpanElement;
    this.catEl = this.el.querySelector('.epa-hdr-cat') as HTMLSpanElement;
    this.roundEl = this.el.querySelector('.epa-hdr-round') as HTMLSpanElement;
    this.qCounterEl = this.el.querySelector('.epa-hdr-qcount') as HTMLSpanElement;
    this.phaseEl = this.el.querySelector('.epa-hdr-phase') as HTMLSpanElement;
    this.cameraEl = this.el.querySelector('.epa-spec-cam') as HTMLSpanElement;
    this.liveCountEl = this.el.querySelector('.epa-spec-viewers') as HTMLSpanElement;
    this.lightningBannerEl = this.el.querySelector('.epa-lightning-banner') as HTMLDivElement;
    this.podiumGridEl = this.el.querySelector('.epa-podium-grid--spectator') as HTMLDivElement;
    this.stageCenterEl = this.el.querySelector('.epa-broadcast-stage-center') as HTMLDivElement;
    this.audiencePollEl = this.el.querySelector('.epa-slot-audience-poll') as HTMLDivElement;

    this.audiencePollEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button[data-poll-opt]') as HTMLButtonElement | null;
      if (!btn || btn.disabled) return;
      const opt = btn.dataset.pollOpt as AnswerOptionId | undefined;
      if (opt) this.onCastPollVote(opt);
    });

    this.countdownComp = new QuestionCountdown(true);
    (this.el.querySelector('.epa-broadcast-clock-slot') as HTMLElement).appendChild(this.countdownComp.el);

    this.explanationPanel = new ExplanationPanel();

    this.hostOverlay = new HostPresenterOverlay('spectator');
    (this.el.querySelector('.epa-slot-host-presenter') as HTMLElement).appendChild(this.hostOverlay.el);

    this.giftPresentation = new BroadcastGiftPresentation();
    (this.el.querySelector('.epa-slot-gift-adapter') as HTMLElement).appendChild(this.giftPresentation.el);

    this.reactionBar = new SpectatorReactionBar(callbacks.onReaction);
    (this.el.querySelector('.epa-slot-reactions') as HTMLElement).appendChild(this.reactionBar.el);

    this.giftPanel = new SpectatorGiftPanel(callbacks.onGiftRequest);
    (this.el.querySelector('.epa-slot-gift-panel') as HTMLElement).appendChild(this.giftPanel.el);

    this.liveSpectatorPanel = new LiveSpectatorPanel();
    (this.el.querySelector('.epa-slot-presence') as HTMLElement).appendChild(this.liveSpectatorPanel.el);

    this.commentFeed = new SpectatorCommentFeed(callbacks.onPostComment);
    (this.el.querySelector('.epa-slot-comments') as HTMLElement).appendChild(this.commentFeed.el);

    this.sponsorTicker = new BroadcastSponsorTicker();
    (this.el.querySelector('.epa-slot-sponsor-ticker') as HTMLElement).appendChild(this.sponsorTicker.el);
  }

  public update(props: QuizSpectatorStageProps): void {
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
    this.cameraEl.textContent = data.cameraLabel;
    this.liveCountEl.textContent = `${data.spectatorCount.toLocaleString()} LIVE`;
    this.phaseEl.textContent = PHASE_BADGES[data.broadcastPhase];
    this.phaseEl.dataset.phase = data.broadcastPhase.toLowerCase();

    // Update radial broadcast clock
    this.countdownComp.update({
      countdown: data.countdown,
      compact: true,
      reducedMotion,
    });

    // Update center broadcast monitor (STRICTLY NO hidden question/answer DOM during active answering)
    const revealKey = data.publicReveal
      ? `${data.publicReveal.questionId}:${data.publicReveal.correctOptionId}:${data.publicReveal.authorisedResponses.length}`
      : `sealed:${data.broadcastPhase}:${data.roundCategory.id}:${data.buzzerEvent?.seq ?? 0}:${data.stageHeadline}`;

    if (this.lastPhase !== data.broadcastPhase || this.lastRevealKey !== revealKey) {
      this.lastPhase = data.broadcastPhase;
      this.lastRevealKey = revealKey;
      this.renderBroadcastCenter(data);
    }

    // Update Audience Poll Lifeline panel
    const poll = data.audiencePoll;
    const pollKey = `${poll.active}:${poll.used}:${poll.totalVotes}:${poll.spectatorVotedOption ?? ''}:${data.broadcastPhase}`;
    if (this.lastPollKey !== pollKey) {
      this.lastPollKey = pollKey;
      this.renderAudiencePoll(data);
    }

    // Update 4 or 5 public podiums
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
        podium = new ContestantPodium(true);
        this.podiumMap.set(contestant.id, podium);
      }
      this.podiumGridEl.appendChild(podium.el);
      podium.update({ contestant, lowData, reducedMotion, compact: true });
    });

    // Update community, reactions, gifts
    this.liveSpectatorPanel.update({
      spectatorCount: data.spectatorCount,
      spectators: data.spectators,
      topSupporters: data.topSupporters,
    });

    this.commentFeed.update({
      comments: data.comments,
      activityFeed: data.activityFeed,
    });

    this.reactionBar.update({
      counts: data.reactionCounts,
      lastReaction: data.lastReaction,
      reducedMotion,
    });

    this.giftPanel.update({
      catalogue: data.giftCatalogue,
      recipients: data.eligibleRecipients,
    });

    // Animated Host Reaction & Spectator-Safe Presenter Commentary Lower-Third
    this.hostOverlay.update({
      host: data.hostPresenter,
      lowData,
      reducedMotion,
      variant: 'spectator',
    });

    // Cyber-Neon Broadcast Sponsor Ticker
    this.sponsorTicker.update({
      lightningRoundActive: data.lightningRoundActive,
      lowData,
      reducedMotion,
    });

    this.giftPresentation.update({
      activeGift: data.activeGift,
      queueLength: data.giftQueue.length,
      isPublicRevealActive: data.broadcastPhase === 'PUBLIC_REVEAL',
      lowData,
      reducedMotion,
    });
  }

  private renderAudiencePoll(data: SpectatorSafeData): void {
    const poll = data.audiencePoll;
    const canVote =
      poll.active &&
      data.broadcastPhase !== 'PUBLIC_REVEAL' &&
      poll.spectatorVotedOption === null;

    if (!poll.active && !poll.used) {
      this.audiencePollEl.innerHTML = `
        <section class="epa-spec-poll is-standby" aria-label="Audience Poll Lifeline">
          <div class="epa-spec-poll__head">
            <span class="epa-spec-poll__title">📊 AUDIENCE POLL LIFELINE</span>
            <span class="epa-spec-poll__badge">STANDBY</span>
          </div>
          <p class="epa-spec-poll__sub">Voting opens automatically when a contestant triggers the Audience Poll Lifeline on a high-stakes question.</p>
        </section>
      `;
      return;
    }

    const buttonsHtml = OPTION_IDS.map((optId) => {
      const pct = poll.percentages[optId] ?? 0;
      const votes = poll.votes[optId] ?? 0;
      const isChosen = poll.spectatorVotedOption === optId;
      return `
        <button
          type="button"
          class="epa-spec-poll-btn ${isChosen ? 'is-voted' : ''}"
          data-poll-opt="${optId}"
          ${canVote ? '' : 'disabled'}
        >
          <div class="epa-spec-poll-btn__fill" style="width:${pct}%"></div>
          <div class="epa-spec-poll-btn__content">
            <span class="epa-spec-poll-btn__key">${optId}</span>
            <span class="epa-spec-poll-btn__label">${isChosen ? 'YOUR VOTE' : `OPTION ${optId}`}</span>
            <span class="epa-spec-poll-btn__stats">${pct}% <small>(${votes})</small></span>
          </div>
        </button>
      `;
    }).join('');

    const statusLabel = poll.active
      ? poll.spectatorVotedOption
        ? `VOTE RECORDED (${poll.spectatorVotedOption})`
        : 'VOTING OPEN • TAP A / B / C / D'
      : 'POLL CLOSED';

    this.audiencePollEl.innerHTML = `
      <section class="epa-spec-poll ${poll.active ? 'is-live' : 'is-closed'}" aria-label="Audience Poll Lifeline Voting">
        <div class="epa-spec-poll__head">
          <span class="epa-spec-poll__title">📊 AUDIENCE POLL LIFELINE</span>
          <span class="epa-spec-poll__badge">${statusLabel}</span>
          <span class="epa-spec-poll__total">${poll.totalVotes.toLocaleString()} VOTES</span>
        </div>
        <div class="epa-spec-poll__grid">${buttonsHtml}</div>
        <p class="epa-spec-poll__note">Blind broadcast pulse — active question text remains sealed until official reveal.</p>
      </section>
    `;
  }

  private renderBroadcastCenter(data: SpectatorSafeData): void {
    this.stageCenterEl.innerHTML = '';

    // PUBLIC REVEAL MODE — only rendered when officially supplied after question close
    if (data.broadcastPhase === 'PUBLIC_REVEAL' && data.publicReveal) {
      const rev = data.publicReveal;
      const card = document.createElement('div');
      card.className = 'epa-public-reveal';

      const correctChoice = rev.options.find((o) => o.id === rev.correctOptionId);
      const responsesHtml = rev.authorisedResponses
        .map(
          (r) =>
            `<span class="epa-pub-resp ${r.isCorrect ? 'is-ok' : 'is-no'}">${escapeHtml(r.contestantName)}: Option ${r.selectedOptionId} (${r.isCorrect ? 'CORRECT' : 'INCORRECT'})</span>`
        )
        .join('');

      card.innerHTML = `
        <div class="epa-public-reveal__meta">
          <span class="epa-badge epa-badge--emerald">OFFICIAL PUBLIC REVEAL</span>
          <span class="epa-badge epa-badge--gold"></span>
        </div>
        <h2 class="epa-public-reveal__q"></h2>
        <div class="epa-public-reveal__answer">
          <span class="epa-public-reveal__key">${rev.correctOptionId}</span>
          <span class="epa-public-reveal__ans-text"></span>
        </div>
        ${responsesHtml ? `<div class="epa-public-reveal__responses">${responsesHtml}</div>` : ''}
      `;

      (card.querySelector('.epa-badge--gold') as HTMLElement).textContent = `${rev.category} • ${rev.difficulty}`;
      (card.querySelector('.epa-public-reveal__q') as HTMLElement).textContent = rev.questionText;
      (card.querySelector('.epa-public-reveal__ans-text') as HTMLElement).textContent =
        correctChoice ? correctChoice.text : `Option ${rev.correctOptionId}`;

      this.explanationPanel.update({
        visible: true,
        title: rev.explanationTitle,
        text: rev.explanationText,
      });
      card.appendChild(this.explanationPanel.el);
      this.stageCenterEl.appendChild(card);
      return;
    }

    // SEALED BROADCAST PRESENTATION — ZERO question or answer data in DOM
    const sealed = document.createElement('div');
    sealed.className = `epa-sealed-stage phase-${data.broadcastPhase.toLowerCase()}`;
    const buzzHtml = data.buzzerEvent
      ? `<div class="epa-sealed-buzz">⚡ <strong>${escapeHtml(data.buzzerEvent.contestantName)}</strong> (${escapeHtml(data.buzzerEvent.contestantCode)}) BUZZED IN • ${escapeHtml(data.buzzerEvent.timestampLabel)}</div>`
      : `<div class="epa-sealed-pulse"><span class="epa-pulse-bar"></span><span class="epa-pulse-bar"></span><span class="epa-pulse-bar"></span><span class="epa-pulse-bar"></span><span class="epa-pulse-bar"></span></div>`;

    sealed.innerHTML = `
      <div class="epa-sealed-stage__top-pills">
        <span class="epa-sealed-stage__kicker">STUDIO A • LAGOS LIVE TELEVISION FEED</span>
        <span class="epa-sealed-stage__theme"></span>
      </div>
      <h2 class="epa-sealed-stage__headline"></h2>
      <p class="epa-sealed-stage__subline"></p>
      ${buzzHtml}
      <div class="epa-sealed-stage__shield">🔒 Active question &amp; answer choices sealed from public broadcast until lock-in</div>
    `;
    const themeEl = sealed.querySelector('.epa-sealed-stage__theme') as HTMLElement;
    themeEl.textContent = `ROUND THEME: ${data.roundCategory.icon} ${data.roundCategory.label}`;
    themeEl.style.borderColor = data.roundCategory.accentColor;
    themeEl.style.color = data.roundCategory.accentColor;

    (sealed.querySelector('.epa-sealed-stage__headline') as HTMLElement).textContent = data.stageHeadline;
    (sealed.querySelector('.epa-sealed-stage__subline') as HTMLElement).textContent = data.stageSubline;
    this.stageCenterEl.appendChild(sealed);
  }

  public dispose(): void {
    this.hostOverlay.dispose();
    for (const podium of this.podiumMap.values()) {
      podium.dispose();
    }
    this.podiumMap.clear();
  }
}
