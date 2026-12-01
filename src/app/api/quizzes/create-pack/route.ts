import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { quizPackTitle, READY_QUIZ_BANKS } from "@/lib/quiz-banks";
import type { QuizTheme } from "@/types/database";

const THEMES = new Set<QuizTheme>([
  "bible_quiz",
  "general_knowledge",
  "naija_culture",
  "clan_trivia",
]);

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const theme = body?.theme as QuizTheme;
  if (!THEMES.has(theme) || !READY_QUIZ_BANKS[theme]) {
    return NextResponse.json({ error: "Unknown quiz pack" }, { status: 400 });
  }

  const affiliateId =
    typeof body?.affiliateId === "string" && body.affiliateId ? body.affiliateId : null;

  const { data: created, error } = await supabase
    .from("quiz_sessions")
    .insert({
      affiliate_id: affiliateId,
      created_by: user.id,
      title: quizPackTitle(theme, String(body?.title || "")),
      theme,
      status: "live",
      current_question_index: 0,
      question_open: true,
      reveal_answer: false,
      prize_note: String(body?.prize || "").trim() || null,
    })
    .select("id")
    .single();

  if (error || !created) {
    return NextResponse.json(
      { error: error?.message || "Could not open a quiz round" },
      { status: 403 }
    );
  }

  const { error: questionError } = await supabase.from("quiz_questions").insert(
    READY_QUIZ_BANKS[theme].questions.map((question, index) => ({
      session_id: created.id,
      sort_order: index,
      prompt: question.prompt,
      options: question.options,
      correct_index: question.correct_index,
      fun_fact: question.fun_fact,
      points: 10,
    }))
  );

  if (questionError) {
    return NextResponse.json({ error: questionError.message }, { status: 403 });
  }

  return NextResponse.json({ id: created.id });
}
