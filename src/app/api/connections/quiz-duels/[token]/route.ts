import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { createClient } from "@/lib/supabase/server";
import { getPackQuestionById } from "@/lib/quiz-packs/service";
import { QUIZ_PACK_BY_ID } from "@/lib/quiz-packs/catalog";
import type { QuizPackId } from "@/lib/quiz-packs/types";
import { getQuizPackPoints, getSynchronizedDuelQuestionIndex } from "@/lib/connections/quiz-duels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ token: string }> };
type DuelStatus = "waiting" | "active" | "completed" | "expired";

async function getViewerId(): Promise<string | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user?.id ?? null;
}

async function loadAuthorizedDuel(token: string, userId: string) {
  const db = createServiceRoleClient();
  if (!db) return { error: "Shared quiz service is unavailable.", status: 503 as const };
  const { data: challenge, error: challengeError } = await db
    .from("trc_challenges")
    .select("id, status, game_type, creator_user_id, target_user_id")
    .eq("token", token)
    .maybeSingle();
  if (challengeError) return { error: "Unable to load the challenge.", status: 503 as const };
  if (!challenge) return { error: "Quiz challenge not found.", status: 404 as const };

  const { data: participants, error: participantsError } = await db
    .from("trc_challenge_participants")
    .select("user_id, joined_at")
    .eq("challenge_id", challenge.id)
    .order("joined_at", { ascending: true });
  if (participantsError) return { error: "Unable to verify challenge participants.", status: 503 as const };
  const participantIds = (participants ?? []).map((participant) => String(participant.user_id));
  if (
    !participantIds.includes(userId) ||
    participantIds.length !== 2 ||
    !participantIds.includes(String(challenge.creator_user_id)) ||
    !participantIds.includes(String(challenge.target_user_id))
  ) {
    return { error: "Only the two invited participants can enter this quiz.", status: 403 as const };
  }

  const { data: duel, error: duelError } = await db
    .from("trc_connections_quiz_duels")
    .select("id, challenge_id, challenge_token, game_type, pack_id, question_ids, question_count, question_seconds, status, challenger_ready_at, recipient_ready_at, started_at, expires_at")
    .eq("challenge_id", challenge.id)
    .maybeSingle();
  if (duelError) return { error: "Unable to load the shared quiz session.", status: 503 as const };
  if (!duel) return { error: "The shared quiz session has not started yet.", status: 409 as const };
  if (duel.challenge_token !== token) return { error: "Challenge token does not match this session.", status: 403 as const };
  if (challenge.status !== "started" && challenge.status !== "completed") {
    return { error: "Both participants must accept before the quiz begins.", status: 409 as const };
  }
  return { db, challenge, participants: participantIds, duel };
}

function titleForDuel(gameType: string, packId: string): string {
  if (gameType === "quiz_show") return "Quiz Show Studio · Friends Duel";
  if (packId === "all_mixed") return "TRC Mixed Quiz Challenge";
  return QUIZ_PACK_BY_ID[packId as QuizPackId]?.shortTitle ?? "TRC Quiz Pack Duel";
}

export async function GET(_request: Request, context: RouteContext) {
  const { token } = await context.params;
  const cleanToken = typeof token === "string" ? token.trim() : "";
  if (!cleanToken) return NextResponse.json({ error: "Challenge token required." }, { status: 400 });
  const userId = await getViewerId();
  if (!userId) return NextResponse.json({ error: "Sign in to enter this quiz." }, { status: 401 });

  const loaded = await loadAuthorizedDuel(cleanToken, userId);
  if ("error" in loaded) return NextResponse.json({ error: loaded.error }, { status: loaded.status });
  const { db, challenge, participants, duel } = loaded;
  const now = Date.now();
  const startMs = duel.started_at ? Date.parse(duel.started_at) : null;
  const endMs = startMs == null
    ? null
    : startMs + Number(duel.question_count) * Number(duel.question_seconds) * 1000;
  let status = duel.status as DuelStatus;

  if (status === "waiting" && now >= Date.parse(duel.expires_at)) {
    status = "expired";
    await db.from("trc_connections_quiz_duels")
      .update({ status })
      .eq("id", duel.id)
      .eq("status", "waiting");
  } else if (status === "active" && endMs != null && now >= endMs) {
    status = "completed";
    await db.from("trc_connections_quiz_duels")
      .update({ status, completed_at: new Date(now).toISOString() })
      .eq("id", duel.id)
      .eq("status", "active");
  } else if (status === "active" && now >= Date.parse(duel.expires_at)) {
    status = "expired";
    await db.from("trc_connections_quiz_duels")
      .update({ status })
      .eq("id", duel.id)
      .eq("status", "active");
  }

  const { data: answers, error: answersError } = await db
    .from("trc_connections_quiz_duel_answers")
    .select("user_id, question_id, is_correct, points_awarded")
    .eq("duel_id", duel.id);
  if (answersError) return NextResponse.json({ error: "Unable to load quiz scores." }, { status: 503 });

  const answerRows = answers ?? [];
  const currentIndex =
    status === "active" && duel.started_at
      ? getSynchronizedDuelQuestionIndex(
          duel.started_at,
          Number(duel.question_seconds),
          Number(duel.question_count),
          now,
        )
      : 0;
  const currentQuestionId =
    status === "active" && currentIndex < duel.question_ids.length
      ? duel.question_ids[currentIndex]
      : null;
  const currentQuestion = currentQuestionId ? getPackQuestionById(currentQuestionId) : null;
  if (currentQuestionId && !currentQuestion) {
    return NextResponse.json({ error: "A question in this shared pack is unavailable." }, { status: 503 });
  }

  const { data: profiles } = await db
    .from("profiles")
    .select("id, display_name, username")
    .in("id", participants);
  const names = new Map((profiles ?? []).map((profile) => [
    String(profile.id),
    String(profile.display_name || profile.username || "TRC Player"),
  ]));
  const players = participants.map((id) => {
    const ownAnswers = answerRows.filter((answer) => answer.user_id === id);
    const isChallenger = id === String(challenge.creator_user_id);
    const readyAt = isChallenger ? duel.challenger_ready_at : duel.recipient_ready_at;
    return {
      userId: id,
      name: names.get(id) ?? "TRC Player",
      answered: ownAnswers.length,
      score: ownAnswers.reduce((sum, answer) => sum + Number(answer.points_awarded ?? 0), 0),
      isViewer: id === userId,
      ready: Boolean(readyAt),
    };
  });
  const myCurrentAnswer = answerRows.find((answer) => answer.user_id === userId && answer.question_id === currentQuestionId);
  const questionDeadlineAt =
    currentQuestionId && startMs != null
      ? new Date(startMs + (currentIndex + 1) * Number(duel.question_seconds) * 1000).toISOString()
      : null;

  return NextResponse.json({
    ok: true,
    status,
    title: titleForDuel(duel.game_type, duel.pack_id),
    totalQuestions: Number(duel.question_count),
    questionSeconds: Number(duel.question_seconds),
    currentIndex,
    questionDeadlineAt,
    answeredCurrent: Boolean(myCurrentAnswer),
    currentQuestion: status === "active" && currentQuestion
      ? {
          id: currentQuestion.id,
          prompt: currentQuestion.prompt,
          options: currentQuestion.options,
          difficulty: currentQuestion.difficulty,
          subcategory: currentQuestion.subcategory,
        }
      : null,
    players,
    winnerUserId: status === "completed" && players[0].score !== players[1].score
      ? players.reduce((winner, player) => (player.score >= winner.score ? player : winner)).userId
      : null,
    expired: status === "expired",
  });
}

export async function POST(request: Request, context: RouteContext) {
  const { token } = await context.params;
  const cleanToken = typeof token === "string" ? token.trim() : "";
  if (!cleanToken) return NextResponse.json({ error: "Challenge token required." }, { status: 400 });
  const userId = await getViewerId();
  if (!userId) return NextResponse.json({ error: "Sign in to answer this quiz." }, { status: 401 });

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const action = typeof body?.action === "string" ? body.action : "answer";
  const loaded = await loadAuthorizedDuel(cleanToken, userId);
  if ("error" in loaded) return NextResponse.json({ error: loaded.error }, { status: loaded.status });
  const { db, challenge, duel } = loaded;

  if (action === "ready") {
    if (duel.status !== "waiting") {
      return NextResponse.json({ ok: true, status: duel.status });
    }
    if (Date.now() >= Date.parse(duel.expires_at)) {
      await db.from("trc_connections_quiz_duels")
        .update({ status: "expired" })
        .eq("id", duel.id)
        .eq("status", "waiting");
      return NextResponse.json({ error: "The readiness window has expired. Create a new challenge.", status: "expired" }, { status: 409 });
    }

    const readyColumn = userId === String(challenge.creator_user_id)
      ? "challenger_ready_at"
      : "recipient_ready_at";
    const readyAt = new Date().toISOString();
    await db.from("trc_connections_quiz_duels")
      .update({ [readyColumn]: readyAt })
      .eq("id", duel.id)
      .eq("status", "waiting")
      .is(readyColumn, null);

    const { data: latest, error: latestError } = await db
      .from("trc_connections_quiz_duels")
      .select("status, challenger_ready_at, recipient_ready_at, question_count, question_seconds")
      .eq("id", duel.id)
      .maybeSingle();
    if (latestError || !latest) {
      return NextResponse.json({ error: "Unable to confirm readiness." }, { status: 503 });
    }

    if (latest.status === "waiting" && latest.challenger_ready_at && latest.recipient_ready_at) {
      const startedAt = new Date();
      const expiresAt = new Date(
        startedAt.getTime() + Number(latest.question_count) * Number(latest.question_seconds) * 1000 + 5 * 60_000,
      );
      await db.from("trc_connections_quiz_duels")
        .update({
          status: "active",
          started_at: startedAt.toISOString(),
          expires_at: expiresAt.toISOString(),
        })
        .eq("id", duel.id)
        .eq("status", "waiting");
    }

    const { data: after } = await db
      .from("trc_connections_quiz_duels")
      .select("status, challenger_ready_at, recipient_ready_at")
      .eq("id", duel.id)
      .maybeSingle();
    return NextResponse.json({
      ok: true,
      status: after?.status ?? latest.status,
      ready: true,
      bothReady: Boolean(after?.challenger_ready_at && after?.recipient_ready_at),
    });
  }

  if (action !== "answer") {
    return NextResponse.json({ error: "Unsupported quiz action." }, { status: 400 });
  }
  const questionId = typeof body?.questionId === "string" ? body.questionId : "";
  const selectedIndex = Number(body?.selectedIndex);
  if (!questionId || !Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 3) {
    return NextResponse.json({ error: "Choose one of the four answer options." }, { status: 400 });
  }
  if (duel.status !== "active" || !duel.started_at) {
    return NextResponse.json({ error: "Both players must be ready before the quiz starts." }, { status: 409 });
  }

  const now = Date.now();
  const currentIndex = getSynchronizedDuelQuestionIndex(
    duel.started_at,
    Number(duel.question_seconds),
    Number(duel.question_count),
    now,
  );
  if (currentIndex >= duel.question_count) {
    await db.from("trc_connections_quiz_duels")
      .update({ status: "completed", completed_at: new Date(now).toISOString() })
      .eq("id", duel.id)
      .eq("status", "active");
    return NextResponse.json({ error: "The quiz has finished." }, { status: 409 });
  }

  const expectedQuestionId = duel.question_ids[currentIndex];
  if (questionId !== expectedQuestionId) {
    return NextResponse.json({ error: "That question is no longer active. The challenge clock is shared by both players." }, { status: 409 });
  }

  const question = getPackQuestionById(questionId);
  if (!question) return NextResponse.json({ error: "Question not found." }, { status: 404 });
  const isCorrect = selectedIndex === question.correctIndex;
  const pointsAwarded = getQuizPackPoints(question.difficulty, isCorrect);
  const { error: insertError } = await db.from("trc_connections_quiz_duel_answers").insert({
    duel_id: duel.id,
    user_id: userId,
    question_id: questionId,
    selected_index: selectedIndex,
    is_correct: isCorrect,
    points_awarded: pointsAwarded,
    answered_at: new Date(now).toISOString(),
  });
  if (insertError) {
    if (insertError.code === "23505") {
      return NextResponse.json({ error: "Your answer for this question has already been recorded." }, { status: 409 });
    }
    return NextResponse.json({ error: "Your answer could not be saved." }, { status: 503 });
  }

  return NextResponse.json({ ok: true, recorded: true, pointsAwarded });
}