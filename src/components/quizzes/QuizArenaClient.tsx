"use client";

import { useEffect, useMemo, useState } from "react";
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
import type {
  Profile,
  QuizQuestion,
  QuizScore,
  QuizSession,
  QuizTheme,
} from "@/types/database";
import { isClanStaff } from "@/lib/clan-config";
import { RegistrationPromptModal } from "@/components/auth/RegistrationPromptModal";

const READY_QUIZ_BANKS: Record<
  QuizTheme,
  {
    label: string;
    badge: string;
    questions: {
      prompt: string;
      options: string[];
      correct_index: number;
      fun_fact: string;
    }[];
  }
> = {
  bible_quiz: {
    label: "📖 Bible Quiz Pack",
    badge: "Scripture & Stories",
    questions: [
      {
        prompt: "Which young shepherd defeated Goliath with a sling and a smooth stone?",
        options: ["Samson", "David", "Gideon", "Joshua"],
        correct_index: 1,
        fun_fact: "1 Samuel 17 — Young David trusted in the Lord of Hosts!",
      },
      {
        prompt: "On which mountain did Moses receive the Ten Commandments?",
        options: ["Mount Carmel", "Mount Zion", "Mount Sinai", "Mount Ararat"],
        correct_index: 2,
        fun_fact: "Exodus 19–20 — God spoke with Moses on Mount Sinai!",
      },
      {
        prompt: "Who was swallowed by a great fish after fleeing from Nineveh?",
        options: ["Jonah", "Nahum", "Amos", "Micah"],
        correct_index: 0,
        fun_fact: "Jonah spent three days and three nights in the belly of the fish!",
      },
      {
        prompt: "What was Jesus's very first recorded miracle in the Gospel of John?",
        options: [
          "Walking on water",
          "Turning water into wine at Cana",
          "Healing blind Bartimaeus",
          "Calming the storm",
        ],
        correct_index: 1,
        fun_fact: "John 2:1–11 — Water turned into the finest wine at the wedding in Cana!",
      },
    ],
  },
  general_knowledge: {
    label: "🌍 Fun General Knowledge",
    badge: "Everyday Trivia",
    questions: [
      {
        prompt: "Which ocean lies along the coast of Lagos and West Africa?",
        options: ["Indian Ocean", "Pacific Ocean", "Atlantic Ocean", "Arctic Ocean"],
        correct_index: 2,
        fun_fact: "The Atlantic Ocean borders the entire West African coastline!",
      },
      {
        prompt: "How many minutes are there in two full hours?",
        options: ["100 minutes", "120 minutes", "140 minutes", "180 minutes"],
        correct_index: 1,
        fun_fact: "60 minutes × 2 = 120 minutes!",
      },
      {
        prompt: "Which fruit is famously green on the outside and bright red with black seeds inside?",
        options: ["Pineapple", "Mango", "Watermelon", "Papaya"],
        correct_index: 2,
        fun_fact: "Refreshing watermelon — 92% water!",
      },
      {
        prompt: "How many colors are in a classic rainbow?",
        options: ["5", "6", "7", "8"],
        correct_index: 2,
        fun_fact: "ROYGBIV — Red, Orange, Yellow, Green, Blue, Indigo, Violet!",
      },
    ],
  },
  naija_culture: {
    label: "🇳🇬 Naija Culture & States",
    badge: "Culture & Lifestyle",
    questions: [
      {
        prompt: "Which Nigerian state is known as the 'Coal City State'?",
        options: ["Enugu State", "Anambra State", "Plateau State", "Kogi State"],
        correct_index: 0,
        fun_fact: "Enugu is proudly celebrated as the Coal City State!",
      },
      {
        prompt: "Olumo Rock is a famous tourist landmark located in which city?",
        options: ["Akure", "Abeokuta", "Ilorin", "Osogbo"],
        correct_index: 1,
        fun_fact: "Olumo Rock is in Abeokuta, Ogun State!",
      },
      {
        prompt: "What is the official currency symbol of Nigeria?",
        options: ["₵", "₦", "£", "R"],
        correct_index: 1,
        fun_fact: "₦ — The Nigerian Naira!",
      },
      {
        prompt: "Which traditional fabric is popularly worn uniformly by families and friends at Nigerian owambe celebrations?",
        options: ["Tuxedo", "Aso-Ebi", "Kimono", "Poncho"],
        correct_index: 1,
        fun_fact: "Aso-Ebi brings unity, color, and celebration to every event!",
      },
    ],
  },
  clan_trivia: {
    label: "🕊️ TRC & TikTok Show Trivia",
    badge: "Clan Fun",
    questions: [
      {
        prompt: "What are Mumcy Imisi's daily signature TikTok LIVE show times?",
        options: ["9AM & 1PM", "2PM & 8PM", "6AM & 12PM", "4PM & 11PM"],
        correct_index: 1,
        fun_fact: "Mumcy Imisi goes LIVE Mon–Sun at 2PM or 8PM!",
      },
      {
        prompt: "What do we call generous people on TRC who step into Box Games and gift contestants across the boxes?",
        options: ["Gatekeepers", "Destiny Helpers", "Spectators", "Referees"],
        correct_index: 1,
        fun_fact: "Destiny Helpers bless people across Mumcy Imisi's Box Games!",
      },
    ],
  },
};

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
    return initialQuestions
      .filter((q) => q.session_id === activeSession.id)
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [activeSession, initialQuestions]);

  const currentQuestion =
    sessionQuestions[activeSession?.current_question_index ?? 0] ||
    sessionQuestions[0] ||
    null;

  const sessionLeaderboard = useMemo(() => {
    if (!activeSession) return [];
    return scores
      .filter((s) => s.session_id === activeSession.id)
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
    if (!currentQuestion) return;
    if (answered[currentQuestion.id]) return;

    setFeedback(null);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("submit_quiz_answer", {
      p_question_id: currentQuestion.id,
      p_selected_index: idx,
    });

    if (error) {
      setFeedback(error.message);
      return;
    }

    if (!data?.already_answered) {
      const right = Boolean(data?.is_correct);
      setAnswered((prev) => ({
        ...prev,
        [currentQuestion.id]: { selectedIndex: idx, isCorrect: right },
      }));
      setFeedback(
        right
          ? `🎉 Correct! +${data.points_awarded} Quiz Score & +5 Clan Loyalty Points!`
          : "Answer locked in! Watch for the host reveal."
      );
      router.refresh();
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
    const bank = READY_QUIZ_BANKS[newQuizTheme];
    const title =
      newQuizTitle.trim() || `${bank.label.replace(/^[^\s]+\s/, "")} — LIVE Round`;

    const supabase = createClient();
    const { data: created, error } = await supabase
      .from("quiz_sessions")
      .insert({
        affiliate_id: affiliateScope?.affiliateId ?? null,
        created_by: currentUser.id,
        title,
        theme: newQuizTheme,
        status: "live",
        current_question_index: 0,
        question_open: true,
        reveal_answer: false,
        prize_note: newQuizPrize.trim() || null,
      })
      .select("*")
      .single();

    if (error || !created) return;

    await supabase.from("quiz_questions").insert(
      bank.questions.map((q, idx) => ({
        session_id: created.id,
        sort_order: idx,
        prompt: q.prompt,
        options: q.options,
        correct_index: q.correct_index,
        fun_fact: q.fun_fact,
        points: 10,
      }))
    );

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
      {/* Hero */}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-amber-200">
            <BookOpen className="h-3.5 w-3.5" /> Automated Quiz &amp; Live Scorekeeper
          </div>
          <h1 className="mt-2 text-2xl sm:text-3xl font-black text-white leading-tight">
            Mumcy Imisi <span className="trc-gold-text">Bible Quiz</span> &amp; Fun General Knowledge Arena
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Play Bible Quiz, everyday General Knowledge, and Naija Trivia live alongside{" "}
            <strong>@mumcyimisiioluwa</strong>! TRC automatically grades answers, tracks live Box Guest scores, and crowns top scorers.
          </p>
        </div>

        {staff && (
          <button
            type="button"
            onClick={() => setShowHostBuilder(!showHostBuilder)}
            className="trc-gold-btn inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>1-Click New Quiz Pack / Question</span>
          </button>
        )}
      </section>

      {/* Host 1-Click Pack Launcher & Custom Question Studio */}
      {staff && showHostBuilder && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            onSubmit={handleAutoCreatePack}
            className="trc-card rounded-3xl p-5 border border-amber-400/40 space-y-3"
          >
            <h3 className="text-sm font-black text-amber-300 uppercase">
              ⚡ Auto-Load Ready Quiz Round (Zero Typing Required)
            </h3>
            <select
              value={newQuizTheme}
              onChange={(e) => setNewQuizTheme(e.target.value as QuizTheme)}
              className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-2.5 text-xs font-bold text-white"
            >
              {Object.entries(READY_QUIZ_BANKS).map(([k, v]) => (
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
              className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={newQuizPrize}
              onChange={(e) => setNewQuizPrize(e.target.value)}
              placeholder="Prize note (e.g. ₦10,000 / Recharge Card)"
              className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
            />
            <button
              type="submit"
              className="w-full trc-gold-btn rounded-xl py-2.5 text-xs cursor-pointer"
            >
              Launch Auto-Loaded Quiz Pack Live
            </button>
          </form>

          <form
            onSubmit={handleAddCustomQuestion}
            className="trc-card rounded-3xl p-5 border border-white/15 space-y-2.5"
          >
            <h3 className="text-sm font-black text-emerald-300 uppercase">
              ➕ Add Custom Question to Current Session
            </h3>
            <input
              type="text"
              required
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              placeholder="Type question..."
              className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={optA}
                onChange={(e) => setOptA(e.target.value)}
                placeholder="Option A *"
                className="rounded-lg border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs text-white"
              />
              <input
                type="text"
                required
                value={optB}
                onChange={(e) => setOptB(e.target.value)}
                placeholder="Option B *"
                className="rounded-lg border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs text-white"
              />
              <input
                type="text"
                value={optC}
                onChange={(e) => setOptC(e.target.value)}
                placeholder="Option C"
                className="rounded-lg border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs text-white"
              />
              <input
                type="text"
                value={optD}
                onChange={(e) => setOptD(e.target.value)}
                placeholder="Option D"
                className="rounded-lg border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs text-white"
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={correctIdx}
                onChange={(e) => setCorrectIdx(e.target.value)}
                className="flex-1 rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
              >
                <option value="0">Correct Answer: A</option>
                <option value="1">Correct Answer: B</option>
                <option value="2">Correct Answer: C</option>
                <option value="3">Correct Answer: D</option>
              </select>
              <button
                type="submit"
                className="rounded-xl border border-emerald-400/50 bg-emerald-500/20 px-4 py-2 text-xs font-extrabold text-emerald-200 cursor-pointer"
              >
                Add Question
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Session Tabs */}
      <div className="flex flex-wrap gap-2">
        {sessions.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => {
              setSelectedSessionId(s.id);
              setFeedback(null);
            }}
            className={`rounded-2xl border px-4 py-2.5 text-xs font-extrabold transition cursor-pointer ${
              activeSession?.id === s.id
                ? "border-amber-400 bg-amber-400/20 text-amber-200"
                : "border-white/10 bg-black/45 text-zinc-400 hover:text-white"
            }`}
          >
            {READY_QUIZ_BANKS[s.theme]?.label.split(" ")[0]} {s.title}
          </button>
        ))}
      </div>

      {/* Main Quiz Stage + Live Scoreboard */}
      {activeSession && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Question Card + Host Controls */}
          <section className="lg:col-span-7 trc-card-glow rounded-3xl p-5 sm:p-7 space-y-5">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-0.5 text-[10px] font-black uppercase text-amber-200">
                  Question {(activeSession.current_question_index ?? 0) + 1} of{" "}
                  {Math.max(1, sessionQuestions.length)} · Keys A–D / 1–4
                </span>
                {activeSession.prize_note && (
                  <span className="text-xs font-extrabold text-emerald-300 flex items-center gap-1">
                    <Trophy className="h-3.5 w-3.5" /> {activeSession.prize_note}
                  </span>
                )}
              </div>
              <div className="h-1.5 w-full rounded-full bg-black/60 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-500"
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
                <h2 className="text-lg sm:text-2xl font-black text-white leading-snug">
                  {currentQuestion.prompt}
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(currentQuestion.options || []).map((opt, idx) => {
                    const letters = ["A", "B", "C", "D"];
                    const myPick = answered[currentQuestion.id];
                    const showCorrect =
                      activeSession.reveal_answer || Boolean(myPick);
                    const isRightOption = idx === currentQuestion.correct_index;
                    const isPicked = myPick?.selectedIndex === idx;

                    let style =
                      "border-white/15 bg-black/50 text-white hover:border-amber-400/60";
                    if (showCorrect && isRightOption) {
                      style =
                        "border-emerald-400 bg-emerald-500/25 text-emerald-200";
                    } else if (isPicked && !isRightOption) {
                      style = "border-rose-400 bg-rose-500/20 text-rose-200";
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={
                          Boolean(myPick) || !activeSession.question_open
                        }
                        onClick={() => handleSelectOption(idx)}
                        className={`flex items-center gap-3 rounded-2xl border p-4 text-left text-xs sm:text-sm font-bold transition cursor-pointer disabled:cursor-default ${style}`}
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-400/20 border border-amber-400/40 text-xs font-black text-amber-200">
                          {letters[idx]}
                        </span>
                        <span className="flex-1">{opt}</span>
                        {showCorrect && isRightOption && (
                          <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {(activeSession.reveal_answer ||
                  Boolean(answered[currentQuestion.id])) &&
                  currentQuestion.fun_fact && (
                    <div className="rounded-2xl border border-amber-400/35 bg-amber-400/10 p-3.5 text-xs text-amber-100">
                      <strong className="text-amber-300">Did You Know? </strong>
                      {currentQuestion.fun_fact}
                    </div>
                  )}

                {feedback && (
                  <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-200">
                    {feedback}
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-zinc-400">
                No questions in this session yet.
              </p>
            )}

            {/* Host Live Control Deck */}
            {staff && (
              <div className="pt-4 border-t border-white/10 space-y-3">
                <div className="text-[11px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <Zap className="h-3.5 w-3.5" /> Host Live Quiz Controls (Syncs to All Viewers)
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateHostSession({
                        current_question_index: Math.max(
                          0,
                          activeSession.current_question_index - 1
                        ),
                        reveal_answer: false,
                        question_open: true,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" /> Prev
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateHostSession({
                        current_question_index: Math.min(
                          Math.max(0, sessionQuestions.length - 1),
                          activeSession.current_question_index + 1
                        ),
                        reveal_answer: false,
                        question_open: true,
                      })
                    }
                    className="trc-gold-btn inline-flex items-center gap-1 rounded-xl px-4 py-2 text-xs cursor-pointer"
                  >
                    <span>Next Question</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateHostSession({
                        question_open: !activeSession.question_open,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 cursor-pointer"
                  >
                    {activeSession.question_open ? (
                      <>
                        <Lock className="h-3.5 w-3.5 text-rose-300" /> Lock Answers
                      </>
                    ) : (
                      <>
                        <Unlock className="h-3.5 w-3.5 text-emerald-300" /> Re-Open
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateHostSession({
                        reveal_answer: !activeSession.reveal_answer,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-extrabold text-emerald-200 cursor-pointer"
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
                </div>
              </div>
            )}
          </section>

          {/* Realtime Quiz Scoreboard + Oral Box Contestant Scorer */}
          <section className="lg:col-span-5 trc-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" /> Automatic Live Scorekeeper
                </div>
                <h2 className="text-lg font-black text-white">
                  Quiz Leaderboard ({sessionLeaderboard.length})
                </h2>
              </div>
            </div>

            {staff && (
              <div className="rounded-2xl border border-amber-400/30 bg-black/45 p-3 space-y-2">
                <div className="text-[11px] font-bold text-amber-200">
                  Score Oral TikTok Box Guest (@handle)
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={oralGuestHandle}
                    onChange={(e) => setOralGuestHandle(e.target.value)}
                    placeholder="@box_contestant"
                    className="flex-1 rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => adjustOralGuestScore(oralGuestHandle, 10)}
                    className="rounded-lg bg-emerald-500/25 border border-emerald-400/40 px-2.5 py-1.5 text-xs font-black text-emerald-200 cursor-pointer"
                  >
                    +10
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              {sessionLeaderboard.length === 0 ? (
                <p className="text-xs text-zinc-400">
                  Answer Question 1 to take the #1 spot on the live scoreboard!
                </p>
              ) : (
                sessionLeaderboard.map((row, idx) => (
                  <div
                    key={row.id}
                    className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs ${
                      idx === 0
                        ? "border-amber-400/50 bg-amber-400/10"
                        : "border-white/10 bg-black/40"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-lg text-[11px] font-black ${
                          idx === 0
                            ? "bg-amber-400 text-black"
                            : "bg-white/10 text-zinc-300"
                        }`}
                      >
                        {idx === 0 ? <Crown className="h-3.5 w-3.5" /> : `#${idx + 1}`}
                      </span>
                      <div>
                        <div className="font-extrabold text-white">
                          {row.participant_label}
                        </div>
                        <div className="text-[10px] text-zinc-400">
                          {row.correct_count} correct answers
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-amber-300 tabular-nums">
                        {row.total_points} pts
                      </span>
                      {staff && (
                        <button
                          type="button"
                          onClick={() =>
                            adjustOralGuestScore(row.participant_label, 10)
                          }
                          title="Award +10 oral bonus"
                          className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200 cursor-pointer"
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
    </div>
  );
}
