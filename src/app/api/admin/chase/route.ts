import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { logAdminAudit, requireClanAdminContext } from "@/lib/admin/admin-api-helpers";

const OPTION_IDS = ["a", "b", "c", "d"] as const;

export async function GET() {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  const { svc } = ctx;

  const [
    { data: config },
    { data: questions },
    { data: matches },
    { data: challengeReports },
    { data: auditLogs },
  ] = await Promise.all([
    svc.from("trc_chase_config").select("*").eq("id", "default").maybeSingle(),
    svc
      .from("trc_questions")
      .select("id, prompt, category, difficulty, review_status, source, language, created_at")
      .not("correct_option_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(150),
    svc
      .from("trc_arena_matches")
      .select("id, game_type, status, round, winner_user_id, created_at")
      .eq("game_type", "chase")
      .order("created_at", { ascending: false })
      .limit(20),
    svc
      .from("trc_challenge_reports")
      .select("id, challenge_id, reporter_user_id, reason, status, created_at")
      .order("created_at", { ascending: false })
      .limit(25),
    svc
      .from("trc_coin_audit_events")
      .select("id, event_type, actor_user_id, entity_type, entity_id, detail, created_at")
      .eq("entity_type", "chase_admin")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const reportRows = (challengeReports ?? []) as Array<Record<string, unknown>>;
  const reporterIds = Array.from(
    new Set(
      reportRows
        .map((r) => (typeof r.reporter_user_id === "string" ? r.reporter_user_id : null))
        .filter((v): v is string => Boolean(v)),
    ),
  );
  const reporterNameMap = new Map<string, string>();
  if (reporterIds.length > 0) {
    const { data: profiles } = await svc
      .from("profiles")
      .select("id, username")
      .in("id", reporterIds);
    for (const p of (profiles ?? []) as Array<{ id: string; username: string | null }>) {
      if (p.username) reporterNameMap.set(p.id, p.username);
    }
  }

  return NextResponse.json({
    ok: true,
    config,
    questions: questions ?? [],
    matches: matches ?? [],
    challengeReports: reportRows.map((r) => ({
      ...r,
      reporter_username:
        typeof r.reporter_user_id === "string"
          ? reporterNameMap.get(r.reporter_user_id) ?? null
          : null,
    })),
    auditLogs: auditLogs ?? [],
  });
}

export async function POST(request: Request) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  const { svc, userId } = ctx;

  const body = await request.json().catch(() => null);
  const action = typeof body?.action === "string" ? body.action : "";

  if (action === "update_config") {
    const patch: Record<string, unknown> = {
      updated_by: userId,
      updated_at: new Date().toISOString(),
    };
    if (typeof body.is_game_enabled === "boolean") {
      patch.is_game_enabled = body.is_game_enabled;
    }
    if (typeof body.sudden_death_enabled === "boolean") {
      patch.sudden_death_enabled = body.sudden_death_enabled;
    }
    if (body.stage_scoring_policy === "reset_per_stage" || body.stage_scoring_policy === "cumulative") {
      patch.stage_scoring_policy = body.stage_scoring_policy;
    }
    if (Number.isFinite(Number(body.hot_seat_timer_ms))) {
      patch.hot_seat_timer_ms = Math.max(5000, Math.min(120000, Math.round(Number(body.hot_seat_timer_ms))));
    }
    if (Number.isFinite(Number(body.chaser_timer_ms))) {
      patch.chaser_timer_ms = Math.max(5000, Math.min(120000, Math.round(Number(body.chaser_timer_ms))));
    }
    if (Number.isFinite(Number(body.normal_correct_points))) {
      patch.normal_correct_points = Math.max(1, Math.min(20, Math.round(Number(body.normal_correct_points))));
    }
    if (Number.isFinite(Number(body.chase_match_multiplier))) {
      patch.chase_match_multiplier = Math.max(2, Math.min(10, Math.round(Number(body.chase_match_multiplier))));
    }
    if (Number.isFinite(Number(body.hot_seat_capture_penalty))) {
      patch.hot_seat_capture_penalty = Math.max(-20, Math.min(0, Math.round(Number(body.hot_seat_capture_penalty))));
    }
    if (Number.isFinite(Number(body.hot_seat_misdirection_bonus))) {
      patch.hot_seat_misdirection_bonus = Math.max(0, Math.min(10, Math.round(Number(body.hot_seat_misdirection_bonus))));
    }
    if (Number.isFinite(Number(body.questions_per_player_per_stage))) {
      patch.questions_per_player_per_stage = Math.max(3, Math.min(15, Math.round(Number(body.questions_per_player_per_stage))));
    }
    if (Number.isFinite(Number(body.reveal_hold_ms))) {
      patch.reveal_hold_ms = Math.max(1000, Math.min(30000, Math.round(Number(body.reveal_hold_ms))));
    }

    const { error } = await svc.from("trc_chase_config").update(patch).eq("id", "default");
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await logAdminAudit(svc, {
      eventType: "chase_config_updated",
      actorUserId: userId,
      entityType: "chase_admin",
      entityId: "default",
      detail: patch,
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "create_question") {
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim().slice(0, 500) : "";
    const category = typeof body?.category === "string" ? body.category.trim().slice(0, 64) : "";
    const subcategory =
      typeof body?.subcategory === "string" && body.subcategory.trim()
        ? body.subcategory.trim().slice(0, 64)
        : category || "general";
    const difficulty =
      body?.difficulty === "easy" || body?.difficulty === "medium" || body?.difficulty === "hard"
        ? body.difficulty
        : "medium";
    const explanation =
      typeof body?.explanation === "string" ? body.explanation.trim().slice(0, 500) : "";
    const reviewStatus =
      body?.reviewStatus === "approved" || body?.reviewStatus === "in_review" || body?.reviewStatus === "draft"
        ? body.reviewStatus
        : "approved";
    const rawOptions = Array.isArray(body?.options) ? body.options : [];
    const options = rawOptions
      .map((o: unknown) => (typeof o === "string" ? o.trim().slice(0, 200) : ""))
      .filter(Boolean);
    const correctIndex = Number(body?.correctIndex);

    if (
      prompt.length < 8 ||
      !category ||
      options.length !== 4 ||
      !Number.isInteger(correctIndex) ||
      correctIndex < 0 ||
      correctIndex > 3
    ) {
      return NextResponse.json(
        { error: "Prompt (min 8 chars), category, 4 options, and valid correctIndex (0-3) are required." },
        { status: 400 },
      );
    }

    const fingerprint = createHash("sha256")
      .update(`${category.toLowerCase()}::${prompt.toLowerCase()}`)
      .digest("hex")
      .slice(0, 32);

    const { data: existingFamily } = await svc
      .from("trc_question_families")
      .select("id")
      .eq("fact_fingerprint", fingerprint)
      .maybeSingle();

    let familyId = existingFamily?.id as string | undefined;
    if (!familyId) {
      const { data: createdFamily, error: famErr } = await svc
        .from("trc_question_families")
        .insert({
          fact_fingerprint: fingerprint,
          canonical_fact: explanation || prompt,
          primary_category: category,
          subcategory,
          created_by: userId,
        })
        .select("id")
        .single();
      if (famErr || !createdFamily) {
        return NextResponse.json({ error: famErr?.message ?? "Could not create question family" }, { status: 400 });
      }
      familyId = createdFamily.id;
    }

    const optionsCanonical = options.map((text: string, i: number) => ({
      id: OPTION_IDS[i],
      text,
    }));
    const correctOptionId = OPTION_IDS[correctIndex];

    const { data: inserted, error: insertErr } = await svc
      .from("trc_questions")
      .insert({
        question_family_id: familyId,
        prompt,
        options,
        options_canonical: optionsCanonical,
        correct_index: correctIndex,
        correct_option_id: correctOptionId,
        explanation: explanation || `Verified answer: ${options[correctIndex]}.`,
        category,
        subcategory,
        difficulty,
        source: "admin_curated",
        provenance: "TRC Admin CHASE Desk",
        review_status: reviewStatus,
        reviewed_by: reviewStatus === "approved" ? userId : null,
        reviewed_at: reviewStatus === "approved" ? new Date().toISOString() : null,
        created_by: userId,
        language: "en",
        ai_generated: false,
      })
      .select("id")
      .single();

    if (insertErr || !inserted) {
      return NextResponse.json({ error: insertErr?.message ?? "Could not insert question" }, { status: 400 });
    }

    const { data: matchingCol } = await svc
      .from("trc_question_collections")
      .select("id")
      .eq("id", category)
      .maybeSingle();
    if (matchingCol?.id) {
      await svc
        .from("trc_question_collection_items")
        .upsert({ collection_id: matchingCol.id, question_id: inserted.id });
    }

    await logAdminAudit(svc, {
      eventType: "chase_question_created",
      actorUserId: userId,
      entityType: "chase_admin",
      entityId: inserted.id,
      detail: { category, difficulty, reviewStatus },
    });
    return NextResponse.json({ ok: true, id: inserted.id });
  }

  if (action === "moderate_question") {
    const questionId = typeof body?.questionId === "string" ? body.questionId.trim() : "";
    const reviewStatus = typeof body?.reviewStatus === "string" ? body.reviewStatus : "";
    if (!questionId || !["approved", "in_review", "rejected"].includes(reviewStatus)) {
      return NextResponse.json({ error: "Valid questionId and reviewStatus required" }, { status: 400 });
    }
    const { error } = await svc
      .from("trc_questions")
      .update({
        review_status: reviewStatus,
        reviewed_by: userId,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", questionId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await logAdminAudit(svc, {
      eventType: "chase_question_moderated",
      actorUserId: userId,
      entityType: "chase_admin",
      entityId: questionId,
      detail: { reviewStatus },
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "review_challenge_report") {
    const reportId = typeof body?.reportId === "string" ? body.reportId.trim() : "";
    const status = typeof body?.status === "string" ? body.status : "";
    if (!reportId || !["reviewed", "dismissed", "actioned"].includes(status)) {
      return NextResponse.json({ error: "Invalid challenge report review payload" }, { status: 400 });
    }
    const { data: report } = await svc
      .from("trc_challenge_reports")
      .select("challenge_id")
      .eq("id", reportId)
      .maybeSingle();

    const { error } = await svc
      .from("trc_challenge_reports")
      .update({ status, reviewed_by: userId, reviewed_at: new Date().toISOString() })
      .eq("id", reportId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    if (status === "actioned" && report?.challenge_id) {
      await svc
        .from("trc_challenges")
        .update({ status: "cancelled" })
        .eq("id", report.challenge_id)
        .eq("status", "open");
    }

    await logAdminAudit(svc, {
      eventType: "challenge_report_reviewed",
      actorUserId: userId,
      entityType: "chase_admin",
      entityId: reportId,
      detail: { status },
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "log_dispute_review") {
    // Audited dispute record — never silently rewrites completed match scores or ledger postings
    const matchId = typeof body?.matchId === "string" ? body.matchId.trim() : "";
    const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) : "";
    if (!matchId || note.length < 5) {
      return NextResponse.json({ error: "Match ID and dispute note required" }, { status: 400 });
    }
    await logAdminAudit(svc, {
      eventType: "chase_match_dispute_logged",
      actorUserId: userId,
      entityType: "chase_admin",
      entityId: matchId,
      detail: { note },
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
