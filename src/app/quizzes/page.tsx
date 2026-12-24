import { pageMetadata } from "@/lib/seo";
import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { PUBLIC_QUIZ_QUESTION_COLUMNS } from "@/lib/quiz-public";
import { QuizArenaClient } from "@/components/quizzes/QuizArenaClient";
import { QuizDiscoveryBanner } from "@/components/quizzes/QuizDiscoveryBanner";
import { QuizPackPracticeStudio } from "@/components/quizzes/QuizPackPracticeStudio";
import type {
  Profile,
  QuizQuestion,
  QuizScore,
  QuizSession,
} from "@/types/database";

export const metadata = pageMetadata("/quizzes");

export default async function QuizzesPage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: sessions },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("quiz_sessions")
      .select("*")
      .is("affiliate_id", null)
      .in("status", ["live", "completed"])
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const sessionRows = (sessions || []) as QuizSession[];
  const sessionIds = sessionRows.map((s) => s.id);

  // Bound question & score reads strictly to the loaded sessions so PostgREST's
  // 1,000-row cap never silently truncates active quiz rounds.
  const [{ data: questions }, { data: scores }] =
    sessionIds.length > 0
      ? await Promise.all([
          supabase
            .from("quiz_questions")
            .select(PUBLIC_QUIZ_QUESTION_COLUMNS)
            .in("session_id", sessionIds)
            .order("sort_order", { ascending: true })
            .limit(600),
          supabase
            .from("quiz_scores")
            .select("*")
            .in("session_id", sessionIds)
            .order("total_points", { ascending: false })
            .limit(400),
        ])
      : [{ data: [] }, { data: [] }];

  const questionRows = (questions || []) as QuizQuestion[];
  const questionIds = questionRows.map((q) => q.id);

  let currentUser: Profile | null = null;
  const myAnsweredMap: Record<
    string,
    { selectedIndex: number; isCorrect: boolean }
  > = {};

  if (user) {
    const [{ data: me }, { data: myResps }] = await Promise.all([
      supabase.rpc("trc_get_my_profile"),
      questionIds.length > 0
        ? supabase
            .from("quiz_responses")
            .select("question_id, selected_index, is_correct")
            .eq("user_id", user.id)
            .in("question_id", questionIds)
        : Promise.resolve({ data: [] }),
    ]);
    currentUser = (me as unknown as Profile | null) ?? null;
    for (const r of myResps || []) {
      myAnsweredMap[r.question_id] = {
        selectedIndex: r.selected_index,
        isCorrect: r.is_correct,
      };
    }
  }

  return (
    <PageFrame width="wide">
      <div className="space-y-8">
        <QuizDiscoveryBanner
          liveSessionCount={sessionRows.filter((session) => session.status === "live").length}
          isAuthenticated={Boolean(currentUser)}
        />
        <section
          aria-labelledby="quizzes-ielts-prep-heading"
          className="rounded-3xl border border-violet-300/30 bg-gradient-to-br from-[#171236] via-[#101A3A] to-[#071024] p-5 sm:p-7"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-3xl space-y-2">
              <p className="text-[11px] font-black uppercase tracking-[0.18em] text-violet-300">
                English learning · IELTS-style practice
              </p>
              <h2 id="quizzes-ielts-prep-heading" className="text-2xl font-black text-white">
                IELTS Prep Quiz
              </h2>
              <p className="text-sm leading-relaxed text-slate-300">
                Thousands of original practice questions for Listening, Reading, Writing, Speaking, grammar, vocabulary and everyday conversations. Play all three Arena modes, challenge computer opponents, join tournaments or watch live.
              </p>
            </div>
            <a
              href="/quizzes/ielts-prep-quiz"
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-violet-300 px-5 py-2.5 text-xs font-black text-[#100C29] transition hover:brightness-110"
            >
              Enter IELTS Prep Quiz
            </a>
          </div>
        </section>
        <div id="live-quizzes" className="scroll-mt-28">
          <QuizArenaClient
            currentUser={currentUser}
            initialSessions={sessionRows}
            initialQuestions={questionRows}
            initialScores={(scores || []) as QuizScore[]}
            myAnsweredMap={myAnsweredMap}
          />
        </div>
        <div id="practice-studio" className="scroll-mt-28">
          <QuizPackPracticeStudio />
        </div>
      </div>
    </PageFrame>
  );
}
