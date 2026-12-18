import { AjoFeatureDisabledError } from "./errors";

/**
 * Runtime feature switches for TRC Ajo / Isusu.
 *
 * UI browsing and readiness checks stay available when TRC_AJO_ENABLED !== "0",
 * while real TRC Coin movements (seat holds, collections, payouts, and rescue
 * settlements) remain OFF by default until TRC_AJO_REAL_VALUE === "1" and the
 * DB settings gate `trc_ajo_settings.live_financials_enabled` is explicitly enabled.
 */
export function isAjoFeatureEnabled(): boolean {
  return process.env.TRC_AJO_ENABLED?.trim() !== "0";
}

export function isAjoLiveFinancialsEnvEnabled(): boolean {
  return process.env.TRC_AJO_REAL_VALUE?.trim() === "1";
}

export function assertAjoFeatureEnabled(): void {
  if (!isAjoFeatureEnabled()) {
    throw new AjoFeatureDisabledError(
      "AJO_DISABLED",
      "TRC Ajo / Isusu is currently disabled in this environment."
    );
  }
}

export function assertAjoLiveFinancialsEnv(): void {
  if (!isAjoLiveFinancialsEnvEnabled()) {
    throw new AjoFeatureDisabledError(
      "AJO_REAL_VALUE_DISABLED",
      "Live Ajo TRC Coin execution is disabled pending ledger & compliance approval."
    );
  }
}

export function assertNotMockInProduction(adapterName: string): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      `FATAL: Mock adapter "${adapterName}" is forbidden in production runtime.`
    );
  }
}
