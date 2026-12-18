import { createServiceRoleClient } from "@/lib/automation-auth";

export interface PublicAjoTrustBadge {
  userId: string;
  completedCleanCycles: number;
  greenAjoStars: number;
  trustScore: number;
  activeRedDefaults: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Safely loads ONLY public non-financial Ajo trust indicators (`greenAjoStars`,
 * `completedCleanCycles`, `trustScore`, `activeRedDefaults`) for display on TRC profiles
 * and Connections cards. Never exposes obligations, balances, or identity references.
 */
export async function getSafePublicAjoTrustMap(
  userIds: string[]
): Promise<Map<string, PublicAjoTrustBadge>> {
  const out = new Map<string, PublicAjoTrustBadge>();
  const unique = [...new Set(userIds.filter((id) => UUID_RE.test(id)))];
  if (unique.length === 0) return out;

  try {
    const db = createServiceRoleClient();
    if (!db) return out;
    const { data, error } = await db.rpc("trc_ajo_public_trust_summaries", {
      p_user_ids: unique,
    });
    if (error || !Array.isArray(data)) return out;
    for (const row of data as Array<{
      user_id: string;
      completed_clean_cycles?: number;
      ajo_stars?: number;
      trust_score?: number;
      active_red_defaults?: number;
    }>) {
      out.set(String(row.user_id), {
        userId: String(row.user_id),
        completedCleanCycles: Number(row.completed_clean_cycles ?? 0),
        greenAjoStars: Number(row.ajo_stars ?? 0),
        trustScore: Number(row.trust_score ?? 75),
        activeRedDefaults: Number(row.active_red_defaults ?? 0),
      });
    }
  } catch {
    // Non-blocking in isolated environments without DB credentials
  }
  return out;
}
