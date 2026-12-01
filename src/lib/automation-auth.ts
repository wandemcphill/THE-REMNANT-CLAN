import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

/** Retired because it was committed in the app and in SQL. Never accept it again. */
const RETIRED_BRIDGE_TOKEN = "trc-live-bridge-2026";

export function configuredBridgeToken(): string | null {
  const value = process.env.TRC_LIVE_BRIDGE_TOKEN?.trim() ?? "";
  if (!value || value === RETIRED_BRIDGE_TOKEN) return null;
  return value;
}

export function bridgeTokenMatches(presented: string | null | undefined): boolean {
  const expected = configuredBridgeToken();
  const given = presented?.trim() ?? "";
  if (!expected || !given || given === RETIRED_BRIDGE_TOKEN) return false;
  const left = Buffer.from(expected);
  const right = Buffer.from(given);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function createServiceRoleClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
