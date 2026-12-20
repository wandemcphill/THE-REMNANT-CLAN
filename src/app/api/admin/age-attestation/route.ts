import { NextResponse } from "next/server";
import { logAdminAudit, requireClanAdminContext } from "@/lib/admin/admin-api-helpers";
import {
  createSupabaseAgeStore,
  getAccountAgeStatus,
  resolveAgeConflictByStaff,
} from "@/lib/age";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/age-attestation
 * Lists pending legacy DOB conflicts (and optional lookup by ?userId=...) for clan admins.
 * Exposes conflict provenance ONLY to audited clan admins (mumcy_imisi | chief_moderator).
 */
export async function GET(request: Request) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;

  const store = createSupabaseAgeStore(ctx.svc);
  const url = new URL(request.url);
  const lookupUserId = url.searchParams.get("userId")?.trim() || null;

  try {
    const conflicts = await store.listConflictRows(100);
    const conflictUserIds = conflicts.map((c) => c.user_id);

    const profilesById = new Map<string, { username: string | null; display_name: string | null }>();
    if (conflictUserIds.length > 0) {
      const { data: profs } = await ctx.svc
        .from("profiles")
        .select("id, username, display_name")
        .in("id", conflictUserIds);
      for (const p of profs ?? []) {
        profilesById.set(p.id, { username: p.username, display_name: p.display_name });
      }
    }

    let lookup: Record<string, unknown> | null = null;
    if (lookupUserId) {
      const status = await getAccountAgeStatus(lookupUserId, { store });
      const row = await store.getCanonicalRow(lookupUserId);
      const { data: prof } = await ctx.svc
        .from("profiles")
        .select("id, username, display_name")
        .eq("id", lookupUserId)
        .maybeSingle();
      lookup = {
        userId: lookupUserId,
        username: prof?.username ?? null,
        displayName: prof?.display_name ?? null,
        status,
        conflictReason: row?.conflict_reason ?? null,
        legacySources: row?.legacy_sources ?? {},
        resolutionNote: row?.resolution_note ?? null,
        resolvedAt: row?.resolved_at ?? null,
      };
    }

    return NextResponse.json({
      ok: true,
      conflicts: conflicts.map((c) => ({
        userId: c.user_id,
        username: profilesById.get(c.user_id)?.username ?? null,
        displayName: profilesById.get(c.user_id)?.display_name ?? null,
        status: c.status,
        conflictReason: c.conflict_reason,
        legacySources: c.legacy_sources,
        updatedAt: c.updated_at,
      })),
      lookup,
    });
  } catch (err) {
    console.error("[admin/age-attestation] GET failed:", err);
    return NextResponse.json(
      { ok: false, error: "Unable to load age attestation conflicts." },
      { status: 500 },
    );
  }
}

/**
 * POST /api/admin/age-attestation
 * Staff-audited DOB conflict resolution / genuine mistake correction.
 * Forbids self-resolution, requires a written reason, updates canonical + legacy stores,
 * and writes immutable entries to `trc_account_age_audit_logs` & `trc_coin_audit_events`.
 */
export async function POST(request: Request) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;

  let body: { userId?: unknown; resolvedDob?: unknown; reason?: unknown } = {};
  try {
    body = (await request.json()) as {
      userId?: unknown;
      resolvedDob?: unknown;
      reason?: unknown;
    };
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const targetUserId = typeof body.userId === "string" ? body.userId.trim() : "";
  const resolvedDob = typeof body.resolvedDob === "string" ? body.resolvedDob.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";

  if (!targetUserId) {
    return NextResponse.json({ ok: false, error: "Target userId is required." }, { status: 400 });
  }

  const store = createSupabaseAgeStore(ctx.svc);
  try {
    const res = await resolveAgeConflictByStaff(ctx.userId, targetUserId, resolvedDob, reason, {
      store,
    });
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, code: res.code, error: res.message },
        { status: res.httpStatus },
      );
    }

    await logAdminAudit(ctx.svc, {
      eventType: "age_attestation_staff_resolved",
      actorUserId: ctx.userId,
      subjectUserId: targetUserId,
      entityType: "trc_account_age_attestations",
      entityId: targetUserId,
      detail: {
        reason,
        newState: res.status.state,
        isAdult: res.status.isAdult,
      },
    });

    return NextResponse.json({ ok: true, status: res.status });
  } catch (err) {
    console.error("[admin/age-attestation] POST failed:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to save staff DOB reconciliation." },
      { status: 500 },
    );
  }
}
