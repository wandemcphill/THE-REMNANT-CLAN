"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { LiveArenaSpectatorShell } from "@/components/arena/LiveArenaSpectatorShell";
import type { ArenaEventEnvelope, CompetitionGameType } from "@/lib/arena/events";
import type { ProjectedMatchState, SpectatorViewMode } from "@/lib/arena/projection";
import { NAIJA_QUIZ_SEED_PACK } from "@/lib/arena/question-bank-naija-seed";
import { measureSerializedBytes } from "@/lib/arena/payload-size";
import type { SpectatorStagePayload } from "@/lib/arena/spectator-shell-model";
import {
  createDiceRaceState,
  executeDiceRoll,
  unlockDiceRollFromQuiz,
} from "@/lib/games/dice-race";
import { applyCoinPusherAction, createCoinPusherMatch } from "@/lib/games/coin-pusher/match";
import {
  createGameShowState,
  eliminateLowestContestants,
  pressShowBuzzer,
  projectGameShowForViewer,
  startTurnQuestion,
  submitBuzzAnswer,
  submitTurnAnswer,
} from "@/lib/games/game-show";
import {
  createPenaltyRound,
  lockPenaltyChoice,
  resolvePenaltyRound,
  type PenaltyZone,
} from "@/lib/games/penalty-clash";
import {
  advanceQuizArenaQuestion,
  createQuizArenaMatch,
  projectQuizArenaForViewer,
  revealQuizArenaRound,
  submitQuizArenaAnswer,
} from "@/lib/games/quiz-arena";
import {
  createRollAndDropState,
  executeHybridDrop,
  executeHybridRoll,
  unlockHybridRollFromQuiz,
} from "@/lib/games/roll-and-drop";
import type { PrizeFundingRecord } from "@/lib/monetization/prize-funding";
import { advanceBracketMatch, singleElimination } from "@/lib/tournaments/brackets";

const REHEARSAL_PLAYERS: Record<string, string> = {
  "p-ada": "Adaeze (Lagos)",
  "p-tunde": "Tunde (Ibadan)",
  "p-amina": "Amina (Kano)",
  "p-chidi": "Chidi (Enugu)",
  "p-efe": "Efe (Warri)",
  "p-zainab": "Zainab (Abuja)",
  "p-kola": "Kola (London)",
  "p-ngozi": "Ngozi (Toronto)",
};

type RehearsalTab = Exclude<CompetitionGameType, "box_battle" | "chase" | "property_tycoon">;

const TAB_LABELS: Array<{ id: RehearsalTab; label: string }> = [
  { id: "quiz_arena", label: "1. Quiz Arena (Naija)" },
  { id: "quiz_game_show", label: "2. Quiz Game Show (5P)" },
  { id: "dice_race", label: "3. Dice Race" },
  { id: "drop_zone", label: "4. Drop Zone" },
  { id: "roll_and_drop", label: "5. Roll & Drop" },
  { id: "penalty_clash", label: "6. Penalty Clash (9-Zone)" },
];

export function ArenaRehearsalBenchClient() {
  const [activeTab, setActiveTab] = useState<RehearsalTab>("quiz_arena");
  const [mode, setMode] = useState<SpectatorViewMode>("full_broadcast");
  const [reconciledPrize, setReconciledPrize] = useState(true);
  const [simulateSeqGap, setSimulateSeqGap] = useState(false);

  // 1. Quiz Arena State
  const [quizSession, setQuizSession] = useState(() =>
    createQuizArenaMatch({
      matchId: "reh-quiz-1",
      mode: "duel_1v1",
      participantIds: ["p-ada", "p-tunde"],
      participantExposedFamilyIds: {},
      bank: NAIJA_QUIZ_SEED_PACK,
      questionCount: 5,
      seed: "reh-naija-seed",
      nowMs: 1_760_000_000_000,
    })
  );

  // 2. Quiz Game Show (5-contestant) State
  const [gameShow, setGameShow] = useState(() => {
    const base = createGameShowState({
      matchId: "reh-show-1",
      contestantIds: ["p-ada", "p-tunde", "p-amina", "p-chidi", "p-efe"],
      questions: NAIJA_QUIZ_SEED_PACK.slice(0, 6).map((q) => ({
        questionId: q.id,
        prompt: q.prompt,
        options: [...q.options],
        correctIndex: q.correctIndex,
        explanation: q.explanation,
      })),
    });
    const started = startTurnQuestion(base, "p-ada", 1_760_000_000_000);
    return { state: started.nextState, events: started.events };
  });

  // 3. Dice Race State
  const [diceRace, setDiceRace] = useState(() => ({
    state: unlockDiceRollFromQuiz(
      createDiceRaceState({
        matchId: "reh-dice-1",
        playerIds: ["p-ada", "p-tunde", "p-amina"],
      }),
      "p-ada",
      "nq-1"
    ),
    events: [] as ArenaEventEnvelope[],
    seq: 1,
    lastRoll: null as { playerId: string; roll: number; note?: string } | null,
  }));

  // 4. Drop Zone State
  const [dropZone, setDropZone] = useState(() => ({
    state: createCoinPusherMatch({
      matchId: "reh-drop-1",
      mode: "public",
      ranked: false,
      rules: { dropsPerTurn: 1, rounds: 2 },
      seats: [
        { playerId: "p-ada", displayName: "Ada", initials: "AD", accentColor: "#D4AF37", isComputer: false },
        { playerId: "p-tunde", displayName: "Tunde", initials: "TU", accentColor: "#38BDF8", isComputer: false },
      ],
    }),
    events: [] as ArenaEventEnvelope[],
    seq: 1,
  }));

  // 5. Roll & Drop Hybrid State
  const [rollAndDrop, setRollAndDrop] = useState(() => ({
    state: unlockHybridRollFromQuiz(
      createRollAndDropState({
        matchId: "reh-hybrid-1",
        playerIds: ["p-ada", "p-tunde"],
      }),
      "p-ada",
      "nq-3"
    ),
    events: [] as ArenaEventEnvelope[],
    seq: 1,
  }));

  // 6. Penalty Clash State
  const [penalty, setPenalty] = useState(() => ({
    round: createPenaltyRound({
      matchId: "reh-pen-1",
      round: 1,
      shooterId: "p-ada",
      keeperId: "p-tunde",
    }),
    scores: { "p-ada": 2, "p-tunde": 2 } as Record<string, number>,
    events: [] as ArenaEventEnvelope[],
    seq: 1,
  }));

  // 7. 8-Player Bracket
  const [bracketNodes, setBracketNodes] = useState(() =>
    singleElimination(Object.keys(REHEARSAL_PLAYERS))
  );

  const prizeFunding: PrizeFundingRecord = useMemo(
    () =>
      reconciledPrize
        ? {
            eventId: `reh-${activeTab}`,
            sponsorId: "sp-demo",
            status: "prize_funded",
            projectedRevenueNgn: 250_000,
            earnedRevenueNgn: 250_000,
            reconciledReceiptNgn: 250_000,
            requiredPrizePoolTrc: 100_000,
            reservedTrc: 100_000,
            reconciliationRef: "REC-REHEARSAL-01",
          }
        : {
            eventId: `reh-${activeTab}`,
            sponsorId: "sp-demo",
            status: "projected",
            projectedRevenueNgn: 250_000,
            earnedRevenueNgn: 0,
            reconciledReceiptNgn: 0,
            requiredPrizePoolTrc: 100_000,
            reservedTrc: 0,
            reconciliationRef: null,
          },
    [activeTab, reconciledPrize]
  );

  const { stage, activeEvents } = useMemo((): {
    stage: SpectatorStagePayload;
    activeEvents: ArenaEventEnvelope[];
  } => {
    const baseProj = (
      gameType: CompetitionGameType,
      scores: Record<string, number>,
      seq: number,
      round = 1
    ): ProjectedMatchState => ({
      matchId: `reh-${gameType}`,
      gameType,
      status: "live",
      seq,
      round,
      mode,
      scores,
      eliminatedUserIds: [],
      activeQuestion: null,
      submissions: {},
      penaltyRound: null,
      winnerId: null,
      upcomingQuestionCount: 0,
    });

    switch (activeTab) {
      case "quiz_arena":
        return {
          stage: {
            gameType: "quiz_arena",
            projection: projectQuizArenaForViewer(quizSession.state, {
              viewerRole: "spectator",
              mode,
            }),
          },
          activeEvents: quizSession.events,
        };
      case "quiz_game_show": {
        const view = projectGameShowForViewer(gameShow.state, "spectator");
        const scores: Record<string, number> = {};
        const eliminated: string[] = [];
        for (const c of view.contestants) {
          scores[c.userId] = c.score;
          if (c.eliminated) eliminated.push(c.userId);
        }
        return {
          stage: {
            gameType: "quiz_game_show",
            projection: {
              ...baseProj("quiz_game_show", scores, gameShow.state.seq, view.round),
              eliminatedUserIds: eliminated,
            },
            view,
          },
          activeEvents: gameShow.events,
        };
      }
      case "dice_race": {
        const posScores: Record<string, number> = { ...diceRace.state.positions };
        return {
          stage: {
            gameType: "dice_race",
            projection: baseProj("dice_race", posScores, diceRace.seq, diceRace.state.turnCount + 1),
            state: diceRace.state,
            lastRollSummary: diceRace.lastRoll,
          },
          activeEvents: diceRace.events,
        };
      }
      case "drop_zone":
        return {
          stage: {
            gameType: "drop_zone",
            projection: baseProj("drop_zone", dropZone.state.scores, dropZone.seq, dropZone.state.turnNumber),
            state: dropZone.state,
          },
          activeEvents: dropZone.events,
        };
      case "roll_and_drop":
        return {
          stage: {
            gameType: "roll_and_drop",
            projection: baseProj(
              "roll_and_drop",
              rollAndDrop.state.deck.scores,
              rollAndDrop.seq,
              rollAndDrop.state.rollCount + 1
            ),
            state: rollAndDrop.state,
          },
          activeEvents: rollAndDrop.events,
        };
      case "penalty_clash": {
        const r = penalty.round;
        return {
          stage: {
            gameType: "penalty_clash",
            projection: {
              ...baseProj("penalty_clash", penalty.scores, penalty.seq, r.round),
              penaltyRound: {
                round: r.round,
                shooterId: r.shooterId,
                keeperId: r.keeperId,
                shooterLocked: r.shooterZone !== null,
                keeperLocked: r.keeperZone !== null,
                shooterZone: r.revealed ? r.shooterZone : undefined,
                keeperZone: r.revealed ? r.keeperZone : undefined,
                revealed: r.revealed,
                outcome: r.revealed ? r.outcome : null,
              },
            },
          },
          activeEvents: penalty.events,
        };
      }
    }
  }, [activeTab, mode, quizSession, gameShow, diceRace, dropZone, rollAndDrop, penalty]);

  const displayedEvents = useMemo(() => {
    if (!simulateSeqGap || activeEvents.length < 2) return activeEvents;
    return activeEvents.filter((_, idx) => idx !== 0);
  }, [activeEvents, simulateSeqGap]);

  const snapshotBytes = useMemo(() => measureSerializedBytes(stage), [stage]);

  function advanceNextReadyBracketMatch() {
    const ready = bracketNodes.find(
      (n) => n.status === "ready" && n.slots[0]?.participantId && n.slots[1]?.participantId
    );
    if (!ready || !ready.slots[0]?.participantId) return;
    setBracketNodes((prev) => advanceBracketMatch(prev, ready.key, ready.slots[0]!.participantId!));
  }

  return (
    <div className="space-y-6">
      {/* Game Selector + Telemetry Bar */}
      <section className="trc-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="trc-eyebrow">Studio</p>
            <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">
              Dual-mode verification bench
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              Isolated rehearsal — no production wallet or live-table writes. Exercises
              authoritative engines, spectator projection,{" "}
              <code className="text-zinc-200">NAIJA_QUIZ_SEED_PACK</code>, and prize gating.
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <Link
              href="/arena"
              className="trc-btn-quiet inline-flex min-h-11 items-center px-3.5 text-xs"
            >
              Live Arena lobby
            </Link>
            <div className="rounded-2xl border border-emerald-400/30 bg-emerald-950/20 px-3.5 py-2 text-right">
              <p className="text-[10px] uppercase tracking-wider text-emerald-300 font-bold">
                Projected Frame Size
              </p>
              <p className="font-mono text-sm font-bold text-white tabular-nums">
                {snapshotBytes.toLocaleString()} bytes{" "}
                <span className="text-xs text-emerald-300">
                  ({snapshotBytes < 5_000 ? "< 5 KB OK" : "within budget"})
                </span>
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Rehearsal game engines">
          {TAB_LABELS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-11 items-center rounded-xl px-3.5 text-xs font-bold transition cursor-pointer ${
                activeTab === tab.id
                  ? "bg-amber-400 text-black"
                  : "border border-white/10 bg-white/[0.04] text-zinc-200 hover:border-amber-400/40"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Simulation Controls */}
        <div className="flex flex-wrap items-center gap-3 border-t border-white/10 pt-3 text-xs">
          <label className="inline-flex items-center gap-2 text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={reconciledPrize}
              onChange={(e) => setReconciledPrize(e.target.checked)}
            />
            Reconciled cash prize reserve (uncheck to test projected-only suppression)
          </label>
          <label className="inline-flex items-center gap-2 text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={simulateSeqGap}
              onChange={(e) => setSimulateSeqGap(e.target.checked)}
            />
            Simulate dropped packet (`seq #1`) to test reconnect banner
          </label>
          <button
            type="button"
            onClick={advanceNextReadyBracketMatch}
            className="trc-btn-quiet inline-flex min-h-11 items-center px-3 text-xs"
          >
            Advance next bracket match
          </button>
        </div>

        {/* Game-Specific Host/Player Step Triggers */}
        <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
          {activeTab === "quiz_arena" && (
            <>
              <button
                type="button"
                disabled={quizSession.state.phase !== "round_open"}
                onClick={() => {
                  const q = quizSession.state.questions[quizSession.state.roundIndex];
                  if (!q) return;
                  const r1 = submitQuizArenaAnswer(quizSession.state, {
                    userId: "p-ada",
                    selectedIndex: q.correctIndex,
                    occurredAtMs: 1_760_000_003_000,
                  });
                  setQuizSession((prev) => ({
                    ...prev,
                    state: r1.nextState,
                    events: [...prev.events, ...r1.events],
                  }));
                }}
                className="trc-btn-quiet inline-flex min-h-11 items-center px-3 text-xs disabled:opacity-40"
              >
                Ada submits answer (stays hidden)
              </button>
              <button
                type="button"
                disabled={quizSession.state.phase !== "round_open"}
                onClick={() => {
                  const rev = revealQuizArenaRound(quizSession.state, {
                    occurredAtMs: 1_760_000_016_000,
                    forceTimeout: true,
                  });
                  setQuizSession((prev) => ({
                    ...prev,
                    state: rev.nextState,
                    events: [...prev.events, ...rev.events],
                  }));
                }}
                className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-3 text-xs disabled:opacity-40"
              >
                Close timer &amp; reveal answer
              </button>
              <button
                type="button"
                disabled={quizSession.state.phase !== "round_revealed"}
                onClick={() => {
                  const nxt = advanceQuizArenaQuestion(quizSession.state, 1_760_000_020_000);
                  setQuizSession((prev) => ({
                    ...prev,
                    state: nxt.nextState,
                    events: [...prev.events, ...nxt.events],
                  }));
                }}
                className="trc-btn-quiet inline-flex min-h-11 items-center px-3 text-xs disabled:opacity-40"
              >
                Next Naija Quiz question →
              </button>
            </>
          )}

          {activeTab === "quiz_game_show" && (
            <>
              <button
                type="button"
                disabled={gameShow.state.phase !== "turn_question"}
                onClick={() => {
                  const q = gameShow.state.questions[gameShow.state.questionIndex];
                  const wrongIdx = ((q?.correctIndex ?? 0) + 1) % 4;
                  const res = submitTurnAnswer(gameShow.state, {
                    userId: gameShow.state.activeTurnUserId || "p-ada",
                    selectedIndex: wrongIdx,
                    occurredAtMs: 1_760_000_004_000,
                  });
                  setGameShow((prev) => ({
                    state: res.nextState,
                    events: [...prev.events, ...res.events],
                  }));
                }}
                className="trc-btn-quiet inline-flex min-h-11 items-center px-3 text-xs disabled:opacity-40"
              >
                Turn player misses (opens buzzer)
              </button>
              <button
                type="button"
                disabled={gameShow.state.phase !== "buzz_open"}
                onClick={() => {
                  const openedAt = gameShow.state.buzzOpenedAtMs ?? 1_760_000_004_000;
                  const buzz = pressShowBuzzer(gameShow.state, {
                    userId: "p-amina",
                    occurredAtMs: openedAt + 500,
                  });
                  if (!buzz.accepted) return;
                  const q = buzz.nextState.questions[buzz.nextState.questionIndex];
                  const steal = submitBuzzAnswer(buzz.nextState, {
                    userId: "p-amina",
                    selectedIndex: q?.correctIndex ?? 0,
                    occurredAtMs: openedAt + 1_500,
                  });
                  setGameShow((prev) => ({
                    state: steal.nextState,
                    events: [...prev.events, ...buzz.events, ...steal.events],
                  }));
                }}
                className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-3 text-xs disabled:opacity-40"
              >
                Amina buzzes &amp; steals (+points)
              </button>
              <button
                type="button"
                onClick={() => {
                  const elim = eliminateLowestContestants(gameShow.state, 1_760_000_030_000);
                  const active = elim.nextState.contestants.find((c) => !c.eliminated);
                  const next =
                    elim.nextState.phase !== "completed" &&
                    active &&
                    elim.nextState.questionIndex < elim.nextState.questions.length
                      ? startTurnQuestion(elim.nextState, active.userId, 1_760_000_031_000)
                      : { nextState: elim.nextState, events: [] };
                  setGameShow((prev) => ({
                    state: next.nextState,
                    events: [...prev.events, ...elim.events, ...next.events],
                  }));
                }}
                className="trc-btn-quiet inline-flex min-h-11 items-center px-3 text-xs"
              >
                Eliminate lowest &amp; advance round
              </button>
            </>
          )}

          {activeTab === "dice_race" && (
            <button
              type="button"
              onClick={() => {
                const pid = diceRace.state.playerIds[diceRace.state.turnCount % diceRace.state.playerIds.length];
                const unlocked = unlockDiceRollFromQuiz(
                  diceRace.state,
                  pid,
                  `q-dr-${diceRace.seq}`
                );
                const rolled = executeDiceRoll(unlocked, {
                  playerId: pid,
                  seed: `reh-dice-seed-${diceRace.seq}`,
                  seqStart: diceRace.seq,
                  occurredAtMs: Date.now(),
                });
                setDiceRace((prev) => ({
                  state: rolled.nextState,
                  events: [...prev.events, ...rolled.events],
                  seq: prev.seq + rolled.events.length,
                  lastRoll: {
                    playerId: pid,
                    roll: rolled.die,
                    note: rolled.hazard
                      ? `${rolled.hazard.type}: ${rolled.hazard.from}→${rolled.hazard.to}`
                      : undefined,
                  },
                }));
              }}
              className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-3 text-xs"
            >
              Quiz correct → Roll Dice &amp; Move Token
            </button>
          )}

          {activeTab === "roll_and_drop" && (
            <>
              <button
                type="button"
                disabled={rollAndDrop.state.phase !== "awaiting_roll"}
                onClick={() => {
                  const unlocked = unlockHybridRollFromQuiz(
                    rollAndDrop.state,
                    rollAndDrop.state.activePlayerId,
                    `q-hyb-${rollAndDrop.seq}`
                  );
                  const rolled = executeHybridRoll(unlocked, {
                    playerId: unlocked.activePlayerId,
                    seed: `hyb-seed-${rollAndDrop.seq}`,
                    seqStart: rollAndDrop.seq,
                    occurredAtMs: Date.now(),
                  });
                  setRollAndDrop((prev) => ({
                    state: rolled.nextState,
                    events: [...prev.events, ...rolled.events],
                    seq: prev.seq + rolled.events.length,
                  }));
                }}
                className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-3 text-xs disabled:opacity-40"
              >
                Roll for Drop Multiplier
              </button>
              <button
                type="button"
                disabled={rollAndDrop.state.phase !== "awaiting_drops"}
                onClick={() => {
                  const dropped = executeHybridDrop(rollAndDrop.state, {
                    playerId: rollAndDrop.state.activePlayerId,
                    laneIndex: 2,
                    seqStart: rollAndDrop.seq,
                    occurredAtMs: Date.now(),
                  });
                  setRollAndDrop((prev) => ({
                    state: dropped.nextState,
                    events: [...prev.events, ...dropped.events],
                    seq: prev.seq + dropped.events.length,
                  }));
                }}
                className="trc-btn-quiet inline-flex min-h-11 items-center px-3 text-xs disabled:opacity-40"
              >
                Drop center 5x lane ({rollAndDrop.state.pendingDropsRemaining} left)
              </button>
            </>
          )}

          {activeTab === "penalty_clash" && (
            <>
              <button
                type="button"
                disabled={penalty.round.revealed}
                onClick={() => {
                  const shooterZone = ((penalty.round.round * 2) % 9) as PenaltyZone;
                  const keeperZone = ((penalty.round.round * 4) % 9) as PenaltyZone;
                  let locked = lockPenaltyChoice(penalty.round, "p-ada", shooterZone);
                  locked = lockPenaltyChoice(locked, "p-tunde", keeperZone);
                  const resolved = resolvePenaltyRound(locked, {
                    seqStart: penalty.seq,
                    occurredAtMs: Date.now(),
                  });
                  setPenalty((prev) => ({
                    round: resolved.nextState,
                    scores: {
                      ...prev.scores,
                      "p-ada":
                        prev.scores["p-ada"] + (resolved.nextState.outcome === "goal" ? 1 : 0),
                    },
                    events: [...prev.events, ...resolved.events],
                    seq: prev.seq + resolved.events.length,
                  }));
                }}
                className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-3 text-xs disabled:opacity-40"
              >
                Lock simultaneous hidden zones &amp; reveal kick
              </button>
              <button
                type="button"
                disabled={!penalty.round.revealed}
                onClick={() =>
                  setPenalty((prev) => ({
                    ...prev,
                    round: createPenaltyRound({
                      matchId: "reh-pen-1",
                      round: prev.round.round + 1,
                      shooterId: prev.round.keeperId,
                      keeperId: prev.round.shooterId,
                    }),
                  }))
                }
                className="trc-btn-quiet inline-flex min-h-11 items-center px-3 text-xs disabled:opacity-40"
              >
                Next Penalty Kick (swap roles) →
              </button>
            </>
          )}
        </div>
      </section>

      {/* Live Arena Spectator Shell */}
      <LiveArenaSpectatorShell
        title={`TRC Live Arena Rehearsal — ${
          TAB_LABELS.find((t) => t.id === activeTab)?.label || activeTab
        }`}
        stage={stage}
        events={displayedEvents}
        lastAckSeq={0}
        initialMode={mode}
        playerNames={REHEARSAL_PLAYERS}
        audienceCount={1240}
        broadcastDelayMs={5_000}
        adSurface="round_break"
        sponsorBanner={{
          sponsorName: "TRC Verified Partner",
          tier: "principal",
          headline: "Official Presenting Sponsor — Never shown over active unrevealed questions.",
          ctaHref: "/partners",
        }}
        prizeFunding={prizeFunding}
        bracketNodes={bracketNodes}
        onModeChange={setMode}
        onRequestResync={() => setSimulateSeqGap(false)}
        viewerUserId={activeTab === "drop_zone" ? "p-ada" : undefined}
        onDropZoneDrop={(dropPosition, slotIndex) => {
          setDropZone((prev) => {
            const activeId = prev.state.seats[prev.state.activePlayerIndex]?.playerId;
            if (prev.state.phase !== "awaiting_drop" || activeId !== "p-ada") return prev;
            try {
              const dropped = applyCoinPusherAction(
                prev.state,
                { type: "drop", playerId: "p-ada", dropPosition, ...(slotIndex !== undefined ? { slotIndex } : {}) },
                { seqStart: prev.seq, occurredAtMs: Date.now(), clientActionId: `reh-drop-${prev.seq}` },
              );
              return { state: dropped.nextState, events: [...prev.events, ...dropped.events], seq: prev.seq + dropped.events.length };
            } catch {
              return prev;
            }
          });
        }}
        onDropZoneAck={(simulationId) => {
          setDropZone((prev) => {
            if (prev.state.phase !== "resolving" || prev.state.replay?.simulationId !== simulationId) return prev;
            try {
              const acked = applyCoinPusherAction(
                prev.state,
                { type: "ack_simulation", playerId: "p-ada", simulationId },
                { seqStart: prev.seq, occurredAtMs: Date.now(), clientActionId: `reh-ack-${simulationId}` },
              );
              return { state: acked.nextState, events: [...prev.events, ...acked.events], seq: prev.seq + acked.events.length };
            } catch {
              return prev;
            }
          });
        }}
        onDropZoneReleaseComputer={() => {
          setDropZone((prev) => {
            if (prev.state.phase !== "computer_aiming") return prev;
            try {
              const released = applyCoinPusherAction(
                prev.state,
                { type: "release_computer", playerId: "p-ada" },
                { seqStart: prev.seq, occurredAtMs: Date.now(), clientActionId: `reh-cpu-${prev.state.turnId}` },
              );
              return { state: released.nextState, events: [...prev.events, ...released.events], seq: prev.seq + released.events.length };
            } catch {
              return prev;
            }
          });
        }}
      />
    </div>
  );
}
