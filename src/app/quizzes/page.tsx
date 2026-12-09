import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { PUBLIC_QUIZ_QUESTION_COLUMNS } from "@/lib/quiz-public";
import { QuizArenaClient } from "@/components/quizzes/QuizArenaClient";
import type {
  Profile,
  QuizQuestion,
  QuizScore,
  QuizSession,
} from "@/types/database";

export default async function QuizzesPage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: sessions },
    { data: questions },
    { data: scores },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("quiz_sessions")
      .select("*")
      .is("affiliate_id", null)
      .in("status", ["live", "completed"])
      .order("created_at", { ascending: false }),
    supabase
      .from("quiz_questions")
      .select(PUBLIC_QUIZ_QUESTION_COLUMNS)
      .order("sort_order", { ascending: true }),
    supabase
      .from("quiz_scores")
      .select("*")
      .order("total_points", { ascending: false }),
  ]);

  let currentUser: Profile | null = null;
  const myAnsweredMap: Record<
    string,
    { selectedIndex: number; isCorrect: boolean }
  > = {};

  if (user) {
    const [{ data: me }, { data: myResps }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("quiz_responses")
        .select("question_id, selected_index, is_correct")
        .eq("user_id", user.id),
    ]);
    currentUser = (me as Profile | null) ?? null;
    for (const r of myResps || []) {
      myAnsweredMap[r.question_id] = {
        selectedIndex: r.selected_index,
        isCorrect: r.is_correct,
      };
    }
  }

  return (
    
    <PageFrame>
    <QuizArenaClient
      currentUser={currentUser}
      initialSessions={(sessions || []) as QuizSession[]}
      initialQuestions={(questions || []) as QuizQuestion[]}
      initialScores={(scores || []) as QuizScore[]}
      myAnsweredMap={myAnsweredMap}
    />
    </PageFrame>
  );
}
