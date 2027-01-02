import { isAjoFeatureEnabled, isAjoLiveFinancialsEnvEnabled } from "./config";
import type { AjoService } from "./service";
import type { AjoPayoutSweepSummary, AjoWorkerRunSummary } from "./types";

/**
 * Production recurring contribution collection & grace/default sweep.
 *
 * Designed to execute inside scheduled server cron calls (`POST /api/ajo/process-due`)
 * with zero dependency on an open browser session. Keeps contribution collection
 * metrics completely separate from payout release sweep metrics.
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
      sweepKind: "COLLECTION",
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
      sweepKind: "COLLECTION",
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
    sweepKind: "COLLECTION",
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

/**
 * Separate advisory-locked payout release sweep.
 *
 * Claims due slot entitlements safely under a shared PostgreSQL advisory lock,
 * releases strictly within the [00:00, 03:00) Africa/Lagos payout window unless
 * explicit audited late recovery is requested, detects and reports missed payout
 * windows, and records payout metrics separately from contribution collection.
 */
export async function runAjoPayoutReleaseSweep(
  service: AjoService,
  params?: {
    triggerSource?: string;
    asOfIso?: string;
    allowLateRecovery?: boolean;
    lateRecoveryReason?: string;
    overrideLiveFlagForTest?: boolean;
  }
): Promise<AjoPayoutSweepSummary> {
  const startedAt = new Date().toISOString();
  const triggerSource = params?.triggerSource ?? "cron";
  const asOfIso = params?.asOfIso ?? startedAt;

  if (!isAjoFeatureEnabled()) {
    const rec = await service.store.recordWorkerRun({
      sweepKind: "PAYOUT_RELEASE",
      triggerSource,
      startedAt,
      completedAt: new Date().toISOString(),
      dueChecked: 0,
      collectedCount: 0,
      failedCount: 0,
      defaultedCount: 0,
      payoutsMarkedReady: 0,
      batchesClaimed: 0,
      entitlementsReleased: 0,
      missedWindowsDetected: 0,
      liveFinancialsEnabled: false,
      errors: [{ obligationId: "system", reason: "TRC_AJO_ENABLED=0" }],
    });
    return {
      id: rec.id,
      sweepKind: "PAYOUT_RELEASE",
      triggerSource,
      startedAt,
      completedAt: rec.completedAt,
      leaseBusy: false,
      batchesClaimed: 0,
      entitlementsReleased: 0,
      entitlementsReplayed: 0,
      missedWindowsDetected: 0,
      liveFinancialsEnabled: false,
      errors: [{ entitlementId: "system", reason: "TRC_AJO_ENABLED=0" }],
    };
  }

  const liveEnabled =
    params?.overrideLiveFlagForTest ?? isAjoLiveFinancialsEnvEnabled();

  if (!liveEnabled) {
    const rec = await service.store.recordWorkerRun({
      sweepKind: "PAYOUT_RELEASE",
      triggerSource,
      startedAt,
      completedAt: new Date().toISOString(),
      dueChecked: 0,
      collectedCount: 0,
      failedCount: 0,
      defaultedCount: 0,
      payoutsMarkedReady: 0,
      batchesClaimed: 0,
      entitlementsReleased: 0,
      missedWindowsDetected: 0,
      liveFinancialsEnabled: false,
      errors: [],
    });
    return {
      id: rec.id,
      sweepKind: "PAYOUT_RELEASE",
      triggerSource,
      startedAt,
      completedAt: rec.completedAt,
      leaseBusy: false,
      batchesClaimed: 0,
      entitlementsReleased: 0,
      entitlementsReplayed: 0,
      missedWindowsDetected: 0,
      liveFinancialsEnabled: false,
      errors: [],
    };
  }

  const sweep = await service.store.sweepDuePayoutsAtomic({
    nowIso: asOfIso,
    allowLateRecovery: params?.allowLateRecovery ?? false,
    lateRecoveryReason: params?.lateRecoveryReason,
  });

  if (sweep.missedWindowsDetected > 0) {
    await service.store.insertOpsAuditLog({
      actorUserId: "system-payout-worker",
      action: "AJO_PAYOUT_WINDOW_MISSED_ALERT",
      targetType: "LEDGER",
      targetId: "payout-release-sweep",
      justification: `Detected ${sweep.missedWindowsDetected} missed Africa/Lagos [00:00, 03:00) payout window(s) at ${asOfIso}.`,
      metadata: {
        missedWindowsDetected: sweep.missedWindowsDetected,
        triggerSource,
        asOfIso,
      },
      createdAt: new Date().toISOString(),
    });
  }

  const completedAt = new Date().toISOString();
  const rec = await service.store.recordWorkerRun({
    sweepKind: "PAYOUT_RELEASE",
    triggerSource,
    startedAt,
    completedAt,
    dueChecked: sweep.batchesClaimed,
    collectedCount: 0,
    failedCount: sweep.errors.length,
    defaultedCount: 0,
    payoutsMarkedReady: 0,
    batchesClaimed: sweep.batchesClaimed,
    entitlementsReleased: sweep.entitlementsReleased,
    missedWindowsDetected: sweep.missedWindowsDetected,
    liveFinancialsEnabled: sweep.liveFinancialsEnabled,
    errors: sweep.errors.map((e) => ({
      obligationId: e.entitlementId,
      reason: e.reason,
    })),
  });

  return {
    id: rec.id,
    sweepKind: "PAYOUT_RELEASE",
    triggerSource,
    startedAt,
    completedAt,
    leaseBusy: sweep.leaseBusy,
    batchesClaimed: sweep.batchesClaimed,
    entitlementsReleased: sweep.entitlementsReleased,
    entitlementsReplayed: sweep.entitlementsReplayed,
    missedWindowsDetected: sweep.missedWindowsDetected,
    liveFinancialsEnabled: sweep.liveFinancialsEnabled,
    errors: sweep.errors,
  };
}
