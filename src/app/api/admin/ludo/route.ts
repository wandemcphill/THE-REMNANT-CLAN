import { NextResponse } from "next/server";
import { logAdminAudit, requireClanAdminContext } from "@/lib/admin/admin-api-helpers";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { getAdminLudoRuntime, readJson, runLudoSweep } from "@/lib/ludo/http";
import { defaultLudoSettings, validateSettingsPatch } from "@/lib/ludo/settings";
import type { LudoSettings, ThemeRecord } from "@/lib/ludo/types";

export const runtime = "nodejs";

/** Fields that change how money is split or charged: platform-owner only. */
const FINANCIAL_FIELDS: Array<keyof LudoSettings> = [
  "roomFeeTrc",
  "tournamentFeeTrc",
  "revenueBps",
  "treasuryBps",
  "burnBps",
  "cancelRefundBps",
  "expiryRefundBps",
  "abandonedRefundBps",
];
const EDITABLE_FIELDS = new Set<string>([
  ...FINANCIAL_FIELDS,
  "enabled",
  "classicEnabled",
  "naijaEnabled",
  "tournamentSizes",
  "rentalDurationsDays",
  "roomTtlMinutes",
  "queueTtlSeconds",
  "turnTimerSeconds",
  "reconnectGraceSeconds",
  "tournamentReadyGraceSeconds",
  "classicOverrides",
  "naijaOverrides",
]);

export async function GET() {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  const { svc } = ctx;
  const rt = getAdminLudoRuntime();
  const store = rt.store;
  const [settings, audit, themes, liveMatches, lobbyRooms, runningRooms, registering, runningTournaments, refs, queue, suspensions, adminEvents] =
    await Promise.all([
      store.getSettings(),
      store.listSettingsAudit(20),
      store.listThemes(false),
      store.listMatches({ status: "live", limit: 25 }),
      store.listRooms({ status: "lobby", limit: 25 }),
      store.listRooms({ status: "in_progress", limit: 25 }),
      store.listTournaments({ status: "registration", limit: 25 }),
      store.listTournaments({ status: "live", limit: 25 }),
      store.listRecentRefs(40),
      store.countQueue(),
      svc.from("trc_ludo_suspensions").select("*").order("suspended_at", { ascending: false }).limit(50),
      svc.from("trc_coin_audit_events").select("id, event_type, actor_user_id, entity_id, detail, created_at").eq("entity_type", "ludo_admin").order("created_at", { ascending: false }).limit(30),
    ]);
  // Never ship dice seeds or full states to the desk: summarise each live match.
  const matches = liveMatches.map((m) => ({
    id: m.id,
    kind: m.kind,
    rulesetId: m.rulesetId,
    rulesetVersion: m.rulesetVersion,
    playerCount: m.playerCount,
    stateVersion: m.stateVersion,
    turnNumber: m.state.turnNumber,
    roomId: m.roomId,
    tournamentId: m.tournamentId,
    updatedAtMs: m.updatedAtMs,
  }));
  return NextResponse.json({
    ok: true,
    defaults: defaultLudoSettings(0),
    settings,
    audit,
    themes,
    matches,
    rooms: [...lobbyRooms, ...runningRooms],
    tournaments: [...registering, ...runningTournaments],
    ledgerRefs: refs,
    queue,
    suspensions: suspensions.data ?? [],
    adminEvents: adminEvents.data ?? [],
    realValueFlag: process.env.TRC_LUDO_REAL_VALUE === "1",
    featureFlag: process.env.TRC_LUDO_ENABLED === "1",
  });
}

export async function POST(request: Request) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const rt = getAdminLudoRuntime();
  const audit = (eventType: string, entityId: string, detail: Record<string, unknown>, subjectUserId?: string) =>
    logAdminAudit(ctx.svc, { eventType, actorUserId: ctx.userId, subjectUserId: subjectUserId ?? null, entityType: "ludo_admin", entityId, detail });

  switch (body.action) {
    case "update_settings": {
      const patch = (body.patch ?? {}) as Partial<LudoSettings>;
      const keys = Object.keys(patch);
      if (keys.length === 0 || keys.some((k) => !EDITABLE_FIELDS.has(k))) {
        return NextResponse.json({ ok: false, error: "Unknown or empty settings change" }, { status: 400 });
      }
      if (keys.some((k) => FINANCIAL_FIELDS.includes(k as keyof LudoSettings))) {
        const denied = denyUnlessPrivilege({ userId: ctx.userId, role: ctx.role }, "platform_owner", {
          unauth: "Sign in required",
          forbid: "Fee, refund and allocation settings need the platform owner",
        });
        if (denied) return denied;
      }
      const current = await rt.store.getSettings();
      const error = validateSettingsPatch(current, patch);
      if (error) return NextResponse.json({ ok: false, error }, { status: 400 });
      const next = await rt.store.updateSettings(patch, ctx.userId); // the database trigger writes the before/after audit row
      rt.matches.invalidateSettings();
      await audit("ludo_settings_updated", "settings", { keys });
      return NextResponse.json({ ok: true, settings: next });
    }
    case "upsert_theme": {
      const t = body.theme as Partial<ThemeRecord> | undefined;
      if (!t || typeof t !== "object") return NextResponse.json({ ok: false, error: "Missing theme" }, { status: 400 });
      const res = await rt.themes.upsertTheme({
        id: String(t.id ?? ""),
        name: String(t.name ?? ""),
        description: String(t.description ?? ""),
        kind: t.kind as ThemeRecord["kind"],
        priceTrc: Number(t.priceTrc ?? 0),
        rentalPriceTrc: t.rentalPriceTrc === null || t.rentalPriceTrc === undefined ? null : Number(t.rentalPriceTrc),
        isFreeStarter: t.isFreeStarter === true,
        isActive: t.isActive !== false,
        sortOrder: Number(t.sortOrder ?? 100),
        seasonTag: typeof t.seasonTag === "string" && t.seasonTag ? t.seasonTag : null,
        bundleItems: Array.isArray(t.bundleItems) ? t.bundleItems.filter((x): x is string => typeof x === "string") : [],
        palette: t.palette && typeof t.palette === "object" ? (t.palette as Record<string, string>) : {},
      });
      if (!res.ok) return NextResponse.json({ ok: false, code: res.code, error: res.message }, { status: res.status });
      await audit("ludo_theme_upserted", res.theme.id, { price: res.theme.priceTrc, active: res.theme.isActive });
      return NextResponse.json({ ok: true, theme: res.theme });
    }
    case "suspend": {
      const userId = typeof body.userId === "string" ? body.userId : "";
      const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : "";
      const hours = typeof body.hours === "number" && body.hours > 0 ? Math.min(body.hours, 24 * 365) : null;
      if (!/^[0-9a-f-]{36}$/i.test(userId) || !reason) return NextResponse.json({ ok: false, error: "userId and reason are required" }, { status: 400 });
      const now = Date.now();
      await rt.store.setSuspension({ userId, reason, suspendedBy: ctx.userId, suspendedAtMs: now, untilAtMs: hours ? now + hours * 3_600_000 : null });
      await audit("ludo_user_suspended", userId, { reason, hours }, userId);
      return NextResponse.json({ ok: true });
    }
    case "unsuspend": {
      const userId = typeof body.userId === "string" ? body.userId : "";
      if (!/^[0-9a-f-]{36}$/i.test(userId)) return NextResponse.json({ ok: false, error: "userId required" }, { status: 400 });
      await rt.store.clearSuspension(userId);
      await audit("ludo_user_unsuspended", userId, {}, userId);
      return NextResponse.json({ ok: true });
    }
    case "cancel_room": {
      const id = typeof body.roomId === "string" ? body.roomId : "";
      const res = await rt.rooms.adminCancel(id);
      if (!res.ok) return NextResponse.json({ ok: false, code: res.code, error: res.message }, { status: res.status });
      await audit("ludo_room_cancelled", id, {});
      return NextResponse.json({ ok: true });
    }
    case "cancel_match": {
      const id = typeof body.matchId === "string" ? body.matchId : "";
      await rt.matches.cancelMatch(id, "abandoned");
      await audit("ludo_match_abandoned", id, {});
      return NextResponse.json({ ok: true });
    }
    case "cancel_tournament": {
      const id = typeof body.tournamentId === "string" ? body.tournamentId : "";
      const res = await rt.tournaments.adminCancel(id);
      if (!res.ok) return NextResponse.json({ ok: false, code: res.code, error: res.message }, { status: res.status });
      await audit("ludo_tournament_cancelled", id, { refunded: res.refunded });
      return NextResponse.json({ ok: true, refunded: res.refunded });
    }
    case "run_sweep": {
      const out = await runLudoSweep(rt);
      await audit("ludo_sweep_run", "sweep", {});
      return NextResponse.json({ ok: true, ...out });
    }
    default:
      return NextResponse.json({ ok: false, error: "Unknown action" }, { status: 400 });
  }
}
