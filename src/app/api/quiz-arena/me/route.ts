import { NextResponse } from "next/server";
import { STUDIO_HOSTS } from "@/games/trc-quiz-arena/engine/cosmetics";
import { readQuizArenaComplianceEnv } from "@/lib/quiz-arena/compliance";
import { getQuizArenaRuntime, resolveQuizArenaAuth } from "@/lib/quiz-arena/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await resolveQuizArenaAuth();
  const rt = getQuizArenaRuntime();
  const settings = await rt.store.getSettings();
  const env = readQuizArenaComplianceEnv();

  if (!auth.userId) {
    return NextResponse.json({
      ok: true,
      authenticated: false,
      identity: {
        id: "guest",
        displayName: "Guest Player",
        avatarId: "player",
        isAuthenticated: false,
      },
      hosts: STUDIO_HOSTS,
      compliance: {
        tournamentsEnabled: settings.tournamentsEnabled && env.tournamentsEnabled,
        paidEntryEnabled: false,
        payoutsEnabled: false,
        platformFeeBps: settings.platformFeeBps,
      },
    });
  }

  const [bundle, exposures] = await Promise.all([
    rt.cosmetics.getAuthenticatedBundle(auth.userId),
    rt.store.listExposures(auth.userId),
  ]);

  return NextResponse.json({
    ok: true,
    authenticated: true,
    identity: bundle.identity,
    profile: bundle.profile,
    stats: bundle.stats,
    unlockedOutfitIds: bundle.unlockedOutfitIds,
    unlockedNameplateIds: bundle.unlockedNameplateIds,
    adminGrantedOutfitIds: bundle.adminGrantedOutfitIds,
    adminGrantedNameplateIds: bundle.adminGrantedNameplateIds,
    seenQuestionCount: exposures.length,
    hosts: STUDIO_HOSTS,
    compliance: {
      tournamentsEnabled: settings.tournamentsEnabled && env.tournamentsEnabled,
      paidEntryEnabled:
        settings.paidEntryEnabled &&
        env.paidEntryEnabled &&
        settings.complianceApproved &&
        env.complianceApproved,
      payoutsEnabled:
        settings.payoutsEnabled &&
        env.payoutsEnabled &&
        settings.complianceApproved &&
        env.complianceApproved,
      platformFeeBps: settings.platformFeeBps,
    },
  });
}
