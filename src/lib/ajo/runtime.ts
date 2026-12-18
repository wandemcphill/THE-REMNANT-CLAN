import { TrcProductionLedgerAdapter } from "./adapters/trc-ledger";
import { TrcProductionNotificationAdapter } from "./adapters/trc-notifications";
import { TrcIdentityVerificationAdapter } from "./adapters/trc-verification";
import { AjoService } from "./service";
import { SupabaseAjoStore } from "./supabase-store";

let cachedService: AjoService | null = null;

/**
 * Production runtime factory for TRC Ajo.
 *
 * Strictly binds ONLY the real TRC Ledger, Identity Verification, Notification,
 * and PostgreSQL adapters. Never initializes or falls back to any mock wallet.
 */
export function getAjoService(): AjoService {
  if (cachedService) return cachedService;

  const verification = new TrcIdentityVerificationAdapter();
  const ledger = new TrcProductionLedgerAdapter();
  const notifications = new TrcProductionNotificationAdapter();
  const store = new SupabaseAjoStore(verification);

  cachedService = new AjoService(store, ledger, verification, notifications, {
    enforceRealValueFlag: true,
  });
  return cachedService;
}
