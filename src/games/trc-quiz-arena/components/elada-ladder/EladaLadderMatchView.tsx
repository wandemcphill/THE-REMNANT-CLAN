import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FastForward,
  Gauge,
  Lock,
  Play,
  RotateCcw,
  SkipForward,
  Sliders,
  Target,
  Timer,
  Trophy,
} from 'lucide-react';
import { CATEGORY_LABEL_MAP, DIFFICULTY_META } from '../../data/categories';
import { TRC_QUIZ_ARENA_SCORING } from '../../config/scoringConfig';
import {
  advanceAfterStage1Evaluation,
  advanceAfterStage2Evaluation,
  advanceAfterStage3Evaluation,
  beginEladaStage1,
  beginEladaStage2,
  beginEladaStage3,
  buildEladaMatchResult,
  computeEladaStandings,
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
} from '../../modes/elada-ladder/EladaLadderEngine';
import { defaultEladaMultiplayerAdapter } from '../../modes/elada-ladder/MockEladaMultiplayerAdapter';
import type {
  EladaMatchResult,
  EladaMatchState,
} from '../../modes/elada-ladder/EladaLadderTypes';
import { QuizSoundEngine } from '../../audio/soundEngine';
import { STUDIO_NAMEPLATE_MAP } from '../../engine/cosmetics';
import {
  calculateSpeedCorrectPoints,
  formatScoreValue,
  formatSignedPoints,
} from '../../engine/scoring';
import type { AudioMixSettings, HostMood } from '../../types';
import {
  appendAudienceMessages,
  createInitialAudienceFeed,
  generateAudienceReactions,
  type AudienceChatMessage,
} from '../../engine/audienceChat';
import { TrcBrandLockup } from '../TrcBrandLockup';
import { QuizArenaHost } from '../QuizArenaHost';
import { QuizAnswerGrid } from '../QuizAnswerGrid';
import { ContestantAvatar } from '../ContestantPodiums';
import { StudioAudienceTicker } from '../StudioAudienceTicker';
import { TrcBriefcaseHero } from './TrcBriefcaseHero';
import { EladaLadderStageCanvas } from './EladaLadderStageCanvas';
import { NumberSelectionBoard } from './NumberSelectionBoard';

interface EladaLadderMatchViewProps {
  initialState: EladaMatchState;
  primaryHumanId: string | null;
  isSpectator?: boolean;
  soundMuted?: boolean;
  voiceEnabled?: boolean;
  audioMix?: AudioMixSettings;
  audienceChatVisible?: boolean;
  onToggleAudienceChat?: () => void;
  onOpenAudioSettings?: () => void;
  onQuestionsExposed?: (questionIds: string[]) => void;
  onMatchComplete?: (result: EladaMatchResult) => void;
  onReplay?: () => void;
  onExit: () => void;
}

export const EladaLadderMatchView: React.FC<EladaLadderMatchViewProps> = ({
  initialState,
  primaryHumanId,
  isSpectator = false,
  soundMuted = false,
  voiceEnabled = false,
  audioMix,
  audienceChatVisible = true,
  onToggleAudienceChat,
  onOpenAudioSettings,
  onQuestionsExposed,
  onMatchComplete,
  onReplay,
  onExit,
}) => {
  const [matchState, setMatchState] = useState<EladaMatchState>(initialState);
  const [autoSimulateAll, setAutoSimulateAll] = useState<boolean>(isSpectator);
  const [localChatVisible, setLocalChatVisible] = useState<boolean>(audienceChatVisible);
  const effectiveChatVisible = onToggleAudienceChat
    ? audienceChatVisible
    : localChatVisible;
  const handleToggleChat = () => {
    if (onToggleAudienceChat) {
      onToggleAudienceChat();
    } else {
      setLocalChatVisible((prev) => !prev);
    }
  };
  const primaryDisplayName =
    initialState.contestants.find((c) => c.id === primaryHumanId)?.displayName ??
    initialState.contestants[0]?.displayName ??
    'Contestant';
  const [audienceFeed, setAudienceFeed] = useState<AudienceChatMessage[]>(() =>
    createInitialAudienceFeed({
      modeLabel: 'Elada Ladder Match',
      playerName: primaryDisplayName,
      contestantCount: initialState.contestants.length,
      seed: initialState.config.seed,
    })
  );
  const completedRef = useRef<boolean>(false);
  const exposedReportedRef = useRef<Set<string>>(new Set());
  const stepCounterRef = useRef<number>(1);
  const lastSoundActionRef = useRef<number>(0);
  const lastAudienceActionRef = useRef<number>(0);
  const soundRef = useRef<QuizSoundEngine | null>(null);

  useEffect(() => {
    const engine = new QuizSoundEngine(soundMuted, voiceEnabled, audioMix);
    soundRef.current = engine;
    return () => {
      engine.dispose();
      soundRef.current = null;
    };
  }, []);

  useEffect(() => {
    soundRef.current?.setMuted(soundMuted);
  }, [soundMuted]);

  useEffect(() => {
    soundRef.current?.setVoiceEnabled(voiceEnabled);
  }, [voiceEnabled]);

  useEffect(() => {
    if (audioMix) {
      soundRef.current?.setAudioMix(audioMix);
    }
  }, [audioMix]);

  useEffect(() => {
    setMatchState(initialState);
    completedRef.current = false;
    exposedReportedRef.current = new Set();
    stepCounterRef.current = 1;
    lastSoundActionRef.current = 0;
    lastAudienceActionRef.current = 0;
    const leadName =
      initialState.contestants.find((c) => c.id === primaryHumanId)?.displayName ??
      initialState.contestants[0]?.displayName ??
      'Contestant';
    setAudienceFeed(
      createInitialAudienceFeed({
        modeLabel: 'Elada Ladder Match',
        playerName: leadName,
        contestantCount: initialState.contestants.length,
        seed: initialState.config.seed,
      })
    );
  }, [initialState, primaryHumanId]);

  useEffect(() => {
    if (!onQuestionsExposed) return;
    const newlyExposed = matchState.exposedQuestionIds.filter(
      (id) => !exposedReportedRef.current.has(id)
    );
    if (newlyExposed.length > 0) {
      newlyExposed.forEach((id) => exposedReportedRef.current.add(id));
      onQuestionsExposed(newlyExposed);
    }
  }, [matchState.exposedQuestionIds, onQuestionsExposed]);

  // Trigger clean studio sound cues & live simulated audience reactions (zero buzzer audio)
  useEffect(() => {
    if (matchState.totalActionsProcessed === lastAudienceActionRef.current) return;
    lastAudienceActionRef.current = matchState.totalActionsProcessed;

    const sortedByRung = [...matchState.contestants].sort(
      (a, b) => b.rung - a.rung || b.score - a.score
    );
    const leader = sortedByRung[0];

    if (matchState.stateName === 'BRIEFCASE_CLAIMED' && matchState.winnerId) {
      const winner = matchState.contestants.find((c) => c.id === matchState.winnerId);
      if (winner) {
        const incoming = generateAudienceReactions(
          {
            type: 'elada-outcome',
            stage: matchState.currentStage,
            outcomeType: 'briefcase-claimed',
            actorName: winner.displayName,
            pointsDelta: winner.lastPointsDelta,
            totalScore: winner.score,
            newRung: winner.rung,
            maxRungs: matchState.config.maxRungs,
            roundNumber: matchState.totalActionsProcessed,
          },
          matchState.config.seed + matchState.totalActionsProcessed
        );
        setAudienceFeed((prev) => appendAudienceMessages(prev, incoming));
      }
    } else if (matchState.lastOutcome) {
      const outcome = matchState.lastOutcome;
      const primaryMove =
        outcome.movements.find((m) => m.contestantId === outcome.actorId) ??
        outcome.movements[0];
      const actor = matchState.contestants.find(
        (c) => c.id === (primaryMove?.contestantId ?? outcome.actorId)
      );
      const ptsDelta = primaryMove?.pointsDelta ?? actor?.lastPointsDelta ?? 0;
      const elapsedMs = primaryMove?.elapsedMs ?? actor?.lastResponseMs ?? null;
      const incoming = generateAudienceReactions(
        {
          type: 'elada-outcome',
          stage: outcome.stage,
          outcomeType: outcome.outcomeType,
          actorName: actor?.displayName ?? outcome.actorName,
          pointsDelta: ptsDelta,
          totalScore: actor?.score ?? 0,
          newRung: primaryMove?.toRung ?? actor?.rung ?? 0,
          maxRungs: matchState.config.maxRungs,
          responseMs: elapsedMs,
          isPerfectSpeed: ptsDelta >= 200,
          leaderName: leader?.displayName,
          leaderRung: leader?.rung,
          roundNumber: matchState.totalActionsProcessed,
        },
        matchState.config.seed + matchState.totalActionsProcessed
      );
      setAudienceFeed((prev) => appendAudienceMessages(prev, incoming));
    }
  }, [matchState]);

  useEffect(() => {
    if (soundMuted || !soundRef.current) return;
    if (matchState.totalActionsProcessed === lastSoundActionRef.current) return;
    lastSoundActionRef.current = matchState.totalActionsProcessed;

    if (matchState.stateName === 'BRIEFCASE_CLAIMED') {
      soundRef.current.playResultsReveal(true);
    } else if (matchState.lastOutcome) {
      const outcomeType = matchState.lastOutcome.outcomeType;
      if (outcomeType === 'correct') {
        soundRef.current.playCorrect();
      } else if (outcomeType === 'wrong' || outcomeType === 'failed-challenge') {
        soundRef.current.playIncorrect();
      } else if (outcomeType === 'skipped' || outcomeType === 'timeout') {
        soundRef.current.playSkipSafe();
      } else if (outcomeType === 'simultaneous-resolved' || outcomeType === 'tiebreak-required') {
        soundRef.current.playRoundReveal();
      }
    }
  }, [matchState.totalActionsProcessed, matchState.stateName, matchState.lastOutcome, soundMuted]);

  useEffect(() => {
    if (matchState.stateName === 'RESULTS' && !completedRef.current && onMatchComplete) {
      const result = buildEladaMatchResult(matchState);
      if (result) {
        completedRef.current = true;
        onMatchComplete(result);
      }
    }
  }, [matchState, onMatchComplete]);

  const humanStage3Submission =
    primaryHumanId ? matchState.stage3.submissionsById[primaryHumanId] : undefined;
  const isHumanEligibleInStage3 = Boolean(
    primaryHumanId && matchState.stage3.eligibleContestantIds.includes(primaryHumanId)
  );

  // Determine whether the primary human currently owns interactive control
  const isHumanTurn = useMemo(() => {
    if (isSpectator || !primaryHumanId || autoSimulateAll || matchState.winnerId) {
      return false;
    }
    switch (matchState.stateName) {
      case 'STAGE_1_NUMBER_SELECTION':
      case 'STAGE_1_QUESTION_ACTIVE':
        return matchState.activeSelectorId === primaryHumanId;
      case 'STAGE_2_NUMBER_SELECTION':
      case 'STAGE_2_TARGET_SELECTION':
        return matchState.activeSelectorId === primaryHumanId;
      case 'STAGE_2_TARGET_ANSWER':
        return matchState.activeTargetId === primaryHumanId;
      case 'STAGE_3_QUESTION_ACTIVE':
      case 'STAGE_3_TIEBREAK_ACTIVE':
        return (
          matchState.stage3.eligibleContestantIds.includes(primaryHumanId) &&
          !matchState.stage3.submissionsById[primaryHumanId]
        );
      default:
        return false;
    }
  }, [isSpectator, primaryHumanId, autoSimulateAll, matchState]);

  // Unified count-up response stopwatch for Stage 1, Stage 2, and Stage 3
  useEffect(() => {
    const needsTick =
      matchState.stateName === 'STAGE_1_QUESTION_ACTIVE' ||
      matchState.stateName === 'STAGE_2_TARGET_ANSWER' ||
      matchState.stateName === 'STAGE_3_QUESTION_ACTIVE' ||
      matchState.stateName === 'STAGE_3_TIEBREAK_ACTIVE';
    if (!needsTick || matchState.winnerId) return;

    let lastTs = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const delta = Math.min(250, Math.max(20, now - lastTs));
      lastTs = now;
      setMatchState((prev) => {
        if (prev.stateName === 'STAGE_1_QUESTION_ACTIVE') {
          return tickEladaStage1Timer(prev, delta);
        }
        if (prev.stateName === 'STAGE_2_TARGET_ANSWER') {
          return tickEladaStage2Timer(prev, delta);
        }
        if (
          prev.stateName === 'STAGE_3_QUESTION_ACTIVE' ||
          prev.stateName === 'STAGE_3_TIEBREAK_ACTIVE'
        ) {
          return tickEladaStage3Timer(prev, delta);
        }
        return prev;
      });
    }, 100);

    return () => window.clearInterval(id);
  }, [matchState.stateName, matchState.winnerId]);

  const stage3PendingSimulatedCount = useMemo(() => {
    if (
      matchState.stateName !== 'STAGE_3_QUESTION_ACTIVE' &&
      matchState.stateName !== 'STAGE_3_TIEBREAK_ACTIVE'
    ) {
      return 0;
    }
    return matchState.stage3.eligibleContestantIds.filter(
      (id) =>
        (autoSimulateAll || id !== primaryHumanId) && !matchState.stage3.submissionsById[id]
    ).length;
  }, [matchState, autoSimulateAll, primaryHumanId]);

  // Development Simulation auto-pacing for simulated participants (and full Auto-Play mode)
  useEffect(() => {
    if (
      !matchState.config.isDevelopmentSimulation ||
      matchState.stateName === 'RESULTS' ||
      matchState.insufficientInventoryError
    ) {
      return;
    }

    const isStage3Simultaneous =
      matchState.stateName === 'STAGE_3_QUESTION_ACTIVE' ||
      matchState.stateName === 'STAGE_3_TIEBREAK_ACTIVE';

    // During non-Stage-3 turns owned by human, wait for human
    if (isHumanTurn && !isStage3Simultaneous) {
      return;
    }

    // During Stage 3 simultaneous play, if only the human still hasn't submitted, wait for human (or deadline)
    if (isStage3Simultaneous && stage3PendingSimulatedCount === 0) {
      return;
    }

    if (matchState.stateName === 'BRIEFCASE_CLAIMED' && !autoSimulateAll) {
      return;
    }

    if (
      (matchState.stateName === 'STAGE_1_COMPLETE' ||
        matchState.stateName === 'STAGE_2_COMPLETE') &&
      !autoSimulateAll
    ) {
      return;
    }

    const delayMs = autoSimulateAll
      ? 240
      : isStage3Simultaneous
        ? humanStage3Submission
          ? 380
          : 1500
        : matchState.stateName.endsWith('EVALUATION')
          ? 900
          : 650;

    const timer = window.setTimeout(() => {
      setMatchState((prev) => {
        const prevIsStage3 =
          prev.stateName === 'STAGE_3_QUESTION_ACTIVE' ||
          prev.stateName === 'STAGE_3_TIEBREAK_ACTIVE';

        if (prevIsStage3 && !autoSimulateAll && primaryHumanId && prev.activeQuestion) {
          const pendingRivals = prev.stage3.eligibleContestantIds.filter(
            (id) => id !== primaryHumanId && !prev.stage3.submissionsById[id]
          );
          if (pendingRivals.length === 0) return prev;
          const rivalId = pendingRivals[0];
          const step = stepCounterRef.current + 1;
          stepCounterRef.current = step;
          const willBeCorrect = (step + rivalId.length) % 10 < 7;
          const optionIndex = willBeCorrect
            ? prev.activeQuestion.correctIndex
            : ((prev.activeQuestion.correctIndex + 1 + (step % 3)) % 4);
          return submitStage3Answer(prev, rivalId, optionIndex);
        }

        stepCounterRef.current += 1;
        return defaultEladaMultiplayerAdapter.stepSimulatedParticipantTurn(
          prev,
          stepCounterRef.current
        );
      });
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    matchState.stateName,
    matchState.totalActionsProcessed,
    matchState.config.isDevelopmentSimulation,
    matchState.insufficientInventoryError,
    stage3PendingSimulatedCount,
    humanStage3Submission,
    isHumanTurn,
    autoSimulateAll,
    primaryHumanId,
  ]);

  // Derived display references
  const highestRung = Math.max(...matchState.contestants.map((c) => c.rung), 0);
  const winnerContestant = matchState.winnerId
    ? matchState.contestants.find((c) => c.id === matchState.winnerId) ?? null
    : null;
  const activeSelector = matchState.activeSelectorId
    ? matchState.contestants.find((c) => c.id === matchState.activeSelectorId) ?? null
    : null;
  const activeTarget = matchState.activeTargetId
    ? matchState.contestants.find((c) => c.id === matchState.activeTargetId) ?? null
    : null;
  const standings = useMemo(
    () =>
      computeEladaStandings(
        matchState.contestants,
        matchState.winnerId,
        matchState.config.maxRungs
      ),
    [matchState.contestants, matchState.winnerId, matchState.config.maxRungs]
  );

  // Derive expressive Host Mood & Context (zero buzzer moods)
  const { hostMood, hostCtx } = useMemo(() => {
    let mood: HostMood = 'intro-show';
    if (matchState.stateName === 'BRIEFCASE_CLAIMED' || matchState.stateName === 'RESULTS') {
      mood = 'briefcase-claimed';
    } else if (
      matchState.stateName === 'STAGE_2_TARGET_SELECTION' ||
      matchState.stateName === 'STAGE_2_TARGET_ANSWER'
    ) {
      mood = 'ladder-challenge';
    } else if (
      matchState.stateName === 'STAGE_3_QUESTION_ACTIVE' ||
      matchState.stateName === 'STAGE_3_TIEBREAK_ACTIVE'
    ) {
      mood = 'question-open';
    } else if (matchState.lastOutcome) {
      if (matchState.lastOutcome.outcomeType === 'correct') mood = 'ladder-climb';
      else if (matchState.lastOutcome.outcomeType === 'skipped') mood = 'skipped';
      else if (
        matchState.lastOutcome.outcomeType === 'wrong' ||
        matchState.lastOutcome.outcomeType === 'failed-challenge'
      ) {
        mood = 'ladder-fall';
      } else {
        mood = 'round-resolved';
      }
    }
    const leader = standings[0];
    return {
      hostMood: mood,
      hostCtx: {
        hostId: matchState.config.officialHostId,
        competitiveMode: 'ELADA_LADDER' as const,
        categoryLabel: matchState.config.categoryDisplayLabel,
        winnerName: winnerContestant?.displayName ?? leader?.displayName ?? 'Champion',
        activeContestantName:
          matchState.lastOutcome?.actorName ??
          activeTarget?.displayName ??
          activeSelector?.displayName ??
          'Contestant',
        penaltyContestantName:
          matchState.lastOutcome?.actorName ?? activeTarget?.displayName ?? 'Contestant',
        selectorName: activeSelector?.displayName ?? 'Selector',
        targetName: activeTarget?.displayName ?? 'Opponent',
        currentRung: leader?.rung ?? 0,
        rungsRemaining: leader?.rungsRemaining ?? matchState.config.maxRungs,
        tournamentTitle: matchState.config.tournamentTitle,
      },
    };
  }, [matchState, standings, winnerContestant, activeSelector, activeTarget]);

  const stage1PotentialPts = calculateSpeedCorrectPoints(matchState.stage1ElapsedMs);
  const stage2PotentialPts = calculateSpeedCorrectPoints(matchState.stage2ElapsedMs);
  const stage3PotentialPts = calculateSpeedCorrectPoints(matchState.stage3.elapsedMs);
  const stage3SubmittedIds = Object.keys(matchState.stage3.submissionsById);

  // RESULTS VIEW
  if (matchState.stateName === 'RESULTS' && winnerContestant) {
    return (
      <div
        data-testid="elada-results-screen"
        className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-5xl flex-col justify-between px-4 py-4 sm:px-6 sm:py-6 trc-panel-enter"
      >
        <div className="space-y-4">
          <header className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
            <TrcBrandLockup compact />
            <span className="trc-mono rounded-lg border border-[#F5B731]/55 bg-[#241B0B] px-3 py-1 text-xs font-extrabold text-[#FDE68A]">
              ELADA MATCH · STAGE {matchState.winningStage} VICTORY
            </span>
          </header>

          <TrcBriefcaseHero
            highestRung={matchState.config.maxRungs}
            maxRungs={matchState.config.maxRungs}
            winner={winnerContestant}
            winningStage={matchState.winningStage}
            currentStage={matchState.currentStage}
          />

          <QuizArenaHost
            mood="briefcase-claimed"
            hostId={matchState.config.officialHostId}
            context={hostCtx}
          />

          {/* Final Ladder & Match Points Standings Table */}
          <section className="trc-panel-strong rounded-2xl p-4 sm:p-5">
            <h2 className="trc-display text-lg font-extrabold text-white mb-3">
              Final Ladder &amp; Match Points Standings
            </h2>
            <div className="space-y-2">
              {standings.map((row) => {
                const plate =
                  STUDIO_NAMEPLATE_MAP[row.studioNameplateId] ??
                  STUDIO_NAMEPLATE_MAP['studio-standard'];
                const fastestStr =
                  row.fastestCorrectMs !== null
                    ? `${(row.fastestCorrectMs / 1000).toFixed(2)}s`
                    : '—';
                return (
                  <div
                    key={row.contestantId}
                    data-testid={`elada-standing-${row.contestantId}`}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${
                      row.isWinner
                        ? 'border-[#F5B731] bg-[#251C0C]/95'
                        : 'border-white/10 bg-[#0A132F]/90'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`trc-mono text-base font-black w-7 ${
                          row.isWinner ? 'text-[#F5B731]' : 'text-slate-400'
                        }`}
                      >
                        #{row.rank}
                      </span>
                      <ContestantAvatar
                        avatarId={row.avatarId}
                        accentHex={row.accentHex}
                        outfitId={row.studioOutfitId}
                        size={42}
                        label={row.displayName}
                      />
                      <div className="min-w-0">
                        <div className={`rounded-md border px-2.5 py-0.5 ${plate.bannerClass}`}>
                          <span className={`trc-display text-sm font-bold ${plate.textClass}`}>
                            {row.displayName}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400">
                          Climbs: {row.totalClimbs} · Falls: {row.totalFalls} · Perfect Speed (+200):{' '}
                          {row.perfectSpeedCount} · Fastest: {fastestStr} · Challenges Won:{' '}
                          {row.stage2NominationsWon}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="trc-mono text-lg font-black text-[#F5B731]">
                        RUNG {row.rung}/{matchState.config.maxRungs}
                      </div>
                      <div
                        className={`trc-mono text-xs font-extrabold ${
                          row.score < 0 ? 'text-[#F97360]' : 'text-sky-300'
                        }`}
                      >
                        {formatScoreValue(row.score)} match pts
                      </div>
                      <div className="text-[11px] font-bold text-emerald-300">
                        {row.isWinner ? 'TRC BRIEFCASE CHAMPION' : `${row.rungsRemaining} rungs short`}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
              {onReplay && (
                <button
                  type="button"
                  data-testid="elada-replay-btn"
                  onClick={onReplay}
                  className="trc-btn-ghost inline-flex items-center gap-2 min-h-[44px] rounded-xl px-4 text-sm font-bold text-white cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-sky-300" aria-hidden="true" />
                  <span>Play Another Ladder Match</span>
                </button>
              )}
              <button
                type="button"
                data-testid="elada-results-exit-btn"
                onClick={onExit}
                className="trc-btn-gold inline-flex items-center gap-2 min-h-[44px] rounded-xl px-5 text-sm font-extrabold cursor-pointer"
              >
                <span>
                  {matchState.config.isTournamentMatch
                    ? 'Return to Tournament Bracket'
                    : 'Back to Arena Lobby'}
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="elada-match-view"
      data-elada-state={matchState.stateName}
      data-elada-stage={matchState.currentStage}
      className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-6xl flex-col gap-3 px-3 pt-3 pb-20 sm:px-5 sm:pt-4 sm:pb-24 trc-panel-enter"
    >
      {/* Top Broadcast HUD */}
      <header className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            data-testid="elada-exit-btn"
            onClick={onExit}
            className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[38px] rounded-xl px-3 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-sky-300" aria-hidden="true" />
            <span>Exit</span>
          </button>
          <TrcBrandLockup compact />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="elada-stage-indicator"
            className="rounded-lg border border-[#F5B731]/60 bg-[#241B0B] px-3 py-1 text-[11px] font-black uppercase tracking-wider text-[#FDE68A]"
          >
            STAGE {matchState.currentStage} OF 3 ·{' '}
            {matchState.currentStage === 1
              ? 'INDIVIDUAL CLIMB'
              : matchState.currentStage === 2
                ? 'CHALLENGE OPPONENT'
                : matchState.stage3.isTiebreaker
                  ? 'SUDDEN-DEATH TIE-BREAKER'
                  : 'SIMULTANEOUS SUDDEN DEATH'}
          </span>

          {onOpenAudioSettings && (
            <button
              type="button"
              data-testid="open-audio-settings-btn"
              onClick={onOpenAudioSettings}
              aria-label="Open studio audio mixer settings"
              className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[38px] rounded-xl px-3 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
              <span className="hidden sm:inline">Audio</span>
            </button>
          )}

          {isSpectator ? (
            <span
              data-testid="elada-spectator-badge"
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/55 bg-[#0B1940] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-sky-200"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Spectator · View Only</span>
            </span>
          ) : matchState.config.isDevelopmentSimulation ? (
            <button
              type="button"
              data-testid="elada-auto-sim-toggle"
              onClick={() => setAutoSimulateAll((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-[11px] font-extrabold cursor-pointer ${
                autoSimulateAll
                  ? 'border-emerald-400 bg-emerald-950/75 text-emerald-200'
                  : 'border-amber-400/50 bg-[#211A0C] text-amber-200 hover:border-amber-300'
              }`}
            >
              <FastForward className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{autoSimulateAll ? 'Auto-Sim ON (Pause)' : 'Auto-Simulate Match'}</span>
            </button>
          ) : null}
        </div>
      </header>

      {/* Development Simulation Transparency Bar */}
      {matchState.config.isDevelopmentSimulation && (
        <div
          data-testid="elada-dev-sim-bar"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-[#1B150A]/90 px-3 py-1.5 text-[11px] text-amber-100"
        >
          <span>
            <strong>Development Simulation Preview:</strong> Other seats are driven locally so you
            can play all 3 Ladder Match stages. Real TRC tournaments connect human players.
          </span>
          <span className="trc-mono text-slate-300">{matchState.config.categoryDisplayLabel}</span>
        </div>
      )}

      {/* SINGLE SUSPENDED TRC CHAMPIONSHIP BRIEFCASE AT TOP CENTER */}
      <TrcBriefcaseHero
        highestRung={highestRung}
        maxRungs={matchState.config.maxRungs}
        winner={winnerContestant}
        winningStage={matchState.winningStage}
        currentStage={matchState.currentStage}
      />

      {/* ALL CONTESTANT 12-RUNG LADDERS + MATCH POINTS */}
      <EladaLadderStageCanvas
        contestants={matchState.contestants}
        maxRungs={matchState.config.maxRungs}
        stateName={matchState.stateName}
        activeSelectorId={matchState.activeSelectorId}
        activeTargetId={matchState.activeTargetId}
        stage3EligibleIds={matchState.stage3.eligibleContestantIds}
        stage3SubmittedIds={stage3SubmittedIds}
        isStage3Tiebreak={matchState.stage3.isTiebreaker}
        winnerId={matchState.winnerId}
        canHumanNominate={
          !isSpectator &&
          matchState.stateName === 'STAGE_2_TARGET_SELECTION' &&
          matchState.activeSelectorId === primaryHumanId
        }
        onNominateTarget={(targetId) => {
          if (!primaryHumanId) return;
          setMatchState((prev) => nominateStage2Target(prev, primaryHumanId, targetId));
        }}
      />

      {/* COMPACT LIVE HOST COMMENTARY */}
      <QuizArenaHost
        mood={hostMood}
        hostId={matchState.config.officialHostId}
        context={hostCtx}
        compact
      />

      {/* INSUFFICIENT INVENTORY ERROR */}
      {matchState.insufficientInventoryError && (
        <div className="rounded-2xl border-2 border-[#F97360] bg-[#36111B]/95 p-4 text-sm text-white flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-[#F97360] shrink-0" aria-hidden="true" />
          <span>{matchState.insufficientInventoryError}</span>
        </div>
      )}

      {/* CONTESTANT READY */}
      {matchState.stateName === 'CONTESTANT_READY' && (
        <section className="trc-panel-strong rounded-2xl p-5 text-center space-y-3">
          <h3 className="trc-display text-xl font-extrabold text-white">
            All {matchState.contestants.length} Contestants Positioned at Base Rung (0/12)
          </h3>
          <p className="text-sm text-slate-300">
            Stage 1 features {matchState.stage1Tiles.length} hidden numbered questions (7 turns
            each). Climb +1 rung &amp; earn up to +200 speed pts on correct, drop −1 rung (−150 pts)
            on wrong, or Skip for 0!
          </p>
          {!isSpectator && (
            <button
              type="button"
              data-testid="elada-begin-stage1-btn"
              onClick={() => setMatchState((prev) => beginEladaStage1(prev))}
              className="trc-btn-gold inline-flex items-center gap-2 min-h-[46px] rounded-xl px-6 text-sm font-extrabold cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>Begin Stage 1</span>
            </button>
          )}
        </section>
      )}

      {/* STAGE 1 OR STAGE 2 NUMBER SELECTION BOARD */}
      {(matchState.stateName === 'STAGE_1_NUMBER_SELECTION' ||
        matchState.stateName === 'STAGE_2_NUMBER_SELECTION') && (
        <NumberSelectionBoard
          stage={matchState.currentStage === 1 ? 1 : 2}
          tiles={matchState.currentStage === 1 ? matchState.stage1Tiles : matchState.stage2Tiles}
          selectorName={activeSelector?.displayName ?? 'Contestant'}
          isInteractive={
            !isSpectator &&
            !autoSimulateAll &&
            matchState.activeSelectorId === primaryHumanId
          }
          onSelectTile={(tileNum) => {
            if (!primaryHumanId) return;
            setMatchState((prev) =>
              prev.currentStage === 1
                ? selectStage1Tile(prev, primaryHumanId, tileNum)
                : selectStage2Tile(prev, primaryHumanId, tileNum)
            );
          }}
        />
      )}

      {/* STAGE 1 ACTIVE QUESTION (SHARED COUNT-UP STOPWATCH + STAGE-1-ONLY SKIP) */}
      {matchState.stateName === 'STAGE_1_QUESTION_ACTIVE' && matchState.activeQuestion && (
        <section
          data-testid="elada-stage1-question-card"
          className="trc-panel-strong rounded-2xl p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <span className="text-sky-300">
              STAGE 1 · TILE #{matchState.activeTileNumber} ·{' '}
              {CATEGORY_LABEL_MAP[matchState.activeQuestion.category]?.shortLabel ??
                matchState.activeQuestion.category}{' '}
              · {DIFFICULTY_META[matchState.activeQuestion.difficulty].label}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[#FDE68A] font-extrabold">
                Answering: {activeSelector?.displayName}
              </span>
              <div
                data-testid="elada-stage1-stopwatch"
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/60 bg-[#0D1E4B] px-2.5 py-1 trc-mono text-xs font-black text-sky-100"
              >
                <Timer className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
                <span>
                  {(matchState.stage1ElapsedMs / 1000).toFixed(1)}s /{' '}
                  {matchState.config.responseDeadlineSeconds}s
                </span>
              </div>
              <span className="trc-mono rounded-xl border border-emerald-400/50 bg-emerald-950/60 px-2.5 py-1 text-xs font-black text-emerald-200">
                +{stage1PotentialPts} pts
              </span>
            </div>
          </div>

          <h3 className="trc-display text-lg sm:text-xl font-bold text-white leading-snug">
            {matchState.activeQuestion.prompt}
          </h3>

          {matchState.activeQuestion.flagAssetPath && (
            <div className="flex justify-center">
              <div className="rounded-xl border border-white/20 bg-[#060B20] p-2">
                <img
                  src={matchState.activeQuestion.flagAssetPath}
                  alt="National flag visual clue"
                  className="h-24 w-36 rounded-lg object-cover"
                />
              </div>
            </div>
          )}

          <QuizAnswerGrid
            options={matchState.activeQuestion.options}
            correctIndex={matchState.activeQuestion.correctIndex}
            selectedOptionIndex={null}
            eliminatedIndices={[]}
            phase={isHumanTurn ? 'QUESTION_ACTIVE' : 'ANSWER_LOCKED'}
            isPaused={!isHumanTurn}
            onSelect={(idx) => {
              if (!primaryHumanId) return;
              setMatchState((prev) => submitStage1Answer(prev, primaryHumanId, idx));
            }}
          />

          {/* Stage 1 ONLY Skip Action */}
          {isHumanTurn && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
              <span className="text-xs text-slate-300">
                Correct = <strong className="text-emerald-300">+1 rung &amp; +{stage1PotentialPts} pts</strong> ·
                Wrong = <strong className="text-[#F97360]">−1 rung &amp; −150 pts</strong> · Skip /
                Timeout = <strong className="text-white">0</strong>
              </span>
              <button
                type="button"
                data-testid="elada-stage1-skip-btn"
                onClick={() => {
                  if (!primaryHumanId) return;
                  setMatchState((prev) => skipStage1Question(prev, primaryHumanId));
                }}
                className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[42px] rounded-xl px-4 text-xs sm:text-sm font-bold text-sky-200 cursor-pointer"
              >
                <SkipForward className="w-4 h-4" aria-hidden="true" />
                <span>Skip Question (0 Pts · Stay)</span>
              </button>
            </div>
          )}
        </section>
      )}

      {/* STAGE 2 TARGET SELECTION (NOMINATE ANY OTHER CONTESTANT) */}
      {matchState.stateName === 'STAGE_2_TARGET_SELECTION' && matchState.activeQuestion && (
        <section
          data-testid="elada-stage2-nomination-panel"
          className="trc-panel-strong rounded-2xl border-2 border-[#F5B731]/75 p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#F5B731]">
              <Target className="w-4 h-4" aria-hidden="true" />
              <span>Stage 2 · Tile #{matchState.activeTileNumber} Revealed — Nominate Opponent</span>
            </div>
            <span className="text-xs text-slate-300">
              Selector: <strong className="text-white">{activeSelector?.displayName}</strong>
            </span>
          </div>

          <h3 className="trc-display text-lg sm:text-xl font-bold text-white leading-snug">
            {matchState.activeQuestion.prompt}
          </h3>

          {matchState.activeQuestion.flagAssetPath && (
            <div className="flex justify-center">
              <div className="rounded-xl border border-white/20 bg-[#060B20] p-2">
                <img
                  src={matchState.activeQuestion.flagAssetPath}
                  alt="National flag visual clue"
                  className="h-24 w-36 rounded-lg object-cover"
                />
              </div>
            </div>
          )}

          <div className="rounded-xl border border-white/10 bg-[#08102A] p-3">
            <div className="text-xs font-bold text-amber-200 mb-2">
              {isHumanTurn
                ? `Choose which opponent must answer this question (${matchState.config.responseDeadlineSeconds}s limit, no Skip — if they miss or fail to answer, YOU climb +1 rung!):`
                : `${activeSelector?.displayName} is choosing an opponent to challenge…`}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {matchState.contestants
                .filter((c) => c.id !== matchState.activeSelectorId)
                .map((rival) => (
                  <button
                    key={rival.id}
                    type="button"
                    data-testid={`elada-nominate-btn-${rival.id}`}
                    disabled={!isHumanTurn}
                    onClick={() => {
                      if (!primaryHumanId) return;
                      setMatchState((prev) =>
                        nominateStage2Target(prev, primaryHumanId, rival.id)
                      );
                    }}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-bold transition-all ${
                      isHumanTurn
                        ? 'border-[#F5B731]/75 bg-[#221A0B] text-white hover:bg-[#332610] cursor-pointer'
                        : 'border-slate-700/60 bg-[#0B1432] text-slate-400 cursor-default'
                    }`}
                  >
                    <span className="truncate">{rival.displayName}</span>
                    <span className="trc-mono text-[#F5B731] shrink-0">
                      Rung {rival.rung}/{matchState.config.maxRungs} · {formatScoreValue(rival.score)}
                    </span>
                  </button>
                ))}
            </div>
          </div>
        </section>
      )}

      {/* STAGE 2 TARGET ANSWERING (COUNT-UP STOPWATCH, STRICTLY NO SKIP, TIMEOUT = FAILED CHALLENGE) */}
      {matchState.stateName === 'STAGE_2_TARGET_ANSWER' && matchState.activeQuestion && (
        <section
          data-testid="elada-stage2-answer-card"
          className="trc-panel-strong rounded-2xl border-2 border-[#F97360]/75 p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-[#FCA5A5]">
              CHALLENGE: {activeSelector?.displayName} nominated{' '}
              <span className="text-white">{activeTarget?.displayName}</span> · MANDATORY ANSWER
              (NO SKIP)
            </div>
            <div className="flex items-center gap-2">
              <div
                data-testid="elada-stage2-timer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#F5B731] bg-[#2D200C] px-3 py-1 trc-mono text-xs sm:text-sm font-black text-[#FDE68A]"
              >
                <Timer className="w-4 h-4" aria-hidden="true" />
                <span>
                  {(matchState.stage2ElapsedMs / 1000).toFixed(1)}s /{' '}
                  {matchState.config.responseDeadlineSeconds}s
                </span>
              </div>
              <span className="trc-mono rounded-xl border border-emerald-400/50 bg-emerald-950/60 px-2.5 py-1 text-xs font-black text-emerald-200">
                +{stage2PotentialPts} pts
              </span>
            </div>
          </div>

          <h3 className="trc-display text-lg sm:text-xl font-bold text-white leading-snug">
            {matchState.activeQuestion.prompt}
          </h3>

          <QuizAnswerGrid
            options={matchState.activeQuestion.options}
            correctIndex={matchState.activeQuestion.correctIndex}
            selectedOptionIndex={null}
            eliminatedIndices={[]}
            phase={isHumanTurn ? 'QUESTION_ACTIVE' : 'ANSWER_LOCKED'}
            isPaused={!isHumanTurn}
            onSelect={(idx) => {
              if (!primaryHumanId) return;
              setMatchState((prev) => submitStage2TargetAnswer(prev, primaryHumanId, idx));
            }}
          />

          <div className="text-xs text-slate-300">
            Target Correct → Target{' '}
            <strong className="text-emerald-300">+1 rung &amp; +{stage2PotentialPts} pts</strong>{' '}
            (Selector 0) · Target Wrong or No Response → Target{' '}
            <strong className="text-[#F97360]">−1 rung &amp; −150 pts</strong> &amp; Selector{' '}
            <strong className="text-emerald-300">+1 rung</strong>!
          </div>
        </section>
      )}

      {/* STAGE 3 SIMULTANEOUS SUDDEN DEATH (NO BUZZER, NO SKIP, SHARED COUNT-UP STOPWATCH) */}
      {(matchState.stateName === 'STAGE_3_QUESTION_ACTIVE' ||
        matchState.stateName === 'STAGE_3_TIEBREAK_ACTIVE') &&
        matchState.activeQuestion && (
          <section
            data-testid="elada-stage3-stage"
            className="trc-panel-strong rounded-2xl border-2 border-rose-400/70 p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-rose-300">
                <Gauge className="w-4 h-4 text-[#F5B731]" aria-hidden="true" />
                <span>
                  {matchState.stage3.isTiebreaker
                    ? `STAGE 3 SUDDEN-DEATH TIE-BREAKER #${matchState.stage3.tiebreakRound} · ${matchState.stage3.eligibleContestantIds.length} CONTENDERS TIED AT RUNG 12`
                    : `STAGE 3 SIMULTANEOUS SUDDEN DEATH · Q${matchState.stage3.questionIndex} · FIRST TO RUNG 12 WINS`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div
                  data-testid="elada-stage3-stopwatch"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#F5B731] bg-[#2D200C] px-3 py-1 trc-mono text-sm font-black text-[#FDE68A]"
                >
                  <Timer className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {(matchState.stage3.elapsedMs / 1000).toFixed(1)}s /{' '}
                    {matchState.config.responseDeadlineSeconds}s
                  </span>
                </div>
                <span className="trc-mono rounded-xl border border-emerald-400/50 bg-emerald-950/60 px-2.5 py-1 text-xs font-black text-emerald-200">
                  +{stage3PotentialPts} pts
                </span>
              </div>
            </div>

            <h3 className="trc-display text-lg sm:text-xl font-bold text-white leading-snug">
              {matchState.activeQuestion.prompt}
            </h3>

            {matchState.activeQuestion.flagAssetPath && (
              <div className="flex justify-center">
                <div className="rounded-xl border border-white/20 bg-[#060B20] p-2">
                  <img
                    src={matchState.activeQuestion.flagAssetPath}
                    alt="National flag visual clue"
                    className="h-24 w-36 rounded-lg object-cover"
                  />
                </div>
              </div>
            )}

            {/* Simultaneous Submission Status Bar (Conceals correctness until everyone locks or deadline hits) */}
            <div
              data-testid="elada-stage3-status-bar"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#0A1436] px-3.5 py-2.5 text-xs text-slate-200"
            >
              <div>
                {humanStage3Submission ? (
                  <span className="font-bold text-sky-300">
                    Answer locked in {(humanStage3Submission.elapsedMs / 1000).toFixed(2)}s —
                    correctness concealed until all eligible contestants lock in!
                  </span>
                ) : !isHumanEligibleInStage3 && matchState.stage3.isTiebreaker ? (
                  <span className="text-amber-200">
                    Watching sudden-death tie-breaker between top-of-ladder contenders…
                  </span>
                ) : (
                  <span>
                    Everyone answers independently at the same time ·{' '}
                    <strong className="text-emerald-300">
                      0–{TRC_QUIZ_ARENA_SCORING.fullPointsWindowSeconds}s = +200 pts &amp; +1 rung
                    </strong>{' '}
                    · Wrong = <strong className="text-[#F97360]">−150 pts &amp; −1 rung</strong> ·
                    No Skip
                  </span>
                )}
              </div>
              <span className="trc-mono font-bold text-[#FDE68A]">
                {stage3SubmittedIds.length}/{matchState.stage3.eligibleContestantIds.length} Locked
              </span>
            </div>

            <QuizAnswerGrid
              options={matchState.activeQuestion.options}
              correctIndex={matchState.activeQuestion.correctIndex}
              selectedOptionIndex={humanStage3Submission?.selectedOptionIndex ?? null}
              eliminatedIndices={[]}
              phase={
                isHumanTurn
                  ? 'QUESTION_ACTIVE'
                  : 'ANSWER_LOCKED'
              }
              isPaused={!isHumanTurn}
              onSelect={(idx) => {
                if (!primaryHumanId) return;
                setMatchState((prev) => submitStage3Answer(prev, primaryHumanId, idx));
              }}
            />
          </section>
        )}

      {/* EVALUATION OUTCOME CARD */}
      {(matchState.stateName === 'STAGE_1_ANSWER_EVALUATION' ||
        matchState.stateName === 'STAGE_2_ANSWER_EVALUATION' ||
        matchState.stateName === 'STAGE_3_ANSWER_EVALUATION') &&
        matchState.lastOutcome && (
          <section
            data-testid="elada-outcome-card"
            className="trc-panel-strong rounded-2xl border-2 border-sky-400/60 p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div>
                  <h3 className="trc-display text-base sm:text-lg font-extrabold text-white">
                    Correct Answer:{' '}
                    <span className="text-emerald-300">
                      {matchState.lastOutcome.correctOptionText}
                    </span>
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-300">
                    {matchState.lastOutcome.explanation}
                  </p>
                  {matchState.lastOutcome.outcomeType === 'tiebreak-required' && (
                    <p className="mt-1 text-xs font-extrabold text-[#FDE68A]">
                      Exact-timestamp tie at Rung {matchState.config.maxRungs}! A simultaneous
                      sudden-death tie-breaker is up next for the tied contenders.
                    </p>
                  )}
                </div>
              </div>

              {!isSpectator && (
                <button
                  type="button"
                  data-testid="elada-continue-btn"
                  onClick={() =>
                    setMatchState((prev) =>
                      prev.stateName === 'STAGE_1_ANSWER_EVALUATION'
                        ? advanceAfterStage1Evaluation(prev)
                        : prev.stateName === 'STAGE_2_ANSWER_EVALUATION'
                          ? advanceAfterStage2Evaluation(prev)
                          : advanceAfterStage3Evaluation(prev)
                    )
                  }
                  className="trc-btn-gold inline-flex items-center gap-1.5 min-h-[42px] rounded-xl px-4 text-xs sm:text-sm font-extrabold cursor-pointer shrink-0"
                >
                  <span>
                    {matchState.lastOutcome.outcomeType === 'tiebreak-required'
                      ? 'Start Tie-Breaker'
                      : 'Continue'}
                  </span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>

            {matchState.lastOutcome.movements.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                {matchState.lastOutcome.movements.map((mv) => (
                  <span
                    key={mv.contestantId}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
                      mv.delta > 0
                        ? 'border-emerald-400/60 bg-emerald-950/60 text-emerald-200'
                        : mv.delta < 0
                          ? 'border-[#F97360]/60 bg-rose-950/60 text-rose-200'
                          : 'border-white/15 bg-[#0A1330] text-slate-200'
                    }`}
                  >
                    {mv.contestantName}: {mv.feedbackLabel} · Rung {mv.fromRung} → {mv.toRung}
                    {mv.elapsedMs !== null ? ` (${(mv.elapsedMs / 1000).toFixed(2)}s)` : ''}
                  </span>
                ))}
              </div>
            )}

            {/* Post-Reveal Relative Speed Rankings for Stage 3 Simultaneous Rounds */}
            {matchState.lastOutcome.speedRankings &&
              matchState.lastOutcome.speedRankings.length > 0 && (
                <div
                  data-testid="elada-stage3-speed-rankings"
                  className="rounded-xl border border-white/10 bg-[#08102A] p-3"
                >
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-sky-300 mb-2">
                    Round Response-Speed Rankings
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                    {matchState.lastOutcome.speedRankings.map((entry) => (
                      <div
                        key={entry.contestantId}
                        className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0C173B] px-2.5 py-1.5"
                      >
                        <span className="font-semibold text-white truncate">
                          {entry.speedRank ? `#${entry.speedRank} ` : '— '}
                          {entry.displayName}
                        </span>
                        <span className="trc-mono font-bold text-slate-200 shrink-0">
                          {entry.elapsedMs !== null
                            ? `${(entry.elapsedMs / 1000).toFixed(2)}s`
                            : 'No Resp'}{' '}
                          ·{' '}
                          <span
                            className={
                              entry.pointsDelta > 0
                                ? 'text-emerald-300'
                                : entry.pointsDelta < 0
                                  ? 'text-[#F97360]'
                                  : 'text-slate-400'
                            }
                          >
                            {formatSignedPoints(entry.pointsDelta)}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
          </section>
        )}

      {/* STAGE 1 COMPLETE -> STAGE 2 BANNER */}
      {matchState.stateName === 'STAGE_1_COMPLETE' && (
        <section
          data-testid="elada-stage1-complete-banner"
          className="trc-panel-strong rounded-2xl border-2 border-[#F5B731] p-5 text-center space-y-3"
        >
          <div className="text-xs font-black uppercase tracking-[0.2em] text-[#F5B731]">
            Stage 1 Complete · Nobody Can Claim the Briefcase in Stage 1
          </div>
          <h3 className="trc-display text-xl font-black text-white">
            Entering Stage 2: Choose Number &amp; Challenge an Opponent!
          </h3>
          <p className="text-xs sm:text-sm text-slate-200 max-w-2xl mx-auto">
            A fresh {matchState.stage2Tiles.length}-tile board is ready with zero repeated
            questions. Pick a number, nominate any rival (no Skip,{' '}
            {matchState.config.responseDeadlineSeconds}s limit), and climb +1 if they miss or fail
            to answer! First to Rung 12 grabs the TRC Briefcase immediately!
          </p>
          {!isSpectator && (
            <button
              type="button"
              data-testid="elada-start-stage2-btn"
              onClick={() => setMatchState((prev) => beginEladaStage2(prev))}
              className="trc-btn-gold inline-flex items-center gap-2 min-h-[46px] rounded-xl px-6 text-sm font-extrabold cursor-pointer"
            >
              <span>Launch Stage 2</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </section>
      )}

      {/* STAGE 2 COMPLETE -> STAGE 3 SIMULTANEOUS SUDDEN DEATH BANNER */}
      {matchState.stateName === 'STAGE_2_COMPLETE' && (
        <section
          data-testid="elada-stage2-complete-banner"
          className="trc-panel-strong rounded-2xl border-2 border-rose-400 p-5 text-center space-y-3"
        >
          <div className="text-xs font-black uppercase tracking-[0.2em] text-rose-300">
            Stage 2 Complete · Briefcase Still Suspended!
          </div>
          <h3 className="trc-display text-xl font-black text-white">
            Entering Stage 3: Simultaneous Sudden Death!
          </h3>
          <p className="text-xs sm:text-sm text-slate-200 max-w-2xl mx-auto">
            All {matchState.contestants.length} contestants answer every fresh question at the same
            time on a shared count-up timer ({matchState.config.responseDeadlineSeconds}s limit, no
            Skip). Correct = +1 rung &amp; speed points; Wrong = −1 rung &amp; −150 pts; Timeout =
            0. If multiple players hit Rung 12 together, the fastest accepted correct timestamp
            claims the TRC Briefcase!
          </p>
          {!isSpectator && (
            <button
              type="button"
              data-testid="elada-start-stage3-btn"
              onClick={() => setMatchState((prev) => beginEladaStage3(prev))}
              className="trc-btn-gold inline-flex items-center gap-2 min-h-[46px] rounded-xl px-6 text-sm font-extrabold cursor-pointer"
            >
              <Gauge className="w-4 h-4" aria-hidden="true" />
              <span>Launch Stage 3 Simultaneous Sudden Death</span>
            </button>
          )}
        </section>
      )}

      {/* BRIEFCASE CLAIMED CELEBRATION BANNER */}
      {matchState.stateName === 'BRIEFCASE_CLAIMED' && winnerContestant && (
        <section
          data-testid="elada-briefcase-claimed-banner"
          className="rounded-2xl border-2 border-[#F5B731] bg-gradient-to-r from-[#342307] via-[#1C160B] to-[#0E1940] p-5 text-center space-y-3 shadow-[0_0_40px_rgba(245,183,49,0.4)]"
        >
          <div className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-[0.22em] text-[#FDE68A]">
            <Trophy className="w-4 h-4 text-[#F5B731]" aria-hidden="true" />
            <span>RUNG 12 REACHED · TRC BRIEFCASE CLAIMED!</span>
          </div>
          <h3 className="trc-display text-2xl sm:text-3xl font-black text-white">
            {winnerContestant.displayName} Wins Elada Match!
          </h3>
          <p className="text-xs sm:text-sm text-slate-200">
            {matchState.lastOutcome?.winnerReason ??
              `All inputs are frozen — ${winnerContestant.displayName} claimed the single TRC Championship Briefcase in Stage ${matchState.winningStage}.`}
          </p>
          <button
            type="button"
            data-testid="elada-view-results-btn"
            onClick={() => setMatchState((prev) => proceedToEladaResults(prev))}
            className="trc-btn-gold inline-flex items-center gap-2 min-h-[46px] rounded-xl px-6 text-sm font-extrabold cursor-pointer"
          >
            <span>View Official Standings</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </section>
      )}
      <StudioAudienceTicker
        messages={audienceFeed}
        visible={effectiveChatVisible}
        onToggleVisible={handleToggleChat}
      />
    </div>
  );
};
