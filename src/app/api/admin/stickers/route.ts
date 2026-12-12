import { NextResponse } from "next/server";
import { logAdminAudit, requireClanAdminContext } from "@/lib/admin/admin-api-helpers";

export async function GET() {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  const { svc } = ctx;

  const [{ data: packs }, { data: stickers }, { data: gifts }] = await Promise.all([
    svc.from("trc_sticker_packs").select("*").order("price_trc", { ascending: true }),
    svc
      .from("trc_stickers")
      .select(
        "id, slug, phrase, meaning, example_usage, language, regional_origin, moderation_class, cultural_verification_status, approval_status, asset_url, pack_id",
      )
      .order("cultural_verification_status", { ascending: false })
      .order("phrase", { ascending: true })
      .limit(500),
    svc
      .from("trc_simple_gift_catalog")
      .select("*")
      .order("sort_order", { ascending: true }),
  ]);

  return NextResponse.json({
    ok: true,
    packs: packs ?? [],
    stickers: stickers ?? [],
    gifts: gifts ?? [],
  });
}

export async function POST(request: Request) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  const { svc, userId } = ctx;

  const body = await request.json().catch(() => null);
  const action = typeof body?.action === "string" ? body.action : "";

  if (action === "update_sticker") {
    const stickerId = typeof body?.stickerId === "string" ? body.stickerId.trim() : "";
    if (!stickerId) {
      return NextResponse.json({ error: "stickerId is required" }, { status: 400 });
    }
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.meaning === "string") patch.meaning = body.meaning.trim();
    if (typeof body.example_usage === "string") patch.example_usage = body.example_usage.trim();
    if (["editorial_verified", "pending_native_review", "native_verified"].includes(body.cultural_verification_status)) {
      patch.cultural_verification_status = body.cultural_verification_status;
    }
    if (["draft", "in_review", "approved", "rejected", "retired"].includes(body.approval_status)) {
      patch.approval_status = body.approval_status;
    }
    if (["all_ages", "mild_banter", "restricted"].includes(body.moderation_class)) {
      patch.moderation_class = body.moderation_class;
    }
    const { error } = await svc.from("trc_stickers").update(patch).eq("id", stickerId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await logAdminAudit(svc, {
      eventType: "sticker_moderated",
      actorUserId: userId,
      entityType: "stickers_admin",
      entityId: stickerId,
      detail: patch,
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "update_pack") {
    const packId = typeof body?.packId === "string" ? body.packId.trim() : "";
    if (!packId) {
      return NextResponse.json({ error: "packId is required" }, { status: 400 });
    }
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (Number.isFinite(Number(body.price_trc)) && Number(body.price_trc) >= 0) {
      patch.price_trc = Number(body.price_trc);
      patch.is_free = Number(body.price_trc) === 0;
    }
    if (typeof body.is_giftable === "boolean") patch.is_giftable = body.is_giftable;
    if (["draft", "in_review", "published", "retired"].includes(body.status)) {
      patch.status = body.status;
    }
    const { error } = await svc.from("trc_sticker_packs").update(patch).eq("id", packId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await logAdminAudit(svc, {
      eventType: "sticker_pack_updated",
      actorUserId: userId,
      entityType: "stickers_admin",
      entityId: packId,
      detail: patch,
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "update_gift_item") {
    const giftId = typeof body?.giftId === "string" ? body.giftId.trim() : "";
    if (!giftId) {
      return NextResponse.json({ error: "giftId is required" }, { status: 400 });
    }
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (Number.isFinite(Number(body.price_trc)) && Number(body.price_trc) > 0) {
      patch.price_trc = Number(body.price_trc);
    }
    if (typeof body.is_active === "boolean") patch.is_active = body.is_active;

    const { error } = await svc.from("trc_simple_gift_catalog").update(patch).eq("id", giftId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await logAdminAudit(svc, {
      eventType: "simple_gift_updated",
      actorUserId: userId,
      entityType: "stickers_admin",
      entityId: giftId,
      detail: patch,
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
