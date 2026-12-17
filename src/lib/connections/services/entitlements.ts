/** Entitlements are rows with expires_at; expiry is evaluated on every read, never cached as a flag. */
import { fail } from "../settings";
import type { EntitlementRow } from "../types";
import type { Deps } from "./deps";

/** Premium unlocks the listed capabilities; each product also grants its own key. */
const IMPLIED_BY: Record<string, string[]> = {
  advanced_search: ["premium"],
  blueprint_plus: ["premium"],
  see_likes: ["premium"],
};

export async function activeEntitlements(deps: Deps, userId: string): Promise<EntitlementRow[]> {
  const now = deps.now();
  return deps.store.select("entitlements", { userId, status: "active", expiresAt: { gt: now }, startsAt: { lte: now } });
}

export async function hasEntitlement(deps: Deps, userId: string, key: string): Promise<boolean> {
  const keys = new Set((await activeEntitlements(deps, userId)).map((e) => e.entitlementKey));
  return keys.has(key) || (IMPLIED_BY[key] ?? []).some((k) => keys.has(k));
}

export async function entitlementKeys(deps: Deps, userId: string): Promise<Set<string>> {
  const keys = new Set((await activeEntitlements(deps, userId)).map((e) => e.entitlementKey));
  for (const [k, by] of Object.entries(IMPLIED_BY)) if (by.some((x) => keys.has(x))) keys.add(k);
  return keys;
}

export async function requireEntitlement(deps: Deps, userId: string, key: string, message: string) {
  if (!(await hasEntitlement(deps, userId, key))) fail(402, "entitlement_required", message);
}
