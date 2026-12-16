/** Map PostgREST / Supabase errors when Danfo career tables are not migrated yet. */

export const DANFO_MIGRATION_REQUIRED = "MIGRATION_REQUIRED" as const;

const MISSING_RELATION =
  /could not find the table|schema cache|relation .* does not exist|trc_danfo_(careers|season_results)/i;

export function danfoSchemaErrorResponse(error: { code?: string; message?: string } | null | undefined) {
  const code = String(error?.code || "");
  const message = String(error?.message || "");
  const missing =
    code === "PGRST205" ||
    code === "42P01" ||
    MISSING_RELATION.test(message);

  if (!missing) return null;

  return {
    status: 503 as const,
    body: {
      code: DANFO_MIGRATION_REQUIRED,
      error:
        "Apply supabase/migrations/20261307_trc_danfo_career.sql on the TRC Supabase project before cloud career save and season rankings can work.",
      migration: "20261307_trc_danfo_career.sql",
    },
  };
}
