import type {
  BoardStepConfig,
  ChaseOutcomePayload,
  ChasePhase as StudioChasePhase,
  ContestantStageData,
  LockStatus,
  ParticipantIdentity,
  RevealedChoiceSummary,
  SelectionOption,
  SpectatorSafeStageData,
} from "@/games/trc-arena-chase/game/types";
import type { ProjectedChaseView } from "@/lib/games/chase";

export interface ChaseStudioProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_url?: string | null;
}

export interface ChaseStudioAdapterInput {
  view: ProjectedChaseView;
  viewerUserId?: string;
  /** When true, build SPECTATOR_SAFE_PUBLIC; otherwise CONTESTANT_AUTHORISED. */
  asSpectator: boolean;
  playerNames?: Record<string, string>;
  profilesById?: Record<string, ChaseStudioProfile>;
  secondsLeft?: number | null;
}

const OPTION_CODES = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;

function monogramFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

function shortName(name: string): string {
  const first = name.trim().split(/\s+/)[0];
  return first || "Player";
}

function profileLabel(
  uid: string,
  playerNames: Record<string, string>,
  profilesById: Record<string, ChaseStudioProfile>,
): ChaseStudioProfile {
  const found = profilesById[uid];
  if (found) return found;
  const label = playerNames[uid] || `Player ${uid.slice(0, 6)}`;
  return {
    id: uid,
    username: uid.slice(0, 8),
    display_name: label,
    avatar_url: null,
  };
}

function toIdentity(
  uid: string,
  role: ParticipantIdentity["role"],
  title: string,
  playerNames: Record<string, string>,
  profilesById: Record<string, ChaseStudioProfile>,
  avatarKey?: ParticipantIdentity["avatarKey"],
): ParticipantIdentity {
  const profile = profileLabel(uid, playerNames, profilesById);
  const displayName = profile.display_name;
  return {
    id: uid,
    displayName,
    shortName: shortName(displayName),
    role,
    title,
    cityOrDivision: profile.username ? `@${profile.username}` : "TRC Arena",
    avatarUrl: profile.avatar_url?.trim() || undefined,
    avatarKey,
    monogram: monogramFrom(displayName),
  };
}

function mapStudioPhase(view: ProjectedChaseView): StudioChasePhase {
  const turn = view.activeTurn;
  switch (view.phase) {
    case "hot_seat_turn":
      return turn?.hotSeatLocked ? "PLAYER_LOCKED" : "SELECTION_OPEN";
    case "chasers_turn": {
      const chaserCount = Math.max(0, view.activePlayerIds.length - 1);
      const submitted = turn?.submittedChaserIds.length ?? 0;
      if (chaserCount > 0 && submitted >= chaserCount) return "BOTH_LOCKED";
      if (submitted > 0) return "CHASER_LOCKED";
      return "PLAYER_LOCKED";
    }
    case "question_revealed":
      return "OUTCOME";
    case "completed":
      return "OUTCOME";
    default:
      return "READY";
  }
}

function buildBoardSteps(
  stepCount: number,
  playerStep: number,
  chaserStep: number,
): BoardStepConfig[] {
  const total = Math.max(1, stepCount);
  const steps: BoardStepConfig[] = [];
  for (let stepNumber = 1; stepNumber <= total; stepNumber += 1) {
    const isSafetyZone = stepNumber === total;
    const playerHere = stepNumber === playerStep;
    const chaserHere = stepNumber === chaserStep;
    let traversedBy: BoardStepConfig["traversedBy"] = null;
    if (stepNumber < playerStep && stepNumber < chaserStep) traversedBy = "both";
    else if (stepNumber < playerStep) traversedBy = "player";
    else if (stepNumber < chaserStep) traversedBy = "chaser";

    steps.push({
      stepNumber,
      label: isSafetyZone ? "Safety" : `Step ${stepNumber}`,
      category: isSafetyZone ? "TOP_SAFETY" : "STANDARD",
      isSafetyZone,
      highlighted: playerHere || chaserHere || isSafetyZone,
      highlightTone: chaserHere
        ? "coral"
        : playerHere
          ? "gold"
          : isSafetyZone
            ? "emerald"
            : "neutral",
      traversedBy,
    });
  }
  return steps;
}

function buildSelectionOptions(view: ProjectedChaseView): SelectionOption[] {
  const options = view.activeTurn?.options ?? [];
  return options.map((opt, idx) => ({
    id: opt.id,
    code: OPTION_CODES[idx] ?? String(idx + 1),
    label: opt.label,
    description: view.activeTurn?.prompt
      ? `Answer for: ${view.activeTurn.prompt.slice(0, 72)}`
      : "Chase answer option",
  }));
}

function optionSummary(
  view: ProjectedChaseView,
  optionId: string | null | undefined,
  lockedAtLabel: string,
): RevealedChoiceSummary | undefined {
  if (!optionId || !view.activeTurn) return undefined;
  const found = view.activeTurn.options.find((o) => o.id === optionId);
  if (!found) return undefined;
  const idx = view.activeTurn.options.findIndex((o) => o.id === optionId);
  return {
    optionId: found.id,
    code: OPTION_CODES[idx] ?? "?",
    label: found.label,
    lockedAtLabel,
  };
}

function buildOutcome(view: ProjectedChaseView): ChaseOutcomePayload | undefined {
  const scoring =
    view.activeTurn?.revealed?.scoringResult ??
    view.lastRevealSummary?.scoringResult;
  if (!scoring) {
    if (view.phase === "completed" && view.winnerId) {
      return {
        type: "SAFE_ESCAPED",
        headline: "Match Complete",
        summary: "Final standings locked on the Arena scoreboard.",
        playerFinalStep: view.questionsPerPlayerPerStage,
        chaserFinalStep: view.questionsPerPlayerPerStage,
        awardedLabel: "Winner crowned",
      };
    }
    return undefined;
  }

  const playerStep =
    view.activeTurn?.hotSeatQuestionNumber ??
    view.lastRevealSummary?.turnNumber ??
    1;
  const chaserStep = Math.max(1, playerStep - (scoring.captured ? 0 : 1));

  if (scoring.captured) {
    return {
      type: "CAUGHT",
      headline: "Caught!",
      summary: "A chaser matched the hot-seat answer and scored the chase.",
      playerFinalStep: playerStep,
      chaserFinalStep: chaserStep,
      awardedLabel: `Chase success ×${scoring.caughtByUserIds.length}`,
    };
  }
  if (scoring.misdirectionTriggered) {
    return {
      type: "MISDIRECTED",
      headline: "Misdirection!",
      summary: "Chasers clustered on a wrong alternative — hot seat earns the bonus.",
      playerFinalStep: playerStep,
      chaserFinalStep: Math.max(1, playerStep - 1),
      awardedLabel: "Misdirection bonus",
    };
  }
  if (scoring.hotSeatWasCorrect) {
    return {
      type: "CONTINUES",
      headline: "Safe Answer",
      summary: "Hot seat answered correctly. Chase continues.",
      playerFinalStep: playerStep,
      chaserFinalStep: Math.max(1, playerStep - 1),
      awardedLabel: "Correct answer",
    };
  }
  return {
    type: "CONTINUES",
    headline: "No Capture",
    summary: "Hot seat was not caught this turn.",
    playerFinalStep: playerStep,
    chaserFinalStep: Math.max(1, playerStep - 1),
    awardedLabel: scoring.hotSeatTimedOut ? "Hot-seat timeout" : "Scores updated",
  };
}

function resolveActors(input: ChaseStudioAdapterInput): {
  hotSeatId: string | null;
  primaryChaserId: string | null;
  selectingUserId: string | null;
  selectingIsHotSeat: boolean;
  selectingIsChaser: boolean;
} {
  const { view, viewerUserId } = input;
  const hotSeatId = view.activeTurn?.hotSeatUserId ?? null;
  const others = view.activePlayerIds.filter((id) => id !== hotSeatId);
  const primaryChaserId = others[0] ?? null;

  const selectingIsHotSeat = Boolean(
    viewerUserId && hotSeatId && viewerUserId === hotSeatId,
  );
  const selectingIsChaser = Boolean(
    viewerUserId &&
      hotSeatId &&
      viewerUserId !== hotSeatId &&
      view.activePlayerIds.includes(viewerUserId),
  );

  return {
    hotSeatId,
    primaryChaserId,
    selectingUserId: viewerUserId ?? null,
    selectingIsHotSeat,
    selectingIsChaser,
  };
}

function playerLockStatus(view: ProjectedChaseView): LockStatus {
  if (view.phase === "hot_seat_turn") {
    return view.activeTurn?.hotSeatLocked ? "LOCKED_IN" : "WAITING";
  }
  if (
    view.phase === "chasers_turn" ||
    view.phase === "question_revealed" ||
    view.phase === "completed"
  ) {
    return "LOCKED_IN";
  }
  return "WAITING";
}

function chaserLockStatus(
  view: ProjectedChaseView,
  viewerUserId?: string,
): LockStatus {
  if (view.phase === "hot_seat_turn") return "WAITING";
  if (view.phase === "question_revealed" || view.phase === "completed") {
    return "LOCKED_IN";
  }
  if (view.phase === "chasers_turn" && view.activeTurn) {
    if (
      viewerUserId &&
      view.activeTurn.submittedChaserIds.includes(viewerUserId)
    ) {
      return "LOCKED_IN";
    }
    const chaserCount = Math.max(0, view.activePlayerIds.length - 1);
    if (
      chaserCount > 0 &&
      view.activeTurn.submittedChaserIds.length >= chaserCount
    ) {
      return "LOCKED_IN";
    }
  }
  return "WAITING";
}

/**
 * Maps Arena `ProjectedChaseView` onto studio contestant / spectator contracts.
 * Offers are always empty — TRC Arena has no offer economy.
 */
export function adaptProjectedChaseToStudio(
  input: ChaseStudioAdapterInput,
): ContestantStageData | SpectatorSafeStageData {
  const playerNames = input.playerNames ?? {};
  const profilesById = input.profilesById ?? {};
  const view = input.view;
  const actors = resolveActors(input);
  const phase = mapStudioPhase(view);

  const stepCount = Math.max(1, view.questionsPerPlayerPerStage || 7);
  const playerStep = Math.min(
    stepCount,
    Math.max(1, view.activeTurn?.hotSeatQuestionNumber ?? 1),
  );
  const chaserStep = Math.min(
    stepCount,
    Math.max(1, playerStep - (view.phase === "hot_seat_turn" ? 1 : 0)),
  );

  const hotSeatId = actors.hotSeatId ?? view.activePlayerIds[0] ?? "unknown";
  const chaserId =
    actors.primaryChaserId ??
    view.activePlayerIds.find((id) => id !== hotSeatId) ??
    hotSeatId;

  const player = toIdentity(
    hotSeatId,
    "PLAYER",
    "Hot Seat",
    playerNames,
    profilesById,
    "player_kemi",
  );
  const chaser = toIdentity(
    chaserId,
    "CHASER",
    view.activePlayerIds.length > 2 ? "Lead Chaser" : "Chaser",
    playerNames,
    profilesById,
    "chaser_vex",
  );
  const host = toIdentity(
    "trc-host",
    "HOST",
    "Arena Host",
    { "trc-host": "TRC Host" },
    {},
    "host_darius",
  );

  const boardSteps = buildBoardSteps(stepCount, playerStep, chaserStep);
  const selectionOptions = buildSelectionOptions(view);
  const roundTitle =
    view.mode === "chase_solo_practice"
      ? "Solo Practice Chase"
      : `Chase · Stage ${view.stageNumber}/${view.totalPlannedStages}`;
  const roundStatusLabel =
    view.phase === "completed"
      ? "Match Complete"
      : view.isSuddenDeath
        ? `Sudden Death ${view.suddenDeathCycle}`
        : view.phase.replace(/_/g, " ");

  const pLock = playerLockStatus(view);
  const cLock = chaserLockStatus(view, input.viewerUserId);
  const revealCountdown =
    view.phase === "chasers_turn" || view.phase === "hot_seat_turn"
      ? (input.secondsLeft ?? null)
      : null;

  const outcome = buildOutcome(view);
  const revealAuthorised =
    view.phase === "question_revealed" || view.phase === "completed";

  if (input.asSpectator) {
    const payload: SpectatorSafeStageData = {
      contractType: "SPECTATOR_SAFE_PUBLIC",
      sessionId: view.matchId,
      roundTitle,
      roundStatusLabel,
      phase,
      player,
      chaser,
      host,
      boardSteps,
      publicOffers: [],
      publicSelectedOfferId: null,
      playerStep,
      chaserStep,
      playerTraversedSteps: Array.from({ length: playerStep - 1 }, (_, i) => i + 1),
      chaserTraversedSteps: Array.from({ length: chaserStep - 1 }, (_, i) => i + 1),
      playerLockStatus: pLock,
      playerLockMessage:
        pLock === "LOCKED_IN"
          ? "Hot-seat selection received"
          : "Awaiting hot-seat lock",
      chaserLockStatus: cLock,
      chaserLockMessage:
        cLock === "LOCKED_IN"
          ? "Chaser predictions received"
          : "Awaiting chaser locks",
      revealCountdownSeconds: revealCountdown,
      spectatorCount: 0,
      spectators: [],
      comments: [],
      reactionTotals: {
        celebration: 0,
        surprise: 0,
        suspense: 0,
        applause: 0,
        encouragement: 0,
      },
      activityStream: [],
      giftCatalogue: [],
      giftEligibility: [],
      activeGift: null,
      queuedGiftCount: 0,
      giftsDeferredForTension: phase !== "OUTCOME" && phase !== "READY",
    };

    if (revealAuthorised) {
      const playerSelection = optionSummary(
        view,
        view.activeTurn?.hotSeatOptionId ??
          view.lastRevealSummary?.hotSeatOptionId,
        "Locked",
      );
      const chaserPickId =
        view.activeTurn?.revealed?.chaserSubmissions?.[chaserId] ??
        view.lastRevealSummary?.chaserSubmissions?.[chaserId] ??
        null;
      const chaserSelection = optionSummary(view, chaserPickId, "Locked");
      if (playerSelection && chaserSelection) {
        payload.officialReveal = {
          playerSelection,
          chaserSelection,
          outcome,
        };
      } else if (playerSelection && outcome) {
        payload.officialReveal = {
          playerSelection,
          chaserSelection: {
            optionId: "chaser-pending",
            code: "—",
            label: "Multiple chasers",
            lockedAtLabel: "Settled",
          },
          outcome,
        };
      }
    }

    return payload;
  }

  // Contestant contract — selection controls map to the viewer's actionable role.
  const selectingAsChaser =
    actors.selectingIsChaser && view.phase === "chasers_turn";
  const contestantPlayer = selectingAsChaser
    ? toIdentity(
        actors.selectingUserId!,
        "CHASER",
        "Your Prediction",
        playerNames,
        profilesById,
        "chaser_vex",
      )
    : player;
  const contestantChaser = selectingAsChaser ? player : chaser;

  const viewerSelectionId = selectingAsChaser
    ? view.activeTurn?.viewerSelectedOptionId
    : actors.selectingIsHotSeat
      ? view.activeTurn?.viewerSelectedOptionId ?? view.activeTurn?.hotSeatOptionId
      : view.activeTurn?.hotSeatOptionId;

  const contestantLock: LockStatus = selectingAsChaser
    ? chaserLockStatus(view, input.viewerUserId)
    : actors.selectingIsHotSeat
      ? playerLockStatus(view)
      : pLock;

  const payload: ContestantStageData = {
    contractType: "CONTESTANT_AUTHORISED",
    sessionId: view.matchId,
    roundTitle,
    roundStatusLabel,
    phase,
    player: contestantPlayer,
    chaser: contestantChaser,
    boardSteps,
    offers: [],
    selectedOfferId: null,
    playerStep,
    chaserStep,
    playerTraversedSteps: Array.from({ length: playerStep - 1 }, (_, i) => i + 1),
    chaserTraversedSteps: Array.from({ length: chaserStep - 1 }, (_, i) => i + 1),
    selectionOptions,
    playerLockStatus: contestantLock,
    chaserLockStatus: selectingAsChaser ? pLock : cLock,
    revealCountdownSeconds: revealCountdown,
  };

  const privateSummary = optionSummary(
    view,
    viewerSelectionId ?? null,
    contestantLock === "LOCKED_IN" ? "Locked" : "Draft",
  );
  if (privateSummary && (actors.selectingIsHotSeat || selectingAsChaser || revealAuthorised)) {
    payload.playerPrivateSelection = privateSummary;
  }

  if (revealAuthorised || view.phase === "chasers_turn") {
    // During chasers_turn, hot-seat pick is intentionally public to chasers (Arena rule).
    if (view.phase === "chasers_turn" && selectingAsChaser) {
      const hotSeatSummary = optionSummary(
        view,
        view.activeTurn?.hotSeatOptionId,
        "Hot seat locked",
      );
      if (hotSeatSummary) payload.chaserAuthorisedSelection = hotSeatSummary;
    } else if (revealAuthorised) {
      const otherId = selectingAsChaser
        ? view.activeTurn?.hotSeatOptionId
        : view.activeTurn?.revealed?.chaserSubmissions?.[chaserId];
      const otherSummary = optionSummary(view, otherId ?? null, "Revealed");
      if (otherSummary) payload.chaserAuthorisedSelection = otherSummary;
    }
  }

  if (revealAuthorised && outcome) {
    payload.officialOutcome = outcome;
  }

  return payload;
}

export function isContestantStageData(
  data: ContestantStageData | SpectatorSafeStageData,
): data is ContestantStageData {
  return data.contractType === "CONTESTANT_AUTHORISED";
}
