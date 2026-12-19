import { NextResponse } from "next/server";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { calculateIntegerPrizePool } from "@/lib/quiz-arena/compliance";
import { getQuizArenaRuntime } from "@/lib/quiz-arena/runtime";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import type { ClanRole } from "@/types/database";
import type { StudioNameplateId, StudioOutfitId } from "@/games/trc-quiz-arena/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function resolveAdminActor(): Promise<{
  userId: string;
  role: ClanRole;
} | null> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    const db = createServiceRoleClient() ?? supabase;
    const { data } = await db
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    const role = (data as { role?: ClanRole } | null)?.role;
    if (!role) return null;
    return { userId: user.id, role };
  } catch {
    return null;
  }
}

export async function GET() {
  const actor = await resolveAdminActor();
  const denied = denyUnlessPrivilege(actor ?? { userId: null, role: null }, "clan_staff");
  if (denied) return denied;

  const rt = getQuizArenaRuntime();
  const [settings, tournaments, disputes, ledgerRefs] = await Promise.all([
    rt.store.getSettings(),
    rt.store.listTournaments(200),
    rt.store.listDisputes(),
    rt.store.listLedgerRefs(),
  ]);

  const metrics = {
    totalTournaments: tournaments.length,
    activeTournaments: tournaments.filter((t) => t.status === "LIVE").length,
    upcomingTournaments: tournaments.filter(
      (t) => t.status === "UPCOMING" || t.status === "REGISTRATION_PAUSED"
    ).length,
    completedTournaments: tournaments.filter((t) => t.status === "COMPLETED").length,
    cancelledTournaments: tournaments.filter((t) => t.status === "CANCELLED").length,
    freeTournaments: tournaments.filter((t) => t.entryType === "FREE").length,
    coinEntryDrafts: tournaments.filter((t) => t.entryType === "COIN_ENTRY").length,
    grossConfirmedEntryCoins: 0,
    platformFeesCollectedCoins: ledgerRefs
      .filter((r) => r.kind === "commission" && r.status === "posted")
      .reduce((sum, r) => sum + r.amountTrc, 0),
    settledWinningsCoins: ledgerRefs
      .filter((r) => r.kind === "prize_payout" && r.status === "posted")
      .reduce((sum, r) => sum + r.amountTrc, 0),
    refundedCoins: ledgerRefs
      .filter((r) => r.kind === "entry_refund" && r.status === "posted")
      .reduce((sum, r) => sum + r.amountTrc, 0),
    openDisputes: disputes.filter(
      (d) => d.status === "open" || d.status === "investigating"
    ).length,
  };

  const rows = await Promise.all(
    tournaments.map(async (t) => {
      const [parts, entries, audit] = await Promise.all([
        rt.store.listParticipants(t.id),
        rt.store.listEntries(t.id),
        rt.store.listTournamentAudit(t.id),
      ]);
      const heldEntries = entries.filter(
        (e) => e.status === "held" || e.status === "in_tournament"
      );
      const pool = calculateIntegerPrizePool({
        entryFeeCoins: t.entryFeeCoins,
        confirmedEntries: heldEntries.length,
        platformFeeBps: t.platformFeeBpsSnapshot,
        distribution: t.prizeDistribution,
      });
      metrics.grossConfirmedEntryCoins += pool.grossPoolCoins;
      return {
        id: t.id,
        publicSlug: t.publicSlug,
        title: t.title,
        organizerDisplayName: t.organizerDisplayName,
        status: t.status,
        competitiveMode: t.competitiveMode,
        matchFormat: t.matchFormat,
        entryType: t.entryType,
        entryFeeCoins: t.entryFeeCoins,
        platformFeeBpsSnapshot: t.platformFeeBpsSnapshot,
        registeredCount: parts.length,
        maxCapacity: t.maxCapacity,
        settlementStatus: t.settlementStatus,
        auditCount: audit.length,
        createdAtIso: t.createdAtIso,
      };
    })
  );

  return NextResponse.json({
    ok: true,
    settings,
    metrics,
    tournaments: rows,
    disputes,
    recentLedgerRefs: ledgerRefs.slice(0, 50),
  });
}

export async function POST(request: Request) {
  const actor = await resolveAdminActor();
  const denied = denyUnlessPrivilege(actor ?? { userId: null, role: null }, "clan_admin");
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const rt = getQuizArenaRuntime();
  switch (body.action) {
    case "update_settings": {
      const bps = body.platformFeeBps;
      if (bps !== undefined) {
        if (typeof bps !== "number" || !Number.isInteger(bps) || bps < 0 || bps > 5000) {
          return NextResponse.json(
            { ok: false, error: "platformFeeBps must be an integer 0..5000 (0%..50%)." },
            { status: 400 }
          );
        }
      }
      // Note: env compliance gates (QUIZ_TOURNAMENT_PAID_ENTRY_ENABLED etc.) still fail-close
      // even if an admin flips DB settings without server approval!
      const updated = await rt.store.updateSettings(
        {
          ...(typeof bps === "number" ? { platformFeeBps: bps } : {}),
          ...(typeof body.tournamentsEnabled === "boolean"
            ? { tournamentsEnabled: body.tournamentsEnabled }
            : {}),
          ...(typeof body.spectatorBroadcastDelaySeconds === "number"
            ? {
                spectatorBroadcastDelaySeconds: Math.max(
                  0,
                  Math.min(60, Math.round(body.spectatorBroadcastDelaySeconds))
                ),
              }
            : {}),
        },
        actor!.userId
      );
      return NextResponse.json({ ok: true, settings: updated });
    }

    case "resolve_dispute": {
      const disputeId = typeof body.disputeId === "string" ? body.disputeId : "";
      const nextStatus = body.status;
      if (
        !disputeId ||
        (nextStatus !== "investigating" &&
          nextStatus !== "upheld" &&
          nextStatus !== "refunded" &&
          nextStatus !== "dismissed")
      ) {
        return NextResponse.json(
          { ok: false, error: "Valid disputeId and status required." },
          { status: 400 }
        );
      }
      const updated = await rt.store.updateDispute(disputeId, {
        status: nextStatus,
        resolutionNote:
          typeof body.resolutionNote === "string" ? body.resolutionNote.slice(0, 500) : null,
        resolvedBy: actor!.userId,
        resolvedAtIso: new Date().toISOString(),
      });
      if (!updated) {
        return NextResponse.json({ ok: false, error: "Dispute not found." }, { status: 404 });
      }
      return NextResponse.json({ ok: true, dispute: updated });
    }

    case "grant_cosmetic": {
      const targetUserId = typeof body.userId === "string" ? body.userId : "";
      const outfitId = typeof body.outfitId === "string" ? (body.outfitId as StudioOutfitId) : null;
      const nameplateId =
        typeof body.nameplateId === "string" ? (body.nameplateId as StudioNameplateId) : null;
      if (!targetUserId || (!outfitId && !nameplateId)) {
        return NextResponse.json(
          { ok: false, error: "target userId and outfitId or nameplateId required." },
          { status: 400 }
        );
      }
      if (outfitId) {
        await rt.store.grantEntitlement({
          userId: targetUserId,
          cosmeticId: outfitId,
          category: "outfit",
          unlockSource: "admin_grant",
          referenceEvent: `granted_by:${actor!.userId}`,
          grantedBy: actor!.userId,
        });
      }
      if (nameplateId) {
        await rt.store.grantEntitlement({
          userId: targetUserId,
          cosmeticId: nameplateId,
          category: "nameplate",
          unlockSource: "admin_grant",
          referenceEvent: `granted_by:${actor!.userId}`,
          grantedBy: actor!.userId,
        });
      }
      return NextResponse.json({ ok: true });
    }

    default:
      return NextResponse.json({ ok: false, error: "Unknown admin action." }, { status: 400 });
  }
}
