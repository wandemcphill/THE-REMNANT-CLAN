import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { DANFO_MIGRATION_REQUIRED, danfoSchemaErrorResponse } from "@/lib/danfo/schemaErrors";

/**
 * Public readiness probe for TRC Danfo cloud tables.
 * Does not require sign-in. Uses the anon/publishable key only.
 */
export async function GET() {
  const supabase = await createClient();

  const careers = await supabase.from("trc_danfo_careers").select("player_id").limit(1);
  const seasons = await supabase.from("trc_danfo_season_results").select("player_id").limit(1);

  const careersMissing = Boolean(danfoSchemaErrorResponse(careers.error));
  const seasonsMissing = Boolean(danfoSchemaErrorResponse(seasons.error));
  const migrationRequired = careersMissing || seasonsMissing;

  return NextResponse.json(
    {
      ok: !migrationRequired,
      code: migrationRequired ? DANFO_MIGRATION_REQUIRED : "READY",
      migration: "20261307_trc_danfo_career.sql",
      tables: {
        trc_danfo_careers: careersMissing ? "missing" : "present",
        trc_danfo_season_results: seasonsMissing ? "missing" : "present",
      },
      notes: [
        "Danfo naira careers are separate from TRC Coins.",
        "Signed-in /danfo play still requires a TRC session after tables exist.",
      ],
      applyGuide: "/docs are in scripts/apply-danfo-career-migration.md on the TRC repo",
    },
    { status: migrationRequired ? 503 : 200 },
  );
}
