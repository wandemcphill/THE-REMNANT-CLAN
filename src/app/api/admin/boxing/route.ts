import { NextRequest, NextResponse } from "next/server";
import { logAdminAudit, requireClanAdminContext } from "@/lib/admin/admin-api-helpers";
import { getBoxingEcosystemService } from "@/lib/boxing/ecosystem-service";
import {
  getBoxingService,
  handleBoxingError,
  readJsonBody,
} from "@/lib/boxing/runtime";
import { sanitizeText } from "@/lib/boxing/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  try {
    const service = getBoxingService();
    const eco = getBoxingEcosystemService();
    const [settings, catalog, audit, tournaments, championship, ecoAudit] = await Promise.all([
      service.getSettings(),
      service.listCatalog(true),
      service.getSettingsAudit(25),
      service.listTournaments(),
      eco.getHeavyweightChampionshipOverview(),
      Promise.resolve(eco.listAdminAuditLogs()),
    ]);
    return NextResponse.json({
      ok: true,
      settings,
      catalog,
      audit,
      tournaments,
      championship,
      ecoAudit,
    });
  } catch (err) {
    return handleBoxingError(err);
  }
}

export async function PUT(request: NextRequest) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  try {
    const service = getBoxingService();
    const before = await service.getSettings();
    const body = await readJsonBody(request);
    const patch: Record<string, unknown> = {};
    for (const boolKey of [
      "enabled",
      "shopLivePurchasingEnabled",
      "pricesEnabled",
      "tournamentsEnabled",
      "paidTournamentsEnabled",
      "onlinePvpEnabled",
    ] as const) {
      if (typeof body[boolKey] === "boolean") patch[boolKey] = body[boolKey];
    }
    if (
      typeof body.trainingCreditPriceTrc === "number" &&
      body.trainingCreditPriceTrc >= 0
    ) {
      patch.trainingCreditPriceTrc = body.trainingCreditPriceTrc;
    }
    if (
      typeof body.thirdSlotUnlockPriceTrc === "number" &&
      body.thirdSlotUnlockPriceTrc >= 0
    ) {
      patch.thirdSlotUnlockPriceTrc = body.thirdSlotUnlockPriceTrc;
    }

    const settings = await service.updateSettings(ctx.userId, patch);
    await logAdminAudit(ctx.svc, {
      eventType: "boxing_settings_update",
      actorUserId: ctx.userId,
      entityType: "boxing_admin",
      entityId: "settings",
      detail: { before, after: settings },
    });
    return NextResponse.json({ ok: true, settings });
  } catch (err) {
    return handleBoxingError(err);
  }
}

export async function PATCH(request: NextRequest) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  try {
    const service = getBoxingService();
    const body = await readJsonBody(request);
    const itemId = sanitizeText(body.itemId, 64);
    if (!itemId) {
      return NextResponse.json(
        { ok: false, error: "itemId is required.", code: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }
    const patch: {
      priceTrc?: number;
      active?: boolean;
      name?: string;
      description?: string;
    } = {};
    if (typeof body.priceTrc === "number") patch.priceTrc = body.priceTrc;
    if (typeof body.active === "boolean") patch.active = body.active;
    if (typeof body.name === "string") patch.name = body.name;
    if (typeof body.description === "string") patch.description = body.description;

    const item = await service.updateCatalogItem(ctx.userId, itemId, patch);
    await logAdminAudit(ctx.svc, {
      eventType: "boxing_catalog_update",
      actorUserId: ctx.userId,
      entityType: "boxing_catalog",
      entityId: itemId,
      detail: { patch, item },
    });
    return NextResponse.json({ ok: true, item });
  } catch (err) {
    return handleBoxingError(err);
  }
}

export async function POST(request: NextRequest) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  try {
    const body = await readJsonBody(request);
    if (body.action === "adjust_rating") {
      const fighterId = sanitizeText(body.fighterId, 64);
      const reason = sanitizeText(body.reason, 200);
      const newRating = Number(body.newRating);
      const res = await getBoxingEcosystemService().adminAdjustBoxerRating({
        adminUserId: ctx.userId,
        fighterId,
        newRating,
        reason,
      });
      await logAdminAudit(ctx.svc, {
        eventType: "boxing_rating_adjustment",
        actorUserId: ctx.userId,
        entityType: "boxing_fighter",
        entityId: fighterId,
        detail: res,
      });
      return NextResponse.json({ ok: true, ...res });
    }
    return NextResponse.json({ ok: false, error: "Unsupported admin action" }, { status: 400 });
  } catch (err) {
    return handleBoxingError(err);
  }
}
