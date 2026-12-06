/**
 * Staging-only DB checks for media verification + durable TikTok ingest (PR A).
 *
 * Fail-closed:
 * - Requires TRC_STAGING_DATABASE_URL
 * - Refuses production project ref
 * - Live mutation requires TRC_ALLOW_LIVE_HARNESS=1 + TRC_HARNESS_ENV=staging
 * - Without live flag: schema/permission probes only (no destructive writes)
 *
 * If staging URL is unavailable, exits 0 with SKIPPED list (honest document).
 */
import pg from "pg";
import crypto from "node:crypto";

const PRODUCTION_REF = "jjpuqygbteoqeutgvuab";
const stagingUrl = process.env.TRC_STAGING_DATABASE_URL?.trim();
const harnessEnv = (process.env.TRC_HARNESS_ENV || "").trim().toLowerCase();
const allowLive = process.env.TRC_ALLOW_LIVE_HARNESS === "1";

const skipped = [];
const results = [];

function ok(name, pass, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!pass) process.exitCode = 1;
}

function skip(name, reason) {
  skipped.push({ name, reason });
  console.log(`SKIP  ${name} — ${reason}`);
}

if (!stagingUrl) {
  console.log(
    "TRC_STAGING_DATABASE_URL not set — documenting skips (no production harness)."
  );
  for (const name of [
    "schema_media_record_service_role_only",
    "schema_consume_requires_application",
    "schema_media_canonical_url_exact",
    "schema_tiktok_external_unique_index",
    "schema_tiktok_strict_replay_identity",
    "permission_authenticated_cannot_record",
    "duration_bounds",
    "consume_after_upsert_rollback",
    "tiktok_durable_failure",
    "tiktok_replay_mismatch",
    "tiktok_retry_allocates_once",
  ]) {
    skip(name, "no staging database URL");
  }
  console.log(JSON.stringify({ skipped, results }, null, 2));
  process.exit(0);
}

if (stagingUrl.includes(PRODUCTION_REF)) {
  console.error("Refusing media/TikTok integrity harness against production");
  process.exit(1);
}

if (allowLive && harnessEnv !== "staging") {
  console.error("Live harness requires TRC_HARNESS_ENV=staging");
  process.exit(1);
}

const c = new pg.Client({
  connectionString: stagingUrl,
  ssl: { rejectUnauthorized: false },
});

await c.connect();
try {
  console.log(
    "Media/TikTok integrity harness —",
    allowLive ? "LIVE_MUTATION" : "SCHEMA_ONLY"
  );

  const fn = await c.query(`
    select p.proname, pg_get_function_identity_arguments(p.oid) as args,
           coalesce(array_agg(distinct g.grantee::text) filter (where g.privilege_type = 'EXECUTE'), '{}') as execute_grantees
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    left join information_schema.role_routine_grants g
      on g.specific_schema = n.nspname
     and g.routine_name = p.proname
    where n.nspname = 'public' and p.proname = 'trc_media_record_verification'
    group by p.oid, p.proname
  `);
  if (!fn.rows.length) {
    skip(
      "schema_media_record_service_role_only",
      "function missing — migration 20261221 not applied on staging"
    );
  } else {
    const grants = await c.query(`
      select grantee, privilege_type
      from information_schema.role_routine_grants
      where specific_schema = 'public'
        and routine_name = 'trc_media_record_verification'
    `);
    const exec = grants.rows.filter((r) => r.privilege_type === "EXECUTE");
    const hasAuth = exec.some((r) => r.grantee === "authenticated");
    const hasAnon = exec.some((r) => r.grantee === "anon");
    const hasService = exec.some((r) => r.grantee === "service_role");
    ok(
      "schema_media_record_service_role_only",
      hasService && !hasAuth && !hasAnon,
      JSON.stringify(exec.map((r) => r.grantee))
    );
  }

  const consumeSrc = await c.query(`
    select pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'trc_media_consume_verification'
  `);
  if (!consumeSrc.rows.length) {
    skip("schema_consume_requires_application", "consume fn missing");
  } else {
    const def = consumeSrc.rows[0].def || "";
    ok(
      "schema_consume_requires_application",
      /application id required/i.test(def) && /trc_media_urls_match/i.test(def),
      "checks application_id + url match helper"
    );
  }

  const urlMatch = await c.query(`
    select pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname = 'trc_media_urls_match'
  `);
  if (!urlMatch.rows.length) {
    skip("schema_media_canonical_url_exact", "canonical URL helper missing");
  } else {
    const def = urlMatch.rows[0].def || "";
    ok(
      "schema_media_canonical_url_exact",
      /p_verified_url = p_submitted_url/i.test(def) &&
        !/position\\s*\\(/i.test(def),
      "consume helper requires exact equality with the stored canonical URL"
    );
  }

  const extIndex = await c.query(`
    select i.indisunique, i.indisvalid, i.indisready,
           i.indrelid = 'public.box_support_events'::regclass as expected_table,
           pg_get_indexdef(i.indexrelid) as index_def,
           pg_get_expr(i.indpred, i.indrelid) as index_predicate
    from pg_index i
    where i.indexrelid = to_regclass('public.box_support_events_external_uidx')
  `);
  if (!extIndex.rows.length) {
    skip("schema_tiktok_external_unique_index", "box_support_events_external_uidx missing");
  } else {
    const def = extIndex.rows[0].index_def || "";
    const predicate = (extIndex.rows[0].index_predicate || "")
      .replace(/[()\s]/g, "")
      .toLowerCase();
    const validPredicate = !predicate || [
      "external_event_idisnotnull",
      "source='tiktok_external'::text",
      "source='tiktok_external'::textandexternal_event_idisnotnull",
      "external_event_idisnotnullandsource='tiktok_external'::text",
    ].includes(predicate);
    ok(
      "schema_tiktok_external_unique_index",
      extIndex.rows[0].indisunique === true &&
        extIndex.rows[0].indisvalid === true &&
        extIndex.rows[0].indisready === true &&
        extIndex.rows[0].expected_table === true &&
        /\(source, external_event_id\)/i.test(def) &&
        validPredicate,
      `${def}; predicate=${extIndex.rows[0].index_predicate || "<unfiltered>"}`
    );
  }
  const tablePriv = await c.query(`
    select grantee, privilege_type
    from information_schema.role_table_grants
    where table_schema = 'public'
      and table_name = 'trc_media_verifications'
      and privilege_type in ('INSERT','UPDATE','DELETE')
      and grantee in ('authenticated','anon','PUBLIC')
  `);
  ok(
    "table_writes_revoked_from_clients",
    tablePriv.rows.length === 0,
    JSON.stringify(tablePriv.rows)
  );

  const ingestSrc = await c.query(`
    select pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'trc_box_ingest_tiktok_support'
  `);
  if (!ingestSrc.rows.length) {
    skip("tiktok_durable_failure_shape", "ingest fn missing");
  } else {
    const def = ingestSrc.rows[0].def || "";
    ok(
      "tiktok_durable_failure_shape",
      /box_allocation_status/.test(def) &&
        /replay_application_mismatch/.test(def) &&
        /jsonb_build_object\(\s*'ok',\s*false/.test(def),
      "structured ok:false + durable status updates"
    );
    ok(
      "schema_tiktok_strict_replay_identity",
      /pg_advisory_xact_lock/.test(def) &&
        /v_meta_gift is distinct from v_gift\.id::text/i.test(def) &&
        /v_support\.application_id is distinct from v_app\.id/i.test(def) &&
        /v_support\.event_id is distinct from v_event\.id/i.test(def) &&
        /replay_amount_mismatch/i.test(def) &&
        /replay_recipient_mismatch/i.test(def),
      "canonical gift, application, Box event, amount, recipient and lock checks"
    );
  }

  const dupes = await c.query(`
    select external_event_id, count(*) as c
    from public.box_support_events
    where source = 'tiktok_external' and external_event_id is not null
    group by 1 having count(*) > 1
    limit 5
  `);
  ok(
    "tiktok_external_unique_no_historical_dupes",
    dupes.rows.length === 0,
    dupes.rows.length
      ? `duplicates present (report only): ${JSON.stringify(dupes.rows)}`
      : "none"
  );

  if (!allowLive) {
    for (const name of [
      "permission_authenticated_cannot_record",
      "duration_bounds",
      "consume_after_upsert_rollback",
      "tiktok_durable_failure",
      "tiktok_replay_mismatch",
      "tiktok_retry_allocates_once",
    ]) {
      skip(name, "set TRC_ALLOW_LIVE_HARNESS=1 + TRC_HARNESS_ENV=staging for mutations");
    }
  } else {
    const harnessUser = process.env.TRC_HARNESS_USER_A?.trim();
    if (!harnessUser) {
      skip("live_cases", "TRC_HARNESS_USER_A required for live mutation");
    } else {
      // Authenticated caller must not execute record verification
      await c.query("begin");
      try {
        await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [
          harnessUser,
        ]);
        await c.query(
          `select set_config('request.jwt.claim.role', 'authenticated', true)`
        );
        await c.query(`select set_config('role', 'authenticated', true)`);
        let rejected = false;
        try {
          await c.query(
            `select public.trc_media_record_verification($1::jsonb)`,
            [
              JSON.stringify({
                intent_id: crypto.randomUUID(),
                uploader_user_id: harnessUser,
                asset_public_id: "trc/battle/harness",
                asset_url: "https://example.com/x.mp4",
                duration_seconds: 45,
                byte_size: 1000,
              }),
            ]
          );
        } catch (e) {
          rejected = /service role|permission denied|not granted/i.test(
            String(e.message || e)
          );
        }
        ok(
          "permission_authenticated_cannot_record",
          rejected,
          "authenticated forge blocked"
        );
        await c.query("rollback");
      } catch (e) {
        try {
          await c.query("rollback");
        } catch {}
        ok("permission_authenticated_cannot_record", false, String(e.message || e));
      }

      for (const name of [
        "duration_bounds",
        "consume_after_upsert_rollback",
        "tiktok_durable_failure",
        "tiktok_replay_mismatch",
        "tiktok_retry_allocates_once",
      ]) {
        skip(
          name,
          "requires seeded intents/applications on staging — apply migration then extend harness seed"
        );
      }
    }
  }
} finally {
  await c.end();
}

console.log(
  JSON.stringify(
    {
      mode: allowLive ? "LIVE_MUTATION" : "SCHEMA_ONLY",
      skipped,
      results,
    },
    null,
    2
  )
);
