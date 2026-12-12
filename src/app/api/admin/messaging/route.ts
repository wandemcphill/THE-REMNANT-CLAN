import { NextResponse } from "next/server";
import { logAdminAudit, requireClanAdminContext } from "@/lib/admin/admin-api-helpers";

export async function GET() {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  const { svc } = ctx;

  const [
    { data: config },
    { data: products },
    { data: reports },
    { data: unlocks },
    { data: reconcile },
  ] = await Promise.all([
    svc.from("trc_dm_access_config").select("*").eq("id", "default").maybeSingle(),
    svc.from("trc_dm_products").select("*").order("sort_order", { ascending: true }),
    svc
      .from("trc_dm_reports")
      .select("id, reporter_user_id, reported_user_id, thread_id, reason, status, created_at")
      .order("created_at", { ascending: false })
      .limit(30),
    svc
      .from("trc_dm_recipient_unlocks")
      .select("id, buyer_user_id, recipient_user_id, duration_type, price_trc, status, created_at, expires_at")
      .order("created_at", { ascending: false })
      .limit(40),
    svc.rpc("trc_coin_reconcile_supply"),
  ]);

  const reportRows = (reports ?? []) as Array<Record<string, unknown>>;
  const unlockRows = (unlocks ?? []) as Array<Record<string, unknown>>;

  const userIds = new Set<string>();
  for (const r of reportRows) {
    if (typeof r.reporter_user_id === "string") userIds.add(r.reporter_user_id);
    if (typeof r.reported_user_id === "string") userIds.add(r.reported_user_id);
  }
  for (const u of unlockRows) {
    if (typeof u.buyer_user_id === "string") userIds.add(u.buyer_user_id);
    if (typeof u.recipient_user_id === "string") userIds.add(u.recipient_user_id);
  }

  const usernameMap = new Map<string, string>();
  if (userIds.size > 0) {
    const { data: profiles } = await svc
      .from("profiles")
      .select("id, username")
      .in("id", Array.from(userIds));
    for (const p of (profiles ?? []) as Array<{ id: string; username: string | null }>) {
      if (p.username) usernameMap.set(p.id, p.username);
    }
  }

  const enrichedReports = reportRows.map((r) => ({
    ...r,
    reporter_username:
      typeof r.reporter_user_id === "string" ? usernameMap.get(r.reporter_user_id) ?? null : null,
    reported_username:
      typeof r.reported_user_id === "string" ? usernameMap.get(r.reported_user_id) ?? null : null,
  }));

  const enrichedUnlocks = unlockRows.map((u) => ({
    ...u,
    buyer_username:
      typeof u.buyer_user_id === "string" ? usernameMap.get(u.buyer_user_id) ?? null : null,
    recipient_username:
      typeof u.recipient_user_id === "string" ? usernameMap.get(u.recipient_user_id) ?? null : null,
  }));

  return NextResponse.json({
    ok: true,
    config,
    products: products ?? [],
    reports: enrichedReports,
    unlocks: enrichedUnlocks,
    reconciliation: reconcile ?? null,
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
    const intFields = [
      "gifter_tier_weight",
      "stage1_min_score",
      "stage1_quota",
      "stage1_window_days",
      "stage2_min_score",
      "stage2_quota",
      "stage2_window_days",
      "stage3_min_score",
      "stage3_quota",
      "stage3_window_days",
      "stage4_min_score",
      "stage4_min_player_level",
      "stage4_min_gifter_tier",
      "request_expiry_hours",
      "decline_cooldown_hours",
      "timed_pass_days",
    ] as const;

    for (const key of intFields) {
      if (body[key] !== undefined && Number.isFinite(Number(body[key]))) {
        patch[key] = Math.round(Number(body[key]));
      }
    }

    const { error } = await svc.from("trc_dm_access_config").update(patch).eq("id", "default");
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await logAdminAudit(svc, {
      eventType: "dm_access_config_updated",
      actorUserId: userId,
      entityType: "messaging_admin",
      entityId: "default",
      detail: patch,
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "update_product") {
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    if (!code) return NextResponse.json({ error: "product code required" }, { status: 400 });
    const patch: Record<string, unknown> = {
      updated_by: userId,
      updated_at: new Date().toISOString(),
    };
    if (Number.isFinite(Number(body.price_trc)) && Number(body.price_trc) > 0) {
      patch.price_trc = Number(body.price_trc);
    }
    if (body.promo_price_trc === null || body.promo_price_trc === "") {
      patch.promo_price_trc = null;
    } else if (Number.isFinite(Number(body.promo_price_trc)) && Number(body.promo_price_trc) > 0) {
      patch.promo_price_trc = Number(body.promo_price_trc);
    }
    if (body.duration_days === null || body.duration_days === "") {
      patch.duration_days = null;
    } else if (Number.isFinite(Number(body.duration_days)) && Number(body.duration_days) >= 1) {
      patch.duration_days = Math.min(365, Math.round(Number(body.duration_days)));
    }
    if (typeof body.is_active === "boolean") patch.is_active = body.is_active;

    const { error } = await svc.from("trc_dm_products").update(patch).eq("code", code);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await logAdminAudit(svc, {
      eventType: "dm_product_updated",
      actorUserId: userId,
      entityType: "messaging_admin",
      entityId: code,
      detail: patch,
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "review_report") {
    const reportId = typeof body?.reportId === "string" ? body.reportId.trim() : "";
    const status = typeof body?.status === "string" ? body.status : "";
    if (!reportId || !["reviewed", "actioned", "dismissed"].includes(status)) {
      return NextResponse.json({ error: "Invalid DM report payload" }, { status: 400 });
    }
    const { error } = await svc
      .from("trc_dm_reports")
      .update({ status, reviewed_by: userId, reviewed_at: new Date().toISOString() })
      .eq("id", reportId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await logAdminAudit(svc, {
      eventType: "dm_report_reviewed",
      actorUserId: userId,
      entityType: "messaging_admin",
      entityId: reportId,
      detail: { status },
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "expire_stale_requests") {
    const { data, error } = await svc.rpc("trc_dm_expire_stale_requests");
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await logAdminAudit(svc, {
      eventType: "dm_stale_requests_expired",
      actorUserId: userId,
      entityType: "messaging_admin",
      entityId: "default",
      detail: data ?? {},
    });
    return NextResponse.json({ ok: true, result: data ?? {} });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
