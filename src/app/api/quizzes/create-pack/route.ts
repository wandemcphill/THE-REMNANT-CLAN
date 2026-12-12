import { NextResponse } from "next/server";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { createClient } from "@/lib/supabase/server";
import { drawReadyQuizPack, quizPackTitle } from "@/lib/quiz-banks";
import { ALL_QUIZ_PACK_IDS } from "@/lib/quiz-packs/catalog";
import type { QuizPackDifficulty } from "@/lib/quiz-packs/types";
import type { Profile, QuizTheme } from "@/types/database";

const THEMES = new Set<QuizTheme>(ALL_QUIZ_PACK_IDS);
const DIFFICULTIES = new Set<QuizPackDifficulty | "mixed">([
  "mixed",
  "easy",
  "medium",
  "hard",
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
  if (!THEMES.has(theme)) {
    return NextResponse.json({ error: "Unknown quiz pack" }, { status: 400 });
  }

  const rawCount = Number(body?.count);
  const count = Number.isFinite(rawCount) ? Math.max(4, Math.min(30, Math.trunc(rawCount))) : 10;
  const difficulty: QuizPackDifficulty | "mixed" = DIFFICULTIES.has(body?.difficulty)
    ? body.difficulty
    : "mixed";

  const affiliateId =
    typeof body?.affiliateId === "string" && body.affiliateId ? body.affiliateId : null;

  // Allow global clan_staff OR authorised affiliate host/moderator when launching inside an affiliate hub
  const { data: me } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const staffDenied = denyUnlessPrivilege(
    { userId: user.id, role: (me as Profile | null)?.role },
    "clan_staff",
    {
      unauth: "Sign in required",
      forbid: "Only TRC staff or authorised affiliate hosts can open a quiz pack",
    },
  );

  if (staffDenied) {
    let affiliateAllowed = false;
    if (affiliateId) {
      const [{ data: aff }, { data: affMod }] = await Promise.all([
        supabase
          .from("affiliate_communities")
          .select("id")
          .eq("id", affiliateId)
          .eq("owner_id", user.id)
          .maybeSingle(),
        supabase
          .from("affiliate_moderators")
          .select("id")
          .eq("affiliate_id", affiliateId)
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);
      affiliateAllowed = Boolean(aff || affMod);
    }
    if (!affiliateAllowed) {
      return staffDenied;
    }
  }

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

  const drawnQuestions = drawReadyQuizPack({ theme, count, difficulty });
  const { error: questionError } = await supabase.from("quiz_questions").insert(
    drawnQuestions.map((question, index) => ({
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
    const { error: deleteError } = await supabase.from("quiz_sessions").delete().eq("id", created.id);
    let closeError: { message: string } | null = null;
    if (deleteError) {
      const closed = await supabase
        .from("quiz_sessions")
        .update({ status: "completed", question_open: false })
        .eq("id", created.id);
      closeError = closed.error;
    }
    return NextResponse.json(
      {
        error: closeError
          ? `${questionError.message}. The empty round could not be closed: ${closeError.message}`
          : deleteError
            ? `${questionError.message}. The empty round was closed.`
            : questionError.message,
      },
      { status: 403 }
    );
  }

  return NextResponse.json({ id: created.id });
}
