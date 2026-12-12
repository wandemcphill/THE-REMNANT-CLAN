import { timingSafeEqual } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Retired because it was committed in the app and in SQL. Never accept it again. */
const RETIRED_BRIDGE_TOKEN = "trc-live-bridge-2026";

export function configuredBridgeToken(): string | null {
  const value = process.env.TRC_LIVE_BRIDGE_TOKEN?.trim() ?? "";
  if (!value || value === RETIRED_BRIDGE_TOKEN) return null;
  return value;
}

function timingSafeMatches(presented: string, expected: string): boolean {
  if (!expected || !presented || presented === RETIRED_BRIDGE_TOKEN) return false;
  const left = Buffer.from(expected, "utf8");
  const right = Buffer.from(presented, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function bridgeTokenMatches(presented: string | null | undefined): boolean {
  const expected = configuredBridgeToken();
  const given = presented?.trim() ?? "";
  if (!expected) return false;
  return timingSafeMatches(given, expected);
}

/**
 * Authorize automated cron / background worker endpoints using timing-safe secret comparison.
 * Fails closed unless a matching non-retired bridge token or configured worker/cron secret is sent.
 */
export function isAutomationAuthorized(request: Request): boolean {
  if (bridgeTokenMatches(request.headers.get("x-trc-bridge-token"))) {
    return true;
  }

  const bearer = request.headers.get("authorization");
  const bearerToken = bearer?.startsWith("Bearer ") ? bearer.slice(7).trim() : "";
  const presented =
    request.headers.get("x-trc-automation-secret")?.trim() ||
    request.headers.get("x-trc-worker-secret")?.trim() ||
    request.headers.get("x-cron-secret")?.trim() ||
    bearerToken;

  if (!presented) return false;

  const candidates = [
    process.env.CRON_SECRET,
    process.env.TRC_AUTOMATION_SECRET,
    process.env.TRC_COMM_WORKER_SECRET,
    process.env.TRC_FINANCE_WORKER_SECRET,
  ]
    .map((v) => v?.trim() ?? "")
    .filter((v) => Boolean(v) && v !== RETIRED_BRIDGE_TOKEN);

  return candidates.some((expected) => timingSafeMatches(presented, expected));
}

export function createServiceRoleClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Resolve the LIVE bridge caller.
 * Service-role writes require a non-retired TRC_LIVE_BRIDGE_TOKEN match AND
 * SUPABASE_SERVICE_ROLE_KEY. Missing either fails closed (no silent anon writes).
 */
export function resolveBridgeServiceAccess(
  presentedToken: string | null | undefined
): {
  bridgeOk: boolean;
  service: SupabaseClient | null;
} {
  const bridgeOk = bridgeTokenMatches(presentedToken);
  return {
    bridgeOk,
    service: bridgeOk ? createServiceRoleClient() : null,
  };
}

export type BridgeAuthDenial = {
  status: 401 | 503;
  error: string;
};

/**
 * Unauthenticated gift/sync callers must present a live bridge token whose
 * server also has a service-role key. Otherwise deny with 401 (no/invalid
 * token) or 503 (token ok, service role missing).
 */
export function denyUnauthenticatedBridgeAccess(opts: {
  bridgeOk: boolean;
  service: SupabaseClient | null;
  hasUserSession: boolean;
}): BridgeAuthDenial | null {
  if (opts.hasUserSession || opts.service) return null;
  if (opts.bridgeOk) {
    return {
      status: 503,
      error:
        "The bridge token is configured, but this server has no service-role key.",
    };
  }
  return { status: 401, error: "Authentication required" };
}
