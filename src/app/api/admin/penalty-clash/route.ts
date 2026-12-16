import { NextResponse } from "next/server";
import { logAdminAudit, requireClanAdminContext } from "@/lib/admin/admin-api-helpers";
import { getPenaltyClashService, pcErrorResponse, readJson } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

/** Pricing + feature desk. Prices are read by the paid RPCs inside the database; changing one bumps pricing_version. */
export async function GET() {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  try {
    const settings = await getPenaltyClashService().getSettings();
    const { data: audit } = await ctx.svc
      .from("trc_pc_settings_audit")
      .select("id, changed_by, before_state, after_state, changed_at")
      .order("id", { ascending: false })
      .limit(25);
    return NextResponse.json({ ok: true, settings, audit: audit ?? [] });
  } catch (err) {
    return pcErrorResponse(err);
  }
}

export async function PUT(request: Request) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  try {
    const before = await getPenaltyClashService().getSettings();
    const settings = await getPenaltyClashService().adminUpdateSettings(ctx.userId, await readJson(request));
    await logAdminAudit(ctx.svc, {
      eventType: "penalty_clash_settings_update",
      actorUserId: ctx.userId,
      entityType: "penalty_clash_admin",
      entityId: "settings",
      detail: { before, after: settings },
    });
    return NextResponse.json({ ok: true, settings });
  } catch (err) {
    return pcErrorResponse(err);
  }
}
