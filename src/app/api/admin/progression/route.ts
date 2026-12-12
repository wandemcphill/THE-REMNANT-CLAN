import { NextResponse } from "next/server";
import { logAdminAudit, requireClanAdminContext } from "@/lib/admin/admin-api-helpers";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";

export async function GET() {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  const { svc, role } = ctx;

  const [
    { data: progressionConfig },
    { data: gifterTiers },
    { data: seasons },
    { data: anomalies },
    { data: failedGifts },
    { data: refundableGifts },
  ] = await Promise.all([
    svc.from("trc_progression_config").select("*").eq("id", "default").maybeSingle(),
    svc.from("trc_gifter_tier_config").select("*").order("tier", { ascending: true }),
    svc.from("trc_seasons").select("*").order("starts_at", { ascending: false }).limit(12),
    svc
      .from("trc_rating_anomalies")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30),
    svc
      .from("trc_gifts")
      .select("id, sender_user_id, beneficiary_profile_id, gross_amount, gift_kind, status, created_at, refunded_at, refund_reason")
      .neq("status", "delivered")
      .order("created_at", { ascending: false })
      .limit(20),
    svc
      .from("trc_gifts")
      .select("id, sender_user_id, beneficiary_profile_id, gross_amount, gift_kind, status, created_at, context_type")
      .eq("status", "delivered")
      .in("gift_kind", ["simple_appreciation", "sticker_pack_gift"])
      .order("created_at", { ascending: false })
      .limit(25),
  ]);

  return NextResponse.json({
    ok: true,
    isOwner: isPlatformOwnerRole(role),
    progressionConfig,
    gifterTiers: gifterTiers ?? [],
    seasons: seasons ?? [],
    anomalies: anomalies ?? [],
    failedGifts: failedGifts ?? [],
    refundableGifts: refundableGifts ?? [],
  });
}

export async function POST(request: Request) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  const { svc, userId, role } = ctx;

  const body = await request.json().catch(() => null);
  const action = typeof body?.action === "string" ? body.action : "";

  if (action === "update_gifter_tier") {
    const tier = Number(body?.tier);
    const minSpendTrc = Number(body?.min_spend_trc);
    const badgeName = typeof body?.badge_name === "string" ? body.badge_name.trim() : "";
    if (!Number.isInteger(tier) || tier < 0 || tier > 6 || !Number.isFinite(minSpendTrc) || minSpendTrc < 0 || !badgeName) {
      return NextResponse.json({ error: "Valid tier, badge_name and min_spend_trc required" }, { status: 400 });
    }
    const { error } = await svc
      .from("trc_gifter_tier_config")
      .update({
        badge_name: badgeName,
        min_spend_trc: minSpendTrc,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      })
      .eq("tier", tier);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await logAdminAudit(svc, {
      eventType: "gifter_tier_rule_updated",
      actorUserId: userId,
      entityType: "progression_admin",
      entityId: String(tier),
      detail: { badgeName, minSpendTrc },
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "update_progression_config") {
    const patch: Record<string, unknown> = {
      updated_by: userId,
      updated_at: new Date().toISOString(),
    };
    const intFields = [
      "min_ranked_matches_for_level_1",
      "single_game_level_cap",
      "min_matches_for_leaderboard",
      "repeat_opponent_window_hours",
      "repeat_opponent_full_weight_cap",
    ] as const;
    for (const key of intFields) {
      if (body[key] !== undefined && Number.isFinite(Number(body[key]))) {
        patch[key] = Math.round(Number(body[key]));
      }
    }
    const { error } = await svc.from("trc_progression_config").update(patch).eq("id", "default");
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await logAdminAudit(svc, {
      eventType: "progression_config_updated",
      actorUserId: userId,
      entityType: "progression_admin",
      entityId: "default",
      detail: patch,
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "review_anomaly") {
    const anomalyId = typeof body?.anomalyId === "string" ? body.anomalyId.trim() : "";
    const status = typeof body?.status === "string" ? body.status : "";
    if (!anomalyId || !["reviewed", "dismissed", "confirmed_abuse"].includes(status)) {
      return NextResponse.json({ error: "Invalid anomaly payload" }, { status: 400 });
    }
    const { error } = await svc
      .from("trc_rating_anomalies")
      .update({ status, reviewed_by: userId, reviewed_at: new Date().toISOString() })
      .eq("id", anomalyId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await logAdminAudit(svc, {
      eventType: "rating_anomaly_reviewed",
      actorUserId: userId,
      entityType: "progression_admin",
      entityId: anomalyId,
      detail: { status },
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "refund_gift") {
    if (!isPlatformOwnerRole(role)) {
      return NextResponse.json(
        { error: "Only the platform owner can reverse and refund gifts." },
        { status: 403 },
      );
    }
    const giftId = typeof body?.giftId === "string" ? body.giftId.trim() : "";
    const reason =
      typeof body?.reason === "string" && body.reason.trim().length >= 3
        ? body.reason.trim().slice(0, 200)
        : "Owner audited reversal";
    const idempotencyKey =
      typeof body?.idempotencyKey === "string" && body.idempotencyKey.trim().length >= 8
        ? body.idempotencyKey.trim()
        : `refund-${giftId}`;
    if (!giftId) {
      return NextResponse.json({ error: "giftId is required" }, { status: 400 });
    }
    const { data: refundRes, error } = await svc.rpc("trc_refund_gift", {
      p_gift_id: giftId,
      p_reason: reason,
      p_idempotency_key: idempotencyKey,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    await logAdminAudit(svc, {
      eventType: "gift_refunded_by_owner",
      actorUserId: userId,
      entityType: "trc_gifts",
      entityId: giftId,
      detail: { reason, result: refundRes ?? {} },
    });
    return NextResponse.json({ ok: true, refund: refundRes });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
