import { NextResponse } from "next/server";
import { readJson, respond, str, withWhot } from "@/lib/whot/http";
import { clearSettingsCache, loadSettings } from "@/lib/whot/settings";
import { fail, ok, type SettingsRow } from "@/lib/whot/types";

export const runtime = "nodejs";

const INT_FIELDS = ["minStakeTrc", "maxStakeTrc", "turnTimerSeconds", "reconnectGraceSeconds", "maxMissedTurns", "queueTtlSeconds", "roomTtlMinutes", "maxActiveRoomsPerHost"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Staff desk snapshot: settings, suspensions, open disputes and the money in escrow. */
export async function GET(request: Request) {
  return withWhot(request, { staff: true }, async (rt) => {
    const [settings, suspensions, disputes, heldEntries, pendingSettlements, live] = await Promise.all([
      loadSettings(rt.store),
      rt.store.select("suspensions", {}, { limit: 100 }),
      rt.store.select("disputes", { status: { in: ["open", "reviewing"] } }, { order: ["createdAt", "asc"], limit: 100 }),
      rt.store.select("entries", { status: { in: ["held", "in_match", "pending"] } }, { limit: 500 }),
      rt.store.count("matches", { settlementStatus: { in: ["pending", "failed"] } }),
      rt.store.count("matches", { status: "live" }),
    ]);
    return NextResponse.json({
      ok: true,
      settings,
      suspensions,
      disputes,
      escrow: { entries: heldEntries.length, heldTrc: heldEntries.reduce((a, e) => a + e.stakeTrc, 0) },
      pendingSettlements,
      liveMatches: live,
    });
  });
}

/**
 * Staff actions. Body: { action: "settings", patch } | { action: "suspend", userId, reason, untilAt? } | { action: "unsuspend", userId }
 * | { action: "eligibility", userId, ageVerified, jurisdictionOk, notes? } | { action: "dispute", id, status }.
 * Settings changes are audited by a database trigger (before/after + actor).
 */
export async function POST(request: Request) {
  return withWhot(request, { staff: true, write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const now = Date.now();
    switch (body.action) {
      case "settings": {
        const patch = (body.patch ?? {}) as Record<string, unknown>;
        const next: Record<string, unknown> = { updatedBy: user.userId };
        for (const k of INT_FIELDS) if (patch[k] !== undefined) {
          if (typeof patch[k] !== "number" || !Number.isInteger(patch[k])) return respond(fail(400, "INVALID_SETTING", `${k} must be a whole number`));
          next[k] = patch[k];
        }
        for (const k of ["enabled", "paidEnabled"] as const) if (patch[k] !== undefined) {
          if (typeof patch[k] !== "boolean") return respond(fail(400, "INVALID_SETTING", `${k} must be true or false`));
          next[k] = patch[k];
        }
        if (patch.stakeTiers !== undefined) {
          const tiers = patch.stakeTiers;
          if (!Array.isArray(tiers) || tiers.length > 12 || !tiers.every((t) => Number.isInteger(t) && t > 0 && t % 10 === 0)) {
            return respond(fail(400, "INVALID_SETTING", "stakeTiers must be up to 12 positive multiples of 10"));
          }
          next.stakeTiers = [...new Set(tiers as number[])].sort((a, b) => a - b);
        }
        await rt.store.update("settings", { id: 1 }, next as Partial<SettingsRow>);
        clearSettingsCache();
        return respond(ok({ settings: await loadSettings(rt.store, now + 10_000) }));
      }
      case "suspend": {
        const userId = str(body.userId) ?? "";
        const reason = (str(body.reason) ?? "").trim().slice(0, 300);
        if (!UUID.test(userId) || reason.length < 3) return respond(fail(400, "INVALID_INPUT", "userId and a reason are required"));
        const untilAt = typeof body.untilAt === "number" && body.untilAt > now ? body.untilAt : null;
        await rt.store.upsert("suspensions", { userId, reason, suspendedBy: user.userId, suspendedAt: now, untilAt }, ["userId"]);
        return respond(ok({}));
      }
      case "unsuspend": {
        const userId = str(body.userId) ?? "";
        if (!UUID.test(userId)) return respond(fail(400, "INVALID_INPUT", "userId required"));
        await rt.store.remove("suspensions", { userId });
        return respond(ok({}));
      }
      case "eligibility": {
        const userId = str(body.userId) ?? "";
        if (!UUID.test(userId)) return respond(fail(400, "INVALID_INPUT", "userId required"));
        await rt.store.upsert(
          "paidEligibility",
          { userId, ageVerifiedAt: body.ageVerified === true ? now : null, jurisdictionOk: body.jurisdictionOk === true, notes: (str(body.notes) ?? "").slice(0, 300) || null, updatedBy: user.userId, updatedAt: now },
          ["userId"]
        );
        return respond(ok({}));
      }
      case "dispute": {
        const id = str(body.id) ?? "";
        const status = str(body.status);
        if (!UUID.test(id) || !status || !["reviewing", "upheld", "refunded", "dismissed"].includes(status)) return respond(fail(400, "INVALID_INPUT", "Valid id and status required"));
        const [row] = await rt.store.update("disputes", { id }, { status: status as never, resolvedBy: status === "reviewing" ? null : user.userId, resolvedAt: status === "reviewing" ? null : now });
        return row ? respond(ok({})) : respond(fail(404, "NOT_FOUND", "Dispute not found"));
      }
      default:
        return NextResponse.json({ ok: false, error: "Unknown admin action" }, { status: 400 });
    }
  });
}
