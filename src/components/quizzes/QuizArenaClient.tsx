"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Trophy,
  Sparkles,
  CheckCircle2,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  Plus,
  Zap,
  Crown,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLiveGamePresence } from "@/components/games/LiveGamePresence";
import type {
  Profile,
  QuizQuestion,
  QuizScore,
  QuizSession,
  QuizTheme,
} from "@/types/database";
import { isClanStaff } from "@/lib/clan-config";
import { GiftPickerModal } from "@/components/gifts/GiftPickerModal";
import { CreateChallengeModal } from "@/components/challenges/CreateChallengeModal";
import { PlayerProfileDrawer } from "@/components/profile/PlayerProfileDrawer";
import { ReactionBar } from "@/components/stickers/ReactionBar";
import { QUIZ_BANK_LABELS } from "@/lib/quiz-bank-labels";
import { RegistrationPromptModal } from "@/components/auth/RegistrationPromptModal";
import {
  EmptyState,
  StatusBanner,
} from "@/components/ui/StatePrimitives";
import { isDemoAccount } from "@/lib/presentation";

interface QuizArenaClientProps {
  currentUser: Profile | null;
  initialSessions: QuizSession[];
  initialQuestions: QuizQuestion[];
  initialScores: QuizScore[];
  myAnsweredMap: Record<string, { selectedIndex: number; isCorrect: boolean }>;
  affiliateScope?: {
    affiliateId: string;
    communityName: string;
    canHost: boolean;
  };
}

export function QuizArenaClient({
  currentUser,
  initialSessions,
  initialQuestions,
  initialScores,
  myAnsweredMap: initialAnswered,
  affiliateScope,
}: QuizArenaClientProps) {
  const router = useRouter();
  const staff = affiliateScope
    ? affiliateScope.canHost
    : isClanStaff(currentUser?.role);

  const [sessions, setSessions] = useState<QuizSession[]>(initialSessions);
  const [questions, setQuestions] = useState<QuizQuestion[]>(initialQuestions);
  const [selectedSessionId, setSelectedSessionId] = useState<string>(
    initialSessions[0]?.id || ""
  );
  const [scores, setScores] = useState<QuizScore[]>(initialScores);
  const [answered, setAnswered] =
    useState<Record<string, { selectedIndex: number; isCorrect: boolean }>>(
      initialAnswered
    );
  const [regModalOpen, setRegModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackTone, setFeedbackTone] = useState<"success" | "error" | "info">(
    "info"
  );
  const [answerBusy, setAnswerBusy] = useState(false);
  const [revealedIndex, setRevealedIndex] = useState<number | null>(null);
  const [revealedFact, setRevealedFact] = useState<string | null>(null);
  const [drawerUserId, setDrawerUserId] = useState<string | null>(null);
  const [giftTarget, setGiftTarget] = useState<{ userId: string; name: string } | null>(null);
  const [challengeOpen, setChallengeOpen] = useState(false);

  // Host Tools: 1-Click Auto-Generate Quiz Pack or Add Custom Question or Score Box Guest
  const [showHostBuilder, setShowHostBuilder] = useState(false);
  const [newQuizTitle, setNewQuizTitle] = useState("");
  const [newQuizTheme, setNewQuizTheme] = useState<QuizTheme>("bible_quiz");
  const [newQuizPrize, setNewQuizPrize] = useState("₦10,000 Cash / Recharge Card");

  const [customPrompt, setCustomPrompt] = useState("");
  const [optA, setOptA] = useState("");
  const [optB, setOptB] = useState("");
  const [optC, setOptC] = useState("");
  const [optD, setOptD] = useState("");
  const [correctIdx, setCorrectIdx] = useState("0");

  // Oral Box Contestant Manual Scorekeeper
  const [oralGuestHandle, setOralGuestHandle] = useState("");

  // Realtime sync of active Quiz Session state + Live Scoreboard!
  useEffect(() => {
    const supabase = createClient();
    const targetAffId = affiliateScope?.affiliateId ?? null;
    const channel = supabase
      .channel(`trc-live-quiz-sync-${targetAffId || "hq"}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "quiz_sessions" },
        (payload) => {
          const next = payload.new as QuizSession;
          if (!next?.id) return;
          if ((next.affiliate_id ?? null) !== targetAffId) return;
          setSessions((prev) => {
            const exists = prev.some((s) => s.id === next.id);
            return exists
              ? prev.map((s) => (s.id === next.id ? next : s))
              : [next, ...prev];
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "quiz_questions" },
        (payload) => {
          if (payload.eventType === "DELETE") {
            const oldRow = payload.old as { id?: string };
            if (oldRow?.id) {
              setQuestions((prev) => prev.filter((q) => q.id !== oldRow.id));
            }
            return;
          }
          const row = payload.new as QuizQuestion;
          if (!row?.id) return;
          setQuestions((prev) => {
            const idx = prev.findIndex((q) => q.id === row.id);
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = row;
              return copy;
            }
            return [...prev, row];
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "quiz_scores" },
        (payload) => {
          const row = payload.new as QuizScore;
          if (!row?.id) return;
          setScores((prev) => {
            const idx = prev.findIndex((s) => s.id === row.id);
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = row;
              return copy;
            }
            return [...prev, row];
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const activeSession =
    sessions.find((s) => s.id === selectedSessionId) || sessions[0] || null;

  const sessionQuestions = useMemo(() => {
    if (!activeSession) return [];
    return questions
      .filter((q) => q.session_id === activeSession.id)
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [activeSession, questions]);

  const currentQuestion =
    sessionQuestions[activeSession?.current_question_index ?? 0] ||
    sessionQuestions[0] ||
    null;
  useLiveGamePresence("live-companion", Boolean(activeSession?.status === "live" && currentQuestion));

  useEffect(() => {
    if (!currentQuestion) return;
    const mine = answered[currentQuestion.id];
    if (!activeSession?.reveal_answer && !mine) {
      setRevealedIndex(null);
      setRevealedFact(null);
      return;
    }
    let cancelled = false;
    const supabase = createClient();
    supabase
      .rpc("quiz_question_feedback", { p_question_id: currentQuestion.id })
      .then(({ data }) => {
        if (cancelled || !data) return;
        const index = data.correct_index;
        setRevealedIndex(index === null || index === undefined ? null : Number(index));
        setRevealedFact(data.fun_fact ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSession?.reveal_answer, answered, currentQuestion]);

  const sessionLeaderboard = useMemo(() => {
    if (!activeSession) return [];
    return scores
      .filter(
        (s) =>
          s.session_id === activeSession.id && !isDemoAccount(s.participant_label)
      )
      .sort((a, b) => b.total_points - a.total_points);
  }, [activeSession, scores]);

  // Game-show keyboard shortcuts (A-D or 1-4) when not typing in an input
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (!activeSession?.question_open || !currentQuestion) return;
      const k = e.key.toLowerCase();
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
      if (map[k] !== undefined && map[k] < (currentQuestion.options || []).length) {
        handleSelectOption(map[k]);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSession, currentQuestion, answered, currentUser]);

  async function handleSelectOption(idx: number) {
    if (!currentUser) {
      setRegModalOpen(true);
      return;
    }
    if (!currentQuestion || answerBusy) return;
    if (answered[currentQuestion.id]) return;

    setFeedback(null);
    setAnswerBusy(true);
    const supabase = createClient();
    try {
      const { data, error } = await supabase.rpc("submit_quiz_answer", {
        p_question_id: currentQuestion.id,
        p_selected_index: idx,
      });

      if (error) {
        setFeedbackTone("error");
        setFeedback(error.message);
        return;
      }

      if (!data?.already_answered) {
        const right = Boolean(data?.is_correct);
        setAnswered((prev) => ({
          ...prev,
          [currentQuestion.id]: { selectedIndex: idx, isCorrect: right },
        }));
        setFeedbackTone(right ? "success" : "info");
        setFeedback(
          right
            ? `Correct! +${data.points_awarded} Quiz Score & +5 Clan Loyalty Points.`
            : "Answer locked in! Watch for the host reveal."
        );
        router.refresh();
      }
    } catch {
      setFeedbackTone("error");
      setFeedback("Network error while submitting your answer.");
    } finally {
      setAnswerBusy(false);
    }
  }

  async function updateHostSession(patch: Partial<QuizSession>) {
    if (!activeSession) return;
    const supabase = createClient();
    await supabase.from("quiz_sessions").update(patch).eq("id", activeSession.id);
    setSessions((prev) =>
      prev.map((s) => (s.id === activeSession.id ? { ...s, ...patch } : s))
    );
  }

  async function handleAutoCreatePack(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) return;
    setFeedback(null);
    const res = await fetch("/api/quizzes/create-pack", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        theme: newQuizTheme,
        title: newQuizTitle.trim(),
        prize: newQuizPrize.trim(),
        affiliateId: affiliateScope?.affiliateId ?? null,
      }),
    });
    const created = await res.json().catch(() => null);
    if (!res.ok || !created?.id) {
      setFeedbackTone("error");
      setFeedback(created?.error || "Could not open that quiz pack.");
      return;
    }

    setFeedbackTone("success");
    setFeedback("Quiz pack launched for this LIVE session.");
    setNewQuizTitle("");
    setShowHostBuilder(false);
    setSelectedSessionId(created.id);
    router.refresh();
  }

  async function handleAddCustomQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!activeSession || !customPrompt.trim() || !optA.trim() || !optB.trim()) {
      return;
    }
    const supabase = createClient();
    await supabase.from("quiz_questions").insert({
      session_id: activeSession.id,
      sort_order: sessionQuestions.length,
      prompt: customPrompt.trim(),
      options: [
        optA.trim(),
        optB.trim(),
        optC.trim() || "None of the above",
        optD.trim() || "All of the above",
      ],
      correct_index: Number(correctIdx) || 0,
      points: 10,
    });
    setCustomPrompt("");
    setOptA("");
    setOptB("");
    setOptC("");
    setOptD("");
    router.refresh();
  }

  async function adjustOralGuestScore(labelRaw: string, delta: number) {
    if (!activeSession || !labelRaw.trim()) return;
    const label = labelRaw.trim().startsWith("@")
      ? labelRaw.trim()
      : `@${labelRaw.trim()}`;
    const existing = sessionLeaderboard.find(
      (s) => s.participant_label.toLowerCase() === label.toLowerCase()
    );

    const supabase = createClient();
    if (existing) {
      await supabase
        .from("quiz_scores")
        .update({
          total_points: Math.max(0, existing.total_points + delta),
          correct_count:
            delta > 0 ? existing.correct_count + 1 : existing.correct_count,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id);
    } else {
      await supabase.from("quiz_scores").insert({
        session_id: activeSession.id,
        participant_label: label,
        correct_count: delta > 0 ? 1 : 0,
        total_points: Math.max(0, delta),
      });
    }
    setOralGuestHandle("");
    router.refresh();
  }

  return (
    <div className="space-y-7">
      {/* Hero — LIVE companion quiz (≠ competitive /arena matchmaking) */}
      <section className="trc-sheet trc-texture-studio trc-fade-in rounded-2xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <BookOpen className="h-3.5 w-3.5" /> LIVE companion quiz &amp; scorekeeper
          </div>
          <h1 className="mt-2 text-2xl sm:text-3xl font-display font-bold text-white leading-tight">
            Mumcy Imisi <span className="trc-gold-text">Bible Quiz</span> &amp; Fun General Knowledge
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Play Bible Quiz, everyday General Knowledge, and Naija Trivia live alongside{" "}
            <strong>@mumcyimisiioluwa</strong>. TRC grades answers, tracks TikTok Box Guest scores, and
            crowns top scorers. Host prize notes are off-platform / manual — this board does not credit
            TRC Coin wallets. Competitive 1v1 / 3-player Quiz Arena matchmaking lives on{" "}
            <Link href="/arena" className="font-semibold text-amber-200 underline-offset-2 hover:underline">
              /arena
            </Link>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/arena"
            className="trc-btn-quiet inline-flex min-h-11 items-center gap-1.5 px-4 text-xs"
          >
            Quiz Arena queue
          </Link>
          {staff ? (
            <button
              type="button"
              onClick={() => setShowHostBuilder(!showHostBuilder)}
              className="trc-gold-btn inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>New quiz pack / question</span>
            </button>
          ) : null}
        </div>
      </section>

      {feedback ? (
        <StatusBanner
          tone={feedbackTone}
          title={feedbackTone === "error" ? "Quiz issue" : "Quiz update"}
          message={feedback}
        />
      ) : null}

      {/* Host 1-Click Pack Launcher & Custom Question Studio */}
      {staff && showHostBuilder && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            onSubmit={handleAutoCreatePack}
            className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4 border-[var(--trc-flame)]/40"
          >
            <h3 className="trc-eyebrow">
              Auto-Load Ready Quiz Round (Zero Typing Required)
            </h3>
            <select
              value={newQuizTheme}
              onChange={(e) => setNewQuizTheme(e.target.value as QuizTheme)}
              className="trc-field font-bold"
            >
              {Object.entries(QUIZ_BANK_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label} ({v.badge})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newQuizTitle}
              onChange={(e) => setNewQuizTitle(e.target.value)}
              placeholder="Optional custom round title..."
              className="trc-field"
            />
            <input
              type="text"
              value={newQuizPrize}
              onChange={(e) => setNewQuizPrize(e.target.value)}
              placeholder="Manual prize note (not a TRC wallet credit)"
              className="trc-field"
              aria-label="Manual prize note"
            />
            <p className="text-[11px] text-[var(--trc-ink-muted)]">
              Prize notes are display-only. Fulfill off-platform — they never post to member TRC
              wallets.
            </p>
            <button
              type="submit"
              className="w-full trc-btn-primary inline-flex min-h-11 items-center justify-center rounded-xl text-xs cursor-pointer"
            >
              Launch auto-loaded quiz pack live
            </button>
          </form>

          <form
            onSubmit={handleAddCustomQuestion}
            className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <h3 className="text-sm font-display font-bold text-[var(--trc-mint)] uppercase">
              Add custom question to current session
            </h3>
            <input
              type="text"
              required
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              placeholder="Type question..."
              className="trc-field"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={optA}
                onChange={(e) => setOptA(e.target.value)}
                placeholder="Option A *"
                className="trc-field"
              />
              <input
                type="text"
                required
                value={optB}
                onChange={(e) => setOptB(e.target.value)}
                placeholder="Option B *"
                className="trc-field"
              />
              <input
                type="text"
                value={optC}
                onChange={(e) => setOptC(e.target.value)}
                placeholder="Option C"
                className="trc-field"
              />
              <input
                type="text"
                value={optD}
                onChange={(e) => setOptD(e.target.value)}
                placeholder="Option D"
                className="trc-field"
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={correctIdx}
                onChange={(e) => setCorrectIdx(e.target.value)}
                className="trc-field flex-1"
              >
                <option value="0">Correct Answer: A</option>
                <option value="1">Correct Answer: B</option>
                <option value="2">Correct Answer: C</option>
                <option value="3">Correct Answer: D</option>
              </select>
              <button
                type="submit"
                className="trc-gold-btn inline-flex min-h-11 shrink-0 items-center rounded-xl px-4 text-xs cursor-pointer"
              >
                Add Question
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Session Tabs */}
      {sessions.length > 0 ? (
        <div className="trc-chip-row" role="tablist" aria-label="Quiz sessions">
          {sessions.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSelectedSessionId(s.id);
                setFeedback(null);
              }}
              className={`inline-flex min-h-11 items-center rounded-xl border px-4 text-xs font-extrabold transition cursor-pointer ${
                activeSession?.id === s.id
                  ? "border-[var(--trc-flame)] bg-[var(--trc-flame)] text-white"
                  : "trc-btn-quiet"
              }`}
            >
              {QUIZ_BANK_LABELS[s.theme]?.label.split(" ")[0]} {s.title}
            </button>
          ))}
        </div>
      ) : (
        <EmptyState
          eyebrow="LIVE quizzes"
          title="No live quiz sessions right now"
          description="When Mumcy or an affiliate host opens a Bible / GK pack, it appears here. For competitive 1v1 and 3-player Quiz Arena, use the Arena lobby."
          actionLabel="Open Quiz Arena"
          actionHref="/arena"
        />
      )}

      {/* Main Quiz Stage + Live Scoreboard */}
      {activeSession && (
        <div key={activeSession.id} className="trc-fade-in grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Question Card + Host Controls */}
          <section className="lg:col-span-7 trc-sheet trc-texture-studio rounded-2xl p-6 sm:p-8 space-y-5">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full border border-[var(--trc-flame)]/40 bg-[var(--trc-flame)]/12 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-[var(--trc-flame)]">
                  Question {(activeSession.current_question_index ?? 0) + 1} of{" "}
                  {Math.max(1, sessionQuestions.length)} · Keys A–D / 1–4
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--trc-canvas)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[var(--trc-flame)] to-[var(--trc-mint)] transition-all duration-500"
                  style={{
                    width: `${Math.round(
                      (((activeSession.current_question_index ?? 0) + 1) /
                        Math.max(1, sessionQuestions.length)) *
                        100
                    )}%`,
                  }}
                />
              </div>
            </div>

            {currentQuestion ? (
              <>
                <h2 className="text-lg sm:text-2xl font-display font-bold text-[var(--trc-ink)] leading-snug">
                  {currentQuestion.prompt}
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-4">
                  {(currentQuestion.options || []).map((opt, idx) => {
                    const letters = ["A", "B", "C", "D"];
                    const myPick = answered[currentQuestion.id];
                    const isPicked = myPick?.selectedIndex === idx;
                    const isRightOption =
                      revealedIndex !== null && idx === revealedIndex;

                    let style =
                      "rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-4 text-[var(--trc-ink)] hover:border-[var(--trc-flame)]/60";
                    if (isRightOption || (isPicked && myPick?.isCorrect)) {
                      style =
                        "rounded-xl border border-[var(--trc-mint)] bg-emerald-500/20 p-4 text-emerald-200";
                    } else if (isPicked && myPick && !myPick.isCorrect) {
                      style = "rounded-xl border border-rose-400 bg-rose-500/20 p-4 text-rose-200";
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={
                          Boolean(myPick) ||
                          !activeSession.question_open ||
                          answerBusy
                        }
                        onClick={() => void handleSelectOption(idx)}
                        className={`flex min-h-11 items-center gap-3 text-left text-xs sm:text-sm font-bold transition cursor-pointer disabled:cursor-default disabled:opacity-60 ${style}`}
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--trc-flame)]/15 border border-[var(--trc-flame)]/35 text-xs font-black text-[var(--trc-flame)]">
                          {letters[idx]}
                        </span>
                        <span className="flex-1">{opt}</span>
                        {(isRightOption || (isPicked && myPick?.isCorrect)) && (
                          <CheckCircle2 className="h-4 w-4 text-[var(--trc-mint)] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {revealedFact && (
                    <div className="rounded-xl border border-[var(--trc-flame)]/30 bg-[var(--trc-flame)]/8 p-3.5 text-xs text-[var(--trc-ink)]">
                      <strong className="text-[var(--trc-flame)]">Did You Know? </strong>
                      {revealedFact}
                    </div>
                  )}

              </>
            ) : (
              <EmptyState
                variant="inline"
                title="No questions in this session yet"
                description={
                  staff
                    ? "Use New quiz pack / question above to load a bank or add a custom prompt."
                    : "The host has not published questions for this round yet."
                }
              />
            )}

            {/* Host Live Control Deck */}
            {staff && (
              <div className="pt-4 border-t border-[var(--trc-border)] space-y-3">
                <div className="trc-eyebrow flex items-center gap-1.5">
                  <Zap className="h-3.5 w-3.5" /> Host Live Quiz Controls (Syncs to All Viewers)
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void updateHostSession({
                        current_question_index: Math.max(
                          0,
                          activeSession.current_question_index - 1
                        ),
                        reveal_answer: false,
                        question_open: true,
                      })
                    }
                    className="trc-btn-quiet inline-flex min-h-11 items-center gap-1 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" /> Prev
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void updateHostSession({
                        current_question_index: Math.min(
                          Math.max(0, sessionQuestions.length - 1),
                          activeSession.current_question_index + 1
                        ),
                        reveal_answer: false,
                        question_open: true,
                      })
                    }
                    className="trc-btn-primary inline-flex min-h-11 items-center gap-1 rounded-xl px-4 text-xs cursor-pointer"
                  >
                    <span>Next Question</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void updateHostSession({
                        question_open: !activeSession.question_open,
                      })
                    }
                    className="trc-btn-quiet inline-flex min-h-11 items-center gap-1.5 cursor-pointer"
                  >
                    {activeSession.question_open ? (
                      <>
                        <Lock className="h-3.5 w-3.5 text-rose-400" /> Lock Answers
                      </>
                    ) : (
                      <>
                        <Unlock className="h-3.5 w-3.5 text-[var(--trc-mint)]" /> Re-Open
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void updateHostSession({
                        reveal_answer: !activeSession.reveal_answer,
                      })
                    }
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--trc-mint)]/40 bg-emerald-500/15 px-3 text-xs font-extrabold text-[var(--trc-mint)] cursor-pointer"
                  >
                    {activeSession.reveal_answer ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" /> Hide Answer
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" /> Reveal Answer Live
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!window.confirm("End this live quiz session and lock all answers?")) return;
                      void updateHostSession({
                        status: "completed",
                        question_open: false,
                        reveal_answer: true,
                      });
                    }}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 text-xs font-extrabold text-rose-200 cursor-pointer"
                  >
                    End Session
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Realtime Quiz Scoreboard + Oral Box Contestant Scorer */}
          <section className="lg:col-span-5 trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="trc-eyebrow flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" /> Automatic Live Scorekeeper
                </div>
                <h2 className="text-lg font-display font-bold text-[var(--trc-ink)]">
                  Quiz Leaderboard ({sessionLeaderboard.length})
                </h2>
              </div>
              {currentUser ? (
                <button
                  type="button"
                  onClick={() => setChallengeOpen(true)}
                  className="trc-btn-quiet inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold cursor-pointer"
                >
                  Challenge
                </button>
              ) : null}
            </div>

            <ReactionBar
              matchId={selectedSessionId || "trc-quizzes-live"}
              viewerUserId={currentUser?.id}
              initialMuted={Boolean(
                (currentUser?.privacy_settings as { mute_reactions?: boolean } | null)
                  ?.mute_reactions,
              )}
              onOpenGiftModal={
                sessionLeaderboard.some((r) => r.user_id && r.user_id !== currentUser?.id)
                  ? () => {
                      const first = sessionLeaderboard.find(
                        (r) => r.user_id && r.user_id !== currentUser?.id,
                      );
                      if (first?.user_id) {
                        setGiftTarget({
                          userId: first.user_id,
                          name: first.participant_label,
                        });
                      }
                    }
                  : undefined
              }
            />

            {staff && (
              <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-3.5 space-y-2">
                <div className="text-[11px] font-bold text-[var(--trc-flame)]">
                  Score Oral TikTok Box Guest (@handle)
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={oralGuestHandle}
                    onChange={(e) => setOralGuestHandle(e.target.value)}
                    placeholder="@box_contestant"
                    className="trc-field flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => void adjustOralGuestScore(oralGuestHandle, 10)}
                    className="inline-flex min-h-11 items-center rounded-lg border border-[var(--trc-mint)]/40 bg-emerald-500/20 px-3 text-xs font-black text-[var(--trc-mint)] cursor-pointer"
                  >
                    +10
                  </button>
                </div>
              </div>
            )}

            <div className="trc-hairline-list">
              {sessionLeaderboard.length === 0 ? (
                <EmptyState
                  variant="inline"
                  title="No scores yet"
                  description="Scores appear here after a member answers. Sample names are not listed."
                />
              ) : (
                sessionLeaderboard.map((row, idx) => (
                  <div
                    key={row.id}
                    className={`trc-hairline-item flex items-center justify-between text-xs ${
                      idx === 0
                        ? "rounded-xl border border-[var(--trc-flame)]/40 bg-[var(--trc-flame)]/10 px-3.5 py-2.5"
                        : "px-1 py-2.5"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-lg text-[11px] font-black ${
                          idx === 0
                            ? "bg-[var(--trc-flame)] text-white"
                            : "bg-[var(--trc-surface-elevated)] text-[var(--trc-ink-muted)]"
                        }`}
                      >
                        {idx === 0 ? <Crown className="h-3.5 w-3.5" /> : `#${idx + 1}`}
                      </span>
                      <div>
                        {row.user_id ? (
                          <button
                            type="button"
                            onClick={() => setDrawerUserId(row.user_id)}
                            className="font-extrabold text-[var(--trc-ink)] hover:text-[var(--trc-flame)] cursor-pointer text-left"
                          >
                            {row.participant_label}
                          </button>
                        ) : (
                          <div className="font-extrabold text-[var(--trc-ink)]">
                            {row.participant_label}
                          </div>
                        )}
                        <div className="text-[10px] text-[var(--trc-ink-muted)]">
                          {row.correct_count} correct answers
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-[var(--trc-flame)] tabular-nums">
                        {row.total_points} pts
                      </span>
                      {staff && (
                        <button
                          type="button"
                          onClick={() =>
                            void adjustOralGuestScore(row.participant_label, 10)
                          }
                          title="Award +10 oral bonus"
                          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded bg-emerald-500/20 px-2 text-[10px] font-bold text-[var(--trc-mint)] cursor-pointer"
                        >
                          +10
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      <RegistrationPromptModal
        open={regModalOpen}
        onClose={() => setRegModalOpen(false)}
        reason="play live Bible & General Knowledge Quizzes and record your score on the TRC Leaderboard"
      />

      <PlayerProfileDrawer
        userId={drawerUserId}
        onClose={() => setDrawerUserId(null)}
        onOpenGift={(target) => {
          setDrawerUserId(null);
          setGiftTarget({
            userId: target.id,
            name: target.display_name || target.username,
          });
        }}
      />

      {giftTarget ? (
        <GiftPickerModal
          open={Boolean(giftTarget)}
          onClose={() => setGiftTarget(null)}
          recipientUserId={giftTarget.userId}
          recipientName={giftTarget.name}
          recipients={sessionLeaderboard
            .filter((r): r is QuizScore & { user_id: string } =>
              Boolean(r.user_id && r.user_id !== currentUser?.id),
            )
            .map((r) => ({ userId: r.user_id, name: r.participant_label }))}
          contextType="live_quiz"
          contextId={selectedSessionId || "trc-quizzes-live"}
          onSuccess={(msg) => {
            setFeedback(msg);
            setFeedbackTone("success");
          }}
        />
      ) : null}

      <CreateChallengeModal
        isOpen={challengeOpen}
        onClose={() => setChallengeOpen(false)}
        defaultGameType="quiz_arena"
      />
    </div>
  );
}
