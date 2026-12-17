/**
 * Presentation-only adapter: server `ProjectedGameShowView` -> Eko Prime Arena studio contracts.
 *
 * Information separation (zero-leak):
 * - `adaptProjectedQuizShowToSpectator` NEVER reads question text, options, `correctIndex` or the
 *   explanation unless `view.phase === "round_reveal"` (the server has already published the answer
 *   to everyone at that point). Before reveal, `publicReveal` is `null` and the spectator stage
 *   renders a sealed card with no question/answer DOM.
 * - `adaptProjectedQuizShowToContestant` only exposes the correct option in `round_reveal`, and only
 *   builds a question for an active (non-eliminated) contestant.
 *
 * Scoring, buzzer fairness and elimination stay server-authoritative in `src/lib/games/game-show.ts`.
 */

import {
  DEFAULT_GAME_SHOW_CONFIG,
  type GameShowConfig,
  type GameShowContestant,
  type GameShowPhase,
  type ProjectedGameShowView,
} from "@/lib/games/game-show";
import type {
  ActiveQuestionPayload,
  AnswerChoice,
  AnswerOptionId,
  ContestantPublicProfile,
  ContestantStageData,
  ContestantStatus,
  CountdownState,
  GameBroadcastStatus,
  HostPresenterState,
  PublicRevealPayload,
  SpectatorBroadcastPhase,
  SpectatorSafeData,
  TriviaCategoryMeta,
} from "@/games/trc-arena-quiz-show/types/contracts";

export const QUIZ_SHOW_OPTION_IDS: readonly AnswerOptionId[] = ["A", "B", "C", "D"];

export interface QuizShowStudioProfile {
  display_name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
}

export interface ScoreDeltaMark {
  delta: number;
  seq: number;
}

export interface QuizShowAdapterInput {
  view: ProjectedGameShowView;
  viewerUserId?: string | null;
  playerNames?: Record<string, string>;
  profilesById?: Record<string, QuizShowStudioProfile | undefined>;
  /** Seconds left on the server-owned timer for the current phase, when known. */
  secondsLeft?: number | null;
  /** Wall-clock for buzzer false-start lock display; injectable for tests. */
  nowMs?: number;
  scoreDeltas?: Record<string, ScoreDeltaMark | undefined>;
  audienceCount?: number;
  config?: Pick<GameShowConfig, "turnTimerMs" | "buzzWindowMs" | "buzzAnswerTimerMs">;
}

export const QUIZ_SHOW_CATEGORY: TriviaCategoryMeta = {
  id: "lagos-culture",
  label: "TRC QUIZ SHOW",
  shortLabel: "TRC",
  tagline: "Live elimination quiz",
  accentColor: "#F5C542",
  icon: "🎙",
};

const FALLBACK_AVATARS = [1, 2, 3, 4, 5].map((n) => `/quiz-show/avatars/contestant_${n}.webp`);
export const QUIZ_SHOW_HOST_AVATAR = "/quiz-show/avatars/host.webp";

/** The studio stage is built for exactly four A/B/C/D options. */
export function canUseQuizStudio(view: ProjectedGameShowView): boolean {
  if (view.contestants.length < 2 || view.contestants.length > 5) return false;
  const q = view.currentQuestion;
  return !q || q.options.length === QUIZ_SHOW_OPTION_IDS.length;
}

export function isViewerActiveContestant(
  view: ProjectedGameShowView,
  viewerUserId?: string | null,
): boolean {
  if (!viewerUserId) return false;
  return view.contestants.some((c) => c.userId === viewerUserId && !c.eliminated);
}

export function optionIdFromIndex(index: number): AnswerOptionId | null {
  return QUIZ_SHOW_OPTION_IDS[index] ?? null;
}

export function optionIndexFromId(id: AnswerOptionId): number {
  return QUIZ_SHOW_OPTION_IDS.indexOf(id);
}

function gameStatusFor(phase: GameShowPhase): GameBroadcastStatus {
  switch (phase) {
    case "lobby":
      return "STANDBY";
    case "turn_question":
    case "final_duel":
      return "QUESTION_ACTIVE";
    case "buzz_open":
      return "BUZZER_OPEN";
    case "buzz_answering":
      return "CONTESTANT_BUZZED";
    case "round_reveal":
      return "OFFICIAL_REVEAL";
    case "completed":
    default:
      return "QUESTION_CLOSED";
  }
}

function spectatorPhaseFor(phase: GameShowPhase): SpectatorBroadcastPhase {
  switch (phase) {
    case "round_reveal":
      return "PUBLIC_REVEAL";
    case "turn_question":
    case "final_duel":
    case "buzz_open":
    case "buzz_answering":
      return "ACTIVE_ANSWERING";
    default:
      return "STANDBY";
  }
}

function nameOf(input: QuizShowAdapterInput, userId: string): string {
  const fromNames = input.playerNames?.[userId];
  if (fromNames) return fromNames;
  const profile = input.profilesById?.[userId];
  return profile?.display_name || profile?.username || userId.slice(0, 8);
}

function statusFor(view: ProjectedGameShowView, c: GameShowContestant): ContestantStatus {
  if (c.eliminated) return "ELIMINATED";
  if (view.activeBuzzerUserId === c.userId) return "BUZZED_IN";
  if (view.activeTurnUserId === c.userId) return "ON_TURN";
  return "WAITING";
}

function buildPodiums(input: QuizShowAdapterInput): ContestantPublicProfile[] {
  const { view, viewerUserId } = input;
  return view.contestants.map((c, index) => {
    const mark = input.scoreDeltas?.[c.userId];
    return {
      id: c.userId,
      code: `P${index + 1}`,
      name: nameOf(input, c.userId),
      city: c.eliminated ? `OUT R${c.eliminatedRound ?? "?"}` : "TRC ARENA",
      avatar: input.profilesById?.[c.userId]?.avatar_url || FALLBACK_AVATARS[index % FALLBACK_AVATARS.length],
      score: c.score,
      scoreDelta: mark ? mark.delta : null,
      scoreDeltaSeq: mark ? mark.seq : 0,
      status: statusFor(view, c),
      isLocalContestant: Boolean(viewerUserId && viewerUserId === c.userId),
    };
  });
}

function countdownFor(input: QuizShowAdapterInput): CountdownState {
  const { view, secondsLeft } = input;
  const cfg = input.config ?? DEFAULT_GAME_SHOW_CONFIG;
  const totalMs =
    view.phase === "buzz_open"
      ? cfg.buzzWindowMs
      : view.phase === "buzz_answering"
        ? cfg.buzzAnswerTimerMs
        : cfg.turnTimerMs;
  const total = Math.max(1, Math.round(totalMs / 1000));
  const timed =
    view.phase === "turn_question" ||
    view.phase === "final_duel" ||
    view.phase === "buzz_open" ||
    view.phase === "buzz_answering";
  if (!timed || secondsLeft === null || secondsLeft === undefined) {
    return { remainingSeconds: 0, totalSeconds: total, status: "IDLE" };
  }
  const remaining = Math.max(0, Math.min(total, Math.round(secondsLeft)));
  const status =
    remaining <= 0 ? "EXPIRED" : remaining <= 5 ? "CRITICAL" : remaining <= 10 ? "WARNING" : "NORMAL";
  return { remainingSeconds: remaining, totalSeconds: total, status };
}

function hostFor(
  input: QuizShowAdapterInput,
  audience: "contestant" | "spectator",
): HostPresenterState {
  const { view } = input;
  const turnName = view.activeTurnUserId ? nameOf(input, view.activeTurnUserId) : "the next contestant";
  const buzzName = view.activeBuzzerUserId ? nameOf(input, view.activeBuzzerUserId) : null;
  const winnerName = view.winnerId ? nameOf(input, view.winnerId) : null;

  let reaction: HostPresenterState["reaction"] = "IDLE_PRESENTING";
  let badgeLabel = "ON AIR";
  let headline = "Welcome to the TRC Quiz Show";
  let commentary = "Contestants take the floor. Eliminations follow each round.";
  let accentTone: HostPresenterState["accentTone"] = "gold";

  switch (view.phase) {
    case "turn_question":
    case "final_duel":
      reaction = "QUESTION_REVEAL";
      badgeLabel = view.phase === "final_duel" ? "FINAL DUEL" : "ON TURN";
      headline = `${turnName} is on the question`;
      commentary =
        audience === "spectator"
          ? "The question stays sealed on the public feed until the official reveal."
          : "Lock in your answer before the clock runs out.";
      accentTone = "cyan";
      break;
    case "buzz_open":
      reaction = "QUESTION_REVEAL";
      badgeLabel = "STEAL WINDOW";
      headline = "The buzzer is open";
      commentary = `${turnName} missed it. Everyone else can buzz in to steal.`;
      accentTone = "coral";
      break;
    case "buzz_answering":
      reaction = "LIGHTNING_STREAK";
      badgeLabel = "BUZZED IN";
      headline = `${buzzName ?? "A contestant"} buzzed in`;
      commentary = "Answer now to steal the points.";
      accentTone = "coral";
      break;
    case "round_reveal":
      reaction = "CORRECT_CELEBRATION";
      badgeLabel = "OFFICIAL REVEAL";
      headline = "The answer is in";
      commentary = "Scores update, then the lowest contestant is eliminated.";
      accentTone = "emerald";
      break;
    case "completed":
      reaction = "CORRECT_CELEBRATION";
      badgeLabel = "SHOW OVER";
      headline = winnerName ? `${winnerName} wins the show` : "That is the show";
      commentary = "Thanks for watching the TRC Quiz Show.";
      accentTone = "emerald";
      break;
    default:
      break;
  }

  return {
    hostName: "MC Zuri",
    hostRole: "STUDIO HOST • TRC ARENA",
    hostAvatar: QUIZ_SHOW_HOST_AVATAR,
    reaction,
    badgeLabel,
    headline,
    commentary,
    accentTone,
    reactionSeq: view.seq,
    streakLevel: 0,
  };
}

function questionNumbers(view: ProjectedGameShowView): { n: number; total: number } {
  const n = Math.max(1, view.round);
  return { n, total: Math.max(n, n + view.remainingQuestionsCount) };
}

function paddedOptions(options: string[]): AnswerChoice[] {
  return QUIZ_SHOW_OPTION_IDS.map((id, i) => ({ id, text: options[i] ?? "" }));
}

/** Who may submit an answer right now (turn answer or buzz-steal answer). */
export function viewerAnswerPermission(
  view: ProjectedGameShowView,
  viewerUserId?: string | null,
): "turn" | "buzz" | null {
  if (!viewerUserId) return null;
  if (
    (view.phase === "turn_question" || view.phase === "final_duel") &&
    view.activeTurnUserId === viewerUserId
  ) {
    return "turn";
  }
  if (view.phase === "buzz_answering" && view.activeBuzzerUserId === viewerUserId) {
    return "buzz";
  }
  return null;
}

export interface ContestantAdapterState {
  /** Option the viewer already submitted for the current question (client-local). */
  submittedOptionId?: AnswerOptionId | null;
}

export function adaptProjectedQuizShowToContestant(
  input: QuizShowAdapterInput,
  local: ContestantAdapterState = {},
): ContestantStageData {
  const { view, viewerUserId } = input;
  const { n, total } = questionNumbers(view);
  const q = view.currentQuestion;
  const revealed = view.phase === "round_reveal";
  const showQuestion =
    Boolean(q) &&
    isViewerActiveContestant(view, viewerUserId) &&
    view.phase !== "lobby" &&
    view.phase !== "completed";

  const activeQuestion: ActiveQuestionPayload | null =
    showQuestion && q
      ? {
          id: q.questionId,
          category: QUIZ_SHOW_CATEGORY.label,
          difficulty: view.phase === "final_duel" ? "PRIME" : "STANDARD",
          text: q.prompt,
          options: paddedOptions(q.options) as ActiveQuestionPayload["options"],
        }
      : null;

  const permission = viewerAnswerPermission(view, viewerUserId);
  const submitted = local.submittedOptionId ?? null;
  const awaitingMyAnswer = Boolean(permission) && submitted === null;
  const correctIndex = revealed && q?.correctIndex !== undefined ? q.correctIndex : null;
  const correctOptionId = correctIndex !== null ? optionIdFromIndex(correctIndex) : null;

  const me = viewerUserId ? view.contestants.find((c) => c.userId === viewerUserId) : undefined;
  const now = input.nowMs ?? Date.now();
  const falseStartLocked = Boolean(me && me.buzzerLockedUntilMs > now);
  const isTurnUser = Boolean(viewerUserId && view.activeTurnUserId === viewerUserId);
  const canBuzz = view.phase === "buzz_open" && !isTurnUser && !me?.eliminated && !falseStartLocked;
  const buzzedName = view.activeBuzzerUserId ? nameOf(input, view.activeBuzzerUserId) : null;

  let lockedReason: string | null = null;
  if (!canBuzz) {
    if (falseStartLocked) lockedReason = "FALSE START LOCK";
    else if (view.phase === "buzz_open" && isTurnUser) lockedReason = "YOU ANSWERED • OTHERS CAN STEAL";
    else if (view.phase === "turn_question" || view.phase === "final_duel") lockedReason = "OPENS ON A MISSED TURN";
    else if (view.phase === "buzz_answering") lockedReason = "SIGNAL CLAIMED";
    else lockedReason = null;
  }

  // The viewer's own result is only known when the server reveals the answer.
  let contestantResult: "CORRECT" | "INCORRECT" | "NONE" = "NONE";
  if (revealed && submitted && correctOptionId) {
    contestantResult = submitted === correctOptionId ? "CORRECT" : "INCORRECT";
  }

  return {
    brandTitle: "EKO PRIME ARENA",
    roundLabel: `ROUND ${String(view.round).padStart(2, "0")}`,
    roundCategory: QUIZ_SHOW_CATEGORY,
    questionNumber: n,
    totalQuestions: total,
    gameStatus: gameStatusFor(view.phase),
    countdown: countdownFor(input),
    contestants: buildPodiums(input),
    activeQuestion,
    buzzer: {
      enabled: canBuzz,
      lockedReason,
      buzzedContestantId: view.activeBuzzerUserId,
      buzzedContestantName: buzzedName,
      buzzTimestampLabel: view.activeBuzzerUserId ? "CLAIMED" : null,
      buzzSeq: view.activeBuzzerUserId ? view.seq : 0,
    },
    selectedOptionId: submitted,
    // Locked unless the server is waiting on *this* viewer's answer.
    answerLocked: !awaitingMyAnswer,
    reveal: {
      isRevealed: revealed && correctOptionId !== null,
      correctOptionId,
      contestantResult,
      explanationTitle: "DID YOU KNOW?",
      explanationText: revealed ? (q?.explanation ?? "") : "",
    },
    streak: { current: 0, multiplier: 1, label: "", active: false },
    audiencePoll: {
      active: false,
      used: true,
      totalVotes: 0,
      percentages: { A: 0, B: 0, C: 0, D: 0 },
    },
    lightningRoundActive: false,
    coinMultiplier: 1,
    hostPresenter: hostFor(input, "contestant"),
    breakAcknowledgement: null,
  };
}

export function adaptProjectedQuizShowToSpectator(input: QuizShowAdapterInput): SpectatorSafeData {
  const { view } = input;
  const { n, total } = questionNumbers(view);
  const q = view.currentQuestion;
  const phase = spectatorPhaseFor(view.phase);

  // The ONLY place a spectator payload may contain question/answer text.
  let publicReveal: PublicRevealPayload | null = null;
  if (view.phase === "round_reveal" && q && q.correctIndex !== undefined && q.options.length === 4) {
    const correctOptionId = optionIdFromIndex(q.correctIndex);
    if (correctOptionId) {
      publicReveal = {
        questionId: q.questionId,
        category: QUIZ_SHOW_CATEGORY.label,
        difficulty: "STANDARD",
        questionText: q.prompt,
        options: paddedOptions(q.options) as PublicRevealPayload["options"],
        correctOptionId,
        explanationTitle: "DID YOU KNOW?",
        explanationText: q.explanation ?? "",
        authorisedResponses: [],
      };
    }
  }

  let stageHeadline = "STUDIO STANDBY";
  let stageSubline = "The show is about to begin.";
  const turnName = view.activeTurnUserId ? nameOf(input, view.activeTurnUserId) : null;
  if (view.phase === "turn_question" || view.phase === "final_duel") {
    stageHeadline = view.phase === "final_duel" ? "FINAL DUEL IN PROGRESS" : "QUESTION LIVE";
    stageSubline = turnName ? `${turnName} is answering` : "A contestant is answering";
  } else if (view.phase === "buzz_open") {
    stageHeadline = "BUZZER OPEN";
    stageSubline = "Challengers can buzz in to steal";
  } else if (view.phase === "buzz_answering") {
    stageHeadline = "STEAL ATTEMPT";
    stageSubline = "The buzzer holder is answering";
  } else if (view.phase === "completed") {
    stageHeadline = view.winnerId ? "SHOW CHAMPION" : "SHOW COMPLETE";
    stageSubline = view.winnerId ? nameOf(input, view.winnerId) : "Thanks for watching";
  } else if (view.phase === "round_reveal") {
    stageHeadline = "OFFICIAL REVEAL";
    stageSubline = "The answer is on air";
  }

  const buzzerEvent = view.activeBuzzerUserId
    ? {
        contestantId: view.activeBuzzerUserId,
        contestantName: nameOf(input, view.activeBuzzerUserId),
        contestantCode: `P${view.contestants.findIndex((c) => c.userId === view.activeBuzzerUserId) + 1}`,
        timestampLabel: "LIVE",
        seq: view.seq,
      }
    : null;

  return {
    brandTitle: "EKO PRIME ARENA",
    roundLabel: `ROUND ${String(view.round).padStart(2, "0")}`,
    roundCategory: QUIZ_SHOW_CATEGORY,
    questionNumber: n,
    totalQuestions: total,
    broadcastPhase: phase,
    stageHeadline,
    stageSubline,
    cameraLabel: "CAM 01 • WIDE STAGE",
    countdown: countdownFor(input),
    contestants: buildPodiums(input),
    buzzerEvent,
    spectatorCount: Math.max(0, input.audienceCount ?? 0),
    spectators: [],
    topSupporters: [],
    comments: [],
    activityFeed: [],
    reactionCounts: { APPLAUSE: 0, CELEBRATION: 0, SURPRISE: 0, ENCOURAGEMENT: 0 },
    lastReaction: null,
    giftCatalogue: [],
    eligibleRecipients: [],
    giftQueue: [],
    activeGift: null,
    audiencePoll: {
      active: false,
      used: false,
      totalVotes: 0,
      votes: { A: 0, B: 0, C: 0, D: 0 },
      percentages: { A: 0, B: 0, C: 0, D: 0 },
      spectatorVotedOption: null,
    },
    lightningRoundActive: false,
    coinMultiplier: 1,
    hostPresenter: hostFor(input, "spectator"),
    publicReveal,
  };
}
