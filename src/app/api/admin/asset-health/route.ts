import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireClanAdminContext } from "@/lib/admin/admin-api-helpers";
import {
  TRC_CHARACTER_ROLE_MANIFESTS,
  TRC_GAME_ASSET_REGISTER,
  TRC_GAME_INVENTORY,
  buildSharedAssetDependencyMap,
} from "@/lib/assets/gameAssetRegistry";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;

  const reportPath = path.join(
    process.cwd(),
    "docs",
    "engineering",
    "reports",
    "latest-asset-audit.json",
  );

  let latestAudit: Record<string, unknown> | null = null;
  if (fs.existsSync(reportPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(reportPath, "utf8")) as Record<string, unknown>;
      // Omit raw absolute paths; return clean summary & relative repo asset records only
      latestAudit = {
        generatedAt: parsed.generatedAt ?? null,
        gamesRegistered: parsed.gamesRegistered ?? TRC_GAME_INVENTORY.length,
        assetsChecked: parsed.assetsChecked ?? 0,
        assetsPassed: parsed.assetsPassed ?? 0,
        assetsFailed: parsed.assetsFailed ?? 0,
        mandatoryFailures: parsed.mandatoryFailures ?? 0,
        pendingDownloadCount: parsed.pendingDownloadCount ?? 0,
        godotManifests: parsed.godotManifests ?? [],
        failures: parsed.failures ?? [],
      };
    } catch {
      latestAudit = null;
    }
  }

  return NextResponse.json({
    ok: true,
    games: TRC_GAME_INVENTORY,
    assets: TRC_GAME_ASSET_REGISTER.map((a) => ({
      id: a.id,
      displayName: a.displayName,
      category: a.category,
      games: a.games,
      format: a.format,
      runtimeUrl: a.runtimeUrl,
      expectedConsumer: a.expectedConsumer,
      licenseStatus: a.licenseStatus,
      rigSpec: a.rigSpec ?? null,
      expectedAnimationClips: a.expectedAnimationClips ?? [],
      required: a.required,
      fallbackPolicy: a.fallbackPolicy,
      auditStatus: a.auditStatus,
      lastVerifiedAt: a.lastVerifiedAt,
    })),
    characterRoles: TRC_CHARACTER_ROLE_MANIFESTS,
    sharedDependencies: buildSharedAssetDependencyMap(),
    latestAudit,
  });
}
