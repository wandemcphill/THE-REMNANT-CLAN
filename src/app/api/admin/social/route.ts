import { NextResponse } from "next/server";
import { logAdminAudit, requireClanAdminContext } from "@/lib/admin/admin-api-helpers";

export async function GET() {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  const { svc } = ctx;

  const [
    { data: photoReports },
    { data: milestones },
    { data: topFollowerAccounts },
    { data: recentActivity },
    { data: followAbuseFlags },
  ] = await Promise.all([
    svc
      .from("trc_profile_photo_reports")
      .select("id, reported_user_id, reporter_user_id, avatar_url, reason, status, created_at")
      .order("created_at", { ascending: false })
      .limit(30),
    svc
      .from("trc_follower_milestones")
      .select("*")
      .order("sort_order", { ascending: true }),
    svc
      .from("profiles")
      .select("id, username, display_name, follower_count, following_count, profile_photo_flagged, player_level")
      .order("follower_count", { ascending: false })
      .limit(20),
    svc
      .from("trc_public_activity_events")
      .select("id, actor_user_id, activity_type, title, visibility, created_at")
      .order("created_at", { ascending: false })
      .limit(25),
    svc
      .from("trc_social_follow_abuse_flags")
      .select("id, user_id, flag_reason, event_count, window_minutes, status, created_at")
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const photoRows = (photoReports ?? []) as Array<Record<string, unknown>>;
  const abuseRows = (followAbuseFlags ?? []) as Array<Record<string, unknown>>;

  const userIds = new Set<string>();
  for (const r of photoRows) {
    if (typeof r.reported_user_id === "string") userIds.add(r.reported_user_id);
    if (typeof r.reporter_user_id === "string") userIds.add(r.reporter_user_id);
  }
  for (const f of abuseRows) {
    if (typeof f.user_id === "string") userIds.add(f.user_id);
  }

  const profileMap = new Map<string, { username: string | null; avatar_url: string | null }>();
  if (userIds.size > 0) {
    const { data: profiles } = await svc
      .from("profiles")
      .select("id, username, avatar_url")
      .in("id", Array.from(userIds));
    for (const p of (profiles ?? []) as Array<{
      id: string;
      username: string | null;
      avatar_url: string | null;
    }>) {
      profileMap.set(p.id, { username: p.username, avatar_url: p.avatar_url });
    }
  }

  return NextResponse.json({
    ok: true,
    photoReports: photoRows.map((r) => {
      const reported =
        typeof r.reported_user_id === "string" ? profileMap.get(r.reported_user_id) : null;
      const reporter =
        typeof r.reporter_user_id === "string" ? profileMap.get(r.reporter_user_id) : null;
      return {
        ...r,
        reported_username: reported?.username ?? null,
        reporter_username: reporter?.username ?? null,
        current_avatar_url: r.avatar_url ?? reported?.avatar_url ?? null,
      };
    }),
    milestones: milestones ?? [],
    topFollowerAccounts: topFollowerAccounts ?? [],
    recentActivity: recentActivity ?? [],
    followAbuseFlags: abuseRows.map((f) => ({
      ...f,
      username: typeof f.user_id === "string" ? profileMap.get(f.user_id)?.username ?? null : null,
    })),
  });
}

export async function POST(request: Request) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  const { svc, userId } = ctx;

  const body = await request.json().catch(() => null);
  const action = typeof body?.action === "string" ? body.action : "";

  if (action === "review_photo_report") {
    const reportId = typeof body?.reportId === "string" ? body.reportId.trim() : "";
    const status = body?.status === "dismissed" ? "dismissed" : body?.status === "removed" ? "removed" : "";
    const note = typeof body?.note === "string" ? body.note.trim().slice(0, 300) : null;
    if (!reportId || !status) {
      return NextResponse.json({ error: "reportId and valid status required" }, { status: 400 });
    }

    const { data: report } = await svc
      .from("trc_profile_photo_reports")
      .select("reported_user_id")
      .eq("id", reportId)
      .maybeSingle();

    const { error } = await ctx.supabase.rpc("trc_moderate_profile_photo_report", {
      p_report_id: reportId,
      p_decision: status === "removed" ? "remove" : "dismiss",
      p_note: note,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await logAdminAudit(svc, {
      eventType: "profile_photo_moderated",
      actorUserId: userId,
      subjectUserId: report?.reported_user_id ?? null,
      entityType: "social_admin",
      entityId: reportId,
      detail: { status, note },
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "update_milestone") {
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    const minFollowers = Number(body?.min_followers);
    const isActive = Boolean(body?.is_active);
    if (!code || !Number.isFinite(minFollowers) || minFollowers < 1) {
      return NextResponse.json({ error: "Valid code and min_followers required" }, { status: 400 });
    }
    const { error } = await svc
      .from("trc_follower_milestones")
      .update({
        min_followers: Math.round(minFollowers),
        is_active: isActive,
        updated_at: new Date().toISOString(),
      })
      .eq("code", code);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await logAdminAudit(svc, {
      eventType: "follower_milestone_updated",
      actorUserId: userId,
      entityType: "social_admin",
      entityId: code,
      detail: { minFollowers, isActive },
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "review_follow_abuse") {
    const flagId = typeof body?.flagId === "string" ? body.flagId.trim() : "";
    const status = body?.status === "reviewed" || body?.status === "dismissed" ? body.status : "";
    if (!flagId || !status) {
      return NextResponse.json({ error: "Valid flagId and status required" }, { status: 400 });
    }
    const { error } = await svc
      .from("trc_social_follow_abuse_flags")
      .update({
        status,
        reviewed_by: userId,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", flagId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await logAdminAudit(svc, {
      eventType: "follow_abuse_flag_reviewed",
      actorUserId: userId,
      entityType: "social_admin",
      entityId: flagId,
      detail: { status },
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
