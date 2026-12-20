import { NextResponse } from "next/server";
import { allowArenaRead, arenaReadKey } from "@/lib/arena/read-rate-limit";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { connectionsEnabled } from "@/lib/connections/runtime";
import { buildPublicConnectionsPreview } from "@/lib/connections/services/public-preview";
import { supabaseConnectionsStore } from "@/lib/connections/supabase-store";

export const dynamic = "force-dynamic";

/**
 * GET /api/connections/public
 * Public, anonymous-safe product discovery & opt-in preview endpoint for TRC Connections.
 * Exposes ZERO private member profiles, photos, DMs, Wali records, or DOB data.
 */
export async function GET(request: Request) {
  if (!allowArenaRead(`connpub:${arenaReadKey(request)}`, Date.now(), 180, 60_000)) {
    return NextResponse.json(
      { ok: false, code: "rate_limited", error: "Too many requests" },
      { status: 429 },
    );
  }

  const enabled = connectionsEnabled();
  const hasSvc = Boolean(createServiceRoleClient());

  try {
    const preview = await buildPublicConnectionsPreview(
      enabled && hasSvc ? supabaseConnectionsStore : null,
      { enabled },
    );
    return NextResponse.json(
      { ok: true, ...preview },
      { headers: { "cache-control": "public, max-age=30, stale-while-revalidate=60" } },
    );
  } catch (err) {
    console.error("[connections/public] GET failed:", err);
    const fallback = await buildPublicConnectionsPreview(null, { enabled });
    return NextResponse.json(
      { ok: true, ...fallback },
      { headers: { "cache-control": "no-store" } },
    );
  }
}
