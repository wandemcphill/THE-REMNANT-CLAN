"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  ListOrdered,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  X,
} from "lucide-react";
import { CheckersBoard2D } from "./CheckersBoard2D";
import { ScrabbleBoard } from "./ScrabbleBoard";
import { BoardSkinSelector } from "./BoardSkinSelector";
import { useBoardSkin } from "@/lib/board-games/use-board-skin";
import {
  buildCheckersReplayFrames,
  buildScrabbleReplayFrames,
  downloadTextFile,
  exportMatchNotation,
  type ExportNotationFormat,
  type ReplayMatchPayload,
} from "@/lib/board-games/replay-engine";
import { analyzeReplayPayload, type MoveQuality } from "@/lib/board-games/notation-analyzer";

interface MatchReplayModalProps {
  payload: ReplayMatchPayload;
  initialTab?: "timeline" | "analysis" | "export";
  onClose: () => void;
}

const QUALITY_BADGE: Record<MoveQuality, { label: string; cls: string }> = {
  brilliant: { label: "Brilliant", cls: "bg-emerald-500/20 text-emerald-300 border-emerald-400/40" },
  best: { label: "Best", cls: "bg-sky-500/20 text-sky-300 border-sky-400/40" },
  strong: { label: "Strong", cls: "bg-slate-500/20 text-slate-200 border-slate-400/30" },
  forced: { label: "Forced", cls: "bg-white/10 text-slate-300 border-white/15" },
  inaccuracy: { label: "Inaccuracy", cls: "bg-amber-500/20 text-amber-300 border-amber-400/40" },
  blunder: { label: "Blunder", cls: "bg-rose-500/20 text-rose-300 border-rose-400/40" },
};

export function MatchReplayModal({ payload, initialTab = "timeline", onClose }: MatchReplayModalProps) {
  const isCheckers = payload.game === "checkers";

  const checkersFrames = useMemo(() => (isCheckers ? buildCheckersReplayFrames(payload) : []), [isCheckers, payload]);
  const scrabbleFrames = useMemo(() => (!isCheckers ? buildScrabbleReplayFrames(payload) : []), [isCheckers, payload]);
  const analysis = useMemo(() => analyzeReplayPayload(payload), [payload]);

  const totalFrames = isCheckers ? checkersFrames.length : scrabbleFrames.length;
  const maxStep = Math.max(0, totalFrames - 1);

  const [step, setStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState<number>(1100);
  const [rightTab, setRightTab] = useState<"timeline" | "analysis" | "export">(initialTab);
  const [exportFormat, setExportFormat] = useState<ExportNotationFormat>(isCheckers ? "pdn_numeric" : "scrabble_pgn");
  const [copied, setCopied] = useState(false);
  const { skinId, setSkinId } = useBoardSkin();

  const exported = useMemo(() => exportMatchNotation(payload, exportFormat), [payload, exportFormat]);

  useEffect(() => {
    if (!isPlaying) return;
    if (step >= maxStep) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setStep((s) => {
        if (s + 1 >= maxStep) {
          setIsPlaying(false);
          return maxStep;
        }
        return s + 1;
      });
    }, speedMs);
    return () => window.clearTimeout(timer);
  }, [isPlaying, step, maxStep, speedMs]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setIsPlaying(false);
        setStep((s) => Math.max(0, s - 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setIsPlaying(false);
        setStep((s) => Math.min(maxStep, s + 1));
      } else if (e.key === "Home") {
        e.preventDefault();
        setIsPlaying(false);
        setStep(0);
      } else if (e.key === "End") {
        e.preventDefault();
        setIsPlaying(false);
        setStep(maxStep);
      } else if (e.key === " ") {
        e.preventDefault();
        setIsPlaying((prev) => {
          if (!prev && step >= maxStep) setStep(0);
          return !prev;
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [maxStep, onClose, step]);

  const handleCopyNotation = () => {
    navigator.clipboard?.writeText(exported.content).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadNotation = () => {
    downloadTextFile(exported.filename, exported.content, exported.mimeType);
  };

  const activeCheckersFrame = isCheckers ? checkersFrames[Math.min(step, maxStep)] : null;
  const activeScrabbleFrame = !isCheckers ? scrabbleFrames[Math.min(step, maxStep)] : null;
  const activeStepAnalysis = step > 0 ? analysis.steps[step - 1] ?? null : null;

  const evalScore = activeStepAnalysis?.evalAfter ?? 0;
  const p1AdvantagePct = Math.max(8, Math.min(92, Math.round(50 + evalScore * 0.42)));

  const darkName = payload.players.find((p) => p.role === "dark")?.name ?? payload.players[0]?.name ?? "Obsidian";
  const lightName = payload.players.find((p) => p.role === "light")?.name ?? payload.players[1]?.name ?? "Ivory";
  const leftSideLabel = isCheckers ? darkName : payload.players[0]?.name ?? "Player 1";
  const rightSideLabel = isCheckers ? lightName : payload.players[1]?.name ?? "Player 2";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/85 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Match Replay and Notation Export"
    >
      <div className="my-auto w-full max-w-5xl overflow-hidden rounded-2xl border border-white/15 bg-[#131820] shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0F131A] px-5 py-3.5">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Step-by-Step Replay &amp; Analysis · {isCheckers ? "Checkers / Draughts" : "Scrabble"}
            </h3>
            <p className="text-xs text-slate-400">
              {payload.players.map((p) => p.name).join(" vs ")} · {payload.ruleset.replace(/_/g, " ")} · Result{" "}
              <span className="font-mono text-[#D4A359]">{payload.resultCode}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <BoardSkinSelector skinId={skinId} onChange={setSkinId} />
            <button
              type="button"
              onClick={handleDownloadNotation}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#D4A359] px-3 py-1.5 text-xs font-semibold text-[#0C0F14] transition-colors hover:bg-[#E2B56E]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export {isCheckers ? "PDN / PGN" : "PGN"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close replay viewer"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-5 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-3.5">
            <div className="mx-auto max-w-[480px] space-y-1" aria-label="Engine evaluation meter">
              <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                <span className="max-w-[42%] truncate text-slate-200">{leftSideLabel}</span>
                <span className="tabular-nums text-[#D4A359]">
                  {evalScore === 0
                    ? "Eval 0.0 (Even)"
                    : evalScore > 0
                      ? `Eval +${(evalScore / 20).toFixed(1)}`
                      : `Eval ${(evalScore / 20).toFixed(1)}`}
                </span>
                <span className="max-w-[42%] truncate text-right text-slate-200">{rightSideLabel}</span>
              </div>
              <div className="flex h-2.5 w-full overflow-hidden rounded-full border border-white/15 bg-[#E5D3B3]/80">
                <div className="h-full bg-[#D4A359] transition-all duration-300" style={{ width: `${p1AdvantagePct}%` }} />
              </div>
            </div>

            {isCheckers && activeCheckersFrame ? (
              <div className="mx-auto max-w-[460px]">
                <CheckersBoard2D
                  board={activeCheckersFrame.board}
                  boardSize={activeCheckersFrame.boardSize}
                  selectedCoord={null}
                  legalMoves={[]}
                  lastMove={activeCheckersFrame.lastMove}
                  skinId={skinId}
                  canInteract={false}
                  onSquareClick={() => {}}
                />
              </div>
            ) : null}

            {!isCheckers && activeScrabbleFrame ? (
              <div className="mx-auto max-w-[480px]">
                <ScrabbleBoard
                  board={activeScrabbleFrame.board}
                  draftPlacements={[]}
                  lastTurnPlacements={activeScrabbleFrame.lastTurnPlacements}
                  skinId={skinId}
                  canInteract={false}
                  hasSelectedRackTile={false}
                  onCellClick={() => {}}
                />
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0B0E14] px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5 text-slate-200">
                {step === 0 ? (
                  <span>Starting position · Use Next or Play to step through the match</span>
                ) : isCheckers && activeCheckersFrame?.move ? (
                  <>
                    <strong className="font-mono text-[#D4A359]">Move #{activeCheckersFrame.move.turn}</strong>
                    <strong>{activeCheckersFrame.move.playerName}</strong>
                    <span className="font-mono text-emerald-300">{activeCheckersFrame.move.notation}</span>
                    {activeCheckersFrame.move.captured.length > 0 ? (
                      <span className="text-amber-300">({activeCheckersFrame.move.captured.length} captured)</span>
                    ) : null}
                    {activeCheckersFrame.move.promoted ? <span className="text-[#D4A359]">★ King</span> : null}
                  </>
                ) : !isCheckers && activeScrabbleFrame?.move ? (
                  <>
                    <strong className="font-mono text-[#D4A359]">Turn #{activeScrabbleFrame.move.turn}</strong>
                    <strong>{activeScrabbleFrame.move.playerName}</strong>
                    {activeScrabbleFrame.move.action === "play" ? (
                      <>
                        <span className="font-mono text-emerald-300">{activeScrabbleFrame.move.words.join(", ")}</span>
                        <span className="font-mono tabular-nums text-[#D4A359]">(+{activeScrabbleFrame.move.points})</span>
                      </>
                    ) : (
                      <span className="capitalize text-slate-300">{activeScrabbleFrame.move.action.replace(/_/g, " ")}</span>
                    )}
                  </>
                ) : null}

                {activeStepAnalysis ? (
                  <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${QUALITY_BADGE[activeStepAnalysis.quality].cls}`}>
                    {QUALITY_BADGE[activeStepAnalysis.quality].label}
                  </span>
                ) : null}
              </div>
              <span className="font-mono tabular-nums text-slate-400">
                Step {step} / {maxStep}
              </span>
            </div>

            <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#0F131A] p-3">
              <input
                type="range"
                min={0}
                max={maxStep}
                value={step}
                aria-label="Replay step timeline"
                onChange={(e) => {
                  setIsPlaying(false);
                  setStep(Number(e.target.value));
                }}
                className="w-full cursor-pointer accent-[#D4A359]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={step === 0}
                    onClick={() => {
                      setIsPlaying(false);
                      setStep(0);
                    }}
                    aria-label="First step"
                    className="rounded-lg bg-white/5 p-2 text-slate-200 hover:bg-white/10 disabled:opacity-35"
                  >
                    <SkipBack className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={step === 0}
                    onClick={() => {
                      setIsPlaying(false);
                      setStep((s) => Math.max(0, s - 1));
                    }}
                    aria-label="Previous step"
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/15 disabled:opacity-35"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> Prev
                  </button>
                  <button
                    type="button"
                    disabled={maxStep === 0}
                    onClick={() => {
                      if (!isPlaying && step >= maxStep) setStep(0);
                      setIsPlaying((p) => !p);
                    }}
                    aria-label={isPlaying ? "Pause replay" : "Play replay"}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4A359] px-3.5 py-1.5 text-xs font-semibold text-[#0C0F14] hover:bg-[#E2B56E] disabled:opacity-35"
                  >
                    {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    <span>{isPlaying ? "Pause" : "Play"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={step >= maxStep}
                    onClick={() => {
                      setIsPlaying(false);
                      setStep((s) => Math.min(maxStep, s + 1));
                    }}
                    aria-label="Next step"
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/15 disabled:opacity-35"
                  >
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={step >= maxStep}
                    onClick={() => {
                      setIsPlaying(false);
                      setStep(maxStep);
                    }}
                    aria-label="Last step"
                    className="rounded-lg bg-white/5 p-2 text-slate-200 hover:bg-white/10 disabled:opacity-35"
                  >
                    <SkipForward className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-center gap-1 text-[11px]">
                  {[
                    { label: "0.5×", ms: 1900 },
                    { label: "1×", ms: 1100 },
                    { label: "2×", ms: 550 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setSpeedMs(opt.ms)}
                      className={`rounded-md px-2 py-1 font-mono transition-colors ${
                        speedMs === opt.ms ? "bg-[#D4A359]/25 text-[#F2D399]" : "bg-white/5 text-slate-400 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-3.5">
            {isCheckers && activeCheckersFrame ? (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-white/10 bg-[#0B0E14] p-3">
                  <div className="flex items-center justify-between gap-1">
                    <p className="truncate text-xs font-semibold text-white">{darkName}</p>
                    <span className="font-mono text-[10px] tabular-nums text-emerald-300">
                      {analysis.playerAccuracy[darkName] ?? 100}%
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">Obsidian (Black)</p>
                  <div className="mt-2 flex items-center justify-between font-mono text-xs tabular-nums">
                    <span className="text-slate-300">Pieces {activeCheckersFrame.darkPieces}</span>
                    <span className="text-[#D4A359]">K {activeCheckersFrame.darkKings}</span>
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0B0E14] p-3">
                  <div className="flex items-center justify-between gap-1">
                    <p className="truncate text-xs font-semibold text-white">{lightName}</p>
                    <span className="font-mono text-[10px] tabular-nums text-emerald-300">
                      {analysis.playerAccuracy[lightName] ?? 100}%
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">Ivory (White)</p>
                  <div className="mt-2 flex items-center justify-between font-mono text-xs tabular-nums">
                    <span className="text-slate-300">Pieces {activeCheckersFrame.lightPieces}</span>
                    <span className="text-[#D4A359]">K {activeCheckersFrame.lightKings}</span>
                  </div>
                </div>
              </div>
            ) : !isCheckers && activeScrabbleFrame ? (
              <div className="grid grid-cols-2 gap-2.5">
                {payload.players.map((p) => (
                  <div key={p.id} className="rounded-xl border border-white/10 bg-[#0B0E14] p-3">
                    <div className="flex items-center justify-between gap-1">
                      <p className="truncate text-xs font-semibold text-white">{p.name}</p>
                      <span className="font-mono text-[10px] tabular-nums text-emerald-300">
                        {analysis.playerAccuracy[p.name] ?? 100}%
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">Score at Step {step}</p>
                    <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#D4A359]">
                      {activeScrabbleFrame.scores[p.name] ?? 0}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-[#0B0E14] p-1">
              {[
                { id: "timeline" as const, icon: ListOrdered, label: "Timeline" },
                { id: "analysis" as const, icon: Activity, label: "Analysis" },
                { id: "export" as const, icon: FileCode2, label: "PGN / Export" },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setRightTab(t.id)}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors ${
                      rightTab === t.id ? "bg-[#D4A359] text-[#0C0F14]" : "text-slate-300 hover:text-white"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {rightTab === "timeline" ? (
              <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0B0E14]">
                <div className="max-h-[340px] divide-y divide-white/5 overflow-y-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setStep(0);
                    }}
                    className={`flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs transition-colors ${
                      step === 0 ? "bg-[#D4A359]/15 text-white" : "text-slate-400 hover:bg-white/5"
                    }`}
                  >
                    <span className="font-mono">Step 0</span>
                    <span>Opening Board Setup</span>
                  </button>

                  {isCheckers
                    ? checkersFrames.slice(1).map((frame) => {
                        const stAn = analysis.steps[frame.stepIndex - 1];
                        return (
                          <button
                            key={frame.stepIndex}
                            type="button"
                            onClick={() => {
                              setIsPlaying(false);
                              setStep(frame.stepIndex);
                            }}
                            className={`flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs transition-colors ${
                              step === frame.stepIndex ? "bg-[#D4A359]/15 text-white" : "text-slate-300 hover:bg-white/5"
                            }`}
                          >
                            <div className="truncate">
                              <span className="mr-2 font-mono text-slate-500">#{frame.move?.turn}</span>
                              <span className="font-medium">{frame.move?.playerName}</span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {stAn ? (
                                <span className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${QUALITY_BADGE[stAn.quality].cls}`}>
                                  {QUALITY_BADGE[stAn.quality].label}
                                </span>
                              ) : null}
                              <span className="font-mono text-[#D4A359]">
                                {frame.move?.notation}
                                {frame.move?.promoted ? " ★" : ""}
                              </span>
                            </div>
                          </button>
                        );
                      })
                    : scrabbleFrames.slice(1).map((frame) => {
                        const stAn = analysis.steps[frame.stepIndex - 1];
                        return (
                          <button
                            key={frame.stepIndex}
                            type="button"
                            onClick={() => {
                              setIsPlaying(false);
                              setStep(frame.stepIndex);
                            }}
                            className={`flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs transition-colors ${
                              step === frame.stepIndex ? "bg-[#D4A359]/15 text-white" : "text-slate-300 hover:bg-white/5"
                            }`}
                          >
                            <div className="truncate">
                              <span className="mr-2 font-mono text-slate-500">#{frame.move?.turn}</span>
                              <span className="font-medium">{frame.move?.playerName}</span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {stAn ? (
                                <span className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${QUALITY_BADGE[stAn.quality].cls}`}>
                                  {QUALITY_BADGE[stAn.quality].label}
                                </span>
                              ) : null}
                              <span className="font-mono tabular-nums text-[#D4A359]">
                                {frame.move?.action === "play"
                                  ? `${frame.move.words.join(", ")} (+${frame.move.points})`
                                  : frame.move?.action.replace(/_/g, " ")}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                </div>
              </div>
            ) : null}

            {rightTab === "analysis" ? (
              <div className="space-y-3 rounded-xl border border-white/10 bg-[#0B0E14] p-3.5">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-emerald-500/20 bg-[#131820] p-2">
                    <p className="text-[10px] text-slate-400">Brilliant</p>
                    <p className="font-mono text-base font-bold tabular-nums text-emerald-300">{analysis.brilliantCount}</p>
                  </div>
                  <div className="rounded-lg border border-amber-500/20 bg-[#131820] p-2">
                    <p className="text-[10px] text-slate-400">Inaccuracies</p>
                    <p className="font-mono text-base font-bold tabular-nums text-amber-300">{analysis.inaccuracyCount}</p>
                  </div>
                  <div className="rounded-lg border border-rose-500/20 bg-[#131820] p-2">
                    <p className="text-[10px] text-slate-400">Blunders</p>
                    <p className="font-mono text-base font-bold tabular-nums text-rose-300">{analysis.blunderCount}</p>
                  </div>
                </div>

                {activeStepAnalysis ? (
                  <div className="space-y-2 rounded-lg border border-[#D4A359]/30 bg-[#131820] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                        <Sparkles className="h-3.5 w-3.5 text-[#D4A359]" />
                        Move #{activeStepAnalysis.stepIndex} · {activeStepAnalysis.playedNotation}
                      </span>
                      <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${QUALITY_BADGE[activeStepAnalysis.quality].cls}`}>
                        {QUALITY_BADGE[activeStepAnalysis.quality].label}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300">{activeStepAnalysis.coachingNote}</p>
                    {activeStepAnalysis.bestMoveNotation && activeStepAnalysis.bestMoveNotation !== activeStepAnalysis.playedNotation ? (
                      <p className="font-mono text-[11px] text-sky-300">Engine Best Line: {activeStepAnalysis.bestMoveNotation}</p>
                    ) : null}
                  </div>
                ) : (
                  <div className="rounded-lg border border-white/10 bg-[#131820] p-3 text-xs text-slate-400">
                    Step forward or click any analyzed move below to inspect engine recommendations.
                  </div>
                )}

                <div className="max-h-[165px] space-y-1.5 overflow-y-auto pr-1">
                  {analysis.steps.map((st) => (
                    <button
                      key={st.stepIndex}
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        setStep(st.stepIndex);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] transition-colors ${
                        step === st.stepIndex ? "bg-[#D4A359]/20 text-white" : "bg-white/5 text-slate-300 hover:bg-white/10"
                      }`}
                    >
                      <span className="truncate">
                        <strong className="mr-1.5 font-mono text-slate-400">#{st.stepIndex}</strong>
                        {st.playedNotation}
                      </span>
                      <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-semibold ${QUALITY_BADGE[st.quality].cls}`}>
                        {QUALITY_BADGE[st.quality].label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {rightTab === "export" ? (
              <div className="space-y-3 rounded-xl border border-white/10 bg-[#0B0E14] p-3.5">
                <div className="grid grid-cols-2 gap-1.5">
                  {isCheckers ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setExportFormat("pdn_numeric")}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                          exportFormat === "pdn_numeric"
                            ? "border-[#D4A359]/60 bg-[#D4A359]/20 text-[#F2D399]"
                            : "border-white/10 bg-white/5 text-slate-300 hover:text-white"
                        }`}
                      >
                        Standard PDN (.pdn)
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportFormat("pgn_algebraic")}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                          exportFormat === "pgn_algebraic"
                            ? "border-[#D4A359]/60 bg-[#D4A359]/20 text-[#F2D399]"
                            : "border-white/10 bg-white/5 text-slate-300 hover:text-white"
                        }`}
                      >
                        Algebraic PGN (.pgn)
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setExportFormat("scrabble_pgn")}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                          exportFormat === "scrabble_pgn"
                            ? "border-[#D4A359]/60 bg-[#D4A359]/20 text-[#F2D399]"
                            : "border-white/10 bg-white/5 text-slate-300 hover:text-white"
                        }`}
                      >
                        Scrabble PGN (.pgn)
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportFormat("scrabble_gcg")}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                          exportFormat === "scrabble_gcg"
                            ? "border-[#D4A359]/60 bg-[#D4A359]/20 text-[#F2D399]"
                            : "border-white/10 bg-white/5 text-slate-300 hover:text-white"
                        }`}
                      >
                        Standard GCG (.gcg)
                      </button>
                    </>
                  )}
                </div>

                <pre
                  aria-label="Exported match notation preview"
                  className="max-h-[210px] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-white/10 bg-[#080A0F] p-3 font-mono text-[11px] leading-relaxed text-slate-200"
                >
                  {exported.content}
                </pre>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleCopyNotation}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-white/15"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? "Copied!" : "Copy Notation"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadNotation}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#D4A359] px-3 py-2 text-xs font-semibold text-[#0C0F14] transition-colors hover:bg-[#E2B56E]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download File</span>
                  </button>
                </div>
                {!isCheckers ? (
                  <p className="text-[11px] text-slate-500">
                    Private Scrabble racks are strictly omitted from all exported transcripts.
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
