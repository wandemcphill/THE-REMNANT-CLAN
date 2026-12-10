"use client";

import type { SpectatorViewMode } from "@/lib/arena/projection";
import type { ProjectedGameShowView } from "@/lib/games/game-show";

export interface QuizGameShowStageProps {
  view: ProjectedGameShowView;
  contestantNames?: Record<string, string>;
  mode: SpectatorViewMode;
  viewerUserId?: string | null;
  onSubmitTurnOption?: (optionIndex: number) => void;
  onBuzz?: () => void;
  disabled?: boolean;
}

export function QuizGameShowStage({
  view,
  contestantNames = {},
  mode,
  viewerUserId,
  onSubmitTurnOption,
  onBuzz,
  disabled = false,
}: QuizGameShowStageProps) {
  const isLowData = mode === "low_data";
  const nameOf = (id: string) => contestantNames[id] || id.slice(0, 8);
  const canSubmitTurn =
    (view.phase === "turn_question" || view.phase === "final_duel") &&
    viewerUserId &&
    view.activeTurnUserId === viewerUserId &&
    Boolean(onSubmitTurnOption);
  const canAnswerBuzz =
    view.phase === "buzz_answering" &&
    viewerUserId &&
    view.activeBuzzerUserId === viewerUserId &&
    Boolean(onSubmitTurnOption);
  const canPressBuzzer =
    view.phase === "buzz_open" &&
    Boolean(viewerUserId) &&
    Boolean(onBuzz);

  return (
    <section
      aria-label="Quiz Game Show stage"
      className={`rounded-3xl border border-amber-400/25 ${
        isLowData ? "bg-black/80" : "bg-gradient-to-b from-zinc-900 to-black"
      } p-4 sm:p-5 space-y-4`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200/90">
        <span className="font-semibold uppercase tracking-wider">
          Quiz Game Show · Round {view.round} · {view.phase.replace(/_/g, " ")}
        </span>
        <span className="text-zinc-400">
          {view.remainingQuestionsCount} questions remaining
        </span>
      </div>

      <div className="grid gap-2 sm:grid-cols-5">
        {view.contestants.map((c) => {
          const isTurn = view.activeTurnUserId === c.userId;
          const isBuzzer = view.activeBuzzerUserId === c.userId;
          return (
            <div
              key={c.userId}
              className={`rounded-2xl border p-3 ${
                c.eliminated
                  ? "border-white/5 bg-white/[0.02] opacity-50"
                  : isTurn || isBuzzer
                  ? "border-amber-400 bg-amber-500/15"
                  : "border-white/10 bg-white/[0.04]"
              }`}
            >
              <div className="truncate text-xs font-bold text-white">{nameOf(c.userId)}</div>
              <div className="mt-1 font-mono text-lg font-bold text-amber-300">{c.score}</div>
              <div className="mt-1 text-[10px] uppercase tracking-wider text-zinc-400">
                {c.eliminated
                  ? "Eliminated"
                  : isBuzzer
                  ? "Buzzed In"
                  : isTurn
                  ? "On Turn"
                  : view.phase === "final_duel"
                  ? "Finalist"
                  : "Standing"}
              </div>
            </div>
          );
        })}
      </div>

      {view.currentQuestion ? (
        <div className="rounded-2xl border border-white/10 bg-black/50 p-4 space-y-3">
          <p className="text-sm font-semibold text-white">{view.currentQuestion.prompt}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {view.currentQuestion.options.map((opt, idx) => {
              const isCorrect =
                view.currentQuestion?.correctIndex !== undefined &&
                view.currentQuestion.correctIndex === idx;
              const selectable = Boolean(canSubmitTurn || canAnswerBuzz);
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={disabled || !selectable}
                  onClick={() => onSubmitTurnOption?.(idx)}
                  className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                    isCorrect
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-100"
                      : selectable
                      ? "border-amber-400/50 bg-amber-500/10 text-white hover:bg-amber-500/20"
                      : "border-white/10 bg-white/[0.03] text-zinc-300"
                  }`}
                >
                  <span className="mr-2 font-mono text-amber-300">{String.fromCharCode(65 + idx)}.</span>
                  {opt}
                </button>
              );
            })}
          </div>
          {view.currentQuestion.explanation ? (
            <p className="text-xs text-emerald-200/90">{view.currentQuestion.explanation}</p>
          ) : null}
        </div>
      ) : null}

      {canPressBuzzer ? (
        <button
          type="button"
          disabled={disabled}
          onClick={onBuzz}
          className="w-full rounded-2xl bg-rose-500 px-4 py-3 text-sm font-extrabold uppercase tracking-wider text-white hover:bg-rose-400 disabled:opacity-50"
        >
          Buzz To Steal
        </button>
      ) : null}

      {view.winnerId ? (
        <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-3 text-sm font-semibold text-emerald-100">
          Show Champion: {nameOf(view.winnerId)}
        </div>
      ) : null}
    </section>
  );
}
