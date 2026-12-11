"use client";

import type { ReactNode } from "react";
import {
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Lock,
  ShieldAlert,
  Sparkles,
  Target,
  Trophy,
  UserX,
} from "lucide-react";
import { PlayerAvatarBadge } from "@/components/profile/PlayerAvatarBadge";
import type { SpectatorViewMode } from "@/lib/arena/projection";
import type { ProjectedChaseView } from "@/lib/games/chase";

export interface ChasePlayerIdentity {
  id: string;
  username: string;
  display_name: string;
  avatar_url?: string | null;
  player_level?: number | null;
  gifter_tier?: number | null;
  is_verified?: boolean;
}

export interface ChaseStageProps {
  view: ProjectedChaseView;
  mode: SpectatorViewMode;
  viewerUserId?: string;
  playerNames?: Record<string, string>;
  profilesById?: Record<string, ChasePlayerIdentity>;
  secondsLeft?: number | null;
  actionBusy?: boolean;
  onSubmitHotSeat?: (optionId: string) => void;
  onSubmitChaser?: (optionId: string) => void;
  onAdvanceTurn?: () => void;
  onOpenProfile?: (userId: string) => void;
  reactionSlot?: ReactNode;
  postMatchSlot?: ReactNode;
}

/**
 * Flat, mobile-first (390px+) competitive stage for CHASE.
 * Zero 3D, zero WebGL, zero heavy game engines — optimized for fast Nigerian mobile connections.
 */
export function ChaseStage({
  view,
  mode,
  viewerUserId,
  playerNames = {},
  profilesById = {},
  secondsLeft = null,
  actionBusy = false,
  onSubmitHotSeat,
  onSubmitChaser,
  onAdvanceTurn,
  onOpenProfile,
  reactionSlot,
  postMatchSlot,
}: ChaseStageProps) {
  const isLowData = mode === "low_data";
  const allPlayerIds = Object.keys(view.cumulativeScores);
  const turn = view.activeTurn;
  const hotSeatId = turn?.hotSeatUserId ?? null;

  const profileFor = (uid: string): ChasePlayerIdentity => {
    const found = profilesById[uid];
    if (found) return found;
    const label = playerNames[uid] || `Player ${uid.slice(0, 6)}`;
    return {
      id: uid,
      username: uid.slice(0, 8),
      display_name: label,
      avatar_url: null,
      player_level: 0,
      gifter_tier: 0,
      is_verified: false,
    };
  };

  const isViewerParticipant = Boolean(
    viewerUserId && view.activePlayerIds.includes(viewerUserId),
  );
  const isViewerHotSeat = Boolean(viewerUserId && hotSeatId === viewerUserId);
  const isViewerChaser = Boolean(
    isViewerParticipant && hotSeatId && viewerUserId !== hotSeatId,
  );
  const viewerAlreadySubmittedChaser = Boolean(
    viewerUserId && turn?.submittedChaserIds.includes(viewerUserId),
  );

  const canPickHotSeat = Boolean(
    view.phase === "hot_seat_turn" &&
      isViewerHotSeat &&
      onSubmitHotSeat &&
      !actionBusy,
  );
  const canPickChaser = Boolean(
    view.phase === "chasers_turn" &&
      isViewerChaser &&
      !viewerAlreadySubmittedChaser &&
      onSubmitChaser &&
      !actionBusy,
  );

  const hotSeatProfile = hotSeatId ? profileFor(hotSeatId) : null;
  const hotSeatChosenOption =
    turn?.hotSeatOptionId && turn.options
      ? turn.options.find((o) => o.id === turn.hotSeatOptionId)
      : null;

  const standings = [...allPlayerIds].sort((a, b) => {
    if (view.winnerId && a === view.winnerId && b !== view.winnerId) return -1;
    if (view.winnerId && b === view.winnerId && a !== view.winnerId) return 1;
    const aElim = view.eliminatedUserIds.includes(a);
    const bElim = view.eliminatedUserIds.includes(b);
    if (aElim !== bElim) return aElim ? 1 : -1;
    return (
      (view.cumulativeScores[b] ?? 0) - (view.cumulativeScores[a] ?? 0) ||
      a.localeCompare(b)
    );
  });

  return (
    <section
      aria-label="CHASE competitive stage"
      className={`rounded-3xl border border-amber-400/25 ${
        isLowData ? "bg-zinc-950" : "bg-gradient-to-b from-zinc-900/95 to-black"
      } p-3.5 sm:p-5 space-y-4`}
    >
      {/* Top Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 font-bold uppercase tracking-wider text-amber-300">
            <Target className="h-3.5 w-3.5" />
            CHASE
          </span>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-semibold text-zinc-200">
            {view.mode === "chase_solo_practice"
              ? "Unranked Solo Practice"
              : `Stage ${view.stageNumber} of ${view.totalPlannedStages}`}
          </span>
          {view.isSuddenDeath ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/20 px-2.5 py-0.5 font-bold text-rose-200">
              <Flame className="h-3 w-3" /> Sudden Death Cycle {view.suddenDeathCycle}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2 text-xs">
          {turn ? (
            <span className="rounded-full bg-white/5 px-2.5 py-0.5 font-mono text-zinc-300">
              Turn #{turn.turnNumber} · Hot-Seat Q{turn.hotSeatQuestionNumber}/
              {view.questionsPerPlayerPerStage}
            </span>
          ) : null}
          {secondsLeft !== null && view.phase !== "completed" ? (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono font-bold tabular-nums ${
                secondsLeft <= 5
                  ? "bg-rose-500/25 text-rose-200"
                  : "bg-amber-400/15 text-amber-200"
              }`}
            >
              <Clock className="h-3.5 w-3.5" /> {secondsLeft}s
            </span>
          ) : null}
        </div>
      </div>

      {/* Player Roster Cards (click any player to inspect profile drawer without leaving/pausing) */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {allPlayerIds.map((uid) => {
          const prof = profileFor(uid);
          const isHotSeat = hotSeatId === uid && view.phase !== "completed";
          const isEliminated = view.eliminatedUserIds.includes(uid);
          const isWinner = view.phase === "completed" && view.winnerId === uid;
          const isChaser = Boolean(
            hotSeatId && hotSeatId !== uid && !isEliminated && view.phase !== "completed",
          );
          const chaserLocked = Boolean(
            turn?.submittedChaserIds.includes(uid),
          );
          const qDone = view.hotSeatTurnsCompletedInStage[uid] ?? 0;

          return (
            <div
              key={uid}
              className={`rounded-2xl border p-2.5 transition-colors ${
                isEliminated
                  ? "border-white/5 bg-white/[0.02] opacity-55"
                  : isWinner
                    ? "border-amber-400 bg-amber-500/15"
                    : isHotSeat
                      ? "border-amber-400 bg-amber-500/15 shadow-sm"
                      : "border-white/10 bg-white/[0.04]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <PlayerAvatarBadge
                  userId={uid}
                  username={prof.username}
                  displayName={prof.display_name}
                  avatarUrl={prof.avatar_url}
                  playerLevel={prof.player_level}
                  gifterTier={prof.gifter_tier}
                  isVerified={prof.is_verified}
                  size="sm"
                  subtitle={`Q${qDone}/${view.questionsPerPlayerPerStage} hot-seat`}
                  onOpenProfile={onOpenProfile}
                />

                {isWinner ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold uppercase text-black">
                    <Crown className="h-3 w-3" /> Winner
                  </span>
                ) : isEliminated ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-zinc-400">
                    <UserX className="h-3 w-3" /> Out
                  </span>
                ) : isHotSeat ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold uppercase text-black">
                    Hot Seat
                  </span>
                ) : isChaser ? (
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      chaserLocked
                        ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                        : "bg-white/10 text-zinc-200"
                    }`}
                  >
                    {chaserLocked ? (
                      <>
                        <Lock className="h-2.5 w-2.5" /> Locked
                      </>
                    ) : (
                      "Chaser"
                    )}
                  </span>
                ) : null}
              </div>

              <div className="mt-2.5 flex items-center justify-between text-xs border-t border-white/10 pt-2">
                <span className="text-zinc-400">
                  Stage:{" "}
                  <strong className="font-mono text-white tabular-nums">
                    {view.stageScores[uid] ?? 0}
                  </strong>
                </span>
                <span className="text-zinc-400">
                  Total:{" "}
                  <strong className="font-mono text-amber-300 tabular-nums">
                    {view.cumulativeScores[uid] ?? 0}
                  </strong>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Active Turn Gameplay Card */}
      {turn && view.phase !== "completed" ? (
        <div className="rounded-2xl border border-white/15 bg-black/50 p-4 space-y-4">
          {/* Role Clarity Banner */}
          <div
            className={`rounded-xl border px-3 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
              view.phase === "hot_seat_turn"
                ? "border-amber-400/40 bg-amber-500/10 text-amber-100"
                : view.phase === "chasers_turn"
                  ? "border-sky-400/40 bg-sky-500/10 text-sky-100"
                  : "border-emerald-400/40 bg-emerald-500/10 text-emerald-100"
            }`}
          >
            {view.phase === "hot_seat_turn" ? (
              <span>
                <strong>{hotSeatProfile?.display_name}</strong> is in the{" "}
                <strong>HOT SEAT</strong>. Chasers wait for their answer before making
                predictions.
              </span>
            ) : view.phase === "chasers_turn" ? (
              <span>
                <strong>HOT-SEAT LOCKED:</strong>{" "}
                {hotSeatChosenOption ? (
                  <>
                    <strong>{hotSeatProfile?.display_name}</strong> chose{" "}
                    <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-bold text-amber-200">
                      {hotSeatChosenOption.label}
                    </span>
                    . Predict to catch (+6) if wrong, or answer accurately (+2)!
                  </>
                ) : (
                  <>
                    <strong>{hotSeatProfile?.display_name}</strong> timed out — answer for
                    +2 correct points.
                  </>
                )}
              </span>
            ) : (
              <span>
                <strong>Official Answer Revealed</strong> — scores settled below.
              </span>
            )}
            <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-300">
              {turn.category.replace(/_/g, " ")} · {turn.difficulty}
            </span>
          </div>

          {/* Question Prompt */}
          <h3 className="font-display text-base sm:text-xl font-bold leading-snug text-white">
            {turn.prompt}
          </h3>

          {/* Answer Options */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {turn.options.map((opt, idx) => {
              const letter = String.fromCharCode(65 + idx);
              const isHotSeatPick = turn.hotSeatOptionId === opt.id;
              const isViewerPick = turn.viewerSelectedOptionId === opt.id;
              const isCorrect =
                Boolean(turn.revealed) && turn.revealed?.correctOptionId === opt.id;
              const clickable = canPickHotSeat || canPickChaser;

              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!clickable}
                  onClick={() => {
                    if (canPickHotSeat) onSubmitHotSeat?.(opt.id);
                    else if (canPickChaser) onSubmitChaser?.(opt.id);
                  }}
                  className={`relative flex min-h-12 w-full items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left text-sm transition-colors ${
                    isCorrect
                      ? "border-emerald-400 bg-emerald-500/25 text-emerald-50 font-bold"
                      : isViewerPick
                        ? "border-amber-400 bg-amber-500/25 text-white font-semibold"
                        : isHotSeatPick
                          ? "border-amber-400/70 bg-amber-500/10 text-amber-100"
                          : clickable
                            ? "border-white/15 bg-white/[0.06] text-white hover:border-amber-400/60 hover:bg-white/10"
                            : "border-white/10 bg-white/[0.03] text-zinc-300"
                  } disabled:cursor-default`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white/10 font-mono text-xs font-bold text-amber-300">
                      {letter}
                    </span>
                    <span className="break-words">{opt.label}</span>
                  </span>

                  <span className="flex shrink-0 items-center gap-1 text-[11px]">
                    {isHotSeatPick ? (
                      <span className="rounded-full bg-amber-400/25 px-2 py-0.5 font-bold text-amber-200">
                        Hot Seat Pick
                      </span>
                    ) : null}
                    {isViewerPick ? (
                      <span className="rounded-full bg-white/15 px-2 py-0.5 font-semibold text-white">
                        You
                      </span>
                    ) : null}
                    {isCorrect ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>

          {view.phase === "chasers_turn" && viewerAlreadySubmittedChaser ? (
            <p className="text-xs text-emerald-200 flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5" /> Prediction locked — waiting for remaining
              chasers to lock in.
            </p>
          ) : null}

          {/* Reveal Breakdown (Capture + Misdirection + Point Deltas) */}
          {turn.revealed ? (
            <div className="rounded-2xl border border-emerald-400/30 bg-emerald-950/20 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {turn.revealed.scoringResult.captured ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 text-xs font-bold text-black">
                      <Target className="h-3.5 w-3.5" /> CAUGHT! (+
                      {view.scoringRules.chaseSuccessPoints} Chasers /{" "}
                      {view.scoringRules.hotSeatCapturePenalty} Hot Seat)
                    </span>
                  ) : null}
                  {turn.revealed.scoringResult.misdirectionTriggered ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-purple-500/30 border border-purple-400/50 px-2.5 py-0.5 text-xs font-bold text-purple-100">
                      <Sparkles className="h-3.5 w-3.5" /> MISDIRECTION! (+
                      {view.scoringRules.hotSeatMisdirectionBonus} Hot Seat)
                    </span>
                  ) : null}
                  {turn.revealed.scoringResult.hotSeatTimedOut ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-zinc-700 px-2.5 py-0.5 text-xs font-semibold text-zinc-200">
                      <ShieldAlert className="h-3.5 w-3.5" /> Hot-seat timed out (no capture)
                    </span>
                  ) : null}
                </div>

                {onAdvanceTurn && isViewerParticipant ? (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={onAdvanceTurn}
                    className="trc-gold-btn inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-bold disabled:opacity-50"
                  >
                    Next Turn
                  </button>
                ) : null}
              </div>

              <p className="text-xs text-zinc-200 leading-relaxed">
                {turn.revealed.explanation}
              </p>

              <div className="flex flex-wrap gap-2">
                {Object.entries(turn.revealed.scoringResult.deltasByUserId).map(
                  ([uid, delta]) => (
                    <span
                      key={uid}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-mono ${
                        delta > 0
                          ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                          : delta < 0
                            ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
                            : "border-white/10 bg-white/5 text-zinc-300"
                      }`}
                    >
                      <span>{profileFor(uid).display_name}:</span>
                      <strong>{delta > 0 ? `+${delta}` : delta}</strong>
                    </span>
                  ),
                )}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Completed Standings & Social Actions */}
      {view.phase === "completed" ? (
        <div className="rounded-2xl border border-amber-400/35 bg-black/60 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Match Complete
              </p>
              <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Trophy className="h-5 w-5 text-amber-300" />
                {view.winnerId
                  ? `${profileFor(view.winnerId).display_name} wins CHASE`
                  : "CHASE match ended"}
              </h3>
            </div>
            <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-zinc-200">
              {view.isRanked ? "Ranked Competitive Match" : "Unranked Solo Practice"}
            </span>
          </div>

          <ol className="space-y-2">
            {standings.map((uid, idx) => {
              const prof = profileFor(uid);
              return (
                <li
                  key={uid}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-bold text-amber-300 w-5">
                      #{idx + 1}
                    </span>
                    <PlayerAvatarBadge
                      userId={uid}
                      username={prof.username}
                      displayName={prof.display_name}
                      avatarUrl={prof.avatar_url}
                      playerLevel={prof.player_level}
                      gifterTier={prof.gifter_tier}
                      isVerified={prof.is_verified}
                      size="sm"
                      onOpenProfile={onOpenProfile}
                    />
                  </div>
                  <div className="font-mono font-bold text-white">
                    {view.cumulativeScores[uid] ?? 0} pts
                  </div>
                </li>
              );
            })}
          </ol>

          {postMatchSlot ? <div>{postMatchSlot}</div> : null}
        </div>
      ) : null}

      {/* Lightweight Reaction & Gift Slot (never changes timers or answers) */}
      {reactionSlot ? <div>{reactionSlot}</div> : null}
    </section>
  );
}
