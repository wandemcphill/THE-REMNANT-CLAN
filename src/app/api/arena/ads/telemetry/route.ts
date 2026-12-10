import { NextResponse } from "next/server";

export const runtime = "nodejs";

/**
 * Fail-closed until sponsor campaign inventory is loaded from the database. The process-local
 * AdTelemetryEngine has no campaigns registered in production, so accepting signals here would
 * silently drop them while reporting success, and in-memory counters must not be used in
 * production. The classification engine in src/lib/monetization/ad-telemetry.ts is retained for
 * the DB-backed implementation.
 */
export async function POST() {
  return NextResponse.json(
    {
      ok: false,
      error:
        "Arena ad telemetry is not yet connected to database-backed campaign inventory and is disabled.",
      eligibleForPrizePoolGuarantee: false,
    },
    { status: 503 }
  );
}
