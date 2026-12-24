"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Flame,
  Layers,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  QUIZ_PACK_CATALOG,
  TOTAL_QUIZ_PACK_QUESTIONS,
} from "@/lib/quiz-packs/catalog";
import type {
  QuizPackDifficulty,
  QuizPackId,
  QuizPackMetadata,
} from "@/lib/quiz-packs/types";
import { StatusBanner } from "@/components/ui/StatePrimitives";
import { QuizPackStickerCover } from "@/components/quizzes/QuizPackStickerCover";
import { useLiveGamePresence } from "@/components/games/LiveGamePresence";

interface PracticeQuestionClient {
  id: string;
  order: number;
  packId: QuizPackId;
  packTitle: string;
  subcategory: string;
  difficulty: QuizPackDifficulty;
  prompt: string;
  options: [string, string, string, string];
  familyId: string;
}

interface AnswerOutcome {
  selectedIndex: number;
  isCorrect: boolean;
  correctIndex: number;
  explanation: string;
  source: string;
  pointsAwarded: number;
}

const FIELD_GROUPS: readonly ("All Fields" | QuizPackMetadata["fieldGroup"])[] = [
  "All Fields",
  "Faith & Community",
  "Nigeria & Culture",
  "STEM & Computing",
  "Humanities & World",
  "Business, Law & Sports",
];

const ROUND_LENGTHS = [5, 10, 20, 30, 50] as const;
const QUESTION_SECONDS = 25;

export function QuizPackPracticeStudio() {
  const [selectedPack, setSelectedPack] = useState<QuizPackId | "all_mixed">("all_mixed");
  const [fieldGroup, setFieldGroup] = useState<"All Fields" | QuizPackMetadata["fieldGroup"]>(
    "All Fields",
  );
  const [packSearch, setPackSearch] = useState("");
  const [difficulty, setDifficulty] = useState<QuizPackDifficulty | "mixed">("mixed");
  const [roundCount, setRoundCount] = useState<number>(10);
  const [timerEnabled, setTimerEnabled] = useState<boolean>(true);

  const [busy, setBusy] = useState(false);
  const [grading, setGrading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [practiceToken, setPracticeToken] = useState<string | null>(null);
  const [activePackTitle, setActivePackTitle] = useState<string>("");
  const [questions, setQuestions] = useState<PracticeQuestionClient[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [outcomes, setOutcomes] = useState<Record<string, AnswerOutcome>>({});
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(QUESTION_SECONDS);
  const [completed, setCompleted] = useState(false);

  const seenFamilyIdsRef = useRef<Set<string>>(new Set());

  const filteredPacks = useMemo(() => {
    const q = packSearch.trim().toLowerCase();
    return QUIZ_PACK_CATALOG.filter((pack) => {
      if (fieldGroup !== "All Fields" && pack.fieldGroup !== fieldGroup) return false;
      if (!q) return true;
      return (
        pack.title.toLowerCase().includes(q) ||
        pack.badge.toLowerCase().includes(q) ||
        pack.description.toLowerCase().includes(q) ||
        pack.subcategories.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [fieldGroup, packSearch]);

  const currentQuestion = questions[currentIndex] ?? null;
  useLiveGamePresence("practice-studio", Boolean(practiceToken && !completed && currentQuestion));
  const currentOutcome = currentQuestion ? outcomes[currentQuestion.id] ?? null : null;

  const startRound = useCallback(
    async (overridePack?: QuizPackId | "all_mixed") => {
      const targetPack = overridePack ?? selectedPack;
      if (overridePack) setSelectedPack(overridePack);
      setBusy(true);
      setErrorMsg(null);
      try {
        const res = await fetch("/api/quizzes/practice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "start",
            packId: targetPack,
            difficulty,
            count: roundCount,
            excludeFamilyIds: Array.from(seenFamilyIdsRef.current).slice(-400),
          }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          practiceToken?: string;
          packTitle?: string;
          questions?: PracticeQuestionClient[];
        } | null;

        if (!res.ok || !data?.ok || !data.practiceToken || !Array.isArray(data.questions)) {
          setErrorMsg(data?.error || "Could not load quiz questions right now.");
          return;
        }

        for (const q of data.questions) {
          seenFamilyIdsRef.current.add(q.familyId);
        }

        setPracticeToken(data.practiceToken);
        setActivePackTitle(data.packTitle || "TRC Multi-Field Quiz");
        setQuestions(data.questions);
        setCurrentIndex(0);
        setOutcomes({});
        setScore(0);
        setStreak(0);
        setBestStreak(0);
        setSecondsLeft(QUESTION_SECONDS);
        setCompleted(false);
      } catch {
        setErrorMsg("Network error while loading questions from the pack engine.");
      } finally {
        setBusy(false);
      }
    },
    [difficulty, roundCount, selectedPack],
  );

  const submitAnswer = useCallback(
    async (selectedIdx: number) => {
      if (!practiceToken || !currentQuestion || currentOutcome || grading) return;
      setGrading(true);
      setErrorMsg(null);
      try {
        const res = await fetch("/api/quizzes/practice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "answer",
            practiceToken,
            questionId: currentQuestion.id,
            selectedIndex: selectedIdx,
          }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          isCorrect?: boolean;
          correctIndex?: number;
          explanation?: string;
          source?: string;
          pointsAwarded?: number;
        } | null;

        if (!res.ok || !data?.ok || typeof data.correctIndex !== "number") {
          setErrorMsg(data?.error || "Could not verify answer. Try starting a fresh round.");
          return;
        }

        const isCorrect = Boolean(data.isCorrect);
        const nextStreak = isCorrect ? streak + 1 : 0;
        const streakBonus = isCorrect && nextStreak >= 3 ? 5 : 0;
        const totalPoints = (data.pointsAwarded ?? 0) + streakBonus;

        setOutcomes((prev) => ({
          ...prev,
          [currentQuestion.id]: {
            selectedIndex: selectedIdx,
            isCorrect,
            correctIndex: data.correctIndex as number,
            explanation: data.explanation ?? "",
            source: data.source ?? "TRC Verified Knowledge Bank",
            pointsAwarded: totalPoints,
          },
        }));
        setScore((s) => s + totalPoints);
        setStreak(nextStreak);
        setBestStreak((b) => Math.max(b, nextStreak));
      } catch {
        setErrorMsg("Network error while grading your answer.");
      } finally {
        setGrading(false);
      }
    },
    [currentOutcome, currentQuestion, grading, practiceToken, streak],
  );

  const advanceQuestion = useCallback(() => {
    if (currentIndex + 1 >= questions.length) {
      setCompleted(true);
      return;
    }
    setCurrentIndex((i) => i + 1);
    setSecondsLeft(QUESTION_SECONDS);
  }, [currentIndex, questions.length]);

  // Countdown timer during active un-answered practice question
  useEffect(() => {
    if (!timerEnabled || !currentQuestion || currentOutcome || completed || grading) return;
    if (secondsLeft <= 0) {
      // Auto-reveal timeout as incorrect (option -1 doesn't pass server validator, so pick an un-matched state locally via timeout notice or disable)
      return;
    }
    const id = window.setInterval(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [completed, currentOutcome, currentQuestion, grading, secondsLeft, timerEnabled]);

  // Keyboard shortcuts for active solo practice (safely ignoring Ctrl/Meta/Alt combos)
  useEffect(() => {
    if (!currentQuestion || completed) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (currentOutcome) {
        if (e.key === "Enter" || e.key === "ArrowRight" || e.key === " ") {
          e.preventDefault();
          advanceQuestion();
        }
        return;
      }

      const map: Record<string, number> = {
        a: 0,
        "1": 0,
        b: 1,
        "2": 1,
        c: 2,
        "3": 2,
        d: 3,
        "4": 3,
      };
      const idx = map[e.key.toLowerCase()];
      if (idx !== undefined) {
        void submitAnswer(idx);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [advanceQuestion, completed, currentOutcome, currentQuestion, submitAnswer]);

  const correctCount = useMemo(
    () => Object.values(outcomes).filter((o) => o.isCorrect).length,
    [outcomes],
  );

  const accuracyPct =
    questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;

  return (
    <section className="trc-sheet trc-texture-studio rounded-2xl p-5 sm:p-7 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-1.5">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5" /> Multi-Field Solo Practice &amp; Question Library
          </div>
          <h2 className="text-xl sm:text-2xl font-display font-bold text-[var(--trc-ink)]">
            {TOTAL_QUIZ_PACK_QUESTIONS.toLocaleString("en-US")}+ Addressable Question Variations Across{" "}
            {QUIZ_PACK_CATALOG.length} Fields
          </h2>
          <p className="text-xs sm:text-sm text-[var(--trc-ink-muted)] leading-relaxed">
            Train across Bible &amp; Scripture, Naija Heritage, Lagos history, football, Afrobeats, Nollywood,
            Mathematics, Chemistry, Astronomy, Biology, Geography, African History, Computing, Literature,
            Arts, Finance, Law and Sports. Shared facts travel across related subjects, while repeated
            prompt-and-answer pairs are filtered from a round. Counts describe generated variations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void startRound("all_mixed")}
            className="trc-btn-primary inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-xs cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            <span>{busy ? "Loading Pack..." : "Quick Play Mixed Mega Pack"}</span>
          </button>
          {questions.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setQuestions([]);
                setPracticeToken(null);
                setCompleted(false);
                setErrorMsg(null);
              }}
              className="trc-btn-quiet inline-flex min-h-11 items-center gap-1.5 px-3 text-xs cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5" /> Browse All 18 Packs
            </button>
          ) : null}
        </div>
      </div>

      {errorMsg ? (
        <StatusBanner tone="error" title="Practice pack error" message={errorMsg} />
      ) : null}

      {/* Active Solo Quiz Runner */}
      {questions.length > 0 && !completed && currentQuestion ? (
        <div className="rounded-2xl border border-[var(--trc-border-strong)] bg-[var(--trc-surface-elevated)] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[var(--trc-flame)]/40 bg-[var(--trc-flame)]/12 px-3 py-0.5 font-extrabold text-[var(--trc-flame)]">
                {activePackTitle}
              </span>
              <span className="rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface)] px-2.5 py-0.5 font-bold uppercase text-[10px] text-[var(--trc-ink-soft)]">
                {currentQuestion.packTitle} · {currentQuestion.difficulty}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 font-bold tabular-nums">
              <span className="inline-flex items-center gap-1 text-[var(--trc-mint)]">
                <Award className="h-3.5 w-3.5" /> {score} pts
              </span>
              <span className="inline-flex items-center gap-1 text-[var(--trc-flame)]">
                <Flame className="h-3.5 w-3.5" /> Streak {streak}
              </span>
              {timerEnabled ? (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 ${
                    secondsLeft <= 5 && !currentOutcome
                      ? "bg-rose-500/20 text-rose-300"
                      : "bg-[var(--trc-surface)] text-[var(--trc-ink)]"
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" /> {secondsLeft}s
                </span>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-[var(--trc-ink-muted)]">
              <span>
                Question {currentIndex + 1} of {questions.length}
              </span>
              <span>Keys A–D or 1–4</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--trc-surface)]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[var(--trc-flame)] to-[var(--trc-mint)] transition-all duration-300"
                style={{
                  width: `${Math.round(((currentIndex + 1) / questions.length) * 100)}%`,
                }}
              />
            </div>
          </div>

          <h3 className="text-lg sm:text-xl font-display font-bold text-[var(--trc-ink)] leading-snug">
            {currentQuestion.prompt}
          </h3>

          {timerEnabled && secondsLeft === 0 && !currentOutcome ? (
            <StatusBanner
              tone="warning"
              title="Time is up"
              message="Select any option to reveal the verified explanation and move to the next question."
            />
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {currentQuestion.options.map((opt, idx) => {
              const letter = ["A", "B", "C", "D"][idx];
              const isPicked = currentOutcome?.selectedIndex === idx;
              const isRight = currentOutcome?.correctIndex === idx;

              let style =
                "border-[var(--trc-border)] bg-[var(--trc-surface)] text-[var(--trc-ink)] hover:border-[var(--trc-flame)]/60";
              if (currentOutcome) {
                if (isRight) {
                  style = "border-[var(--trc-mint)] bg-emerald-500/20 text-[var(--trc-ink)]";
                } else if (isPicked && !currentOutcome.isCorrect) {
                  style = "border-rose-400 bg-rose-500/20 text-[var(--trc-ink)]";
                } else {
                  style = "border-[var(--trc-border)] bg-[var(--trc-surface)] text-[var(--trc-ink-muted)] opacity-70";
                }
              }

              return (
                <button
                  key={`${currentQuestion.id}-${idx}`}
                  type="button"
                  disabled={Boolean(currentOutcome) || grading}
                  onClick={() => void submitAnswer(idx)}
                  className={`flex min-h-12 items-center gap-3 rounded-xl border p-3.5 text-left text-xs sm:text-sm font-bold transition cursor-pointer disabled:cursor-default ${style}`}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--trc-flame)]/35 bg-[var(--trc-flame)]/12 text-xs font-black text-[var(--trc-flame)]">
                    {letter}
                  </span>
                  <span className="flex-1">{opt}</span>
                  {currentOutcome && isRight ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--trc-mint)]" />
                  ) : null}
                  {currentOutcome && isPicked && !currentOutcome.isCorrect ? (
                    <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                  ) : null}
                </button>
              );
            })}
          </div>

          {currentOutcome ? (
            <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 text-xs">
                <p
                  className={`font-extrabold ${
                    currentOutcome.isCorrect ? "text-[var(--trc-mint)]" : "text-rose-400"
                  }`}
                >
                  {currentOutcome.isCorrect
                    ? `Correct! +${currentOutcome.pointsAwarded} pts`
                    : `Not quite — Correct answer: ${["A", "B", "C", "D"][currentOutcome.correctIndex]}`}
                </p>
                <p className="text-[var(--trc-ink-soft)] leading-relaxed">
                  {currentOutcome.explanation}
                </p>
              </div>
              <button
                type="button"
                onClick={advanceQuestion}
                className="trc-btn-primary inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl px-5 text-xs cursor-pointer"
              >
                {currentIndex + 1 >= questions.length ? "Finish Round" : "Next Question"}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Completed Solo Round Summary */}
      {completed ? (
        <div className="rounded-2xl border border-[var(--trc-mint)]/40 bg-[var(--trc-surface-elevated)] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="trc-eyebrow">Round Complete</div>
              <h3 className="mt-1 text-xl font-display font-bold text-[var(--trc-ink)]">
                {activePackTitle}
              </h3>
            </div>
            <span className="rounded-full border border-[var(--trc-mint)]/45 bg-[var(--trc-mint)]/15 px-4 py-1 text-sm font-black text-[var(--trc-mint)] tabular-nums">
              {accuracyPct}% Accuracy
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] p-3.5">
              <div className="text-[11px] font-bold uppercase text-[var(--trc-ink-muted)]">
                Score
              </div>
              <div className="mt-1 text-xl font-display font-black text-[var(--trc-flame)] tabular-nums">
                {score}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] p-3.5">
              <div className="text-[11px] font-bold uppercase text-[var(--trc-ink-muted)]">
                Correct
              </div>
              <div className="mt-1 text-xl font-display font-black text-[var(--trc-mint)] tabular-nums">
                {correctCount} / {questions.length}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] p-3.5">
              <div className="text-[11px] font-bold uppercase text-[var(--trc-ink-muted)]">
                Best Streak
              </div>
              <div className="mt-1 text-xl font-display font-black text-[var(--trc-ink)] tabular-nums">
                {bestStreak}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void startRound(selectedPack)}
              className="trc-btn-primary inline-flex min-h-11 items-center gap-2 rounded-xl px-5 text-xs cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{busy ? "Loading..." : "Play Fresh Round (Unseen Questions)"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setQuestions([]);
                setCompleted(false);
              }}
              className="trc-btn-quiet inline-flex min-h-11 items-center gap-2 px-4 text-xs cursor-pointer"
            >
              Choose Another Field
            </button>
          </div>
        </div>
      ) : null}

      {/* Pack Configuration & 18-Field Browser */}
      {questions.length === 0 ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-4">
            <div className="md:col-span-5 relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--trc-ink-muted)]" />
              <input
                type="search"
                value={packSearch}
                onChange={(e) => setPackSearch(e.target.value)}
                placeholder="Search 18 fields (Bible, Math, Chemistry, Naija, Coding...)"
                aria-label="Search quiz question packs"
                className="trc-field pl-9 text-xs"
              />
            </div>

            <div className="md:col-span-3">
              <select
                value={difficulty}
                onChange={(e) =>
                  setDifficulty(e.target.value as QuizPackDifficulty | "mixed")
                }
                aria-label="Question difficulty"
                className="trc-field text-xs font-bold"
              >
                <option value="mixed">Difficulty: Mixed (All)</option>
                <option value="easy">Difficulty: Easy</option>
                <option value="medium">Difficulty: Medium</option>
                <option value="hard">Difficulty: Hard</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                value={roundCount}
                onChange={(e) => setRoundCount(Number(e.target.value))}
                aria-label="Questions per round"
                className="trc-field text-xs font-bold"
              >
                {ROUND_LENGTHS.map((len) => (
                  <option key={len} value={len}>
                    {len} Questions
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2 flex items-center">
              <button
                type="button"
                onClick={() => setTimerEnabled((t) => !t)}
                className={`w-full min-h-11 rounded-xl border px-3 text-xs font-bold transition cursor-pointer ${
                  timerEnabled
                    ? "border-[var(--trc-mint)]/50 bg-[var(--trc-mint)]/12 text-[var(--trc-mint)]"
                    : "border-[var(--trc-border)] bg-[var(--trc-surface)] text-[var(--trc-ink-muted)]"
                }`}
              >
                Timer: {timerEnabled ? `${QUESTION_SECONDS}s` : "Off"}
              </button>
            </div>
          </div>

          <div className="trc-chip-row" role="tablist" aria-label="Filter packs by field group">
            {FIELD_GROUPS.map((grp) => (
              <button
                key={grp}
                type="button"
                role="tab"
                aria-selected={fieldGroup === grp}
                onClick={() => setFieldGroup(grp)}
                className={`inline-flex min-h-10 items-center rounded-xl border px-3.5 text-xs font-extrabold transition cursor-pointer ${
                  fieldGroup === grp
                    ? "border-[var(--trc-flame)] bg-[var(--trc-flame)] text-white"
                    : "trc-btn-quiet"
                }`}
              >
                {grp}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredPacks.map((pack) => (
              <article
                key={pack.id}
                className="flex flex-col justify-between rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-3.5 space-y-3 hover:border-[var(--trc-flame)]/45 transition-colors"
              >
                <QuizPackStickerCover pack={pack} />
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface)] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--trc-ink-soft)]">
                      {pack.badge}
                    </span>
                    <span className="text-[11px] font-black text-[var(--trc-mint)] tabular-nums">
                      {pack.questionCount.toLocaleString("en-US")} Qs
                    </span>
                  </div>
                  <h3 className="font-display text-sm sm:text-base font-bold text-[var(--trc-ink)]">
                    {pack.title}
                  </h3>
                  <p className="text-xs text-[var(--trc-ink-muted)] leading-relaxed">
                    {pack.description}
                  </p>
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[9px] font-black uppercase tracking-[0.16em] text-[var(--trc-flame)]">
                      What you can practise
                    </p>
                    <ul className="space-y-1">
                      {pack.highlights.map((highlight) => (
                        <li key={highlight} className="flex items-start gap-2 text-[10px] leading-relaxed text-[var(--trc-ink-soft)]">
                          <span aria-hidden="true" className="mt-0.5 text-[var(--trc-mint)]">✦</span>
                          <span>{highlight}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void startRound(pack.id)}
                  className="trc-btn-quiet w-full justify-center gap-1.5 hover:border-[var(--trc-flame)] cursor-pointer disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5 text-[var(--trc-flame)]" />
                  <span>Play {roundCount} Questions</span>
                </button>
              </article>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
