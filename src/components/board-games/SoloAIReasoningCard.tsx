"use client";

import { useEffect, useState } from "react";
import { Brain, ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import type { AIDifficulty } from "@/lib/games/checkers/ai-types";
import type { AIReasoningReport } from "@/lib/games/checkers/ai-reasoning";

interface SoloAIReasoningCardProps {
  reports: AIReasoningReport[];
  difficulty: AIDifficulty;
  aiThinking: boolean;
}

export function SoloAIReasoningCard({ reports, difficulty, aiThinking }: SoloAIReasoningCardProps) {
  const [expanded, setExpanded] = useState(true);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (reports.length > 0) setSelectedIndex(reports.length - 1);
    else setSelectedIndex(0);
  }, [reports.length]);

  const activeReport = reports.length > 0 ? reports[Math.min(selectedIndex, reports.length - 1)] : null;
  const evalColorClass =
    activeReport?.evalTone === "positive"
      ? "text-emerald-400"
      : activeReport?.evalTone === "caution"
        ? "text-amber-300"
        : "text-[#D4A359]";

  const difficultyLabel = difficulty.charAt(0).toUpperCase() + difficulty.slice(1);

  return (
    <section
      aria-label="Solo AI Strategic Reasoning"
      data-testid="solo-ai-reasoning-card"
      className="overflow-hidden rounded-xl border border-[#D4A359]/30 bg-[#131820]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Brain className="h-4 w-4 shrink-0 text-[#D4A359]" />
          <div className="min-w-0">
            <h3 className="truncate text-xs font-semibold text-white">AI Strategic Reasoning</h3>
            <p className="truncate text-[11px] text-slate-400">Solo Coach · {difficultyLabel} Engine</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-label={expanded ? "Collapse AI reasoning" : "Expand AI reasoning"}
          className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white/5 px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <span>{expanded ? "Hide" : "Show"}</span>
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {expanded ? (
        <div className="space-y-3 p-4">
          {aiThinking ? (
            <p className="text-xs font-medium text-[#D4A359]">Evaluating candidate moves and board position…</p>
          ) : null}

          {!activeReport ? (
            <p className="text-xs leading-relaxed text-slate-400">
              Make your opening move — TRC AI will break down its strategic reasoning and evaluation after taking its turn.
            </p>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-[11px] tabular-nums text-slate-400">
                    Turn #{activeReport.turnNumber}
                    {reports.length > 1 ? ` · ${selectedIndex + 1} of ${reports.length}` : ""}
                  </p>
                  <p data-testid="ai-reasoning-move-label" className="mt-0.5 truncate text-sm font-semibold text-white">
                    {activeReport.moveLabel}
                  </p>
                </div>

                {reports.length > 1 ? (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={selectedIndex <= 0}
                      onClick={() => setSelectedIndex((i) => Math.max(0, i - 1))}
                      aria-label="Previous AI turn explanation"
                      className="rounded-md bg-white/5 p-1 text-slate-300 transition-colors hover:bg-white/10 disabled:opacity-30"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={selectedIndex >= reports.length - 1}
                      onClick={() => setSelectedIndex((i) => Math.min(reports.length - 1, i + 1))}
                      aria-label="Next AI turn explanation"
                      className="rounded-md bg-white/5 p-1 text-slate-300 transition-colors hover:bg-white/10 disabled:opacity-30"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2">
                <span className="shrink-0 text-[11px] text-slate-400">Evaluation</span>
                <div className="flex min-w-0 items-baseline justify-end gap-1.5">
                  <span data-testid="ai-reasoning-eval" className={`whitespace-nowrap font-mono text-sm font-bold tabular-nums ${evalColorClass}`}>
                    {activeReport.evalValue}
                  </span>
                  <span className="truncate text-[11px] text-slate-400">· {activeReport.evalLabel}</span>
                </div>
              </div>

              <p data-testid="ai-reasoning-summary" className="text-xs leading-relaxed text-slate-200">
                {activeReport.summary}
              </p>

              <div className="grid grid-cols-2 gap-2.5 border-t border-white/10 pt-2">
                {activeReport.factors.map((factor) => (
                  <div key={factor.label} className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wider text-slate-500">{factor.label}</p>
                    <p
                      className={`mt-0.5 truncate text-xs font-medium tabular-nums ${
                        factor.tone === "positive"
                          ? "text-emerald-300"
                          : factor.tone === "negative"
                            ? "text-rose-300"
                            : "text-slate-200"
                      }`}
                    >
                      {factor.value}
                    </p>
                  </div>
                ))}
              </div>

              {activeReport.alternative ? (
                <p className="border-t border-white/10 pt-2 font-mono text-[11px] leading-snug tabular-nums text-slate-400">
                  {activeReport.alternative}
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
