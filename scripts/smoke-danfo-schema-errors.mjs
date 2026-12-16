/** Smoke: PostgREST missing Danfo tables map to MIGRATION_REQUIRED. */
const MISSING_RELATION =
  /could not find the table|schema cache|relation .* does not exist|trc_danfo_(careers|season_results)/i;

function mapError(error) {
  const code = String(error?.code || "");
  const message = String(error?.message || "");
  const missing = code === "PGRST205" || code === "42P01" || MISSING_RELATION.test(message);
  if (!missing) return null;
  return { status: 503, code: "MIGRATION_REQUIRED" };
}

const a = mapError({
  code: "PGRST205",
  message: "Could not find the table 'public.trc_danfo_careers' in the schema cache",
});
if (!a || a.status !== 503 || a.code !== "MIGRATION_REQUIRED") {
  throw new Error("PGRST205 map failed");
}
const b = mapError({ code: "42501", message: "permission denied" });
if (b) throw new Error("should ignore permission errors");
console.log("schemaErrors ok");
