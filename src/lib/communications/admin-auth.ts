import { isClanAdmin } from "@/lib/clan-config";
import type { ClanRole } from "@/types/database";

/**
 * Human Communications Hub ops (fanout, settings, cancel, dry-run, test deliver).
 * Mirrors private.trc_comm_authorised() after 20261285 — not ordinary moderators.
 * Worker/cron paths use a separate secret or service_role gate.
 */
export function canManageCommunicationsHub(role?: ClanRole | null): boolean {
  return isClanAdmin(role);
}
