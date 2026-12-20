import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  ShieldCheck,
  Target,
  Trophy,
} from 'lucide-react';
import type { ProjectedMatchView } from '@/lib/quiz-arena/match-engine-service';
import { QUIZ_ARENA_SCORING } from '../../config/scoringConfig';
import { CATEGORY_LABEL_MAP } from '../../data/categories';
import { getStudioHost } from '../../engine/cosmetics';
import { formatSignedPoints } from '../../engine/scoring';
import { computeEladaStandings } from '../../modes/elada-ladder/EladaLadderEngine';
import { ContestantPodiums } from '../../components/ContestantPodiums';
import { QuizAnswerGrid } from '../../components/QuizAnswerGrid';
import { QuizArenaHost } from '../../components/QuizArenaHost';
import { RiskRewardStage } from '../../components/RiskRewardStage';
import { SpeedChallengeStage } from '../../components/SpeedChallengeStage';
import { EladaLadderStageCanvas } from '../../components/elada-ladder/EladaLadderStageCanvas';
import { NumberSelectionBoard } from '../../components/elada-ladder/NumberSelectionBoard';
import { TrcBriefcaseHero } from '../../components/elada-ladder/TrcBriefcaseHero';
import type { RiskRewardState } from '../../modes/risk-reward/RiskRewardState';
import type { SpeedChallengeState } from '../../modes/speed-challenge/SpeedChallengeState';
import {
  HttpTournamentService,
  sanitizedQuestionToUiQuestion,
} from '../../services/httpAdapters';
import type { Contestant, HostMood, PowerUpState, QuizQuestion } from '../../types';
import type { Tournament, TournamentMatch } from '../types';

interface ServerTournamentMatchRunnerProps {
  tournament: Tournament;
  match: TournamentMatch;
  viewerUserId: string;
  isSpectator: boolean;
  spectateToken?: string;
  service: HttpTournamentService;
  onExitMatch: () => void;
  onMatchFinished: () => void;
}

const EMPTY_POWERUPS: PowerUpState = { fiftyFifty: false, audiencePoll: false, extraTime: false };

export const ServerTournamentMatchRunner: React.FC<ServerTournamentMatchRunnerProps> = ({
  tournament,
  match,
  viewerUserId,
  isSpectator,
  spectateToken,
  service,
  onExitMatch,
  onMatchFinished,
}) => {
  const [view, setView] = useState<ProjectedMatchView | null>(null);
  const [syncedAtClientMs, setSyncedAtClientMs] = useState<number>(() => Date.now());
  const [localNowMs, setLocalNowMs] = useState<number>(() => Date.now());
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  const timeoutSentKeyRef = useRef<string | null>(null);
  const completionNotifiedRef = useRef(false);

  const loadView = useCallback(async () => {
    const next = await service.fetchProjectedMatch(match.id, {
      spectator: isSpectator,
      spectateToken,
    });
    if (next) {
      setView(next);
      setSyncedAtClientMs(Date.now());
      setLocalNowMs(Date.now());
      setErrorBanner(null);
      if (next.status === 'COMPLETED' && !completionNotifiedRef.current) {
        completionNotifiedRef.current = true;
        onMatchFinished();
      }
    }
  }, [isSpectator, match.id, onMatchFinished, service, spectateToken]);

  useEffect(() => {
    let active = true;
    const poll = () => {
      if (!active) return;
      void loadView();
    };
    poll();

    const unsubRealtime = service.subscribeMatchRealtime(match.id, poll);
    const intervalMs = view?.status === 'COMPLETED' ? 5000 : 1200;
    const intervalId = window.setInterval(poll, intervalMs);

    return () => {
      active = false;
      unsubRealtime();
      window.clearInterval(intervalId);
    };
  }, [loadView, match.id, service, view?.status]);

  useEffect(() => {
    if (!view || view.status === 'COMPLETED') return;
    const id = window.setInterval(() => {
      setLocalNowMs(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, [view]);

  const sendAction = useCallback(
    async (action: Record<string, unknown>, idempotencyKey?: string) => {
      if (isSpectator || isSending) return;
      setIsSending(true);
      setErrorBanner(null);
      try {
        const res = await service.dispatchMatchAction(match.id, action, idempotencyKey);
        if (!res.ok) {
          if (res.code === 'VERSION_CONFLICT') {
            await loadView();
          } else {
            setErrorBanner(res.error ?? 'Action could not be processed.');
          }
          return;
        }
        if (res.view) {
          setView(res.view);
          setSyncedAtClientMs(Date.now());
          setLocalNowMs(Date.now());
          if (res.view.status === 'COMPLETED' && !completionNotifiedRef.current) {
            completionNotifiedRef.current = true;
            onMatchFinished();
          }
        }
      } finally {
        setIsSending(false);
      }
    },
    [isSending, isSpectator, loadView, match.id, onMatchFinished, service]
  );

  useEffect(() => {
    if (!view || isSpectator || view.status !== 'LIVE') return;
    const deltaSinceSync = Math.max(0, localNowMs - syncedAtClientMs);

    if (view.standard && view.standard.subPhase === 'ACTIVE') {
      const approxElapsed = view.standard.elapsedMs + deltaSinceSync;
      const key = `std:${view.standard.questionIndex}:${view.standard.inSuddenDeath}`;
      if (
        approxElapsed >= view.standard.responseDeadlineMs + 350 &&
        timeoutSentKeyRef.current !== key
      ) {
        timeoutSentKeyRef.current = key;
        void sendAction({ type: 'advance_timeout' }, `timeout-${key}`);
      }
    }

    if (view.elada) {
      const es = view.elada;
      const isTimedStage =
        es.stateName === 'STAGE_1_QUESTION_ACTIVE' ||
        es.stateName === 'STAGE_2_TARGET_ANSWER' ||
        es.stateName === 'STAGE_3_QUESTION_ACTIVE' ||
        es.stateName === 'STAGE_3_TIEBREAK_ACTIVE';
      const approxElapsed = es.stageElapsedMs + deltaSinceSync;
      const deadlineMs = es.responseDeadlineSeconds * 1000;
      const key = `elada:${es.stateName}:${es.activeTileNumber ?? es.stage3.questionIndex}`;
      if (isTimedStage && approxElapsed >= deadlineMs + 400 && timeoutSentKeyRef.current !== key) {
        timeoutSentKeyRef.current = key;
        void sendAction({ type: 'elada_timeout' }, `elada-timeout-${key}`);
      }
    }
  }, [isSpectator, localNowMs, sendAction, syncedAtClientMs, view]);

  const effectiveRoleSpectator = isSpectator || view?.viewerRole === 'spectator';
  const officialHost = getStudioHost(tournament.settings.officialHostId);

  const contestantsForUi: Contestant[] = useMemo(() => {
    if (!view) return [];
    const locked = new Set(view.standard?.lockedUserIds ?? view.elada?.stage3.lockedUserIds ?? []);
    const revealed = view.standard?.revealedSubmissions ?? null;

    return view.players.map((p, idx) => {
      const rev = revealed?.[p.userId];
      let status: Contestant['status'] = 'ready';
      if (view.status === 'COMPLETED' && p.placement === 1) {
        status = 'champion';
      } else if (rev) {
        status = rev.outcome;
      } else if (locked.has(p.userId)) {
        status = 'locked';
      }
      return {
        id: p.userId,
        name: p.displayName,
        subtitle: p.userId === viewerUserId ? 'You · Authenticated TRC' : 'TRC Competitor',
        isHuman: true,
        archetype: 'human',
        avatarId: p.avatarId as Contestant['avatarId'],
        accentHex: '#38BDF8',
        score: p.score,
        lastPointsDelta: rev?.pointsDelta ?? 0,
        streak: 0,
        bestStreak: 0,
        correctCount: p.correctCount,
        incorrectCount: p.incorrectCount,
        timeoutCount: 0,
        skippedCount: p.skippedCount,
        perfectSpeedCount: p.perfectSpeedCount,
        fastestCorrectMs: null,
        totalResponseMs: 0,
        answeredCount: p.correctCount + p.incorrectCount,
        status,
        rank: p.placement ?? idx + 1,
        previousRank: idx + 1,
        studioOutfitId: p.outfitId as Contestant['studioOutfitId'],
        studioNameplateId: p.nameplateId as Contestant['studioNameplateId'],
      };
    });
  }, [view, viewerUserId]);

  if (!view) {
    return (
      <div
        data-testid="server-match-loading"
        className="mx-auto max-w-4xl rounded-3xl border border-white/15 bg-[#091233]/90 p-8 text-center text-sm text-slate-200"
      >
        Syncing live match room with TRC server...
      </div>
    );
  }

  const deltaMs = Math.max(0, localNowMs - syncedAtClientMs);

  // ---- COMPLETED / FINAL RANKINGS ----
  if (view.status === 'COMPLETED') {
    const sorted = view.players
      .slice()
      .sort((a, b) => (a.placement ?? 99) - (b.placement ?? 99) || b.score - a.score);
    return (
      <div data-testid="server-match-results" className="mx-auto max-w-4xl space-y-5 pb-12">
        <div className="trc-panel-strong rounded-3xl p-6 text-center">
          <Trophy className="mx-auto h-10 w-10 text-[#F5B731]" aria-hidden="true" />
          <h2 className="trc-display mt-3 text-2xl font-extrabold text-white">
            {match.label} — Official Result
          </h2>
          <p className="mt-1 text-xs text-slate-300">
            Authoritatively settled on TRC servers. Rankings recorded to bracket.
          </p>

          <div className="mt-5 space-y-2.5 text-left">
            {sorted.map((p, idx) => (
              <div
                key={p.userId}
                className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0A1332] px-4 py-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-sm font-black text-[#F5B731]">#{idx + 1}</span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-white">{p.displayName}</div>
                    <div className="text-[11px] text-slate-400">
                      {p.correctCount} correct · {p.incorrectCount} wrong · {p.skippedCount} skip
                      {view.competitiveMode === 'ELADA_LADDER' ? ` · Rung ${p.ladderRung}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`font-mono text-base font-black ${
                      p.score < 0 ? 'text-[#F97360]' : 'text-white'
                    }`}
                  >
                    {formatSignedPoints(p.score)} pts
                  </span>
                  {p.advanced ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[11px] font-extrabold text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      ADVANCES
                    </span>
                  ) : (
                    <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-slate-300">
                      ELIMINATED
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            data-testid="server-match-back-to-lobby"
            onClick={onExitMatch}
            className="trc-btn-gold mt-6 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-extrabold cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Return to Tournament Bracket</span>
          </button>
        </div>
      </div>
    );
  }

  // ---- ELADA LADDER LIVE MULTIPLAYER VIEW ----
  if (view.competitiveMode === 'ELADA_LADDER' && view.elada) {
    const es = view.elada;
    const isSelector = !effectiveRoleSpectator && es.activeSelectorId === viewerUserId;
    const isTarget = !effectiveRoleSpectator && es.activeTargetId === viewerUserId;
    const isEval =
      es.stateName === 'STAGE_1_ANSWER_EVALUATION' ||
      es.stateName === 'STAGE_2_ANSWER_EVALUATION' ||
      es.stateName === 'STAGE_3_ANSWER_EVALUATION' ||
      es.stateName === 'BRIEFCASE_CLAIMED';

    const canStage3Answer =
      !effectiveRoleSpectator &&
      (es.stateName === 'STAGE_3_QUESTION_ACTIVE' || es.stateName === 'STAGE_3_TIEBREAK_ACTIVE') &&
      es.stage3.eligibleContestantIds.includes(viewerUserId) &&
      !es.stage3.lockedUserIds.includes(viewerUserId);

    const activeUiQ: QuizQuestion | null = es.activeQuestion
      ? sanitizedQuestionToUiQuestion(es.activeQuestion)
      : null;
    const elapsedSec = Math.min(
      es.responseDeadlineSeconds,
      (es.stageElapsedMs + deltaMs) / 1000
    );

    const highestRung = es.contestants.reduce((mx, c) => Math.max(mx, c.rung), 0);
    const eladaWinner = es.winnerId
      ? es.contestants.find((c) => c.id === es.winnerId) ?? null
      : null;
    const winningStage =
      es.winningStage === 2 || es.winningStage === 3 ? es.winningStage : null;

    const hostMood: HostMood =
      es.stateName === 'BRIEFCASE_CLAIMED'
        ? 'briefcase-claimed'
        : isEval
          ? 'correct'
          : 'tournament-intro';

    return (
      <div data-testid="server-elada-match" className="mx-auto max-w-6xl space-y-4 pb-12">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#08102C]/90 px-4 py-2.5">
          <button
            type="button"
            onClick={onExitMatch}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Room</span>
          </button>
          <div className="text-xs font-bold text-amber-300">
            ELADA LADDER · STAGE {es.currentStage} · {es.stateName.replace(/_/g, ' ')}
          </div>
          {effectiveRoleSpectator ? (
            <span
              data-testid="spectator-readonly-badge"
              className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/50 bg-sky-500/20 px-3 py-1 text-[11px] font-extrabold text-sky-200"
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              SPECTATOR READ-ONLY
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              SERVER AUTHORITATIVE
            </span>
          )}
        </div>

        {errorBanner && (
          <div className="rounded-xl border border-[#F97360]/60 bg-[#32121B]/90 px-4 py-2.5 text-xs font-semibold text-[#FCA5A5]">
            {errorBanner}
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <div className="space-y-4">
            <TrcBriefcaseHero
              highestRung={highestRung}
              maxRungs={12}
              winner={eladaWinner}
              winningStage={winningStage}
              currentStage={es.currentStage}
            />
            <EladaLadderStageCanvas
              contestants={es.contestants}
              maxRungs={12}
              stateName={es.stateName}
              activeSelectorId={es.activeSelectorId}
              activeTargetId={es.activeTargetId}
              stage3EligibleIds={es.stage3.eligibleContestantIds}
              stage3SubmittedIds={es.stage3.lockedUserIds}
              isStage3Tiebreak={es.stage3.isTiebreaker}
              winnerId={es.winnerId}
              canHumanNominate={
                !effectiveRoleSpectator &&
                es.stateName === 'STAGE_2_TARGET_SELECTION' &&
                isSelector
              }
              onNominateTarget={(targetId) =>
                void sendAction(
                  { type: 'elada_nominate', targetId },
                  `nom-${view.stateVersion}-${targetId}`
                )
              }
            />
          </div>

          <div className="trc-panel-strong rounded-3xl p-4 sm:p-5 space-y-4">
            <QuizArenaHost
              hostId={officialHost.id}
              mood={hostMood}
              context={{
                activeContestantName:
                  es.contestants.find((c) => c.id === (es.activeTargetId ?? es.activeSelectorId))
                    ?.displayName ?? 'Challenger',
                competitiveMode: 'ELADA_LADDER',
                currentRung: highestRung,
                tournamentTitle: tournament.settings.title,
              }}
            />

            {es.stateName === 'CONTESTANT_READY' && (
              <div className="space-y-3 text-center">
                <p className="text-sm text-slate-200">
                  Stage 1 · Ladder Launch ({es.contestants.length} competitors, 12 rungs, 1 Briefcase).
                </p>
                {!effectiveRoleSpectator && (
                  <button
                    type="button"
                    data-testid="elada-begin-stage-btn"
                    onClick={() =>
                      void sendAction({ type: 'elada_continue' }, `begin-${view.stateVersion}`)
                    }
                    className="trc-btn-gold inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold cursor-pointer"
                  >
                    <span>Begin Stage 1</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            {(es.stateName === 'STAGE_1_NUMBER_SELECTION' ||
              es.stateName === 'STAGE_2_NUMBER_SELECTION') && (
              <NumberSelectionBoard
                stage={es.stateName === 'STAGE_1_NUMBER_SELECTION' ? 1 : 2}
                tiles={es.stateName === 'STAGE_1_NUMBER_SELECTION' ? es.stage1Tiles : es.stage2Tiles}
                selectorName={
                  es.contestants.find((c) => c.id === es.activeSelectorId)?.displayName ?? 'Player'
                }
                isInteractive={Boolean(isSelector && !effectiveRoleSpectator && !isSending)}
                onSelectTile={(tileNumber) =>
                  void sendAction(
                    { type: 'elada_select_tile', tileNumber },
                    `tile-${view.stateVersion}-${tileNumber}`
                  )
                }
              />
            )}

            {es.stateName === 'STAGE_2_TARGET_SELECTION' && (
              <div className="space-y-3">
                <p className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <Target className="w-4 h-4" aria-hidden="true" />
                  {isSelector
                    ? `Nominate a rival to face Tile #${es.activeTileNumber}`
                    : `Waiting for nomination from ${es.contestants.find((c) => c.id === es.activeSelectorId)?.displayName ?? 'selector'}...`}
                </p>
                {isSelector && !effectiveRoleSpectator && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {es.contestants
                      .filter((c) => c.id !== viewerUserId)
                      .map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            void sendAction(
                              { type: 'elada_nominate', targetId: c.id },
                              `nom-${view.stateVersion}-${c.id}`
                            )
                          }
                          className="rounded-xl border border-amber-400/50 bg-[#0A1332] hover:bg-amber-500/20 px-3 py-2.5 text-left text-xs font-bold text-white cursor-pointer"
                        >
                          {c.displayName} (Rung {c.rung}, {formatSignedPoints(c.score)} pts)
                        </button>
                      ))}
                  </div>
                )}
              </div>
            )}

            {activeUiQ &&
              (es.stateName === 'STAGE_1_QUESTION_ACTIVE' ||
                es.stateName === 'STAGE_2_TARGET_ANSWER' ||
                es.stateName === 'STAGE_3_QUESTION_ACTIVE' ||
                es.stateName === 'STAGE_3_TIEBREAK_ACTIVE' ||
                isEval) && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>{CATEGORY_LABEL_MAP[activeUiQ.category]?.label ?? activeUiQ.category}</span>
                    <span className="font-mono font-bold text-white">
                      {elapsedSec.toFixed(1)}s / {es.responseDeadlineSeconds}s
                    </span>
                  </div>
                  <p className="text-base font-bold text-white">{activeUiQ.prompt}</p>
                  <QuizAnswerGrid
                    options={activeUiQ.options}
                    correctIndex={activeUiQ.correctIndex}
                    selectedOptionIndex={null}
                    eliminatedIndices={[]}
                    phase={
                      isEval
                        ? 'ANSWER_REVEAL'
                        : !effectiveRoleSpectator &&
                            !isSending &&
                            ((es.stateName === 'STAGE_1_QUESTION_ACTIVE' && isSelector) ||
                              (es.stateName === 'STAGE_2_TARGET_ANSWER' && isTarget) ||
                              canStage3Answer)
                          ? 'QUESTION_ACTIVE'
                          : 'ANSWER_LOCKED'
                    }
                    isPaused={false}
                    onSelect={(idx) =>
                      void sendAction(
                        { type: 'elada_submit', selectedOptionIndex: idx },
                        `esub-${view.stateVersion}-${idx}`
                      )
                    }
                  />

                  {es.stateName === 'STAGE_1_QUESTION_ACTIVE' && isSelector && !effectiveRoleSpectator && (
                    <button
                      type="button"
                      onClick={() =>
                        void sendAction({ type: 'elada_skip' }, `eskip-${view.stateVersion}`)
                      }
                      className="rounded-xl border border-amber-400/50 bg-[#0B173D] px-4 py-2 text-xs font-bold text-amber-200 cursor-pointer"
                    >
                      Skip Question (0 pts, 0 rungs)
                    </button>
                  )}
                </div>
              )}

            {(isEval ||
              es.stateName === 'STAGE_1_COMPLETE' ||
              es.stateName === 'STAGE_2_COMPLETE') &&
              !effectiveRoleSpectator && (
                <button
                  type="button"
                  data-testid="elada-continue-btn"
                  onClick={() =>
                    void sendAction({ type: 'elada_continue' }, `econt-${view.stateVersion}`)
                  }
                  className="trc-btn-gold w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold cursor-pointer"
                >
                  <span>Continue Ladder Progression</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              )}

            <div className="border-t border-white/10 pt-3">
              <div className="grid gap-1.5 sm:grid-cols-2">
                {computeEladaStandings(es.contestants, es.winnerId, 12).map((row) => (
                  <div
                    key={row.contestantId}
                    className="flex items-center justify-between rounded-xl bg-[#091230] px-3 py-1.5 text-xs"
                  >
                    <span className="truncate font-semibold text-white">
                      #{row.rank} {row.displayName}
                    </span>
                    <span className="font-mono text-amber-300">
                      R{row.rung} · {formatSignedPoints(row.score)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---- STANDARD MODES (SPEED CHALLENGE & RISK & REWARD) ----
  const std = view.standard;
  if (!std || !std.currentQuestion) {
    return (
      <div className="mx-auto max-w-4xl rounded-3xl border border-white/15 bg-[#091233] p-6 text-center text-sm text-slate-200">
        Loading question state...
      </div>
    );
  }

  const uiQuestion = sanitizedQuestionToUiQuestion(std.currentQuestion);
  const liveElapsedMs =
    std.subPhase === 'ACTIVE'
      ? Math.min(std.responseDeadlineMs, std.elapsedMs + deltaMs)
      : std.elapsedMs;
  const phaseForUi = std.subPhase === 'REVEALED' ? 'ANSWER_REVEAL' : 'QUESTION_ACTIVE';

  const mySub = std.mySubmission;
  const mySubmissionForUi = mySub
    ? {
        contestantId: viewerUserId,
        decision: mySub.skipped ? ('skip' as const) : ('answer' as const),
        selectedOptionIndex: mySub.selectedOptionIndex,
        elapsedMs: mySub.elapsedMs,
        outcome: std.subPhase === 'REVEALED' ? mySub.outcome : null,
        pointsDelta: std.subPhase === 'REVEALED' ? mySub.pointsDelta : null,
        feedbackLabel: std.subPhase === 'REVEALED' ? mySub.outcome.toUpperCase() : null,
        isPerfectSpeed:
          std.subPhase === 'REVEALED' &&
          mySub.outcome === 'correct' &&
          mySub.pointsDelta >= QUIZ_ARENA_SCORING.correctAnswerBasePoints,
      }
    : undefined;

  const subPhaseForUi: 'ACTIVE' | 'WAITING_FOR_OTHERS' | 'REVEALED' =
    std.subPhase === 'REVEALED'
      ? 'REVEALED'
      : mySub && !effectiveRoleSpectator
        ? 'WAITING_FOR_OTHERS'
        : 'ACTIVE';

  const submissionsMap: Record<string, any> = {};
  if (mySubmissionForUi) {
    submissionsMap[viewerUserId] = mySubmissionForUi;
  }
  if (std.revealedSubmissions) {
    for (const [uid, sub] of Object.entries(std.revealedSubmissions)) {
      submissionsMap[uid] = {
        contestantId: uid,
        decision: sub.skipped ? 'skip' : 'answer',
        selectedOptionIndex: sub.selectedOptionIndex,
        elapsedMs: sub.elapsedMs,
        outcome: sub.outcome,
        pointsDelta: sub.pointsDelta,
        feedbackLabel: sub.outcome.toUpperCase(),
        isPerfectSpeed: sub.outcome === 'correct' && sub.pointsDelta >= 200,
      };
    }
  }

  const speedRankings = Object.entries(submissionsMap)
    .map(([uid, sub]) => {
      const player = view.players.find((p) => p.userId === uid);
      return {
        contestantId: uid,
        displayName: player?.displayName ?? 'Competitor',
        isHuman: uid === viewerUserId,
        outcome: (sub.outcome ?? 'timeout') as 'correct' | 'incorrect' | 'skipped' | 'timeout',
        elapsedMs: sub.outcome === 'skipped' || sub.outcome === 'timeout' ? null : sub.elapsedMs,
        pointsDelta: sub.pointsDelta ?? 0,
        relativeDeltaLabel: `${(sub.elapsedMs / 1000).toFixed(2)}s`,
        speedRank: 1,
      };
    })
    .sort((a, b) => (b.pointsDelta ?? 0) - (a.pointsDelta ?? 0));

  const sharedTimingState = {
    questionId: std.currentQuestion.id,
    matchId: match.id,
    officialRevealTimestampMs: view.serverNowMs - liveElapsedMs,
    responseDeadlineMs: std.responseDeadlineMs,
    pausedAccumulatedMs: 0,
    pausedAtMs: null,
    resolved: std.subPhase === 'REVEALED',
    recordsByContestantId: {},
  };

  return (
    <div data-testid="server-standard-match" className="mx-auto max-w-6xl space-y-4 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#08102C]/90 px-4 py-2.5">
        <button
          type="button"
          data-testid="server-match-exit"
          onClick={onExitMatch}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Bracket</span>
        </button>

        <div className="text-xs font-bold text-slate-200">
          {match.label} ·{' '}
          {std.inSuddenDeath
            ? 'SUDDEN DEATH TIE-BREAKER'
            : `Question ${std.questionIndex + 1} / ${std.totalQuestions}`}
        </div>

        {effectiveRoleSpectator ? (
          <span
            data-testid="spectator-readonly-badge"
            className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/50 bg-sky-500/20 px-3 py-1 text-[11px] font-extrabold text-sky-200"
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            SPECTATOR VIEW (READ-ONLY)
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            LIVE SERVER SYNC · v{view.stateVersion}
          </span>
        )}
      </div>

      {std.suddenDeathNote && (
        <div className="rounded-xl border border-amber-400/50 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-200">
          {std.suddenDeathNote}
        </div>
      )}

      {errorBanner && (
        <div className="rounded-xl border border-[#F97360]/60 bg-[#32121B]/90 px-4 py-2.5 text-xs font-semibold text-[#FCA5A5]">
          {errorBanner}
        </div>
      )}

      <QuizArenaHost
        hostId={officialHost.id}
        mood={std.subPhase === 'REVEALED' ? 'correct' : 'tournament-intro'}
      />

      <ContestantPodiums contestants={contestantsForUi} mode="stage" />

      {view.competitiveMode === 'RISK_REWARD' ? (
        <RiskRewardStage
          question={uiQuestion}
          questionNumber={std.questionIndex + 1}
          totalQuestions={std.totalQuestions}
          phase={phaseForUi}
          rrState={
            {
              questionId: std.currentQuestion.id,
              subPhase: subPhaseForUi,
              timingState: sharedTimingState,
              elapsedMs: liveElapsedMs,
              responseDeadlineMs: std.responseDeadlineMs,
              submissionsById: submissionsMap,
              rivalPlans: [],
              humanOutcome: std.subPhase === 'REVEALED' ? mySub?.outcome ?? null : null,
              humanBreakdown: null,
              correctAnswerRevealed: std.subPhase === 'REVEALED',
              speedRankings,
              evaluated: std.subPhase === 'REVEALED',
            } satisfies RiskRewardState
          }
          contestants={contestantsForUi}
          powerUps={EMPTY_POWERUPS}
          eliminatedIndices={[]}
          audiencePoll={null}
          isPaused={false}
          isLastQuestion={std.questionIndex + 1 >= std.totalQuestions}
          isSpectator={effectiveRoleSpectator}
          humanContestantId={viewerUserId}
          onSelectAnswer={(optionIndex) =>
            void sendAction(
              { type: 'submit_answer', selectedOptionIndex: optionIndex },
              `rr-ans-${std.questionIndex}-${optionIndex}-${std.inSuddenDeath}`
            )
          }
          onSkipQuestion={() =>
            void sendAction({ type: 'skip' }, `rr-skip-${std.questionIndex}-${std.inSuddenDeath}`)
          }
          onUsePowerUp={() => {}}
          onContinue={() =>
            void sendAction(
              { type: 'next_question' },
              `next-${view.stateVersion}-${std.questionIndex}`
            )
          }
        />
      ) : (
        <SpeedChallengeStage
          question={uiQuestion}
          questionNumber={std.questionIndex + 1}
          totalQuestions={std.totalQuestions}
          phase={phaseForUi}
          scState={
            {
              questionId: std.currentQuestion.id,
              subPhase: subPhaseForUi,
              timingState: sharedTimingState,
              elapsedMs: liveElapsedMs,
              responseDeadlineMs: std.responseDeadlineMs,
              submissionsById: submissionsMap,
              rivalPlans: [],
              humanOutcome: std.subPhase === 'REVEALED' ? mySub?.outcome ?? null : null,
              humanBreakdown: null,
              correctAnswerRevealed: std.subPhase === 'REVEALED',
              speedRankings,
              evaluated: std.subPhase === 'REVEALED',
            } satisfies SpeedChallengeState
          }
          contestants={contestantsForUi}
          powerUps={EMPTY_POWERUPS}
          eliminatedIndices={[]}
          audiencePoll={null}
          isPaused={false}
          isLastQuestion={std.questionIndex + 1 >= std.totalQuestions}
          isSpectator={effectiveRoleSpectator}
          humanContestantId={viewerUserId}
          onSelectAnswer={(optionIndex) =>
            void sendAction(
              { type: 'submit_answer', selectedOptionIndex: optionIndex },
              `sc-ans-${std.questionIndex}-${optionIndex}-${std.inSuddenDeath}`
            )
          }
          onUsePowerUp={() => {}}
          onContinue={() =>
            void sendAction(
              { type: 'next_question' },
              `next-${view.stateVersion}-${std.questionIndex}`
            )
          }
        />
      )}
    </div>
  );
};
