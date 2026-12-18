import { isAjoFeatureEnabled, isAjoLiveFinancialsEnvEnabled } from "./config";
import type { AjoService } from "./service";
import type { AjoWorkerRunSummary } from "./types";

/**
 * Production recurring contribution collection & payout-readiness sweep.
 *
 * Designed to execute inside scheduled server cron calls (`POST /api/ajo/process-due`)
 * with zero dependency on an open browser session. Fails safely when `TRC_AJO_REAL_VALUE`
 * is off by recording a no-op diagnostic run instead of fabricating paid or defaulted records.
 */
export async function runAjoCollectionSweep(
  service: AjoService,
  params?: {
    triggerSource?: string;
    asOfIso?: string;
    overrideLiveFlagForTest?: boolean;
  }
): Promise<AjoWorkerRunSummary> {
  const startedAt = new Date().toISOString();
  const triggerSource = params?.triggerSource ?? "cron";
  const asOfIso = params?.asOfIso ?? startedAt;

  if (!isAjoFeatureEnabled()) {
    return service.store.recordWorkerRun({
      triggerSource,
      startedAt,
      completedAt: new Date().toISOString(),
      dueChecked: 0,
      collectedCount: 0,
      failedCount: 0,
      defaultedCount: 0,
      payoutsMarkedReady: 0,
      liveFinancialsEnabled: false,
      errors: [{ obligationId: "system", reason: "TRC_AJO_ENABLED=0" }],
    });
  }

  const liveEnabled =
    params?.overrideLiveFlagForTest ?? isAjoLiveFinancialsEnvEnabled();

  if (!liveEnabled) {
    return service.store.recordWorkerRun({
      triggerSource,
      startedAt,
      completedAt: new Date().toISOString(),
      dueChecked: 0,
      collectedCount: 0,
      failedCount: 0,
      defaultedCount: 0,
      payoutsMarkedReady: 0,
      liveFinancialsEnabled: false,
      errors: [],
    });
  }

  const dueObligations = await service.store.listObligations({
    dueOnly: true,
    asOfIso,
  });

  let collectedCount = 0;
  let failedCount = 0;
  let defaultedCount = 0;
  let payoutsMarkedReady = 0;
  const errors: Array<{ obligationId: string; reason: string }> = [];

  for (const ob of dueObligations) {
    try {
      const res = await service.attemptScheduledContribution({
        obligationId: ob.id,
        actorUserId: "system-cron",
        actorRole: "SYSTEM_CRON",
        idempotencyKey: ob.idempotencyKey,
        nowIso: asOfIso,
      });

      if (res.ok) {
        collectedCount += 1;
        if (res.roundFullyFunded) {
          payoutsMarkedReady += 1;
        }
      } else {
        failedCount += 1;
        if (res.defaultLevel) {
          defaultedCount += 1;
        }
        errors.push({
          obligationId: ob.id,
          reason: res.reason || res.code || "Collection failed",
        });
      }
    } catch (err) {
      failedCount += 1;
      errors.push({
        obligationId: ob.id,
        reason: err instanceof Error ? err.message : "Unexpected worker error",
      });
    }
  }

  return service.store.recordWorkerRun({
    triggerSource,
    startedAt,
    completedAt: new Date().toISOString(),
    dueChecked: dueObligations.length,
    collectedCount,
    failedCount,
    defaultedCount,
    payoutsMarkedReady,
    liveFinancialsEnabled: true,
    errors,
  });
}
