import { fail, DEFAULT_SETTINGS, type ServiceResult, type SettingsRow, type WhotStore } from "./types";

export const whotEnabledEnv = () => process.env.TRC_WHOT_ENABLED === "1";
export const whotPersistentEnv = () => process.env.TRC_ARENA_DB_ENABLED === "1";
/** Real-value (stake) play: a SECOND gate on top of the DB `paid_enabled` switch. Off by default. */
export const whotRealValueEnv = () => process.env.TRC_WHOT_REAL_VALUE === "1";

let cache: { at: number; value: SettingsRow } | null = null;

export function clearSettingsCache(): void {
  cache = null;
}

export async function loadSettings(store: WhotStore, now = Date.now()): Promise<SettingsRow> {
  if (cache && now - cache.at < 5_000) return cache.value;
  const row = await store.one("settings", { id: 1 });
  const value = { ...DEFAULT_SETTINGS, ...(row ?? {}) } as SettingsRow;
  cache = { at: now, value };
  return value;
}

/** Stakes are whole TRC in multiples of 10, so the fixed 10% commission is always an exact integer. */
export function validateStake(settings: SettingsRow, stake: number, opts?: { tierOnly?: boolean }): ServiceResult<{ stake: number }> {
  if (!Number.isInteger(stake) || stake < 0) return fail(400, "INVALID_STAKE", "Stake must be a whole number of TRC Coin");
  if (stake === 0) return { ok: true, stake: 0 };
  if (stake % 10 !== 0) return fail(400, "INVALID_STAKE", "Stake must be a multiple of 10 TRC Coin");
  if (stake < settings.minStakeTrc || stake > settings.maxStakeTrc) {
    return fail(400, "STAKE_OUT_OF_RANGE", `Stake must be between ${settings.minStakeTrc} and ${settings.maxStakeTrc} TRC Coin`);
  }
  if (opts?.tierOnly && !settings.stakeTiers.includes(stake)) {
    return fail(400, "STAKE_NOT_OFFERED", "That stake is not offered for quick matches");
  }
  return { ok: true, stake };
}

export async function isSuspended(store: WhotStore, userId: string, now = Date.now()): Promise<boolean> {
  const s = await store.one("suspensions", { userId });
  return Boolean(s && (s.untilAt == null || s.untilAt > now));
}

export interface PaidGateDeps {
  store: WhotStore;
  realValue: () => boolean;
  now?: () => number;
}

/**
 * Whether `userId` may put TRC Coin at stake. Every one of these must hold: the deployment flag, the DB switch,
 * a configured ledger poster, no suspension, and an explicit staff-recorded eligibility (age + jurisdiction).
 */
export async function paidPlayGate(deps: PaidGateDeps, settings: SettingsRow, userId: string): Promise<ServiceResult> {
  const now = (deps.now ?? Date.now)();
  if (!deps.realValue() || !deps.store.poster) {
    return fail(403, "REAL_VALUE_DISABLED", "Paid play is not enabled on this deployment. No TRC Coin was moved.");
  }
  if (!settings.paidEnabled) return fail(403, "PAID_DISABLED", "Paid play is switched off by the operator.");
  if (await isSuspended(deps.store, userId, now)) return fail(403, "SUSPENDED", "Your account is suspended from TRC Whot Arena.");
  const el = await deps.store.one("paidEligibility", { userId });
  if (!el || !el.ageVerifiedAt || !el.jurisdictionOk) {
    return fail(403, "NOT_ELIGIBLE", "Paid play needs a completed eligibility check (age and region) on your account.");
  }
  return { ok: true };
}
