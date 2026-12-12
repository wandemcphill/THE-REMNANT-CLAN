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
      className={`trc-sheet rounded-2xl border border-[var(--trc-flame)]/30 ${
        isLowData ? "" : "trc-texture-studio"
      } p-3.5 sm:p-5 space-y-4`}
    >
      {/* Top Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--trc-border)] pb-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--trc-flame)]/15 px-2.5 py-0.5 font-bold uppercase tracking-wider text-[var(--trc-flame)]">
            <Target className="h-3.5 w-3.5" />
            CHASE
          </span>
          <span className="rounded-full bg-[var(--trc-surface-elevated)] px-2.5 py-0.5 font-semibold text-[var(--trc-ink)]">
            {view.mode === "chase_solo_practice"
              ? "Unranked Solo Practice"
              : `Stage ${view.stageNumber} of ${view.totalPlannedStages}`}
          </span>
          {view.isSuddenDeath ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/20 px-2.5 py-0.5 font-bold text-rose-300">
              <Flame className="h-3 w-3" /> Sudden Death Cycle {view.suddenDeathCycle}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2 text-xs">
          {turn ? (
            <span className="rounded-full bg-[var(--trc-surface-elevated)] px-2.5 py-0.5 font-mono text-[var(--trc-ink-muted)]">
              Turn #{turn.turnNumber} · Hot-Seat Q{turn.hotSeatQuestionNumber}/
              {view.questionsPerPlayerPerStage}
            </span>
          ) : null}
          {secondsLeft !== null && view.phase !== "completed" ? (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono font-bold tabular-nums ${
                secondsLeft <= 5
                  ? "bg-rose-500/25 text-rose-300"
                  : "bg-[var(--trc-flame)]/15 text-[var(--trc-flame)]"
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
              className={`rounded-xl border p-2.5 transition-colors ${
                isEliminated
                  ? "border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] opacity-55"
                  : isWinner
                    ? "border-[var(--trc-mint)] bg-emerald-500/12"
                    : isHotSeat
                      ? "border-[var(--trc-flame)] bg-[var(--trc-flame)]/12 shadow-sm"
                      : "border-[var(--trc-border)] bg-[var(--trc-surface-elevated)]"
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
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--trc-mint)] px-2 py-0.5 text-[10px] font-bold uppercase text-zinc-950">
                    <Crown className="h-3 w-3" /> Winner
                  </span>
                ) : isEliminated ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--trc-surface-strong)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--trc-ink-muted)]">
                    <UserX className="h-3 w-3" /> Out
                  </span>
                ) : isHotSeat ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--trc-flame)] px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                    Hot Seat
                  </span>
                ) : isChaser ? (
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      chaserLocked
                        ? "bg-emerald-500/20 text-[var(--trc-mint)] border border-[var(--trc-mint)]/40"
                        : "bg-[var(--trc-surface-strong)] text-[var(--trc-ink-muted)]"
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

              <div className="mt-2.5 flex items-center justify-between text-xs border-t border-[var(--trc-border)] pt-2">
                <span className="text-[var(--trc-ink-muted)]">
                  Stage:{" "}
                  <strong className="font-mono text-[var(--trc-ink)] tabular-nums">
                    {view.stageScores[uid] ?? 0}
                  </strong>
                </span>
                <span className="text-[var(--trc-ink-muted)]">
                  Total:{" "}
                  <strong className="font-mono text-[var(--trc-flame)] tabular-nums">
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
        <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] p-4 space-y-4">
          {/* Role Clarity Banner */}
          <div
            className={`rounded-xl border px-3 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
              view.phase === "hot_seat_turn"
                ? "border-[var(--trc-flame)]/40 bg-[var(--trc-flame)]/10 text-[var(--trc-ink)]"
                : view.phase === "chasers_turn"
                  ? "border-[var(--trc-blue)]/40 bg-[var(--trc-blue)]/10 text-[var(--trc-ink)]"
                  : "border-[var(--trc-mint)]/40 bg-emerald-500/10 text-[var(--trc-mint)]"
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
                    <span className="rounded bg-[var(--trc-flame)]/20 px-1.5 py-0.5 font-bold text-[var(--trc-flame)]">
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
            <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--trc-ink-muted)]">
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
                  className={`relative flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors ${
                    isCorrect
                      ? "border-[var(--trc-mint)] bg-emerald-500/20 text-[var(--trc-mint)] font-bold"
                      : isViewerPick
                        ? "border-[var(--trc-flame)] bg-[var(--trc-flame)]/20 text-[var(--trc-ink)] font-semibold"
                        : isHotSeatPick
                          ? "border-[var(--trc-flame)]/70 bg-[var(--trc-flame)]/10 text-[var(--trc-ink)]"
                          : clickable
                            ? "border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] text-[var(--trc-ink)] hover:border-[var(--trc-flame)]/60"
                            : "border-[var(--trc-border)] bg-[var(--trc-surface)] text-[var(--trc-ink-muted)]"
                  } disabled:cursor-default`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--trc-surface-elevated)] font-mono text-xs font-bold text-[var(--trc-flame)]">
                      {letter}
                    </span>
                    <span className="break-words">{opt.label}</span>
                  </span>

                  <span className="flex shrink-0 items-center gap-1 text-[11px]">
                    {isHotSeatPick ? (
                      <span className="rounded-full bg-[var(--trc-flame)]/20 px-2 py-0.5 font-bold text-[var(--trc-flame)]">
                        Hot Seat Pick
                      </span>
                    ) : null}
                    {isViewerPick ? (
                      <span className="rounded-full bg-[var(--trc-surface-elevated)] px-2 py-0.5 font-semibold text-[var(--trc-ink)]">
                        You
                      </span>
                    ) : null}
                    {isCorrect ? (
                      <CheckCircle2 className="h-4 w-4 text-[var(--trc-mint)]" />
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>

          {view.phase === "chasers_turn" && viewerAlreadySubmittedChaser ? (
            <p className="text-xs text-[var(--trc-mint)] flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5" /> Prediction locked — waiting for remaining
              chasers to lock in.
            </p>
          ) : null}

          {/* Reveal Breakdown (Capture + Misdirection + Point Deltas) */}
          {turn.revealed ? (
            <div className="rounded-xl border border-[var(--trc-mint)]/30 bg-emerald-500/8 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {turn.revealed.scoringResult.captured ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--trc-flame)] px-2.5 py-0.5 text-xs font-bold text-white">
                      <Target className="h-3.5 w-3.5" /> CAUGHT! (+
                      {view.scoringRules.chaseSuccessPoints} Chasers /{" "}
                      {view.scoringRules.hotSeatCapturePenalty} Hot Seat)
                    </span>
                  ) : null}
                  {turn.revealed.scoringResult.misdirectionTriggered ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--trc-blue-soft)] border border-[var(--trc-blue)]/45 px-2.5 py-0.5 text-xs font-bold text-[var(--trc-ink)]">
                      <Sparkles className="h-3.5 w-3.5 text-[var(--trc-blue)]" /> MISDIRECTION! (+
                      {view.scoringRules.hotSeatMisdirectionBonus} Hot Seat)
                    </span>
                  ) : null}
                  {turn.revealed.scoringResult.hotSeatTimedOut ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--trc-surface-elevated)] px-2.5 py-0.5 text-xs font-semibold text-[var(--trc-ink-muted)]">
                      <ShieldAlert className="h-3.5 w-3.5" /> Hot-seat timed out (no capture)
                    </span>
                  ) : null}
                </div>

                {onAdvanceTurn && isViewerParticipant ? (
                  <button
                    type="button"
                    disabled={
                      actionBusy ||
                      (!view.isPractice && secondsLeft !== null && secondsLeft > 0)
                    }
                    onClick={onAdvanceTurn}
                    className="trc-btn-primary inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-bold disabled:opacity-50"
                  >
                    {!view.isPractice && secondsLeft !== null && secondsLeft > 0
                      ? `Next Turn (${secondsLeft}s)`
                      : "Next Turn"}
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
        <div className="rounded-2xl border border-[var(--trc-mint)]/35 bg-[var(--trc-surface)] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--trc-mint)]">
                Match Complete
              </p>
              <h3 className="font-display text-lg font-bold text-[var(--trc-ink)] flex items-center gap-2">
                <Trophy className="h-5 w-5 text-[var(--trc-flame)]" />
                {view.winnerId
                  ? `${profileFor(view.winnerId).display_name} wins CHASE`
                  : "CHASE match ended"}
              </h3>
            </div>
            <span className="rounded-full bg-[var(--trc-surface-elevated)] px-3 py-1 text-xs text-[var(--trc-ink-muted)]">
              {view.isRanked ? "Ranked Competitive Match" : "Unranked Solo Practice"}
            </span>
          </div>

          <ol className="trc-hairline-list">
            {standings.map((uid, idx) => {
              const prof = profileFor(uid);
              return (
                <li
                  key={uid}
                  className="trc-hairline-item flex flex-wrap items-center justify-between gap-2 px-1 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-bold text-[var(--trc-flame)] w-5">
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
                  <div className="font-mono font-bold text-[var(--trc-ink)] tabular-nums">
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
