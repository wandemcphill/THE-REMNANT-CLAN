import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  FastForward,
  Flame,
  ShieldAlert,
  Trophy,
  XCircle,
} from 'lucide-react';
import { QuizSoundEngine } from '../../audio/soundEngine';
import { ContestantPodiums } from '../../components/ContestantPodiums';
import { SpeedChallengeStage } from '../../components/SpeedChallengeStage';
import { QuizArenaHost } from '../../components/QuizArenaHost';
import { QuizScoreboard } from '../../components/QuizScoreboard';
import { RiskRewardStage } from '../../components/RiskRewardStage';
import { EladaLadderMatchView } from '../../components/elada-ladder/EladaLadderMatchView';
import {
  ARA_AVATAR_MAP,
  QUIZ_ARENA_SCORING,
  clampResponseDeadlineSeconds,
  normalizeCompetitiveMode,
} from '../../config/scoringConfig';
import { CATEGORY_LABEL_MAP, SPECIFIC_CATEGORY_IDS } from '../../data/categories';
import { loadQuestionsForCategory } from '../../data/questionBankLoader';
import {
  createEladaMatchState,
  getMinimumRecommendedPoolSize,
  validateEladaContestantCount,
} from '../../modes/elada-ladder/EladaLadderEngine';
import type { EladaMatchState } from '../../modes/elada-ladder/EladaLadderTypes';
import { createTournamentMatchContestants } from '../../engine/opponentSimulation';
import {
  computeAudiencePoll,
  computeFiftyFiftyEliminations,
  createInitialPowerUps,
} from '../../engine/powerUps';
import {
  defaultQuestionHistoryService,
  type QuestionHistoryService,
} from '../../engine/questionHistoryService';
import { formatSignedPoints } from '../../engine/scoring';
import {
  createSpeedChallengeQuestionState,
  submitSpeedChallengeAnswer,
  tickSpeedChallenge,
} from '../../modes/speed-challenge/SpeedChallengeEngine';
import type { SpeedChallengeState } from '../../modes/speed-challenge/SpeedChallengeState';
import {
  createRiskRewardQuestionState,
  submitRiskRewardDecision,
  tickRiskReward,
} from '../../modes/risk-reward/RiskRewardEngine';
import type { RiskRewardState } from '../../modes/risk-reward/RiskRewardState';
import type {
  AudiencePollResult,
  Contestant,
  GamePhase,
  HostId,
  HostMood,
  PowerUpId,
  PowerUpState,
  QuizQuestion,
  StudioNameplateId,
  StudioOutfitId,
} from '../../types';
import {
  detectAdvancementCutoffTie,
  rankMatchParticipants,
} from '../bracketEngine';
import type {
  MatchParticipant,
  Tournament,
  TournamentMatch,
} from '../types';

interface TournamentMatchRunnerProps {
  tournament: Tournament;
  match: TournamentMatch;
  viewerUserId: string;
  isSpectator: boolean;
  soundEnabled: boolean;
  selectedHostId?: HostId;
  studioOutfitId?: StudioOutfitId;
  studioNameplateId?: StudioNameplateId;
  questionHistoryService?: QuestionHistoryService;
  onRecordUsedQuestions?: (questionIds: string[]) => void;
  onExitMatch: () => void;
  onCompleteMatch: (payload: {
    participants: MatchParticipant[];
    suddenDeathPlayed: boolean;
    suddenDeathNote?: string;
    suddenDeathWinnerIds?: string[];
  }) => void;
}

const TICK_MS = 100;

interface LiveRunnerState {
  contestants: Contestant[];
  scState: SpeedChallengeState | null;
  rrState: RiskRewardState | null;
}

export const TournamentMatchRunner: React.FC<TournamentMatchRunnerProps> = ({
  tournament,
  match,
  viewerUserId,
  isSpectator,
  soundEnabled,
  selectedHostId = 'chidi',
  studioOutfitId,
  studioNameplateId,
  questionHistoryService = defaultQuestionHistoryService,
  onRecordUsedQuestions,
  onExitMatch,
  onCompleteMatch,
}) => {
  const mode = normalizeCompetitiveMode(tournament.settings.competitiveMode);
  const responseDeadlineSeconds = clampResponseDeadlineSeconds(
    tournament.settings.responseDeadlineSeconds ??
      QUIZ_ARENA_SCORING.responseDeadlineSeconds
  );
  // Official Tournament Host is locked for every contestant and spectator in this tournament!
  const officialHostId: HostId = tournament.settings.officialHostId ?? selectedHostId;
  const effectiveIsSpectator =
    isSpectator ||
    !match.participants.some((p) => p.contestantId === viewerUserId);
  const humanContestantId = effectiveIsSpectator ? '__spectator__' : viewerUserId;

  const soundRef = useRef<QuizSoundEngine | null>(null);
  if (!soundRef.current) {
    soundRef.current = new QuizSoundEngine(!soundEnabled, false);
  }
  useEffect(() => {
    soundRef.current?.setMuted(!soundEnabled);
  }, [soundEnabled]);
  useEffect(() => {
    const eng = soundRef.current;
    return () => {
      eng?.dispose();
    };
  }, []);

  // Build studio contestants from tournament match seats (with player cosmetics applied)
  const initialContestants = useMemo(
    () =>
      createTournamentMatchContestants(
        match.participants.map((p) => ({
          id: p.contestantId,
          name: p.displayName,
          avatarId: p.avatarId,
          isHuman: !effectiveIsSpectator && p.contestantId === viewerUserId,
        })),
        tournament.settings.aiLevel
      ).map((c) =>
        c.isHuman
          ? {
              ...c,
              studioOutfitId,
              studioNameplateId,
            }
          : c
      ),
    [
      effectiveIsSpectator,
      match.participants,
      studioNameplateId,
      studioOutfitId,
      tournament.settings.aiLevel,
      viewerUserId,
    ]
  );

  // Hydrate full verified shard & draw frozen common-unseen match sequence (regular + sudden-death reserve)
  const [allMatchQuestions, setAllMatchQuestions] = useState<QuizQuestion[]>([]);
  const [loadingDeck, setLoadingDeck] = useState(true);
  const [inventoryError, setInventoryError] = useState<string | null>(null);
  const revealedIdsRef = useRef<Set<string>>(new Set());

  const [questionIndex, setQuestionIndex] = useState(0);
  const [isSuddenDeath, setIsSuddenDeath] = useState(false);
  const [suddenDeathTiedIds, setSuddenDeathTiedIds] = useState<string[]>([]);
  const [suddenDeathPlayed, setSuddenDeathPlayed] = useState(false);
  const [suddenDeathWinnerIds, setSuddenDeathWinnerIds] = useState<string[]>([]);
  const [matchFinished, setMatchFinished] = useState(false);
  const [finalParticipants, setFinalParticipants] = useState<MatchParticipant[]>(
    []
  );
  const [hostMood, setHostMood] = useState<HostMood>('announce-question');

  const [powerUps, setPowerUps] = useState<PowerUpState>(() =>
    createInitialPowerUps()
  );
  const [eliminatedIndices, setEliminatedIndices] = useState<number[]>([]);
  const [audiencePoll, setAudiencePoll] = useState<AudiencePollResult | null>(
    null
  );

  const [runner, setRunner] = useState<LiveRunnerState>({
    contestants: initialContestants,
    scState: null,
    rrState: null,
  });
  const [eladaInitialState, setEladaInitialState] = useState<EladaMatchState | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadingDeck(true);
    setInventoryError(null);
    revealedIdsRef.current = new Set();

    const participantIds = match.participants.map((p) => p.contestantId);
    const totalNeeded =
      mode === 'ELADA_LADDER'
        ? getMinimumRecommendedPoolSize(
            validateEladaContestantCount(match.participants.length)
              ? match.participants.length
              : 4
          ) + 20
        : tournament.settings.questionsPerMatch + 3; // regular + sudden-death reserve

    loadQuestionsForCategory({
      category: tournament.settings.category,
      subtopic: tournament.settings.countrySubtopic,
    })
      .then((pool) => {
        if (cancelled) return;
        const freshResult = questionHistoryService.getFreshQuestionsForMatch(
          participantIds,
          {
            questionPool: pool,
            questionCount: totalNeeded,
            category: tournament.settings.category,
            difficulty: tournament.settings.difficulty,
            subtopic: tournament.settings.countrySubtopic,
            tournamentId: tournament.id,
            tournamentUsedQuestionIds: tournament.usedQuestionIds ?? [],
            seed: match.matchSeed,
          }
        );

        if (!freshResult.ok) {
          setInventoryError(freshResult.message);
          setAllMatchQuestions([]);
          setEladaInitialState(null);
          setLoadingDeck(false);
          return;
        }

        const deck = freshResult.questions;
        setAllMatchQuestions(deck);

        if (mode === 'ELADA_LADDER') {
          const eladaCats =
            tournament.settings.selectedCategories &&
            tournament.settings.selectedCategories.length > 0
              ? tournament.settings.selectedCategories
              : tournament.settings.category === 'mixed'
                ? [...SPECIFIC_CATEGORY_IDS]
                : [tournament.settings.category];

          const eladaState = createEladaMatchState({
            matchId: match.id,
            contestants: match.participants.map((p, idx) => ({
              id: p.contestantId,
              displayName: p.displayName,
              avatarId: p.avatarId,
              accentHex: ['#38BDF8', '#F5B731', '#A855F7', '#10B981', '#F97360', '#EC4899'][
                idx % 6
              ],
              studioOutfitId:
                p.contestantId === viewerUserId
                  ? p.studioOutfitId ?? studioOutfitId ?? 'classic-navy'
                  : p.studioOutfitId ?? 'classic-navy',
              studioNameplateId:
                p.contestantId === viewerUserId
                  ? p.studioNameplateId ?? studioNameplateId ?? 'studio-standard'
                  : p.studioNameplateId ?? 'studio-standard',
              isPrimaryHuman: !effectiveIsSpectator && p.contestantId === viewerUserId,
              isSimulatedParticipant: effectiveIsSpectator || p.contestantId !== viewerUserId,
            })),
            questionPool: deck,
            selectedCategories: eladaCats,
            categoryDisplayLabel:
              CATEGORY_LABEL_MAP[tournament.settings.category]?.label ??
              tournament.settings.category,
            difficulty: tournament.settings.difficulty,
            officialHostId,
            responseDeadlineSeconds,
            isDevelopmentSimulation: true,
            isTournamentMatch: true,
            tournamentTitle: tournament.settings.title,
            seed: match.matchSeed,
            startImmediatelyInStage1: true,
          });
          setEladaInitialState(eladaState);
          setLoadingDeck(false);
          return;
        }

        const q0 = deck[0];
        if (mode === 'SPEED_CHALLENGE') {
          const init = createSpeedChallengeQuestionState({
            question: q0,
            questionIndex: 0,
            contestants: initialContestants,
            sessionSeed: match.matchSeed,
            aiLevel: tournament.settings.aiLevel,
            responseDeadlineSeconds,
          });
          setRunner({
            contestants: init.contestants,
            scState: init.scState,
            rrState: null,
          });
        } else {
          const init = createRiskRewardQuestionState({
            question: q0,
            questionIndex: 0,
            contestants: initialContestants,
            sessionSeed: match.matchSeed,
            aiLevel: tournament.settings.aiLevel,
            responseDeadlineSeconds,
          });
          setRunner({
            contestants: init.contestants,
            scState: null,
            rrState: init.rrState,
          });
        }
        setLoadingDeck(false);
      })
      .catch(() => {
        if (cancelled) return;
        setInventoryError('Unable to load verified question shard for this match.');
        setLoadingDeck(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match.id]);

  const regularCount = Math.min(
    tournament.settings.questionsPerMatch,
    Math.max(1, allMatchQuestions.length)
  );

  const currentQuestion: QuizQuestion | undefined =
    allMatchQuestions[Math.min(questionIndex, Math.max(0, allMatchQuestions.length - 1))];

  // Record exposure ONLY when a question is actually revealed on stage (covers skipped, timeout, and unanswered!)
  useEffect(() => {
    if (mode === 'ELADA_LADDER' || loadingDeck || !currentQuestion) return;
    if (revealedIdsRef.current.has(currentQuestion.id)) return;
    revealedIdsRef.current.add(currentQuestion.id);

    const participantIds = match.participants.map((p) => p.contestantId);
    questionHistoryService.recordMatchQuestionExposure(
      match.id,
      currentQuestion.id,
      participantIds,
      {
        category: currentQuestion.category,
        subcategory: currentQuestion.subcategory,
        tournamentId: tournament.id,
        canonicalFactId: currentQuestion.canonicalFactId,
        outcome: 'revealed',
      }
    );
    onRecordUsedQuestions?.([currentQuestion.id]);
  }, [
    currentQuestion,
    loadingDeck,
    match.id,
    match.participants,
    onRecordUsedQuestions,
    questionHistoryService,
    tournament.id,
  ]);

  const playEventSfx = useCallback((event?: string) => {
    const eng = soundRef.current;
    if (!eng || !event) return;
    switch (event) {
      case 'locked':
        eng.playSelectLock();
        break;
      case 'rival-locked':
        eng.playRivalLock();
        break;
      case 'revealed':
        eng.playRoundReveal();
        setHostMood('correct');
        break;
      default:
        break;
    }
  }, []);

  const initQuestionState = useCallback(
    (
      nextQIdx: number,
      allCurrentContestants: Contestant[],
      activeIdsFilter?: string[]
    ) => {
      const q = allMatchQuestions[Math.min(nextQIdx, allMatchQuestions.length - 1)];
      const activePool =
        activeIdsFilter && activeIdsFilter.length > 0
          ? allCurrentContestants.filter((c) => activeIdsFilter.includes(c.id))
          : allCurrentContestants;

      setEliminatedIndices([]);
      setAudiencePoll(null);
      setHostMood('announce-question');

      if (mode === 'SPEED_CHALLENGE') {
        const init = createSpeedChallengeQuestionState({
          question: q,
          questionIndex: nextQIdx,
          contestants: activePool,
          sessionSeed: match.matchSeed,
          aiLevel: tournament.settings.aiLevel,
          responseDeadlineSeconds,
        });
        const activeById = new Map(init.contestants.map((c) => [c.id, c]));
        const merged = allCurrentContestants.map(
          (c) => activeById.get(c.id) ?? c
        );
        setRunner({
          contestants: merged,
          scState: init.scState,
          rrState: null,
        });
      } else {
        const init = createRiskRewardQuestionState({
          question: q,
          questionIndex: nextQIdx,
          contestants: activePool,
          sessionSeed: match.matchSeed,
          aiLevel: tournament.settings.aiLevel,
          responseDeadlineSeconds,
        });
        const activeById = new Map(init.contestants.map((c) => [c.id, c]));
        const merged = allCurrentContestants.map(
          (c) => activeById.get(c.id) ?? c
        );
        setRunner({
          contestants: merged,
          scState: null,
          rrState: init.rrState,
        });
      }
    },
    [
      allMatchQuestions,
      match.matchSeed,
      mode,
      responseDeadlineSeconds,
      tournament.settings.aiLevel,
    ]
  );

  // Monotonic 100ms real-time engine tick
  useEffect(() => {
    if (mode === 'ELADA_LADDER' || matchFinished || loadingDeck || !currentQuestion) return;

    const timer = window.setInterval(() => {
      setRunner((prev) => {
        const activePool =
          isSuddenDeath && suddenDeathTiedIds.length > 0
            ? prev.contestants.filter((c) => suddenDeathTiedIds.includes(c.id))
            : prev.contestants;

        if (mode === 'SPEED_CHALLENGE' && prev.scState) {
          if (prev.scState.subPhase === 'REVEALED') return prev;
          const step = tickSpeedChallenge({
            scState: prev.scState,
            contestants: activePool,
            question: currentQuestion,
            deltaMs: TICK_MS,
          });
          if (step.event) playEventSfx(step.event);
          const updatedById = new Map(step.contestants.map((c) => [c.id, c]));
          return {
            contestants: prev.contestants.map((c) => updatedById.get(c.id) ?? c),
            scState: step.scState,
            rrState: null,
          };
        }

        if (mode === 'RISK_REWARD' && prev.rrState) {
          if (prev.rrState.subPhase === 'REVEALED') return prev;
          const step = tickRiskReward({
            rrState: prev.rrState,
            contestants: activePool,
            question: currentQuestion,
            deltaMs: TICK_MS,
          });
          if (step.event) playEventSfx(step.event);
          const updatedById = new Map(step.contestants.map((c) => [c.id, c]));
          return {
            contestants: prev.contestants.map((c) => updatedById.get(c.id) ?? c),
            scState: null,
            rrState: step.rrState,
          };
        }

        return prev;
      });
    }, TICK_MS);

    return () => window.clearInterval(timer);
  }, [
    currentQuestion,
    isSuddenDeath,
    loadingDeck,
    matchFinished,
    mode,
    playEventSfx,
    suddenDeathTiedIds,
  ]);

  const handleSelectAnswer = useCallback(
    (optionIndex: number) => {
      if (effectiveIsSpectator || !currentQuestion) return;
      soundRef.current?.unlock();
      setRunner((prev) => {
        const activePool =
          isSuddenDeath && suddenDeathTiedIds.length > 0
            ? prev.contestants.filter((c) => suddenDeathTiedIds.includes(c.id))
            : prev.contestants;

        if (mode === 'SPEED_CHALLENGE' && prev.scState) {
          const step = submitSpeedChallengeAnswer({
            scState: prev.scState,
            contestants: activePool,
            question: currentQuestion,
            contestantId: humanContestantId,
            optionIndex,
          });
          if (step.event) playEventSfx(step.event);
          const updatedById = new Map(step.contestants.map((c) => [c.id, c]));
          return {
            contestants: prev.contestants.map((c) => updatedById.get(c.id) ?? c),
            scState: step.scState,
            rrState: null,
          };
        }

        if (mode === 'RISK_REWARD' && prev.rrState) {
          const step = submitRiskRewardDecision({
            rrState: prev.rrState,
            contestants: activePool,
            question: currentQuestion,
            contestantId: humanContestantId,
            decision: 'answer',
            optionIndex,
          });
          if (step.event) playEventSfx(step.event);
          const updatedById = new Map(step.contestants.map((c) => [c.id, c]));
          return {
            contestants: prev.contestants.map((c) => updatedById.get(c.id) ?? c),
            scState: null,
            rrState: step.rrState,
          };
        }

        return prev;
      });
    },
    [
      currentQuestion,
      effectiveIsSpectator,
      humanContestantId,
      isSuddenDeath,
      mode,
      playEventSfx,
      suddenDeathTiedIds,
    ]
  );

  const handleSkipQuestion = useCallback(() => {
    if (effectiveIsSpectator || mode !== 'RISK_REWARD' || !currentQuestion) return;
    soundRef.current?.unlock();
    setRunner((prev) => {
      if (!prev.rrState) return prev;
      const activePool =
        isSuddenDeath && suddenDeathTiedIds.length > 0
          ? prev.contestants.filter((c) => suddenDeathTiedIds.includes(c.id))
          : prev.contestants;
      const step = submitRiskRewardDecision({
        rrState: prev.rrState,
        contestants: activePool,
        question: currentQuestion,
        contestantId: humanContestantId,
        decision: 'skip',
      });
      if (step.event) playEventSfx(step.event);
      else soundRef.current?.playSkipSafe();
      const updatedById = new Map(step.contestants.map((c) => [c.id, c]));
      return {
        contestants: prev.contestants.map((c) => updatedById.get(c.id) ?? c),
        scState: null,
        rrState: step.rrState,
      };
    });
  }, [
    currentQuestion,
    effectiveIsSpectator,
    humanContestantId,
    isSuddenDeath,
    mode,
    playEventSfx,
    suddenDeathTiedIds,
  ]);

  const handleUsePowerUp = useCallback(
    (id: PowerUpId) => {
      if (effectiveIsSpectator || !currentQuestion) return;
      soundRef.current?.unlock();
      if (id === 'fiftyFifty' && powerUps.fiftyFifty) {
        const eliminated = computeFiftyFiftyEliminations({
          question: currentQuestion,
          sessionSeed: match.matchSeed,
          questionIndex,
        });
        setEliminatedIndices(eliminated);
        setPowerUps((p) => ({ ...p, fiftyFifty: false }));
        soundRef.current?.playFiftyFifty();
      } else if (id === 'audiencePoll' && powerUps.audiencePoll) {
        const poll = computeAudiencePoll({
          question: currentQuestion,
          eliminatedIndices,
          sessionSeed: match.matchSeed,
          questionIndex,
        });
        setAudiencePoll(poll);
        setPowerUps((p) => ({ ...p, audiencePoll: false }));
        soundRef.current?.playAudiencePoll();
      }
    },
    [
      currentQuestion,
      effectiveIsSpectator,
      eliminatedIndices,
      match.matchSeed,
      powerUps,
      questionIndex,
    ]
  );

  const buildParticipantResults = useCallback(
    (latestContestants: Contestant[], sdWinners: string[]): MatchParticipant[] => {
      const raw: MatchParticipant[] = match.participants.map((orig) => {
        const live = latestContestants.find((c) => c.id === orig.contestantId);
        return {
          ...orig,
          score: live?.score ?? 0,
          correctCount: live?.correctCount ?? 0,
          incorrectCount: live?.incorrectCount ?? 0,
          skippedCount: live?.skippedCount ?? 0,
          perfectSpeedCount: live?.perfectSpeedCount ?? 0,
          tieBreakerWon: sdWinners.includes(orig.contestantId),
        };
      });
      return rankMatchParticipants(raw, match.advancingSlots, sdWinners).ranked;
    },
    [match.advancingSlots, match.participants]
  );

  const handleContinueQuestion = useCallback(() => {
    const latestContestants = runner.contestants;

    if (isSuddenDeath) {
      const stillTiedIds = detectAdvancementCutoffTie(
        latestContestants,
        match.advancingSlots
      ).map((c) => c.id);
      if (stillTiedIds.length > 0 && questionIndex + 1 < allMatchQuestions.length) {
        const nextIdx = questionIndex + 1;
        setQuestionIndex(nextIdx);
        setSuddenDeathTiedIds(stillTiedIds);
        initQuestionState(nextIdx, latestContestants, stillTiedIds);
        return;
      }

      const ranked = buildParticipantResults(latestContestants, []);
      const sdWinners = ranked
        .filter((p) => suddenDeathTiedIds.includes(p.contestantId))
        .slice(0, match.advancingSlots)
        .map((p) => p.contestantId);
      const finalized = buildParticipantResults(latestContestants, sdWinners);
      setSuddenDeathWinnerIds(sdWinners);
      setFinalParticipants(finalized);
      setMatchFinished(true);
      soundRef.current?.playResultsReveal(true);
      return;
    }

    if (questionIndex + 1 < regularCount) {
      const nextIdx = questionIndex + 1;
      setQuestionIndex(nextIdx);
      initQuestionState(nextIdx, latestContestants);
      return;
    }

    // Check cutoff tie -> trigger sudden-death quiz tie-breaker
    const tiedAtCutoffIds = detectAdvancementCutoffTie(
      latestContestants,
      match.advancingSlots
    ).map((c) => c.id);

    if (tiedAtCutoffIds.length > 0 && questionIndex + 1 < allMatchQuestions.length) {
      const nextIdx = questionIndex + 1;
      setIsSuddenDeath(true);
      setSuddenDeathPlayed(true);
      setSuddenDeathTiedIds(tiedAtCutoffIds);
      setQuestionIndex(nextIdx);
      initQuestionState(nextIdx, latestContestants, tiedAtCutoffIds);
      return;
    }

    const provisional = buildParticipantResults(latestContestants, []);
    setFinalParticipants(provisional);
    setMatchFinished(true);
    soundRef.current?.playResultsReveal(true);
  }, [
    allMatchQuestions.length,
    buildParticipantResults,
    initQuestionState,
    isSuddenDeath,
    match.advancingSlots,
    questionIndex,
    regularCount,
    runner.contestants,
    suddenDeathTiedIds,
  ]);

  const handleFinishNowForSpectator = () => {
    const finalized = buildParticipantResults(
      runner.contestants,
      suddenDeathWinnerIds
    );
    setFinalParticipants(finalized);
    setMatchFinished(true);
  };

  const activeContestantsForStage = useMemo(() => {
    if (!isSuddenDeath || suddenDeathTiedIds.length === 0) {
      return runner.contestants;
    }
    return runner.contestants.filter((c) => suddenDeathTiedIds.includes(c.id));
  }, [isSuddenDeath, runner.contestants, suddenDeathTiedIds]);

  const isRevealPhase =
    (mode === 'SPEED_CHALLENGE' &&
      runner.scState?.subPhase === 'REVEALED') ||
    (mode === 'RISK_REWARD' && runner.rrState?.subPhase === 'REVEALED');
  const stagePhase: GamePhase = isRevealPhase
    ? 'ANSWER_REVEAL'
    : 'QUESTION_ACTIVE';

  if (loadingDeck) {
    return (
      <div className="mx-auto w-full max-w-3xl py-16 text-center">
        <div className="trc-panel-strong rounded-3xl p-8">
          <div className="trc-display text-xl font-extrabold text-white">
            Preparing Verified Unseen Match Deck…
          </div>
          <p className="mt-2 text-xs text-slate-300">
            Computing common unseen question pool across all {match.participants.length} match participants.
          </p>
        </div>
      </div>
    );
  }

  if (mode === 'ELADA_LADDER' && eladaInitialState && !inventoryError) {
    return (
      <EladaLadderMatchView
        initialState={eladaInitialState}
        primaryHumanId={effectiveIsSpectator ? null : viewerUserId}
        isSpectator={effectiveIsSpectator}
        soundMuted={!soundEnabled}
        onQuestionsExposed={(qIds) => {
          const participantIds = match.participants.map((p) => p.contestantId);
          qIds.forEach((qid) => {
            const qObj = eladaInitialState.questionLookup[qid];
            if (!qObj) return;
            questionHistoryService.recordMatchQuestionExposure(
              match.id,
              qid,
              participantIds,
              {
                category: qObj.category,
                subcategory: qObj.subcategory,
                tournamentId: tournament.id,
                canonicalFactId: qObj.canonicalFactId,
                outcome: 'revealed',
              }
            );
          });
          onRecordUsedQuestions?.(qIds);
        }}
        onMatchComplete={(eladaRes) => {
          const standingMap = new Map(eladaRes.standings.map((s) => [s.contestantId, s]));
          const raw: MatchParticipant[] = match.participants.map((orig) => {
            const st = standingMap.get(orig.contestantId);
            return {
              ...orig,
              score: st?.score ?? 0,
              correctCount: st?.totalClimbs ?? 0,
              incorrectCount: st?.totalFalls ?? 0,
              skippedCount: 0,
              perfectSpeedCount: st?.perfectSpeedCount ?? 0,
              tieBreakerWon: st?.isWinner,
            };
          });
          const ranked = rankMatchParticipants(raw, 1, [eladaRes.winnerId], true).ranked;
          onCompleteMatch({
            participants: ranked,
            suddenDeathPlayed: eladaRes.winningStage === 3,
            suddenDeathNote:
              eladaRes.winningStage === 3
                ? `${eladaRes.winnerName} claimed the TRC Briefcase in Stage 3 Simultaneous Sudden Death!`
                : `${eladaRes.winnerName} claimed the TRC Briefcase in Stage 2!`,
            suddenDeathWinnerIds: [eladaRes.winnerId],
          });
        }}
        onExit={onExitMatch}
      />
    );
  }

  if (inventoryError || !currentQuestion) {
    return (
      <div
        data-testid="insufficient-inventory-panel"
        className="mx-auto w-full max-w-3xl py-12"
      >
        <div className="trc-panel-strong rounded-3xl border-2 border-[#F97360]/60 p-6 sm:p-8 text-center space-y-4">
          <ShieldAlert className="mx-auto h-10 w-10 text-[#F97360]" aria-hidden="true" />
          <h2 className="trc-display text-2xl font-extrabold text-white">
            Insufficient Unseen Question Inventory
          </h2>
          <p className="text-sm text-slate-200 max-w-xl mx-auto">
            {inventoryError ??
              'Not enough fresh unseen questions remain for all participants in this category.'}
          </p>
          <button
            type="button"
            onClick={onExitMatch}
            className="trc-btn-gold inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-extrabold cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Return to Tournament Bracket</span>
          </button>
        </div>
      </div>
    );
  }

  if (matchFinished) {
    return (
      <div
        data-testid="tournament-match-results"
        className="mx-auto w-full max-w-4xl space-y-5 pb-10"
      >
        <div className="trc-panel-strong rounded-3xl p-6 text-center">
          <Trophy
            className="mx-auto w-11 h-11 text-[#F5B731]"
            aria-hidden="true"
          />
          <div className="mt-2 text-xs font-extrabold uppercase tracking-[0.2em] text-[#F5B731]">
            {match.label} Complete
          </div>
          <h2 className="trc-display mt-1 text-2xl sm:text-3xl font-extrabold text-white">
            {match.isFinal
              ? 'Championship Final Concluded!'
              : `Top ${match.advancingSlots} Advance to Next Round`}
          </h2>
          {suddenDeathPlayed && (
            <p className="mt-2 text-xs font-semibold text-[#FDE68A]">
              Included a Sudden-Death Quiz Tie-Breaker at the advancement cutoff.
            </p>
          )}
        </div>

        <div className="trc-panel rounded-2xl p-4 sm:p-5 space-y-2.5">
          {finalParticipants.map((p) => (
            <div
              key={p.contestantId}
              className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
                p.advanced
                  ? 'border-emerald-400/60 bg-[#0B2C28]/92'
                  : 'border-[#F97360]/40 bg-[#25111A]/85'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="trc-mono text-base font-extrabold text-[#F5B731] w-7">
                  #{p.placement}
                </span>
                <img
                  src={ARA_AVATAR_MAP[p.avatarId]?.src}
                  alt=""
                  className="h-10 w-10 rounded-full object-cover border border-white/20 shrink-0"
                />
                <div className="min-w-0">
                  <div className="font-extrabold text-white truncate">
                    {p.displayName}
                  </div>
                  <div className="text-xs text-slate-300">
                    {p.correctCount} correct · {p.incorrectCount} wrong
                    {mode === 'RISK_REWARD' ? ` · ${p.skippedCount} skipped` : ''}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span
                  className={`trc-mono text-base font-extrabold ${
                    p.score < 0 ? 'text-[#F97360]' : 'text-white'
                  }`}
                >
                  {p.score >= 0
                    ? `${p.score} pts`
                    : `${formatSignedPoints(p.score)} pts`}
                </span>
                {p.advanced ? (
                  <span className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-300">
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    {match.isFinal ? 'Champion' : 'Advances'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#FCA5A5]">
                    <XCircle className="w-4 h-4" aria-hidden="true" />
                    Eliminated
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-center">
          <button
            type="button"
            data-testid="record-match-and-return-btn"
            onClick={() =>
              onCompleteMatch({
                participants: finalParticipants,
                suddenDeathPlayed,
                suddenDeathNote: suddenDeathPlayed
                  ? 'Decided by Sudden-Death tie-breaker question'
                  : undefined,
                suddenDeathWinnerIds,
              })
            }
            className="trc-btn-gold inline-flex items-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-extrabold cursor-pointer"
          >
            <span>Record Official Result &amp; Update Bracket</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="tournament-match-runner"
      className="mx-auto w-full max-w-6xl space-y-3.5 pb-10"
    >
      {/* Top Studio Match HUD */}
      <div className="trc-panel rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            data-testid="exit-tournament-match-btn"
            onClick={onExitMatch}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0A1332] hover:bg-[#122254] px-3 py-1.5 text-xs font-bold text-slate-200 whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Bracket</span>
          </button>
          <div>
            <div className="text-xs font-extrabold text-white">
              {tournament.settings.title} · {match.label}
            </div>
            <div className="text-[11px] text-slate-300">
              {isSuddenDeath
                ? 'SUDDEN-DEATH TIE-BREAKER'
                : `Question ${questionIndex + 1} of ${regularCount}`}{' '}
              · Top {match.advancingSlots} advance
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {effectiveIsSpectator && (
            <>
              <span
                data-testid="match-spectator-badge"
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400 bg-[#0B2054] px-3 py-1.5 text-xs font-extrabold uppercase tracking-wider text-sky-200"
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>SPECTATOR VIEW</span>
              </span>
              <button
                type="button"
                onClick={handleFinishNowForSpectator}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0A1436] hover:bg-[#132356] px-3 py-1.5 text-xs font-bold text-slate-200 whitespace-nowrap cursor-pointer"
              >
                <FastForward className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Jump to Match Result</span>
              </button>
            </>
          )}
          {isSuddenDeath && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-[#2E1E0A] px-3 py-1.5 text-xs font-extrabold text-[#FDE68A]">
              <Flame className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sudden Death</span>
            </span>
          )}
        </div>
      </div>

      {/* Sudden-Death Notice */}
      {isSuddenDeath && (
        <div
          role="alert"
          className="rounded-2xl border-2 border-[#F5B731] bg-[#2D1E0A]/95 px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm font-bold text-[#FDE68A]"
        >
          <ShieldAlert className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>
            Sudden-Death Tie-Breaker active for tied contestants only. First
            score lead breaks the cutoff tie!
          </span>
        </div>
      )}

      {/* Main Studio Stage Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-8 space-y-3">
          <div className="lg:hidden">
            <ContestantPodiums contestants={runner.contestants} mode="compact" />
          </div>

          {mode === 'SPEED_CHALLENGE' && runner.scState ? (
            <SpeedChallengeStage
              question={currentQuestion}
              questionNumber={questionIndex + 1}
              totalQuestions={isSuddenDeath ? questionIndex + 1 : regularCount}
              phase={stagePhase}
              scState={runner.scState}
              contestants={activeContestantsForStage}
              powerUps={powerUps}
              eliminatedIndices={eliminatedIndices}
              audiencePoll={audiencePoll}
              isPaused={false}
              isLastQuestion={!isSuddenDeath && questionIndex + 1 >= regularCount}
              isSpectator={effectiveIsSpectator}
              humanContestantId={humanContestantId}
              onSelectAnswer={handleSelectAnswer}
              onUsePowerUp={handleUsePowerUp}
              onContinue={handleContinueQuestion}
            />
          ) : mode === 'RISK_REWARD' && runner.rrState ? (
            <RiskRewardStage
              question={currentQuestion}
              questionNumber={questionIndex + 1}
              totalQuestions={isSuddenDeath ? questionIndex + 1 : regularCount}
              phase={stagePhase}
              rrState={runner.rrState}
              contestants={activeContestantsForStage}
              powerUps={powerUps}
              eliminatedIndices={eliminatedIndices}
              audiencePoll={audiencePoll}
              isPaused={false}
              isLastQuestion={!isSuddenDeath && questionIndex + 1 >= regularCount}
              isSpectator={effectiveIsSpectator}
              humanContestantId={humanContestantId}
              onSelectAnswer={handleSelectAnswer}
              onSkipQuestion={handleSkipQuestion}
              onUsePowerUp={handleUsePowerUp}
              onContinue={handleContinueQuestion}
            />
          ) : null}
        </div>

        {/* Side Column: Selected Broadcast Host + Live Contestant Scoreboard + Cutoff Indicator */}
        <div className="lg:col-span-4 space-y-3.5">
          <QuizArenaHost
            mood={hostMood}
            hostId={officialHostId}
            context={{
              competitiveMode: mode,
              questionNumber: questionIndex + 1,
              totalQuestions: regularCount,
              tournamentTitle: tournament.settings.title,
            }}
          />

          <QuizScoreboard
            contestants={runner.contestants}
            aiLevel={tournament.settings.aiLevel}
            competitiveMode={mode}
          />

          <div className="trc-panel rounded-2xl p-3.5 text-xs text-slate-300">
            <div className="font-extrabold text-white">
              Advancement Cutoff: Top {match.advancingSlots}
            </div>
            <p className="mt-1 leading-relaxed">
              Ranked strictly by official match score (negative scores
              included). Any tie on the cutoff triggers a Sudden-Death quiz
              tie-breaker.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
