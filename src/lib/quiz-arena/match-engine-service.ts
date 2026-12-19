import {
  QUIZ_ARENA_SCORING,
  normalizeCompetitiveMode,
} from "@/games/trc-quiz-arena/config/scoringConfig";
import {
  calculateSpeedCorrectPoints,
} from "@/games/trc-quiz-arena/engine/scoring";
import {
  advanceAfterStage1Evaluation,
  advanceAfterStage2Evaluation,
  advanceAfterStage3Evaluation,
  beginEladaStage1,
  beginEladaStage2,
  beginEladaStage3,
  buildEladaMatchResult,
  computeEladaStandings,
  createEladaMatchState,
  nominateStage2Target,
  proceedToEladaResults,
  selectStage1Tile,
  selectStage2Tile,
  skipStage1Question,
  submitStage1Answer,
  submitStage2TargetAnswer,
  submitStage3Answer,
  tickEladaStage1Timer,
  tickEladaStage2Timer,
  tickEladaStage3Timer,
} from "@/games/trc-quiz-arena/modes/elada-ladder/EladaLadderEngine";
import type { EladaMatchState } from "@/games/trc-quiz-arena/modes/elada-ladder/EladaLadderTypes";
import { detectAdvancementCutoffTie, rankMatchParticipants } from "@/games/trc-quiz-arena/tournaments/bracketEngine";
import type { MatchParticipant } from "@/games/trc-quiz-arena/tournaments/types";
import type { Contestant } from "@/games/trc-quiz-arena/types";
import {
  getPrivateQuestionById,
  sanitizeQuestion,
  selectTournamentCohortDeck,
  type SanitizedQuestion,
  type StoredExposureRow,
} from "./question-service";
import type {
  MatchPlayerRecord,
  MatchRecord,
  QuizArenaStore,
  TournamentRecord,
} from "./store-types";

export interface AuthoritativeSubmission {
  selectedOptionIndex: number | null;
  skipped: boolean;
  timedOut: boolean;
  elapsedMs: number;
  outcome: "correct" | "incorrect" | "skipped" | "timeout";
  pointsDelta: number;
  lockedAtMs: number;
}

export interface StandardMatchStateData {
  kind: "STANDARD";
  competitiveMode: "SPEED_CHALLENGE" | "RISK_REWARD";
  responseDeadlineSeconds: number;
  questionIds: string[];
  suddenDeathQuestionIds: string[];
  currentIndex: number;
  inSuddenDeath: boolean;
  suddenDeathEligibleIds: string[];
  subPhase: "ACTIVE" | "REVEALED" | "COMPLETED";
  questionRevealedAtMs: number;
  submissionsByUser: Record<string, AuthoritativeSubmission>;
  statsByUser: Record<
    string,
    {
      score: number;
      correctCount: number;
      incorrectCount: number;
      skippedCount: number;
      perfectSpeedCount: number;
      totalCorrectElapsedMs: number;
      fastestCorrectMs: number | null;
    }
  >;
  suddenDeathWinnerIds: string[];
  suddenDeathNote: string | null;
  eventSeq: number;
}

export interface EladaServerMatchStateData {
  kind: "ELADA_LADDER";
  competitiveMode: "ELADA_LADDER";
  eladaState: EladaMatchState;
  questionOpenedAtMs: number;
  eventSeq: number;
}

export type AuthoritativeMatchData =
  | StandardMatchStateData
  | EladaServerMatchStateData;

export interface ProjectedMatchView {
  matchId: string;
  tournamentId: string;
  roundNumber: number;
  matchNumber: number;
  label: string;
  isFinal: boolean;
  advancingSlots: 1 | 2;
  competitiveMode: "SPEED_CHALLENGE" | "RISK_REWARD" | "ELADA_LADDER";
  status: MatchRecord["status"];
  stateVersion: number;
  viewerRole: "contestant" | "spectator";
  viewerUserId: string | null;
  serverNowMs: number;
  players: Array<{
    userId: string;
    seat: number;
    displayName: string;
    avatarId: string;
    outfitId: string;
    nameplateId: string;
    score: number;
    correctCount: number;
    incorrectCount: number;
    skippedCount: number;
    perfectSpeedCount: number;
    ladderRung: number;
    advanced: boolean;
    placement: number | null;
  }>;
  standard?: {
    subPhase: "ACTIVE" | "REVEALED" | "COMPLETED";
    questionIndex: number;
    totalQuestions: number;
    inSuddenDeath: boolean;
    suddenDeathEligibleIds: string[];
    responseDeadlineMs: number;
    elapsedMs: number;
    currentQuestion: SanitizedQuestion | null;
    lockedUserIds: string[];
    mySubmission: AuthoritativeSubmission | null;
    revealedSubmissions: Record<string, AuthoritativeSubmission> | null;
    suddenDeathNote: string | null;
  };
  elada?: {
    stateName: EladaMatchState["stateName"];
    currentStage: EladaMatchState["currentStage"];
    winnerId: string | null;
    winningStage: number | null;
    contestants: EladaMatchState["contestants"];
    activeSelectorId: string | null;
    activeTargetId: string | null;
    activeTileNumber: number | null;
    stage1Tiles: EladaMatchState["stage1Tiles"];
    stage2Tiles: EladaMatchState["stage2Tiles"];
    stage3: {
      questionIndex: number;
      eligibleContestantIds: string[];
      lockedUserIds: string[];
      isTiebreaker: boolean;
      tiebreakRound: number;
      elapsedMs: number;
      responseDeadlineMs: number;
    };
    activeQuestion: SanitizedQuestion | null;
    lastOutcome: EladaMatchState["lastOutcome"];
    responseDeadlineSeconds: number;
    stageElapsedMs: number;
  };
}

export class QuizArenaMatchEngineService {
  constructor(
    private readonly store: QuizArenaStore,
    private readonly hooks: {
      now?: () => number;
      broadcast?: (matchId: string, version: number) => void;
      onMatchCompleted?: (tournamentId: string, matchId: string, participants: MatchParticipant[], opts: { suddenDeathPlayed: boolean; suddenDeathNote?: string; suddenDeathWinnerIds?: string[] }) => Promise<void>;
    } = {}
  ) {}

  private now(): number {
    return (this.hooks.now ?? Date.now)();
  }

  /**
   * Builds initial authoritative server state when creating a match from frozen cohort-unseen deck.
   */
  createInitialAuthoritativeState(params: {
    tournament: TournamentRecord;
    matchId: string;
    players: MatchPlayerRecord[];
    questionIds: string[];
    seed: number;
  }): AuthoritativeMatchData {
    const mode = normalizeCompetitiveMode(params.tournament.competitiveMode);
    const deadlineSec = params.tournament.responseDeadlineSeconds || QUIZ_ARENA_SCORING.responseDeadlineSeconds;
    const nowMs = this.now();

    if (mode === "ELADA_LADDER") {
      const pool = params.questionIds
        .map((id) => getPrivateQuestionById(id))
        .filter((q): q is NonNullable<typeof q> => q !== null);
      const colors = ["#38BDF8", "#F5B731", "#10B981", "#A855F7", "#F97360", "#EC4899"];
      const eladaState = createEladaMatchState({
        matchId: params.matchId,
        isTournamentMatch: true,
        tournamentTitle: params.tournament.title,
        officialHostId: params.tournament.officialHostId,
        contestants: params.players.map((p, idx) => ({
          id: p.userId,
          userId: p.userId,
          displayName: p.displayName,
          avatarId: p.avatarId,
          accentHex: colors[idx % colors.length],
          studioOutfitId: p.outfitId,
          studioNameplateId: p.nameplateId,
          isPrimaryHuman: true,
          isSimulatedParticipant: false,
        })),
        questionPool: pool,
        selectedCategories:
          params.tournament.category === "mixed"
            ? ["countries", "football", "history", "science-education", "world-knowledge"]
            : [params.tournament.category],
        categoryDisplayLabel: params.tournament.category,
        difficulty: params.tournament.difficulty,
        responseDeadlineSeconds: deadlineSec,
        seed: params.seed,
        isDevelopmentSimulation: false,
        startImmediatelyInStage1: true,
      });

      return {
        kind: "ELADA_LADDER",
        competitiveMode: "ELADA_LADDER",
        eladaState,
        questionOpenedAtMs: nowMs,
        eventSeq: 1,
      };
    }

    const statsByUser: StandardMatchStateData["statsByUser"] = {};
    for (const p of params.players) {
      statsByUser[p.userId] = {
        score: 0,
        correctCount: 0,
        incorrectCount: 0,
        skippedCount: 0,
        perfectSpeedCount: 0,
        totalCorrectElapsedMs: 0,
        fastestCorrectMs: null,
      };
    }

    return {
      kind: "STANDARD",
      competitiveMode: mode,
      responseDeadlineSeconds: deadlineSec,
      questionIds: [...params.questionIds],
      suddenDeathQuestionIds: [],
      currentIndex: 0,
      inSuddenDeath: false,
      suddenDeathEligibleIds: [],
      subPhase: "ACTIVE",
      questionRevealedAtMs: nowMs,
      submissionsByUser: {},
      statsByUser,
      suddenDeathWinnerIds: [],
      suddenDeathNote: null,
      eventSeq: 1,
    };
  }

  /**
   * Role-safe projection: strips answer keys & rival secret selections before reveal.
   * Spectators never receive contestant write affordances or unrevealed answers.
   */
  projectMatchForViewer(
    match: MatchRecord,
    players: MatchPlayerRecord[],
    viewerUserId: string | null,
    forceSpectator = false
  ): ProjectedMatchView {
    const isContestant =
      !forceSpectator &&
      Boolean(viewerUserId) &&
      players.some((p) => p.userId === viewerUserId);
    const viewerRole: "contestant" | "spectator" = isContestant
      ? "contestant"
      : "spectator";
    const nowMs = this.now();
    const auth = match.authoritativeState as unknown as AuthoritativeMatchData;

    const basePlayers = players.map((p) => ({
      userId: p.userId,
      seat: p.seat,
      displayName: p.displayName,
      avatarId: p.avatarId,
      outfitId: p.outfitId,
      nameplateId: p.nameplateId,
      score: p.score,
      correctCount: p.correctCount,
      incorrectCount: p.incorrectCount,
      skippedCount: p.skippedCount,
      perfectSpeedCount: p.perfectSpeedCount,
      ladderRung: p.ladderRung,
      advanced: p.advanced,
      placement: p.placement,
    }));

    if (auth.kind === "ELADA_LADDER") {
      const es = auth.eladaState;
      const isReveal =
        es.stateName === "STAGE_1_ANSWER_EVALUATION" ||
        es.stateName === "STAGE_2_ANSWER_EVALUATION" ||
        es.stateName === "STAGE_3_ANSWER_EVALUATION" ||
        es.stateName === "BRIEFCASE_CLAIMED" ||
        es.stateName === "RESULTS";

      const sanitizedActiveQ = es.activeQuestion
        ? sanitizeQuestion(es.activeQuestion, isReveal)
        : null;
      const stageElapsedMs = Math.max(0, nowMs - auth.questionOpenedAtMs);
      const deadlineMs = es.config.responseDeadlineSeconds * 1000;

      return {
        matchId: match.id,
        tournamentId: match.tournamentId,
        roundNumber: match.roundNumber,
        matchNumber: match.matchNumber,
        label: match.label,
        isFinal: match.isFinal,
        advancingSlots: match.advancingSlots,
        competitiveMode: "ELADA_LADDER",
        status: match.status,
        stateVersion: match.stateVersion,
        viewerRole,
        viewerUserId,
        serverNowMs: nowMs,
        players: basePlayers,
        elada: {
          stateName: es.stateName,
          currentStage: es.currentStage,
          winnerId: es.winnerId,
          winningStage: es.winningStage,
          contestants: es.contestants,
          activeSelectorId: es.activeSelectorId,
          activeTargetId: es.activeTargetId,
          activeTileNumber: es.activeTileNumber,
          stage1Tiles: es.stage1Tiles,
          stage2Tiles: es.stage2Tiles,
          stage3: {
            questionIndex: es.stage3.questionIndex,
            eligibleContestantIds: es.stage3.eligibleContestantIds,
            lockedUserIds: Object.keys(es.stage3.submissionsById),
            isTiebreaker: es.stage3.isTiebreaker,
            tiebreakRound: es.stage3.tiebreakRound,
            elapsedMs: stageElapsedMs,
            responseDeadlineMs: deadlineMs,
          },
          activeQuestion: sanitizedActiveQ,
          lastOutcome: es.lastOutcome,
          responseDeadlineSeconds: es.config.responseDeadlineSeconds,
          stageElapsedMs,
        },
      };
    }

    const activeQId = auth.inSuddenDeath
      ? auth.suddenDeathQuestionIds[auth.suddenDeathQuestionIds.length - 1]
      : auth.questionIds[auth.currentIndex];
    const qObj = activeQId ? getPrivateQuestionById(activeQId) : null;
    const includeAnswerKey = auth.subPhase === "REVEALED" || auth.subPhase === "COMPLETED";
    const deadlineMs = auth.responseDeadlineSeconds * 1000;
    const elapsedMs =
      auth.subPhase === "ACTIVE"
        ? Math.min(deadlineMs, Math.max(0, nowMs - auth.questionRevealedAtMs))
        : deadlineMs;

    return {
      matchId: match.id,
      tournamentId: match.tournamentId,
      roundNumber: match.roundNumber,
      matchNumber: match.matchNumber,
      label: match.label,
      isFinal: match.isFinal,
      advancingSlots: match.advancingSlots,
      competitiveMode: auth.competitiveMode,
      status: match.status,
      stateVersion: match.stateVersion,
      viewerRole,
      viewerUserId,
      serverNowMs: nowMs,
      players: basePlayers,
      standard: {
        subPhase: auth.subPhase,
        questionIndex: auth.currentIndex,
        totalQuestions: auth.questionIds.length,
        inSuddenDeath: auth.inSuddenDeath,
        suddenDeathEligibleIds: auth.suddenDeathEligibleIds,
        responseDeadlineMs: deadlineMs,
        elapsedMs,
        currentQuestion: qObj ? sanitizeQuestion(qObj, includeAnswerKey) : null,
        lockedUserIds: Object.keys(auth.submissionsByUser),
        mySubmission:
          viewerUserId && auth.submissionsByUser[viewerUserId]
            ? auth.submissionsByUser[viewerUserId]
            : null,
        revealedSubmissions: includeAnswerKey ? auth.submissionsByUser : null,
        suddenDeathNote: auth.suddenDeathNote,
      },
    };
  }

  /**
   * Executes one server-authoritative match command inside a CAS commit.
   */
  async dispatchAction(params: {
    matchId: string;
    actorUserId: string;
    clientActionId?: string;
    action:
      | { type: "submit_answer"; selectedOptionIndex: number }
      | { type: "skip" }
      | { type: "advance_timeout" }
      | { type: "next_question" }
      | { type: "elada_select_tile"; tileNumber: number }
      | { type: "elada_submit"; selectedOptionIndex: number }
      | { type: "elada_skip" }
      | { type: "elada_nominate"; targetId: string }
      | { type: "elada_continue" }
      | { type: "elada_timeout" }
      | { type: "elada_launch_next_stage" };
  }): Promise<
    | { ok: true; view: ProjectedMatchView }
    | { ok: false; status: number; code: string; error: string }
  > {
    const match = await this.store.getMatchById(params.matchId);
    if (!match) {
      return { ok: false, status: 404, code: "NOT_FOUND", error: "Match not found." };
    }
    const players = await this.store.listMatchPlayers(match.id);
    const isContestant = players.some((p) => p.userId === params.actorUserId);
    if (!isContestant) {
      return {
        ok: false,
        status: 403,
        code: "SPECTATOR_FORBIDDEN",
        error: "Spectators and non-participants cannot mutate match state.",
      };
    }
    if (match.status === "COMPLETED" || match.status === "CANCELLED" || match.status === "DISPUTED") {
      return {
        ok: false,
        status: 409,
        code: "MATCH_TERMINAL",
        error: `Match is in terminal state (${match.status}).`,
      };
    }

    const auth = structuredClone(match.authoritativeState) as unknown as AuthoritativeMatchData;
    const nowMs = this.now();
    const clientActionId = params.clientActionId ?? null;

    if (auth.kind === "ELADA_LADDER") {
      return this.handleEladaAction({
        match,
        players,
        auth,
        actorUserId: params.actorUserId,
        clientActionId,
        nowMs,
        action: params.action,
      });
    }

    return this.handleStandardAction({
      match,
      players,
      auth,
      actorUserId: params.actorUserId,
      clientActionId,
      nowMs,
      action: params.action,
    });
  }

  private async handleStandardAction(params: {
    match: MatchRecord;
    players: MatchPlayerRecord[];
    auth: StandardMatchStateData;
    actorUserId: string;
    clientActionId: string | null;
    nowMs: number;
    action: { type: string; selectedOptionIndex?: number };
  }): Promise<
    | { ok: true; view: ProjectedMatchView }
    | { ok: false; status: number; code: string; error: string }
  > {
    const { match, players, auth, actorUserId, clientActionId, nowMs, action } = params;
    const deadlineMs = auth.responseDeadlineSeconds * 1000;
    const eligibleIds = auth.inSuddenDeath
      ? auth.suddenDeathEligibleIds
      : players.map((p) => p.userId);

    const activeQId = auth.inSuddenDeath
      ? auth.suddenDeathQuestionIds[auth.suddenDeathQuestionIds.length - 1]
      : auth.questionIds[auth.currentIndex];
    const qObj = activeQId ? getPrivateQuestionById(activeQId) : null;
    if (!qObj) {
      return { ok: false, status: 500, code: "QUESTION_MISSING", error: "Active question unavailable." };
    }

    const commitStandard = async (
      nextAuth: StandardMatchStateData,
      nextStatus: MatchRecord["status"],
      eventType: string,
      payload: Record<string, unknown>,
      updatedPlayers?: MatchPlayerRecord[]
    ) => {
      const seq = nextAuth.eventSeq;
      nextAuth.eventSeq += 1;
      const res = await this.store.commitMatchState({
        matchId: match.id,
        expectedVersion: match.stateVersion,
        newState: nextAuth as unknown as Record<string, unknown>,
        status: nextStatus,
        events: [
          {
            seq,
            eventType,
            actorUserId,
            clientActionId,
            payload,
          },
        ],
        patch: {
          suddenDeathPlayed: nextAuth.inSuddenDeath || nextAuth.suddenDeathQuestionIds.length > 0,
          suddenDeathNote: nextAuth.suddenDeathNote,
        },
        playerUpdates: updatedPlayers,
      });

      if (!res.ok) {
        if (res.reason === "duplicate_action") {
          const latest = await this.store.getMatchById(match.id);
          const latestPlayers = await this.store.listMatchPlayers(match.id);
          return {
            ok: true as const,
            view: this.projectMatchForViewer(latest!, latestPlayers, actorUserId),
          };
        }
        return {
          ok: false as const,
          status: 409,
          code: "CONCURRENCY_CONFLICT",
          error: "Match state changed concurrently. Refreshing latest state.",
        };
      }

      const freshMatch = await this.store.getMatchById(match.id);
      const freshPlayers = await this.store.listMatchPlayers(match.id);
      this.hooks.broadcast?.(match.id, res.version);

      if (nextStatus === "COMPLETED" && this.hooks.onMatchCompleted) {
        const ranked = this.toMatchParticipants(freshPlayers, nextAuth);
        await this.hooks.onMatchCompleted(match.tournamentId, match.id, ranked, {
          suddenDeathPlayed:
            nextAuth.suddenDeathQuestionIds.length > 0,
          suddenDeathNote: nextAuth.suddenDeathNote ?? undefined,
          suddenDeathWinnerIds: nextAuth.suddenDeathWinnerIds,
        });
      }

      return {
        ok: true as const,
        view: this.projectMatchForViewer(freshMatch!, freshPlayers, actorUserId),
      };
    };

    const resolvePendingTimeoutsAndMaybeReveal = (state: StandardMatchStateData) => {
      const elapsed = nowMs - state.questionRevealedAtMs;
      const allLocked = eligibleIds.every((id) => Boolean(state.submissionsByUser[id]));
      if (!allLocked && elapsed < deadlineMs) {
        return false;
      }
      for (const uid of eligibleIds) {
        if (!state.submissionsByUser[uid]) {
          state.submissionsByUser[uid] = {
            selectedOptionIndex: null,
            skipped: false,
            timedOut: true,
            elapsedMs: deadlineMs,
            outcome: "timeout",
            pointsDelta: 0,
            lockedAtMs: nowMs,
          };
        }
      }
      state.subPhase = "REVEALED";
      return true;
    };

    const rebuildPlayerRows = (state: StandardMatchStateData): MatchPlayerRecord[] =>
      players.map((p) => {
        const st = state.statsByUser[p.userId];
        return {
          ...p,
          score: st?.score ?? p.score,
          correctCount: st?.correctCount ?? p.correctCount,
          incorrectCount: st?.incorrectCount ?? p.incorrectCount,
          skippedCount: st?.skippedCount ?? p.skippedCount,
          perfectSpeedCount: st?.perfectSpeedCount ?? p.perfectSpeedCount,
        };
      });

    if (action.type === "submit_answer" || action.type === "skip") {
      if (auth.subPhase !== "ACTIVE") {
        return { ok: false, status: 409, code: "QUESTION_NOT_ACTIVE", error: "Question already revealed." };
      }
      if (!eligibleIds.includes(actorUserId)) {
        return { ok: false, status: 403, code: "NOT_ELIGIBLE", error: "You are not participating in this tie-breaker." };
      }
      if (auth.submissionsByUser[actorUserId]) {
        return { ok: false, status: 409, code: "ALREADY_SUBMITTED", error: "Your decision is already locked." };
      }
      if (action.type === "skip" && auth.competitiveMode !== "RISK_REWARD") {
        return { ok: false, status: 400, code: "SKIP_NOT_ALLOWED", error: "Skip is only allowed in Risk & Reward." };
      }

      const elapsedMs = Math.max(0, nowMs - auth.questionRevealedAtMs);
      if (elapsedMs > deadlineMs + 750) {
        return { ok: false, status: 409, code: "DEADLINE_EXPIRED", error: "Question response deadline has expired." };
      }

      let outcome: AuthoritativeSubmission["outcome"];
      let pointsDelta = 0;
      let selectedIdx: number | null = null;
      const isSkip = action.type === "skip";

      if (isSkip) {
        outcome = "skipped";
        pointsDelta = 0;
        auth.statsByUser[actorUserId].skippedCount += 1;
      } else {
        selectedIdx = Number(action.selectedOptionIndex);
        if (!Number.isInteger(selectedIdx) || selectedIdx < 0 || selectedIdx > 3) {
          return { ok: false, status: 400, code: "INVALID_OPTION", error: "Select options A–D (0–3)." };
        }
        if (selectedIdx === qObj.correctIndex) {
          outcome = "correct";
          pointsDelta = calculateSpeedCorrectPoints(elapsedMs);
          const st = auth.statsByUser[actorUserId];
          st.score += pointsDelta;
          st.correctCount += 1;
          if (pointsDelta >= QUIZ_ARENA_SCORING.correctAnswerBasePoints) {
            st.perfectSpeedCount += 1;
          }
          st.totalCorrectElapsedMs += elapsedMs;
          st.fastestCorrectMs =
            st.fastestCorrectMs === null ? elapsedMs : Math.min(st.fastestCorrectMs, elapsedMs);
        } else {
          outcome = "incorrect";
          pointsDelta = -QUIZ_ARENA_SCORING.wrongAnswerPenalty;
          const st = auth.statsByUser[actorUserId];
          st.score += pointsDelta;
          st.incorrectCount += 1;
        }
      }

      auth.submissionsByUser[actorUserId] = {
        selectedOptionIndex: selectedIdx,
        skipped: isSkip,
        timedOut: false,
        elapsedMs,
        outcome,
        pointsDelta,
        lockedAtMs: nowMs,
      };

      await this.store.recordExposures([actorUserId], [
        {
          questionId: qObj.id,
          canonicalFactId: qObj.canonicalFactId,
          category: qObj.category,
          subcategory: qObj.subcategory,
          lastMode: "tournament",
          lastTournamentId: match.tournamentId,
          lastMatchId: match.id,
          exposureSource: "match_submit",
          outcome: isSkip ? "skipped" : "answered",
        },
      ]);

      resolvePendingTimeoutsAndMaybeReveal(auth);
      return commitStandard(
        auth,
        "LIVE",
        isSkip ? "player_skipped" : "player_answered",
        { questionId: qObj.id, elapsedMs, subPhase: auth.subPhase },
        rebuildPlayerRows(auth)
      );
    }

    if (action.type === "advance_timeout") {
      if (auth.subPhase !== "ACTIVE") {
        return { ok: true, view: this.projectMatchForViewer(match, players, actorUserId) };
      }
      if (!resolvePendingTimeoutsAndMaybeReveal(auth)) {
        return { ok: false, status: 409, code: "STILL_ACTIVE", error: "Response window still open." };
      }
      await this.store.recordExposures(
        eligibleIds,
        [
          {
            questionId: qObj.id,
            canonicalFactId: qObj.canonicalFactId,
            category: qObj.category,
            subcategory: qObj.subcategory,
            lastMode: "tournament",
            lastTournamentId: match.tournamentId,
            lastMatchId: match.id,
            exposureSource: "match_timeout_reveal",
            outcome: "revealed",
          },
        ]
      );
      return commitStandard(
        auth,
        "LIVE",
        "question_revealed_timeout",
        { questionId: qObj.id },
        rebuildPlayerRows(auth)
      );
    }

    if (action.type === "next_question") {
      if (auth.subPhase !== "REVEALED") {
        return { ok: false, status: 409, code: "WAIT_FOR_REVEAL", error: "Current question is still active." };
      }

      // Advance either to next regular question, Sudden Death, or Completed!
      if (!auth.inSuddenDeath && auth.currentIndex + 1 < auth.questionIds.length) {
        auth.currentIndex += 1;
        auth.subPhase = "ACTIVE";
        auth.submissionsByUser = {};
        auth.questionRevealedAtMs = nowMs;

        const nextQ = getPrivateQuestionById(auth.questionIds[auth.currentIndex]);
        if (nextQ) {
          await this.store.recordExposures(eligibleIds, [
            {
              questionId: nextQ.id,
              canonicalFactId: nextQ.canonicalFactId,
              category: nextQ.category,
              subcategory: nextQ.subcategory,
              lastMode: "tournament",
              lastTournamentId: match.tournamentId,
              lastMatchId: match.id,
              exposureSource: "match_question_reveal",
              outcome: "revealed",
            },
          ]);
        }

        return commitStandard(
          auth,
          "LIVE",
          "question_opened",
          { index: auth.currentIndex, questionId: auth.questionIds[auth.currentIndex] },
          rebuildPlayerRows(auth)
        );
      }

      // Regular deck finished (or one Sudden-Death round finished): inspect advancement cutoff tie
      const contestantsView: Contestant[] = players.map((p, idx) => {
        const st = auth.statsByUser[p.userId];
        return {
          id: p.userId,
          name: p.displayName,
          subtitle: "Tournament Competitor",
          avatarId: p.avatarId,
          accentHex: "#38BDF8",
          isHuman: true,
          archetype: "human",
          score: st?.score ?? 0,
          streak: 0,
          bestStreak: 0,
          correctCount: st?.correctCount ?? 0,
          incorrectCount: st?.incorrectCount ?? 0,
          timeoutCount: 0,
          skippedCount: st?.skippedCount ?? 0,
          perfectSpeedCount: st?.perfectSpeedCount ?? 0,
          rank: idx + 1,
          previousRank: idx + 1,
          lastPointsDelta: 0,
          fastestCorrectMs: st?.fastestCorrectMs ?? null,
          totalResponseMs: st?.totalCorrectElapsedMs ?? 0,
          answeredCount: (st?.correctCount ?? 0) + (st?.incorrectCount ?? 0),
          status: "ready",
        };
      });

      const tiedAtCutoff = detectAdvancementCutoffTie(
        contestantsView,
        match.advancingSlots
      );

      if (tiedAtCutoff.length >= 2) {
        // Need Sudden-Death tie-breaker question using cohort-unseen selection
        const tournament = await this.store.getTournamentById(match.tournamentId);
        if (tournament) {
          const exposuresByUser = new Map<string, StoredExposureRow[]>();
          await Promise.all(
            tiedAtCutoff.map(async (c) => {
              exposuresByUser.set(c.id, await this.store.listExposures(c.id));
            })
          );
          const sdDeck = selectTournamentCohortDeck({
            exposuresByUser,
            participantUserIds: tiedAtCutoff.map((c) => c.id),
            tournamentUsedQuestionIds: [
              ...tournament.usedQuestionIds,
              ...auth.questionIds,
              ...auth.suddenDeathQuestionIds,
            ],
            category: tournament.category,
            subtopic: tournament.countrySubtopic,
            difficulty: tournament.difficulty,
            count: 1,
            seed: nowMs & 0x7fffffff,
          });
          if (sdDeck.ok && sdDeck.questions[0]) {
            const sdQ = sdDeck.questions[0];
            auth.inSuddenDeath = true;
            auth.suddenDeathEligibleIds = tiedAtCutoff.map((c) => c.id);
            auth.suddenDeathQuestionIds.push(sdQ.id);
            auth.submissionsByUser = {};
            auth.subPhase = "ACTIVE";
            auth.questionRevealedAtMs = nowMs;
            auth.suddenDeathNote = `Sudden-Death Tie-Breaker active for ${tiedAtCutoff.map((t) => t.name).join(", ")}`;

            await this.store.recordExposures(auth.suddenDeathEligibleIds, [
              {
                questionId: sdQ.id,
                canonicalFactId: sdQ.canonicalFactId,
                category: sdQ.category,
                subcategory: sdQ.subcategory,
                lastMode: "tournament",
                lastTournamentId: match.tournamentId,
                lastMatchId: match.id,
                exposureSource: "sudden_death_reveal",
                outcome: "revealed",
              },
            ]);
            await this.store.updateTournament(tournament.id, {
              usedQuestionIds: [...tournament.usedQuestionIds, sdQ.id],
            });

            return commitStandard(
              auth,
              "LIVE",
              "sudden_death_opened",
              { questionId: sdQ.id, eligible: auth.suddenDeathEligibleIds },
              rebuildPlayerRows(auth)
            );
          }
        }
      }

      // Resolve final placements & mark COMPLETED
      const rawParticipants = this.toMatchParticipants(rebuildPlayerRows(auth), auth);
      const { ranked } = rankMatchParticipants(
        rawParticipants,
        match.advancingSlots,
        auth.suddenDeathWinnerIds
      );
      const rankedMap = new Map(ranked.map((r) => [r.contestantId, r]));
      const finalPlayers = rebuildPlayerRows(auth).map((p) => {
        const r = rankedMap.get(p.userId);
        return {
          ...p,
          advanced: Boolean(r?.advanced),
          placement: r?.placement ?? null,
        };
      });

      auth.subPhase = "COMPLETED";
      return commitStandard(
        auth,
        "COMPLETED",
        "match_completed",
        { ranked: ranked.map((r) => ({ id: r.contestantId, score: r.score, placement: r.placement, advanced: r.advanced })) },
        finalPlayers
      );
    }

    return { ok: false, status: 400, code: "UNSUPPORTED_ACTION", error: `Unsupported action ${action.type}` };
  }

  private async handleEladaAction(params: {
    match: MatchRecord;
    players: MatchPlayerRecord[];
    auth: EladaServerMatchStateData;
    actorUserId: string;
    clientActionId: string | null;
    nowMs: number;
    action: { type: string; tileNumber?: number; selectedOptionIndex?: number; targetId?: string };
  }): Promise<
    | { ok: true; view: ProjectedMatchView }
    | { ok: false; status: number; code: string; error: string }
  > {
    const { match, players, auth, actorUserId, clientActionId, nowMs, action } = params;
    let nextState = auth.eladaState;
    const prevExposed = new Set(nextState.exposedQuestionIds);
    const serverElapsedDelta = Math.max(0, nowMs - auth.questionOpenedAtMs);

    const syncClockForActiveStage = (cur: EladaMatchState): EladaMatchState => {
      if (cur.stateName === "STAGE_1_QUESTION_ACTIVE") {
        const needed = Math.max(0, serverElapsedDelta - cur.stage1ElapsedMs);
        return needed > 0 ? tickEladaStage1Timer(cur, needed) : cur;
      }
      if (cur.stateName === "STAGE_2_TARGET_ANSWER") {
        const needed = Math.max(0, serverElapsedDelta - cur.stage2ElapsedMs);
        return needed > 0 ? tickEladaStage2Timer(cur, needed) : cur;
      }
      if (
        cur.stateName === "STAGE_3_QUESTION_ACTIVE" ||
        cur.stateName === "STAGE_3_TIEBREAK_ACTIVE"
      ) {
        const needed = Math.max(0, serverElapsedDelta - cur.stage3.elapsedMs);
        return needed > 0 ? tickEladaStage3Timer(cur, needed) : cur;
      }
      return cur;
    };

    nextState = syncClockForActiveStage(nextState);
    let nextOpenedAt = auth.questionOpenedAtMs;

    switch (action.type) {
      case "elada_select_tile": {
        if (nextState.stateName === "CONTESTANT_READY") {
          nextState = beginEladaStage1(nextState);
        }
        const tileNum = Number(action.tileNumber);
        if (nextState.stateName === "STAGE_1_NUMBER_SELECTION") {
          nextState = selectStage1Tile(nextState, actorUserId, tileNum);
          nextOpenedAt = nowMs;
        } else if (nextState.stateName === "STAGE_2_NUMBER_SELECTION") {
          nextState = selectStage2Tile(nextState, actorUserId, tileNum);
          nextOpenedAt = nowMs;
        } else {
          return { ok: false, status: 409, code: "INVALID_STATE", error: "Tile selection not active." };
        }
        break;
      }
      case "elada_submit": {
        const idx = Number(action.selectedOptionIndex);
        if (!Number.isInteger(idx) || idx < 0 || idx > 3) {
          return { ok: false, status: 400, code: "INVALID_OPTION", error: "Select options 0–3." };
        }
        if (nextState.stateName === "STAGE_1_QUESTION_ACTIVE") {
          nextState = submitStage1Answer(nextState, actorUserId, idx);
        } else if (nextState.stateName === "STAGE_2_TARGET_ANSWER") {
          nextState = submitStage2TargetAnswer(nextState, actorUserId, idx);
        } else if (
          nextState.stateName === "STAGE_3_QUESTION_ACTIVE" ||
          nextState.stateName === "STAGE_3_TIEBREAK_ACTIVE"
        ) {
          nextState = submitStage3Answer(nextState, actorUserId, idx);
        } else {
          return { ok: false, status: 409, code: "INVALID_STATE", error: "No active question to answer." };
        }
        break;
      }
      case "elada_skip": {
        if (nextState.stateName !== "STAGE_1_QUESTION_ACTIVE") {
          return { ok: false, status: 400, code: "SKIP_NOT_ALLOWED", error: "Skip is only allowed in Stage 1." };
        }
        nextState = skipStage1Question(nextState, actorUserId);
        break;
      }
      case "elada_nominate": {
        if (nextState.stateName !== "STAGE_2_TARGET_SELECTION") {
          return { ok: false, status: 409, code: "INVALID_STATE", error: "Not in Stage 2 target nomination." };
        }
        nextState = nominateStage2Target(nextState, actorUserId, String(action.targetId ?? ""));
        nextOpenedAt = nowMs;
        break;
      }
      case "elada_continue": {
        if (nextState.stateName === "CONTESTANT_READY") {
          nextState = beginEladaStage1(nextState);
        } else if (nextState.stateName === "STAGE_1_ANSWER_EVALUATION") {
          nextState = advanceAfterStage1Evaluation(nextState);
        } else if (nextState.stateName === "STAGE_1_COMPLETE") {
          nextState = beginEladaStage2(nextState);
        } else if (nextState.stateName === "STAGE_2_ANSWER_EVALUATION") {
          nextState = advanceAfterStage2Evaluation(nextState);
        } else if (nextState.stateName === "STAGE_2_COMPLETE") {
          nextState = beginEladaStage3(nextState);
          nextOpenedAt = nowMs;
        } else if (nextState.stateName === "STAGE_3_ANSWER_EVALUATION") {
          nextState = advanceAfterStage3Evaluation(nextState);
          nextOpenedAt = nowMs;
        } else if (nextState.stateName === "BRIEFCASE_CLAIMED") {
          nextState = proceedToEladaResults(nextState);
        }
        break;
      }
      case "elada_timeout":
        break;
      default:
        return { ok: false, status: 400, code: "UNSUPPORTED_ACTION", error: `Unknown Elada action ${action.type}` };
    }

    // Record newly exposed questions across all contestants in this match
    const newlyExposed = nextState.exposedQuestionIds.filter((id) => !prevExposed.has(id));
    if (newlyExposed.length > 0) {
      const items = newlyExposed
        .map((qid) => getPrivateQuestionById(qid))
        .filter((q): q is NonNullable<typeof q> => q !== null)
        .map((q) => ({
          questionId: q.id,
          canonicalFactId: q.canonicalFactId,
          category: q.category,
          subcategory: q.subcategory,
          lastMode: "ELADA_LADDER",
          lastTournamentId: match.tournamentId,
          lastMatchId: match.id,
          exposureSource: "elada_reveal",
          outcome: "revealed" as const,
        }));
      await this.store.recordExposures(
        players.map((p) => p.userId),
        items
      );
    }

    const updatedPlayers: MatchPlayerRecord[] = players.map((p) => {
      const c = nextState.contestants.find((x) => x.id === p.userId);
      return {
        ...p,
        score: c?.score ?? p.score,
        correctCount: c?.totalClimbs ?? p.correctCount,
        incorrectCount: c?.totalFalls ?? p.incorrectCount,
        perfectSpeedCount: c?.perfectSpeedCount ?? p.perfectSpeedCount,
        ladderRung: c?.rung ?? p.ladderRung,
        advanced: nextState.winnerId ? c?.id === nextState.winnerId : p.advanced,
        placement: nextState.winnerId
          ? computeEladaStandings(nextState.contestants, nextState.winnerId, nextState.config.maxRungs).find(
              (s) => s.contestantId === p.userId
            )?.rank ?? null
          : null,
      };
    });

    const isDone = nextState.stateName === "RESULTS";
    const nextAuth: EladaServerMatchStateData = {
      kind: "ELADA_LADDER",
      competitiveMode: "ELADA_LADDER",
      eladaState: nextState,
      questionOpenedAtMs: nextOpenedAt,
      eventSeq: auth.eventSeq + 1,
    };

    const res = await this.store.commitMatchState({
      matchId: match.id,
      expectedVersion: match.stateVersion,
      newState: nextAuth as unknown as Record<string, unknown>,
      status: isDone ? "COMPLETED" : "LIVE",
      events: [
        {
          seq: auth.eventSeq,
          eventType: action.type,
          actorUserId,
          clientActionId,
          payload: { stateName: nextState.stateName, totalActions: nextState.totalActionsProcessed },
        },
      ],
      patch: {
        suddenDeathPlayed: nextState.winningStage === 3,
        suddenDeathNote:
          nextState.winningStage === 3 && nextState.winnerId
            ? `Elada Stage 3 Sudden Death Briefcase Winner!`
            : null,
      },
      playerUpdates: updatedPlayers,
    });

    if (!res.ok) {
      return {
        ok: false,
        status: 409,
        code: "CONCURRENCY_CONFLICT",
        error: "Match state changed concurrently.",
      };
    }

    const freshMatch = await this.store.getMatchById(match.id);
    const freshPlayers = await this.store.listMatchPlayers(match.id);
    this.hooks.broadcast?.(match.id, res.version);

    if (isDone && this.hooks.onMatchCompleted) {
      const eladaResult = buildEladaMatchResult(nextState);
      if (eladaResult) {
        const ranked = updatedPlayers.map((p) => ({
          contestantId: p.userId,
          displayName: p.displayName,
          avatarId: p.avatarId,
          studioOutfitId: p.outfitId,
          studioNameplateId: p.nameplateId,
          isHuman: true,
          isSimulated: false,
          seed: p.seat + 1,
          score: p.score,
          correctCount: p.correctCount,
          incorrectCount: p.incorrectCount,
          skippedCount: 0,
          perfectSpeedCount: p.perfectSpeedCount,
          placement: p.placement,
          advanced: p.userId === eladaResult.winnerId,
          eliminated: p.userId !== eladaResult.winnerId,
          tieBreakerWon: p.userId === eladaResult.winnerId,
        }));
        await this.hooks.onMatchCompleted(match.tournamentId, match.id, ranked, {
          suddenDeathPlayed: eladaResult.winningStage === 3,
          suddenDeathNote: `${eladaResult.winnerName} claimed the TRC Briefcase in Stage ${eladaResult.winningStage}!`,
          suddenDeathWinnerIds: [eladaResult.winnerId],
        });
      }
    }

    return {
      ok: true,
      view: this.projectMatchForViewer(freshMatch!, freshPlayers, actorUserId),
    };
  }

  private toMatchParticipants(
    players: MatchPlayerRecord[],
    auth: StandardMatchStateData
  ): MatchParticipant[] {
    return players.map((p) => {
      const st = auth.statsByUser[p.userId];
      return {
        contestantId: p.userId,
        displayName: p.displayName,
        avatarId: p.avatarId,
        studioOutfitId: p.outfitId,
        studioNameplateId: p.nameplateId,
        isHuman: true,
        isSimulated: false,
        seed: p.seat + 1,
        score: st?.score ?? p.score,
        correctCount: st?.correctCount ?? p.correctCount,
        incorrectCount: st?.incorrectCount ?? p.incorrectCount,
        skippedCount: st?.skippedCount ?? p.skippedCount,
        perfectSpeedCount: st?.perfectSpeedCount ?? p.perfectSpeedCount,
        placement: p.placement,
        advanced: p.advanced,
        eliminated: !p.advanced && p.placement !== null,
      };
    });
  }
}
