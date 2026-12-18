"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { useArenaRealtime } from "@/lib/arena/use-arena-realtime";
import { RefreshCw, Radio, ShieldCheck, Trophy, Volume2, VolumeX, Wifi } from "lucide-react";
import type { ArenaEventEnvelope } from "@/lib/arena/events";
import type { SpectatorViewMode } from "@/lib/arena/projection";
import {
  deriveSpectatorShellState,
  type SpectatorStagePayload,
  type SponsorBreakCard,
} from "@/lib/arena/spectator-shell-model";
import { ChaseStudioHost } from "@/components/games/ChaseStudioHost";
import type { ChasePlayerIdentity } from "@/components/games/ChaseStage";
import { DiceRaceStage } from "@/components/games/DiceRaceStage";
import { CoinPusherStage } from "@/components/games/coin-pusher/CoinPusherStage";
import { isCoinPusherMatchState, isDropZoneComputer } from "@/lib/games/coin-pusher/match";
import { dropZoneEventDetail } from "@/lib/games/coin-pusher/view";
import { resolvePublicMediaUrl } from "@/lib/public-profile";
import { DropZoneStage } from "@/components/games/DropZoneStage";
import { GiftStageOverlayHost } from "@/components/gifts/GiftStageOverlayHost";
import { PenaltyClashStage } from "@/components/games/PenaltyClashStage";
import { PenaltyClashMatchRoom } from "@/components/penalty-clash/PenaltyClashMatchRoom";
import type { PenaltyZone } from "@/lib/games/penalty-clash";
import { QuizGameShowStage } from "@/components/games/QuizGameShowStage";
import { QuizShowStudioHost } from "@/components/games/QuizShowStudioHost";
import { canUseQuizStudio } from "@/lib/games/quiz-show-studio-adapter";
import { TournamentBracketView } from "@/components/tournaments/TournamentBracketView";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import type { BracketMatchNode } from "@/lib/tournaments/brackets";
import type { AnyUiSurface, PrizeFundingRecord } from "@/lib/monetization/prize-funding";

export interface LiveArenaSpectatorShellProps {
  title: string;
  matchId?: string;
  stage: SpectatorStagePayload;
  events: readonly ArenaEventEnvelope[];
  lastAckSeq?: number;
  initialMode?: SpectatorViewMode;
  viewerUserId?: string;
  playerNames?: Record<string, string>;
  profilesById?: Record<string, ChasePlayerIdentity>;
  audienceCount?: number;
  broadcastDelayMs?: number;
  adSurface?: AnyUiSurface;
  sponsorBanner?: SponsorBreakCard | null;
  prizeFunding?: PrizeFundingRecord | null;
  bracketNodes?: BracketMatchNode[];
  secondsLeft?: number | null;
  actionBusy?: boolean;
  onModeChange?: (mode: SpectatorViewMode) => void;
  onRequestResync?: () => void;
  onChaseHotSeat?: (optionId: string) => void;
  onChaseChaser?: (optionId: string) => void;
  onChaseAdvance?: () => void;
  onPenaltySelectZone?: (zone: PenaltyZone) => void;
  /** Quiz Show studio stage: contestant pressed the steal buzzer. */
  onQuizBuzz?: () => void;
  /** Quiz Show studio stage: contestant locked an option (`kind` selects the server action). */
  onQuizAnswer?: (optionIndex: number, kind: "turn" | "buzz") => void;
  onDropZoneDrop?: (dropPosition: number, slotIndex?: number) => void | Promise<void>;
  onDropZoneAck?: (simulationId: string) => void;
  onDropZoneReleaseComputer?: () => void;
  dropZoneReadOnly?: boolean;
  onOpenProfile?: (userId: string) => void;
  chaseReactionSlot?: ReactNode;
  chasePostMatchSlot?: ReactNode;
}

/**
 * Shared Dual-Mode Live Arena & Spectator Shell (Sections 6.E & 6.F).
 * Supports Full Broadcast + Low-Data View across all TRC games, safe reconnect catch-up,
 * zero-spoiler reveal discipline, and non-intrusive verified-prize sponsor break slots.
 */
export function LiveArenaSpectatorShell({
  title,
  matchId,
  stage,
  events,
  lastAckSeq = 0,
  initialMode = "full_broadcast",
  viewerUserId,
  playerNames = {},
  profilesById = {},
  audienceCount = 0,
  broadcastDelayMs = 0,
  adSurface = "round_break",
  sponsorBanner = null,
  prizeFunding = null,
  bracketNodes,
  secondsLeft = null,
  actionBusy = false,
  onModeChange,
  onRequestResync,
  onChaseHotSeat,
  onChaseChaser,
  onChaseAdvance,
  onPenaltySelectZone,
  onQuizBuzz,
  onQuizAnswer,
  onDropZoneDrop,
  onDropZoneAck,
  onDropZoneReleaseComputer,
  dropZoneReadOnly = false,
  onOpenProfile,
  chaseReactionSlot,
  chasePostMatchSlot,
}: LiveArenaSpectatorShellProps) {
  const [mode, setMode] = useState<SpectatorViewMode>(initialMode);
  const [effectsOptIn, setEffectsOptIn] = useState(initialMode === "full_broadcast");
  const [lowDataMuted, setLowDataMuted] = useState(true);
  const isTerminal =
    stage.projection.status === "completed" || stage.projection.status === "cancelled";
  const realtimeStatus = useArenaRealtime(
    matchId && onRequestResync ? matchId : undefined,
    onRequestResync,
    !isTerminal
  );

  const derived = deriveSpectatorShellState({
    stage,
    events,
    lastAckSeq,
    mode,
    adSurface,
    sponsorBanner,
    prizeFunding,
    effectsOptIn,
  });

  function switchMode(next: SpectatorViewMode) {
    setMode(next);
    if (next === "low_data") setEffectsOptIn(false);
    onModeChange?.(next);
  }

  const nameOf = (id: string) => playerNames[id] || id.slice(0, 8);
  const [scoreHold, setScoreHold] = useState<{
    playerId: string;
    points: number;
    simulationId: string;
    dropId: string;
  } | null>(null);
  const timelineEvents = derived.orderedEvents.filter((evt) => {
    if (!scoreHold) return true;
    const payload = evt.payload as { simulationId?: unknown };
    if (evt.type === "drop.token_landed" && payload.simulationId === scoreHold.simulationId) return false;
    if (evt.type === "score.updated" && evt.idempotencyKey === `${evt.matchId}:${scoreHold.dropId}:score`) {
      return false;
    }
    return true;
  });
  const scores = Object.entries(stage.projection.scores)
    .map(([uid, score]) => {
      const shown = scoreHold?.playerId === uid ? Math.max(0, score - scoreHold.points) : score;
      return [uid, shown] as const;
    })
    .sort(([, a], [, b]) => b - a);
  const isCompleted = stage.projection.status === "completed";
  const winnerId = stage.projection.winnerId;
  const coinPusherTable =
    stage.gameType === "drop_zone" && !("board" in stage) && isCoinPusherMatchState(stage.state);
  const scoreboard =
    scores.length > 0 ? (
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Scoreboard">
        {scores.map(([uid, score]) => {
          const eliminated = stage.projection.eliminatedUserIds.includes(uid);
          const isWinner = Boolean(winnerId && uid === winnerId);
          const machine = isDropZoneComputer(uid);
          const avatarUrl = machine ? null : resolvePublicMediaUrl(profilesById?.[uid]?.avatar_url);
          const label = `${isWinner ? "★ " : ""}${nameOf(uid)}`;
          return (
            <li
              key={uid}
              className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-xs ${
                isWinner
                  ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-50"
                  : eliminated
                    ? "border-rose-500/30 bg-rose-950/20 text-zinc-400 line-through"
                    : "border-white/10 bg-white/[0.03] text-zinc-100"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
                ) : null}
                {onOpenProfile && !machine ? (
                  <button
                    type="button"
                    onClick={() => onOpenProfile(uid)}
                    className="truncate font-semibold text-left hover:text-amber-300 transition-colors cursor-pointer"
                  >
                    {label}
                  </button>
                ) : (
                  <span className="truncate font-semibold">{label}</span>
                )}
              </span>
              <span className="font-mono font-bold tabular-nums text-amber-300">{score}</span>
            </li>
          );
        })}
      </ul>
    ) : null;

  return (
    <div
      className="space-y-4"
      data-spectator-mode={mode}
      data-effects={derived.allowVisualEffects ? "on" : "reduced"}
      data-match-status={stage.projection.status}
    >
      {/* Broadcast Control Header */}
      <header className="trc-sheet trc-texture-studio flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 sm:p-5">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-bold uppercase tracking-wider ${
                isCompleted
                  ? "border-[var(--trc-mint)]/40 bg-emerald-500/15 text-[var(--trc-mint)]"
                  : stage.projection.status === "live"
                    ? "border-[var(--trc-flame)]/45 bg-[var(--trc-flame)]/15 text-[var(--trc-flame)]"
                    : "border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] text-[var(--trc-ink-muted)]"
              }`}
            >
              {isCompleted ? (
                <Trophy className="h-3 w-3" />
              ) : (
                <Radio className="h-3 w-3" />
              )}{" "}
              {stage.projection.status}
            </span>
            <span className="font-mono text-[var(--trc-ink-muted)]">
              Seq #{stage.projection.seq} · {stage.gameType.replace(/_/g, " ")}
            </span>
            {matchId && onRequestResync && (
              <span className={realtimeStatus === "SUBSCRIBED" ? "text-[var(--trc-mint)]" : "text-[var(--trc-flame)]"}>
                {realtimeStatus === "SUBSCRIBED" ? "Live sync" : "Reconnecting"}
              </span>
            )}
            {broadcastDelayMs > 0 && (
              <span className="rounded-full bg-[var(--trc-surface-elevated)] px-2 py-0.5 text-[11px] text-[var(--trc-ink-muted)]">
                {Math.round(broadcastDelayMs / 1000)}s fair delay
              </span>
            )}
            {audienceCount > 0 && (
              <span className="text-[11px] text-[var(--trc-ink-muted)] tabular-nums">
                {audienceCount.toLocaleString()} watching
              </span>
            )}
            {derived.canShowGuaranteedPrizeBadge && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-[var(--trc-mint)]/40 px-2 py-0.5 text-[11px] font-semibold text-[var(--trc-mint)]">
                <ShieldCheck className="h-3 w-3" /> Prize Verified
              </span>
            )}
          </div>
          {coinPusherTable ? null : (
            <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--trc-ink)]">{title}</h2>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Spectator stream mode"
            className="inline-flex rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-0.5 text-xs"
          >
            <button
              type="button"
              onClick={() => switchMode("full_broadcast")}
              className={`rounded-full px-3 py-1 font-semibold transition ${
                mode === "full_broadcast"
                  ? "bg-[var(--trc-flame)] text-white"
                  : "text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
              }`}
            >
              Full Broadcast
            </button>
            <button
              type="button"
              onClick={() => switchMode("low_data")}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-semibold transition ${
                mode === "low_data"
                  ? "bg-[var(--trc-mint)] text-zinc-950"
                  : "text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
              }`}
            >
              <Wifi className="h-3 w-3" /> Low-Data
            </button>
          </div>

          {mode === "full_broadcast" && (
            <button
              type="button"
              onClick={() => setEffectsOptIn((prev) => !prev)}
              aria-pressed={effectsOptIn}
              className="trc-btn-quiet inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
              title="Toggle nonessential visual effects and sound cues"
            >
              {effectsOptIn ? (
                <>
                  <Volume2 className="h-3.5 w-3.5 text-[var(--trc-flame)]" /> Effects On
                </>
              ) : (
                <>
                  <VolumeX className="h-3.5 w-3.5 text-[var(--trc-ink-muted)]" /> Effects Reduced
                </>
              )}
            </button>
          )}
        </div>
      </header>

      {derived.requiresResync ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <StatusBanner
            tone="warning"
            title="Connection interrupted"
            message={`Missed updates ${derived.missingSeqRanges
              .map((r) => (r.fromSeq === r.toSeq ? `#${r.fromSeq}` : `#${r.fromSeq}-${r.toSeq}`))
              .join(", ")}. Pull a fresh authoritative snapshot.`}
            className="flex-1"
          />
          {onRequestResync ? (
            <button
              type="button"
              onClick={onRequestResync}
              className="trc-btn-quiet inline-flex min-h-11 items-center gap-1.5 px-3 text-xs"
            >
              <RefreshCw className="h-3 w-3" /> Pull snapshot
            </button>
          ) : null}
        </div>
      ) : null}

      {isCompleted ? (
        <section
          className="rounded-2xl border border-emerald-400/35 bg-emerald-950/20 px-4 py-3"
          aria-label="Final result"
        >
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-200">Result</p>
          <p className="mt-1 text-sm font-semibold text-white">
            {winnerId
              ? `Winner · ${nameOf(winnerId)}`
              : "Match complete — final scores below"}
          </p>
        </section>
      ) : null}

      {/* Scoreboard sits under the coin pusher so the buzzer stays in view. */}
      {coinPusherTable ? null : scoreboard}

      {/* Hold all game renderers while a newer state is inside the spectator delay window. */}
      {stage.projection.broadcastPending ? (
        <div role="status" className="trc-card rounded-3xl p-6 text-center space-y-2">
          <Radio className="mx-auto h-5 w-5 text-amber-300" />
          <p className="font-semibold text-white">Fair broadcast delay active</p>
          <p className="text-sm text-zinc-400">
            The live match is being held until its public release time. No unreleased scores,
            choices or game state are shown.
          </p>
        </div>
      ) : (
      <>
      {/* Game-Specific Renderer */}
      <section aria-label="Authoritative game stage" className="relative">
        <GiftStageOverlayHost matchId={matchId} giftContextType={stage.gameType} lowData={mode === "low_data"} muted={!derived.allowVisualEffects} />
        {"board" in stage && stage.board === "projection_only" ? (
          <div className="trc-card rounded-3xl p-5 space-y-2">
            <p className="text-sm font-semibold text-white">
              {stage.gameType.replace(/_/g, " ")} · round {stage.projection.round}
            </p>
            <p className="text-xs text-zinc-400">
              {stage.projection.winnerId
                ? `Winner recorded on the public scoreboard.`
                : "The public scoreboard is live. The full board stays on the server so hidden choices are not sent to this browser."}
            </p>
            {stage.projection.activeQuestion && (
              <p className="text-sm text-zinc-100">{stage.projection.activeQuestion.prompt}</p>
            )}
          </div>
        ) : stage.gameType === "chase" && !("board" in stage) && stage.projection.chaseView ? (
          <ChaseStudioHost
            view={stage.projection.chaseView}
            mode={mode}
            viewerUserId={viewerUserId}
            playerNames={playerNames}
            profilesById={profilesById}
            secondsLeft={secondsLeft}
            actionBusy={actionBusy}
            onSubmitHotSeat={onChaseHotSeat}
            onSubmitChaser={onChaseChaser}
            onAdvanceTurn={onChaseAdvance}
            onOpenProfile={onOpenProfile}
            reactionSlot={chaseReactionSlot}
            postMatchSlot={chasePostMatchSlot}
          />
        ) : stage.gameType === "penalty_clash" && !("board" in stage) && stage.projection.penaltyShootout && matchId ? (
          <PenaltyClashMatchRoom matchId={matchId} viewerUserId={viewerUserId} />
        ) : stage.gameType === "penalty_clash" && !("board" in stage) && stage.projection.penaltyRound ? (
          <PenaltyClashStage
            projection={stage.projection.penaltyRound}
            mode={mode}
            viewerUserId={viewerUserId}
            playerLabels={playerNames}
            onSelectZone={onPenaltySelectZone}
            disabled={actionBusy}
          />
        ) : stage.gameType === "dice_race" && !("board" in stage) ? (
          <DiceRaceStage
            state={stage.state}
            playerNames={playerNames}
            mode={mode}
            activeUserId={viewerUserId}
            lastRollSummary={stage.lastRollSummary}
          />
        ) : stage.gameType === "drop_zone" && !("board" in stage) && isCoinPusherMatchState(stage.state) ? (
          <CoinPusherStage
            state={stage.state}
            viewerUserId={viewerUserId}
            readOnly={dropZoneReadOnly}
            lowData={mode === "low_data"}
            muted={mode === "full_broadcast" ? !derived.allowVisualEffects : lowDataMuted}
            profilesById={profilesById}
            onToggleMute={() => {
              if (mode === "full_broadcast") {
                setEffectsOptIn((prev) => !prev);
              } else {
                setLowDataMuted((prev) => !prev);
              }
            }}
            onToggleLowData={() => switchMode(mode === "low_data" ? "full_broadcast" : "low_data")}
            onDrop={(dropPosition, slotIndex) => onDropZoneDrop?.(dropPosition, slotIndex)}
            onAck={(simulationId) => onDropZoneAck?.(simulationId)}
            onReleaseComputer={() => onDropZoneReleaseComputer?.()}
            onOutcomeHold={setScoreHold}
          />
        ) : stage.gameType === "drop_zone" && !("board" in stage) ? (
          <p className="px-4 py-6 text-sm text-white/70">This Drop Zone table is from the older shelf and cannot be opened on the coin pusher.</p>
        ) : stage.gameType === "roll_and_drop" && !("board" in stage) ? (
          <DropZoneStage
            state={stage.state.deck}
            hybridBanner={{
              lastRoll: null,
              activeMultiplier: stage.state.activeMultiplier,
              dropsRemaining: stage.state.pendingDropsRemaining,
            }}
            playerNames={playerNames}
            mode={mode}
            activeUserId={viewerUserId}
          />
        ) : stage.gameType === "quiz_game_show" && !("board" in stage) ? (
          canUseQuizStudio(stage.view) ? (
            <QuizShowStudioHost
              view={stage.view}
              mode={mode}
              viewerUserId={viewerUserId}
              contestantNames={playerNames}
              profilesById={profilesById}
              secondsLeft={secondsLeft}
              audienceCount={audienceCount}
              actionBusy={actionBusy}
              muted={!derived.allowVisualEffects}
              onBuzz={onQuizBuzz}
              onSubmitOption={onQuizAnswer}
            />
          ) : (
            <QuizGameShowStage
              view={stage.view}
              contestantNames={playerNames}
              mode={mode}
              viewerUserId={viewerUserId}
            />
          )
        ) : stage.projection.activeQuestion ? (
          <div className="trc-card rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Round {stage.projection.round}</span>
              <span>
                {stage.projection.activeQuestion.answerRevealed
                  ? "Answer revealed"
                  : "Submissions open"}
              </span>
            </div>
            <p className="font-display text-base sm:text-lg font-bold text-white">
              {stage.projection.activeQuestion.prompt}
            </p>
            <ol className="grid gap-2 sm:grid-cols-2">
              {stage.projection.activeQuestion.options.map((opt, idx) => {
                const isAnswer =
                  stage.projection.activeQuestion?.answerRevealed &&
                  stage.projection.activeQuestion.correctIndex === idx;
                return (
                  <li
                    key={idx}
                    className={`rounded-xl border px-3 py-2 text-sm ${
                      isAnswer
                        ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-100 font-semibold"
                        : "border-white/10 bg-white/[0.03] text-zinc-200"
                    }`}
                  >
                    <span className="mr-2 font-mono text-xs text-zinc-400">
                      {String.fromCharCode(65 + idx)}.
                    </span>
                    {opt}
                  </li>
                );
              })}
            </ol>
            {stage.projection.activeQuestion.answerRevealed &&
              stage.projection.activeQuestion.explanation && (
                <p className="rounded-xl border border-emerald-400/25 bg-emerald-950/20 px-3 py-2 text-xs text-emerald-100">
                  {stage.projection.activeQuestion.explanation}
                </p>
              )}
            {stage.projection.lastRoundReveal && !stage.projection.activeQuestion.answerRevealed && (
              <div className="rounded-xl border border-emerald-400/25 bg-emerald-950/20 px-3 py-2 text-xs text-emerald-100 space-y-0.5">
                <p className="font-semibold">
                  Previous Q{stage.projection.lastRoundReveal.round} Answer:{" "}
                  <span className="text-white">{stage.projection.lastRoundReveal.correctOption}</span>
                </p>
                {stage.projection.lastRoundReveal.explanation ? (
                  <p className="text-[11px] text-emerald-200/85">
                    {stage.projection.lastRoundReveal.explanation}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        ) : (
          <EmptyState
            eyebrow="Stage"
            title={isCompleted ? "No active round" : "Waiting for the next round"}
            description={
              isCompleted
                ? "This match is finished. Use the scoreboard and verified timeline for the final record."
                : "The host has not opened the next round yet. Scores stay visible while you wait."
            }
          />
        )}
      </section>

      {/* Safe Sponsor Break Slot (blocked automatically during active questions & hidden picks) */}
      {derived.canShowSponsorSlot && sponsorBanner && (
        <aside className="rounded-2xl border border-[var(--trc-blue)]/35 bg-[var(--trc-blue)]/8 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="font-bold uppercase tracking-wider text-[var(--trc-blue)]">
              {sponsorBanner.tier === "principal" ? "Presenting Sponsor" : "Supporting Sponsor"} ·{" "}
              {sponsorBanner.sponsorName}
            </span>
            <p className="text-[var(--trc-ink)] mt-0.5">{sponsorBanner.headline}</p>
          </div>
          {sponsorBanner.ctaHref && (
            <a
              href={sponsorBanner.ctaHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--trc-blue)] font-semibold underline"
            >
              View sponsor
            </a>
          )}
        </aside>
      )}

      {coinPusherTable ? scoreboard : null}
      </>
      )}

      {/* Optional Tournament Bracket Progress */}
      {!stage.projection.broadcastPending && bracketNodes && bracketNodes.length > 0 && (
        <TournamentBracketView
          title="Tournament Bracket"
          nodes={bracketNodes}
          participantNames={playerNames}
          mode={mode}
        />
      )}

      {/* Compact Event Feed */}
      {timelineEvents.length > 0 && (
        <section className="trc-sheet rounded-2xl p-4 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">
            Verified Match Timeline ({timelineEvents.length})
          </h3>
          <ul className="trc-hairline-list text-xs text-[var(--trc-ink-muted)] max-h-48 overflow-y-auto">
            {timelineEvents
              .slice()
              .reverse()
              .slice(0, mode === "low_data" ? 8 : 20)
              .map((evt) => {
                const detail = dropZoneEventDetail(evt);
                return (
                <li
                  key={evt.eventId}
                  className="trc-hairline-item flex items-center justify-between gap-2 py-1.5"
                >
                  <span className="font-mono text-[var(--trc-ink)]">
                    #{evt.seq} · {evt.type}
                    {detail ? ` · ${detail}` : ""}
                  </span>
                  <span className="text-[11px] text-[var(--trc-ink-muted)]">
                    {new Date(evt.occurredAtMs).toISOString().slice(11, 19)} UTC
                  </span>
                </li>
                );
              })}
          </ul>
        </section>
      )}
    </div>
  );
}

