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
