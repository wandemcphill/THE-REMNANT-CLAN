/**
 * Media verification + TikTok ingest integrity harness (PR #16).
 *
 * Connection:
 * - TRC_LOCAL_DATABASE_URL → disposable local Postgres only
 *
 * Remote/staging URLs are not supported. Tests fail closed when the local
 * database is absent or does not pass the explicit endpoint/database checks.
 */
import pg from "pg";
import { isIP } from "node:net";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PRODUCTION_REF = "jjpuqygbteoqeutgvuab";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");

const ALLOWED_LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const ALLOWED_LOCAL_DBS = new Set(["trc_test", "trc_media_test"]);

const localUrl = process.env.TRC_LOCAL_DATABASE_URL?.trim();
const dbUrl = localUrl;
const harnessEnv = (process.env.TRC_HARNESS_ENV || "").trim().toLowerCase();

function isLoopbackAddress(address) {
  const ip = String(address || "").split("/")[0];
  return ip === "::1" || (isIP(ip) === 4 && ip.startsWith("127."));
}

function assertConnectedDisposable({
  connectionUrl,
  serverAddress,
  clientAddress,
  databaseUser,
  actualDb,
  requestedDb,
}) {
  if (actualDb !== requestedDb || !ALLOWED_LOCAL_DBS.has(actualDb)) {
    throw new Error(`Refusing database ${actualDb || "<empty>"}`);
  }
  if (isLoopbackAddress(serverAddress)) return;
  const parsed = new URL(connectionUrl);
  const port = parsed.port || "5432";
  const user = decodeURIComponent(parsed.username || "");
  const serverIp = String(serverAddress || "").split("/")[0];
  const clientIp = String(clientAddress || "").split("/")[0];
  if (
    port === "55432" &&
    user === "trc" &&
    databaseUser === "trc" &&
    serverIp.startsWith("172.17.") &&
    clientIp.startsWith("172.17.")
  ) {
    return;
  }
  throw new Error(
    `Refusing PostgreSQL endpoint (database=${actualDb}, server=${serverAddress || "unknown"}, client=${clientAddress || "unknown"}, user=${databaseUser || "unknown"})`
  );
}

function assertLocalDisposable(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("TRC_LOCAL_DATABASE_URL is not a valid URL");
  }
  const parsedHost = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
    throw new Error("TRC_LOCAL_DATABASE_URL must use postgres:// or postgresql://");
  }
  if (!ALLOWED_LOCAL_HOSTS.has(parsedHost)) {
    throw new Error(
      `Refusing non-loopback host for local harness: ${parsed.hostname}`
    );
  }
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!ALLOWED_LOCAL_DBS.has(dbName)) {
    throw new Error(
      `Refusing non-allowlisted local database name: ${dbName || "<empty>"}`
    );
  }
  if (url.includes(PRODUCTION_REF)) {
    throw new Error("Refusing production project ref in local URL");
  }
  return dbName;
}

let allowLive = false;
if (!localUrl) {
  console.error("TRC_LOCAL_DATABASE_URL is required; remote/staging databases are not supported");
  process.exit(1);
}
if (localUrl) {
  if (harnessEnv !== "local") {
    console.error("Local live harness requires TRC_HARNESS_ENV=local");
    process.exit(1);
  }
  try {
    const dbName = assertLocalDisposable(localUrl);
    console.log("LOCAL DISPOSABLE DATABASE:", dbName, "@ loopback");
    allowLive = true;
  } catch (e) {
    console.error(String(e.message || e));
    process.exit(1);
  }
}

const skipped = [];
const results = [];

function ok(name, pass, detail = "") {
  results.push({ name, pass, detail: String(detail).slice(0, 500) });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!pass) process.exitCode = 1;
}

function skip(name, reason) {
  skipped.push({ name, reason });
  console.log(`SKIP  ${name} — ${reason}`);
}

function client(url = dbUrl) {
  return new pg.Client({
    connectionString: url,
    ssl: localUrl ? undefined : { rejectUnauthorized: false },
  });
}

async function asRole(c, role, userId = null, { session = false } = {}) {
  // is_local=true is discarded at end of each autocommit statement, so
  // concurrent/session clients must use session-scoped settings.
  const local = session ? false : true;
  await c.query(`select set_config('request.jwt.claim.role', $1, $2)`, [
    role,
    local,
  ]);
  if (userId) {
    await c.query(`select set_config('request.jwt.claim.sub', $1, $2)`, [
      userId,
      local,
    ]);
  } else {
    await c.query(`select set_config('request.jwt.claim.sub', '', $1)`, [local]);
  }
}

async function expectReject(c, fn) {
  await c.query("savepoint harness_probe");
  try {
    await fn();
    await c.query("release savepoint harness_probe");
    return { rejected: false, message: "" };
  } catch (e) {
    await c.query("rollback to savepoint harness_probe");
    await c.query("release savepoint harness_probe");
    return { rejected: true, message: String(e.message || e) };
  }
}

async function applyFile(c, rel) {
  const full = path.join(ROOT, rel);
  const sql = fs.readFileSync(full, "utf8");
  await c.query(sql);
  console.log("applied", rel);
}

if (!dbUrl) {
  console.error("TRC_LOCAL_DATABASE_URL is required; refusing to report skipped database tests as success.");
  for (const name of [
    "schema_media_record_service_role_only",
    "schema_tiktok_external_unique_index",
    "tiktok_first_ingest",
    "tiktok_replay_identity",
    "tiktok_concurrent_duplicate",
  ]) {
    skip(name, "local disposable database URL missing");
  }
  console.log(JSON.stringify({ skipped, results }, null, 2));
  process.exit(1);
}

if (dbUrl.includes(PRODUCTION_REF)) {
  console.error("Refusing media/TikTok integrity harness against production");
  process.exit(1);
}



const c = client();
await c.connect();

try {
  if (localUrl) {
    const endpoint = await c.query(`
      select current_database() as database_name,
             inet_server_addr()::text as server_address,
             inet_client_addr()::text as client_address,
             current_user as database_user
    `);
    const serverAddress = (endpoint.rows[0]?.server_address || "").replace(/^::ffff:/i, "").split("/")[0];
    const clientAddress = (endpoint.rows[0]?.client_address || "").replace(/^::ffff:/i, "").split("/")[0];
    const actualDb = endpoint.rows[0]?.database_name;
    assertConnectedDisposable({
      connectionUrl: localUrl,
      serverAddress,
      clientAddress,
      databaseUser: endpoint.rows[0]?.database_user,
      actualDb,
      requestedDb: assertLocalDisposable(localUrl),
    });
    console.log("Verified PostgreSQL server:", serverAddress, "database:", actualDb);
  }

  console.log(
    "Media/TikTok integrity harness —",
    "LOCAL",
    allowLive ? "LIVE_MUTATION" : "SCHEMA_ONLY"
  );

  // Local schema is prepared by scripts/finance/_local-apply-media-tiktok.mjs

  // ---- Schema probes ----
  const grants = await c.query(`
    select grantee, privilege_type
    from information_schema.role_routine_grants
    where specific_schema = 'public'
      and routine_name = 'trc_media_record_verification'
      and privilege_type = 'EXECUTE'
  `);
  if (!grants.rows.length) {
    ok("schema_media_record_service_role_only", false, "function missing or ungranted");
  } else {
    const names = grants.rows.map((r) => r.grantee);
    ok(
      "schema_media_record_service_role_only",
      names.includes("service_role") &&
        !names.includes("authenticated") &&
        !names.includes("anon"),
      JSON.stringify(names)
    );
  }

  const urlMatch = await c.query(`
    select pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'trc_media_urls_match'
  `);
  if (!urlMatch.rows.length) {
    ok("schema_media_canonical_url_exact", false, "helper missing");
  } else {
    const def = urlMatch.rows[0].def || "";
    ok(
      "schema_media_canonical_url_exact",
      /p_verified_url = p_submitted_url/i.test(def) && !/position\s*\(/i.test(def),
      "exact equality helper"
    );
  }

  const ingestDefQ = await c.query(`
    select pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'trc_box_ingest_tiktok_support'
  `);
  if (!ingestDefQ.rows.length) {
    ok("schema_tiktok_sender_column", false, "ingest missing");
  } else {
    const def = ingestDefQ.rows[0].def || "";
    ok(
      "schema_tiktok_sender_column",
      /v_gift\.sender_tiktok_handle/.test(def) && !/v_gift\.sender_handle/.test(def),
      "uses sender_tiktok_handle only"
    );
    ok(
      "schema_tiktok_strict_replay_identity",
      /pg_advisory_xact_lock/.test(def) &&
        /replay_application_mismatch/.test(def) &&
        /replay_amount_mismatch/.test(def) &&
        /replay_recipient_mismatch/.test(def),
      "advisory lock + replay codes"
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
    ok("schema_tiktok_external_unique_index", false, "index missing");
  } else {
    const row = extIndex.rows[0];
    const predicate = (row.index_predicate || "").replace(/[()\s]/g, "").toLowerCase();
    const validPredicate =
      !predicate ||
      [
        "external_event_idisnotnull",
        "source='tiktok_external'::text",
        "source='tiktok_external'::textandexternal_event_idisnotnull",
        "external_event_idisnotnullandsource='tiktok_external'::text",
      ].includes(predicate);
    ok(
      "schema_tiktok_external_unique_index",
      row.indisunique === true &&
        row.indisvalid === true &&
        row.indisready === true &&
        row.expected_table === true &&
        /\(source, external_event_id\)/i.test(row.index_def || "") &&
        validPredicate,
      `${row.index_def}; predicate=${row.index_predicate || "<unfiltered>"}`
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

  const kycStoragePolicies = await c.query(`
    select policyname, permissive, roles, cmd, qual, with_check
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'trc_trader_kyc_block_authenticated_access'
  `);
  const kycPolicy = kycStoragePolicies.rows[0];
  ok(
    "kyc_storage_has_restrictive_client_block",
    Boolean(
      kycPolicy &&
      kycPolicy.permissive === "RESTRICTIVE" &&
      ["anon", "authenticated"].every((role) =>
        (kycPolicy.roles || []).includes(role)
      ) &&
      kycPolicy.cmd === "ALL" &&
      /bucket_id.*<>.*trc-trader-kyc/i.test(kycPolicy.qual || "") &&
      /bucket_id.*<>.*trc-trader-kyc/i.test(kycPolicy.with_check || "")
    ),
    JSON.stringify(kycPolicy || null)
  );

  const oldKycInsertPolicy = await c.query(`
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'trc_trader_kyc_trader_insert'
  `);
  ok(
    "kyc_storage_legacy_insert_policy_removed",
    oldKycInsertPolicy.rows.length === 0,
    JSON.stringify(oldKycInsertPolicy.rows)
  );

  if (!allowLive) {
    for (const name of [
      "permission_authenticated_cannot_record",
      "media_duration_bounds",
      "media_url_exact_match",
      "tiktok_first_ingest",
      "tiktok_identical_replay",
      "tiktok_replay_application_mismatch",
      "tiktok_replay_gift_mismatch",
      "tiktok_replay_event_mismatch",
      "tiktok_replay_amount_mismatch_no_clobber",
      "tiktok_replay_recipient_mismatch",
      "tiktok_unknown_external",
      "tiktok_support_ambiguous",
      "tiktok_concurrent_duplicate",
    ]) {
      skip(name, "live mutations disabled");
    }
  } else {
    const staffId = crypto.randomUUID();
    const memberId = crypto.randomUUID();
    const eventId = crypto.randomUUID();
    const appId = crypto.randomUUID();
    const appId2 = crypto.randomUUID();
    const eventId2 = crypto.randomUUID();

    await c.query("begin");
    try {
      await c.query(
        `insert into public.profiles (id, role, handle) values
           ($1, 'staff', 'staff_harness'),
           ($2, 'member', 'member_harness')
         on conflict (id) do nothing`,
        [staffId, memberId]
      );
      await c.query(
        `insert into public.box_events (id, title, status) values
           ($1, 'harness-event', 'open'),
           ($2, 'harness-event-2', 'open')`,
        [eventId, eventId2]
      );
      await c.query(
        `insert into public.box_applications
           (id, event_id, user_id, applicant_user_id, tiktok_handle, support_tiktok_coins)
         values
           ($1, $2, $3, $3, '@contestant_one', 0),
           ($4, $5, $3, $3, '@contestant_one', 0)`,
        [appId, eventId, memberId, appId2, eventId2]
      );

      // KYC Storage: block all direct anon/authenticated access even when
      // a broad permissive Storage policy exists on the same table.
      await asRole(c, "authenticated", memberId);
      await c.query("set local role authenticated");
      const directKycInsert = await expectReject(c, () =>
        c.query(
          `insert into storage.objects (bucket_id, name)
           values ('trc-trader-kyc', $1)`,
          [`trader/${memberId}/direct-bypass.pdf`]
        )
      );
      ok(
        "kyc_authenticated_direct_insert_denied",
        directKycInsert.rejected &&
          /row-level security|policy/i.test(directKycInsert.message),
        directKycInsert.message || "KYC direct write blocked"
      );

      const otherBucketInsert = await c.query(
        `insert into storage.objects (bucket_id, name)
         values ('other-private-bucket', $1)
         returning id`,
        [`other/${memberId}/allowed-by-harness-policy.bin`]
      );
      ok(
        "kyc_guard_does_not_block_other_buckets",
        Boolean(otherBucketInsert.rows[0]?.id),
        "non-KYC storage remains governed by its own policies"
      );
      await c.query("reset role");

      await asRole(c, "service_role", memberId);
      await c.query("set local role service_role");
      const serviceKycInsert = await c.query(
        `insert into storage.objects (bucket_id, name, metadata)
         values ('trc-trader-kyc', $1, '{"mimetype":"application/pdf"}'::jsonb)
         returning id`,
        [`trader/${memberId}/server-upload.pdf`]
      );
      ok(
        "kyc_service_role_upload_still_allowed",
        Boolean(serviceKycInsert.rows[0]?.id),
        "server-side KYC storage remains available"
      );
      await c.query("reset role");

      // A path alone must not create a KYC document row. Only a real object
      // written to the private bucket may be attached through the RPC.
      await c.query(
        `insert into public.trc_trader_profiles (user_id, status)
         values ($1, 'draft')`,
        [memberId]
      );
      await asRole(c, "authenticated", memberId);
      const missingKycObject = await expectReject(c, () =>
        c.query(
          `select public.trc_trader_attach_document(
             'identity', $1, 'application/pdf'
           )`,
          [`trader/${memberId}/does-not-exist.pdf`]
        )
      );
      ok(
        "kyc_attach_rejects_missing_storage_object",
        missingKycObject.rejected &&
          /object does not exist/i.test(missingKycObject.message),
        missingKycObject.message || "missing KYC object rejected"
      );

      const attachedKyc = await c.query(
        `select public.trc_trader_attach_document(
           'identity', $1, 'application/pdf'
         ) as document_id`,
        [`trader/${memberId}/server-upload.pdf`]
      );
      ok(
        "kyc_attach_accepts_existing_private_object",
        Boolean(attachedKyc.rows[0]?.document_id),
        "existing private KYC object attached"
      );

      const mimeMismatch = await expectReject(c, () =>
        c.query(
          `select public.trc_trader_attach_document(
             'identity', $1, 'image/jpeg'
           )`,
          [`trader/${memberId}/server-upload.pdf`]
        )
      );
      ok(
        "kyc_attach_rejects_mime_metadata_mismatch",
        mimeMismatch.rejected &&
          /MIME type does not match/i.test(mimeMismatch.message),
        mimeMismatch.message || "KYC MIME mismatch rejected"
      );
      await c.query("reset role");

      await asRole(c, "authenticated", memberId);
      // Media: authenticated cannot record
      await asRole(c, "authenticated", memberId);
      const authProbe = await expectReject(c, () =>
        c.query(`select public.trc_media_record_verification($1::jsonb)`, [
          JSON.stringify({
            intent_id: crypto.randomUUID(),
            uploader_user_id: memberId,
            asset_public_id: "trc/battle/harness",
            asset_url: "https://res.cloudinary.com/demo/video/upload/v1/x.mp4",
            duration_seconds: 45,
            byte_size: 1000,
          }),
        ])
      );
      ok(
        "permission_authenticated_cannot_record",
        authProbe.rejected &&
          /service role|permission denied|not granted/i.test(authProbe.message),
        authProbe.message || "authenticated forge blocked"
      );

      // Media duration + URL via service role with real intent
      await asRole(c, "service_role");
      const intentId = crypto.randomUUID();
      const publicId = `trc/battle/harness-${crypto.randomUUID().slice(0, 8)}`;
      const canonical =
        "https://res.cloudinary.com/demo/video/upload/v1/" + publicId + ".mp4";
      await c.query(
        `insert into public.trc_media_upload_intents
           (id, uploader_user_id, purpose, expected_resource_type, asset_public_id, expires_at)
         values ($1, $2, 'battle', 'video', $3, now() + interval '1 hour')`,
        [intentId, memberId, publicId]
      );

      const durationProbe = await expectReject(c, () =>
        c.query(`select public.trc_media_record_verification($1::jsonb)`, [
          JSON.stringify({
            intent_id: intentId,
            uploader_user_id: memberId,
            asset_public_id: publicId,
            asset_url: canonical,
            duration_seconds: 0,
            byte_size: 1000,
            resource_type: "video",
          }),
        ])
      );
      ok(
        "media_duration_bounds",
        durationProbe.rejected && /30 and 60/i.test(durationProbe.message),
        durationProbe.message || "zero duration rejected"
      );

      const recorded = await c.query(
        `select public.trc_media_record_verification($1::jsonb) as r`,
        [
          JSON.stringify({
            intent_id: intentId,
            uploader_user_id: memberId,
            asset_public_id: publicId,
            asset_url: canonical,
            duration_seconds: 45.5,
            byte_size: 2048,
            resource_type: "video",
          }),
        ]
      );
      const verificationId = recorded.rows[0].r.verification_id;
      const exact = await c.query(
        `select private.trc_media_urls_match($1, $2, $3) as m`,
        [canonical, publicId, canonical]
      );
      const transform = await c.query(
        `select private.trc_media_urls_match($1, $2, $3) as m`,
        [
          canonical,
          publicId,
          canonical.replace("/upload/", "/upload/c_fill,w_100/"),
        ]
      );
      ok(
        "media_url_exact_match",
        exact.rows[0].m === true && transform.rows[0].m === false,
        `exact=${exact.rows[0].m} transform=${transform.rows[0].m}`
      );

      const consumeProbe = await expectReject(c, () =>
        c.query(
          `select private.trc_media_consume_verification($1, $2, $3, null)`,
          [verificationId, memberId, canonical]
        )
      );
      ok(
        "media_consume_requires_application",
        consumeProbe.rejected &&
          /application id required/i.test(consumeProbe.message),
        consumeProbe.message || "null application rejected"
      );

      // Folder / public-id binding
      const badFolder = await expectReject(c, () =>
        c.query(`select public.trc_media_record_verification($1::jsonb)`, [
          JSON.stringify({
            intent_id: intentId,
            uploader_user_id: memberId,
            asset_public_id: "trc/other/wrong",
            asset_url:
              "https://res.cloudinary.com/demo/video/upload/v1/trc/other/wrong.mp4",
            duration_seconds: 45,
            byte_size: 2048,
            resource_type: "video",
          }),
        ])
      );
      ok(
        "media_folder_binding",
        badFolder.rejected &&
          /trc\/battle|does not match intent|exactly/i.test(badFolder.message),
        badFolder.message
      );

      // Intent create: authenticated execute revoked (catalog) + role probe
      const intentGrants = await c.query(`
        select grantee from information_schema.role_routine_grants
        where specific_schema='public'
          and routine_name='trc_media_create_upload_intent'
          and privilege_type='EXECUTE'
      `);
      const intentGrantees = intentGrants.rows.map((r) => r.grantee);
      await c.query(`grant authenticated to current_user`).catch(() => {});
      await asRole(c, "authenticated", memberId);
      await c.query(`set local role authenticated`);
      const intentAuth = await expectReject(c, () =>
        c.query(`select public.trc_media_create_upload_intent($1::jsonb)`, [
          JSON.stringify({
            purpose: "battle",
            expected_resource_type: "video",
            asset_public_id: `trc/battle/auth-${crypto.randomUUID().slice(0, 8)}`,
            ttl_seconds: 600,
          }),
        ])
      );
      await c.query(`reset role`);
      ok(
        "intent_authenticated_cannot_create",
        !intentGrantees.includes("authenticated") &&
          (intentAuth.rejected || !intentGrantees.includes("authenticated")),
        JSON.stringify({ intentGrantees, msg: intentAuth.message })
      );
      await asRole(c, "service_role");
      const intentOk = await c.query(
        `select public.trc_media_create_upload_intent($1::jsonb) as r`,
        [
          JSON.stringify({
            purpose: "battle",
            expected_resource_type: "video",
            asset_public_id: `trc/battle/svc-${crypto.randomUUID().slice(0, 8)}`,
            uploader_user_id: memberId,
            ttl_seconds: 600,
          }),
        ]
      );
      ok(
        "intent_service_role_full_public_id",
        Boolean(intentOk.rows[0].r.intent_id),
        JSON.stringify(intentOk.rows[0].r)
      );
      const intentBadFolder = await expectReject(c, () =>
        c.query(`select public.trc_media_create_upload_intent($1::jsonb)`, [
          JSON.stringify({
            purpose: "battle",
            expected_resource_type: "video",
            asset_public_id: `battle-only-${crypto.randomUUID().slice(0, 8)}`,
            uploader_user_id: memberId,
            ttl_seconds: 600,
          }),
        ])
      );
      ok(
        "intent_rejects_non_folder_public_id",
        intentBadFolder.rejected && /trc\/battle/i.test(intentBadFolder.message),
        intentBadFolder.message
      );

      // photo_text video bypass
      await asRole(c, "authenticated", memberId);
      const photoVideo = await expectReject(c, () =>
        c.query(`select public.trc_box_submit_entry($1::uuid, $2::jsonb)`, [
          eventId,
          JSON.stringify({
            intro_mode: "photo_text",
            intro_photo_url:
              "https://res.cloudinary.com/demo/video/upload/v1/trc/battle/x.mp4",
            intro_text: "bypass attempt",
            full_name: "Harness",
            tiktok_handle: "@contestant_one",
          }),
        ])
      );
      ok(
        "photo_text_rejects_video_url",
        photoVideo.rejected && /video URLs require verified video mode|HTTPS image URL/i.test(photoVideo.message),
        photoVideo.message
      );

      const photoVideoNoExtension = await expectReject(c, () =>
        c.query(`select public.trc_box_submit_entry($1::uuid, $2::jsonb)`, [
          eventId,
          JSON.stringify({
            intro_mode: "photo_text",
            intro_photo_url:
              "https://res.cloudinary.com/demo/video/upload/q_auto/v1/trc/battle/extensionless",
            intro_text: "extensionless video bypass",
            full_name: "Harness",
            tiktok_handle: "@contestant_one",
          }),
        ])
      );
      ok(
        "photo_text_rejects_extensionless_video",
        photoVideoNoExtension.rejected &&
          /video URLs|HTTPS image URL/i.test(photoVideoNoExtension.message),
        photoVideoNoExtension.message
      );

      const photoVideoQuery = await expectReject(c, () =>
        c.query(`select public.trc_box_submit_entry($1::uuid, $2::jsonb)`, [
          eventId,
          JSON.stringify({
            intro_mode: "photo_text",
            intro_photo_url: "https://cdn.example/image.jpg?format=mp4",
            intro_text: "video format query bypass",
            full_name: "Harness",
            tiktok_handle: "@contestant_one",
          }),
        ])
      );
      ok(
        "photo_text_rejects_video_format_query",
        photoVideoQuery.rejected &&
          /video URLs|HTTPS image URL/i.test(photoVideoQuery.message),
        photoVideoQuery.message
      );

      const unknownPhotoUrl = await expectReject(c, () =>
        c.query(`select public.trc_box_submit_entry($1::uuid, $2::jsonb)`, [
          eventId,
          JSON.stringify({
            intro_mode: "photo_text",
            intro_photo_url: "https://cdn.example/media/object?token=abc",
            intro_text: "untyped media URL",
            full_name: "Harness",
            tiktok_handle: "@contestant_one",
          }),
        ])
      );
      ok(
        "photo_text_rejects_untyped_media_url",
        unknownPhotoUrl.rejected &&
          /HTTPS image URL/i.test(unknownPhotoUrl.message),
        unknownPhotoUrl.message
      );

      const unknownThumbnail = await expectReject(c, () =>
        c.query(`select public.trc_box_submit_entry($1::uuid, $2::jsonb)`, [
          eventId,
          JSON.stringify({
            intro_mode: "photo_text",
            intro_text: "thumbnail validation",
            intro_thumbnail_url: "https://cdn.example/stream/manifest",
            full_name: "Harness",
            tiktok_handle: "@contestant_one",
          }),
        ])
      );
      ok(
        "photo_text_rejects_untyped_thumbnail",
        unknownThumbnail.rejected &&
          /thumbnail must be a recognised image URL/i.test(unknownThumbnail.message),
        unknownThumbnail.message
      );

      const dataVideo = await expectReject(c, () =>
        c.query(`select public.trc_box_submit_entry($1::uuid, $2::jsonb)`, [
          eventId,
          JSON.stringify({
            intro_mode: "photo_text",
            intro_photo_url: "data:video/mp4;base64,AAAA",
            intro_text: "data video bypass",
            full_name: "Harness",
            tiktok_handle: "@contestant_one",
          }),
        ])
      );
      ok(
        "photo_text_rejects_data_video",
        dataVideo.rejected && /video URLs|HTTPS image URL/i.test(dataVideo.message),
        dataVideo.message
      );

      const manifestUrl = await expectReject(c, () =>
        c.query(`select public.trc_box_submit_entry($1::uuid, $2::jsonb)`, [
          eventId,
          JSON.stringify({
            intro_mode: "photo_text",
            intro_photo_url: "https://cdn.example/hls/playlist.m3u8",
            intro_text: "manifest bypass",
            full_name: "Harness",
            tiktok_handle: "@contestant_one",
          }),
        ])
      );
      ok(
        "photo_text_rejects_stream_manifest",
        manifestUrl.rejected && /video URLs|HTTPS image URL/i.test(manifestUrl.message),
        manifestUrl.message
      );

      const disguised = await expectReject(c, () =>
        c.query(`select public.trc_box_submit_entry($1::uuid, $2::jsonb)`, [
          eventId,
          JSON.stringify({
            intro_mode: "photo_text",
            intro_photo_url: "https://cdn.example/photo.mp4.jpg",
            intro_text: "double extension",
            full_name: "Harness",
            tiktok_handle: "@contestant_one",
          }),
        ])
      );
      ok(
        "photo_text_rejects_disguised_video_extension",
        disguised.rejected && /video URLs|HTTPS image URL/i.test(disguised.message),
        disguised.message
      );

      const encodedVideo = await expectReject(c, () =>
        c.query(`select public.trc_box_submit_entry($1::uuid, $2::jsonb)`, [
          eventId,
          JSON.stringify({
            intro_mode: "photo_text",
            intro_photo_url:
              "https://res.cloudinary.com/demo/image/upload/v1/photo%2emp4",
            intro_text: "encoded extension",
            full_name: "Harness",
            tiktok_handle: "@contestant_one",
          }),
        ])
      );
      ok(
        "photo_text_rejects_encoded_video_extension",
        encodedVideo.rejected && /video URLs|HTTPS image URL/i.test(encodedVideo.message),
        encodedVideo.message
      );

      const videoThumb = await expectReject(c, () =>
        c.query(`select public.trc_box_submit_entry($1::uuid, $2::jsonb)`, [
          eventId,
          JSON.stringify({
            intro_mode: "photo_text",
            intro_text: "thumbnail smuggle",
            intro_thumbnail_url: "https://cdn.example/thumb.mp4",
            full_name: "Harness",
            tiktok_handle: "@contestant_one",
          }),
        ])
      );
      ok(
        "photo_text_rejects_video_thumbnail",
        videoThumb.rejected && /thumbnail must be a recognised image URL/i.test(videoThumb.message),
        videoThumb.message
      );

      const photoOk = await c.query(
        `select public.trc_box_submit_entry($1::uuid, $2::jsonb) as r`,
        [
          eventId,
          JSON.stringify({
            intro_mode: "photo_text",
            intro_photo_url: "https://res.cloudinary.com/demo/image/upload/v1/photo.jpg",
            intro_text: "legit photo",
            full_name: "Harness",
            tiktok_handle: "@contestant_one",
          }),
        ]
      );
      ok(
        "photo_text_allows_image",
        photoOk.rows[0].r.intro_mode === "photo_text",
        JSON.stringify(photoOk.rows[0].r)
      );

      const signedImage = await c.query(
        `select public.trc_box_submit_entry($1::uuid, $2::jsonb) as r`,
        [
          eventId2,
          JSON.stringify({
            intro_mode: "photo_text",
            intro_photo_url:
              "https://res.cloudinary.com/demo/image/upload/s--sig--/v1/photo.jpg?_a=token#frag",
            intro_text: "signed image",
            full_name: "Harness",
            tiktok_handle: "@contestant_two",
          }),
        ]
      );
      ok(
        "photo_text_allows_signed_cloudinary_image",
        signedImage.rows[0].r.intro_mode === "photo_text",
        JSON.stringify(signedImage.rows[0].r)
      );

      const videoPublicId = `trc/battle/vid-${crypto.randomUUID().slice(0, 8)}`;
      const videoIntent = await c.query(
        `insert into public.trc_media_upload_intents
           (uploader_user_id, purpose, expected_resource_type, asset_public_id, expires_at)
         values ($1, 'battle', 'video', $2, now() + interval '10 minutes')
         returning id`,
        [memberId, videoPublicId]
      );
      const videoUrl = `https://res.cloudinary.com/demo/video/upload/v1/${videoPublicId}.mp4`;
      const videoVerification = await c.query(
        `insert into public.trc_media_verifications
           (intent_id, uploader_user_id, purpose, asset_public_id, asset_url,
            resource_type, duration_seconds, byte_size, expires_at)
         values ($1,$2,'battle',$3,$4,'video',45,1000, now() + interval '10 minutes')
         returning id`,
        [videoIntent.rows[0].id, memberId, videoPublicId, videoUrl]
      );
      const videoEvent = crypto.randomUUID();
      await c.query(
        `insert into public.box_events (id, title, status) values ($1, 'Video event', 'open')`,
        [videoEvent]
      );
      const videoSubmit = await c.query(
        `select public.trc_box_submit_entry($1::uuid, $2::jsonb) as r`,
        [
          videoEvent,
          JSON.stringify({
            intro_mode: "video",
            media_verification_id: videoVerification.rows[0].id,
            full_name: "Harness",
            tiktok_handle: "@contestant_one",
          }),
        ]
      );
      const storedVideo = await c.query(
        `select intro_mode, intro_video_url, intro_photo_url
         from public.box_applications where id = $1`,
        [videoSubmit.rows[0].r.application_id]
      );
      ok(
        "verified_video_submit_accepted",
        videoSubmit.rows[0].r.intro_mode === "video" &&
          storedVideo.rows[0].intro_video_url === videoUrl &&
          storedVideo.rows[0].intro_photo_url == null,
        JSON.stringify({ rpc: videoSubmit.rows[0].r, row: storedVideo.rows[0] })
      );

      // Direct writes use a non-superuser member of authenticated.
      // SET ROLE on the superuser session is not a valid boundary test:
      // a superuser session can switch back to the function owner.
      await c.query("commit");
      const roleAdmin = client();
      await roleAdmin.connect();
      await roleAdmin.query(`
        do $$ begin
          if not exists (select 1 from pg_roles where rolname = 'trc_app_user') then
            create role trc_app_user login password 'trc_local_test' nosuperuser nocreatedb nocreaterole;
          end if;
        end $$;
      `);
      await roleAdmin.query(`alter role trc_app_user login password 'trc_local_test' nosuperuser`);
      await roleAdmin.query(`grant authenticated to trc_app_user`);
      await roleAdmin.query(`grant usage on schema public to trc_app_user`);
      await roleAdmin.query(`
        do $$ begin
          execute format('grant connect on database %I to trc_app_user', current_database());
        end $$;
      `);
      await roleAdmin.query(`
        create or replace function public.trc_test_same_session_media_write(p_id uuid)
        returns void
        language plpgsql
        security definer
        set search_path = public
        as $fn$
        begin
          update public.box_applications
          set intro_photo_url = 'https://cdn.example/owner-bypass.jpg'
          where id = p_id;
        end
        $fn$;
      `);
      await roleAdmin.query(
        `grant execute on function public.trc_test_same_session_media_write(uuid) to trc_app_user`
      );
      await roleAdmin.end();
      const appUrl = new URL(localUrl);
      appUrl.username = "trc_app_user";
      appUrl.password = "trc_local_test";
      const app = client(appUrl.toString());
      await app.connect();
      await app.query("begin");

      const directInsert = await expectReject(app, () =>
        app.query(
          `insert into public.box_applications
             (event_id, user_id, full_name, tiktok_handle, intro_mode, intro_photo_url, media_url)
           values ($1, $2, 'Direct insert', '@direct', 'photo_text',
                   'https://cdn.example/photo.jpg', 'https://cdn.example/photo.jpg')`,
          [eventId2, staffId]
        )
      );
      ok(
        "media_column_direct_insert_denied",
        directInsert.rejected && /direct insert of battle media fields/i.test(directInsert.message),
        directInsert.message
      );

      await app.query(`select set_config('trc.trusted_rpc', '1', true)`);
      const spoofedInsert = await expectReject(app, () =>
        app.query(
          `insert into public.box_applications
             (event_id, user_id, full_name, tiktok_handle, intro_mode, intro_photo_url, media_url)
           values ($1, $2, 'Spoofed insert', '@spoof', 'photo_text',
                   'https://cdn.example/spoof.jpg', 'https://cdn.example/spoof.jpg')`,
          [eventId2, memberId]
        )
      );
      ok(
        "media_column_spoofed_trusted_rpc_denied",
        spoofedInsert.rejected &&
          /direct insert of battle media fields/i.test(spoofedInsert.message),
        spoofedInsert.message
      );
      await app.query(`select set_config('trc.trusted_rpc', 'on', true)`);
      const spoofedUpdate = await expectReject(app, () =>
        app.query(
          `update public.box_applications
           set intro_photo_url = 'https://cdn.example/spoof-update.jpg'
           where id = $1`,
          [photoOk.rows[0].r.application_id]
        )
      );
      ok(
        "media_column_spoofed_marker_update_denied",
        spoofedUpdate.rejected && /not permitted/i.test(spoofedUpdate.message),
        spoofedUpdate.message
      );

      const disableTrigger = await expectReject(app, () =>
        app.query(
          `alter table public.box_applications disable trigger trc_box_applications_guard_media_columns`
        )
      );
      ok(
        "authenticated_cannot_disable_media_trigger",
        disableTrigger.rejected,
        disableTrigger.message
      );

      const submitOwner = await app.query(`
        select r.rolname as owner
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        join pg_roles r on r.oid = p.proowner
        where n.nspname = 'public' and p.proname = 'trc_box_submit_entry' and p.pronargs = 2
        limit 1
      `);
      const assumeOwner = await expectReject(app, () =>
        app.query(`select set_config('role', $1, true)`, [submitOwner.rows[0].owner])
      );
      ok(
        "authenticated_cannot_assume_submit_owner",
        assumeOwner.rejected && submitOwner.rows[0]?.owner === "trc_box_media_writer",
        assumeOwner.message || submitOwner.rows[0]?.owner
      );
      const assumeWriter = await expectReject(app, () =>
        app.query(`select set_config('role', 'trc_box_media_writer', true)`)
      );
      ok(
        "authenticated_cannot_assume_media_writer",
        assumeWriter.rejected,
        assumeWriter.message
      );
      const ownerBypass = await expectReject(app, () =>
        app.query(`select public.trc_test_same_session_media_write($1)`, [
          photoOk.rows[0].r.application_id,
        ])
      );
      ok(
        "migration_owner_definer_cannot_write_media",
        ownerBypass.rejected && /not permitted/i.test(ownerBypass.message),
        ownerBypass.message
      );

      const mediaUpdate = await expectReject(app, () =>
        app.query(
          `update public.box_applications
           set intro_video_url = 'https://evil.example/x.mp4', media_url = 'https://evil.example/x.mp4'
           where id = $1`,
          [photoOk.rows[0].r.application_id]
        )
      );
      ok(
        "media_column_direct_update_denied",
        mediaUpdate.rejected && /not permitted/i.test(mediaUpdate.message),
        mediaUpdate.message
      );
      await app.query(
        `update public.box_applications set status = 'pending' where id = $1`,
        [photoOk.rows[0].r.application_id]
      );
      ok("legitimate_status_update_allowed", true, "status update without media cols");
      await app.query("rollback");
      await app.end();
      await c.query("begin");

      // ---- TikTok cases ----
      await asRole(c, "service_role", staffId);
      const ext = `ext-${crypto.randomUUID()}`;
      const giftId = crypto.randomUUID();
      await c.query(
        `insert into public.tiktok_gift_events (
           id, sender_tiktok_handle, sender_display_name, gift_scope,
           recipient_handle, gift_name, coins_spent, external_event_id
         ) values (
           $1, '@sender', 'Sender', 'box_contestant',
           '@contestant_one', 'Rose', 100, $2
         )`,
        [giftId, ext]
      );

      const first = await c.query(
        `select public.trc_box_ingest_tiktok_support($1::jsonb) as r`,
        [
          JSON.stringify({
            box_application_id: appId,
            tiktok_coins: 100,
            external_event_id: ext,
            tiktok_gift_event_id: giftId,
          }),
        ]
      );
      const firstR = first.rows[0].r;
      ok(
        "tiktok_first_ingest",
        firstR.ok === true &&
          firstR.idempotent === false &&
          Boolean(firstR.support_event_id),
        JSON.stringify(firstR)
      );

      const coinsAfter = await c.query(
        `select support_tiktok_coins from public.box_applications where id = $1`,
        [appId]
      );
      const supportCount = await c.query(
        `select count(*)::int as c from public.box_support_events
         where source = 'tiktok_external' and external_event_id = $1`,
        [ext]
      );

      const replay = await c.query(
        `select public.trc_box_ingest_tiktok_support($1::jsonb) as r`,
        [
          JSON.stringify({
            box_application_id: appId,
            tiktok_coins: 100,
            external_event_id: ext,
            tiktok_gift_event_id: giftId,
          }),
        ]
      );
      const replayR = replay.rows[0].r;
      const coinsReplay = await c.query(
        `select support_tiktok_coins from public.box_applications where id = $1`,
        [appId]
      );
      ok(
        "tiktok_identical_replay",
        replayR.ok === true &&
          replayR.idempotent === true &&
          Number(coinsReplay.rows[0].support_tiktok_coins) ===
            Number(coinsAfter.rows[0].support_tiktok_coins) &&
          supportCount.rows[0].c === 1,
        JSON.stringify({
          replayR,
          coins: coinsReplay.rows[0].support_tiktok_coins,
          supports: supportCount.rows[0].c,
        })
      );

      const badApp = await c.query(
        `select public.trc_box_ingest_tiktok_support($1::jsonb) as r`,
        [
          JSON.stringify({
            box_application_id: appId2,
            tiktok_coins: 100,
            external_event_id: ext,
            tiktok_gift_event_id: giftId,
          }),
        ]
      );
      ok(
        "tiktok_replay_application_mismatch",
        badApp.rows[0].r.ok === false &&
          badApp.rows[0].r.code === "replay_application_mismatch",
        JSON.stringify(badApp.rows[0].r)
      );

      const otherGift = crypto.randomUUID();
      const badGift = await c.query(
        `select public.trc_box_ingest_tiktok_support($1::jsonb) as r`,
        [
          JSON.stringify({
            box_application_id: appId,
            tiktok_coins: 100,
            external_event_id: ext,
            tiktok_gift_event_id: otherGift,
          }),
        ]
      );
      ok(
        "tiktok_replay_gift_mismatch",
        badGift.rows[0].r.ok === false &&
          badGift.rows[0].r.code === "gift_id_mismatch",
        JSON.stringify(badGift.rows[0].r)
      );

      const statusBeforeAmount = await c.query(
        `select box_allocation_status from public.tiktok_gift_events where id = $1`,
        [giftId]
      );
      const badAmount = await c.query(
        `select public.trc_box_ingest_tiktok_support($1::jsonb) as r`,
        [
          JSON.stringify({
            box_application_id: appId,
            tiktok_coins: 999,
            external_event_id: ext,
            tiktok_gift_event_id: giftId,
          }),
        ]
      );
      const statusAfterAmount = await c.query(
        `select box_allocation_status, support_tiktok_coins
         from public.tiktok_gift_events g
         join public.box_applications a on a.id = $2
         where g.id = $1`,
        [giftId, appId]
      );
      ok(
        "tiktok_replay_amount_mismatch_no_clobber",
        badAmount.rows[0].r.ok === false &&
          badAmount.rows[0].r.code === "replay_amount_mismatch" &&
          statusAfterAmount.rows[0].box_allocation_status === "allocated" &&
          statusBeforeAmount.rows[0].box_allocation_status === "allocated",
        JSON.stringify({
          result: badAmount.rows[0].r,
          status: statusAfterAmount.rows[0].box_allocation_status,
          coins: statusAfterAmount.rows[0].support_tiktok_coins,
        })
      );

      // Patch support metadata recipient then mismatch
      await c.query(
        `update public.box_support_events
         set metadata = metadata || jsonb_build_object('recipient_handle', '@someone_else')
         where source = 'tiktok_external' and external_event_id = $1`,
        [ext]
      );
      const badRecipient = await c.query(
        `select public.trc_box_ingest_tiktok_support($1::jsonb) as r`,
        [
          JSON.stringify({
            box_application_id: appId,
            tiktok_coins: 100,
            external_event_id: ext,
            tiktok_gift_event_id: giftId,
          }),
        ]
      );
      ok(
        "tiktok_replay_recipient_mismatch",
        badRecipient.rows[0].r.ok === false &&
          badRecipient.rows[0].r.code === "replay_recipient_mismatch",
        JSON.stringify(badRecipient.rows[0].r)
      );
      // restore metadata for later checks
      await c.query(
        `update public.box_support_events
         set metadata = metadata || jsonb_build_object('recipient_handle', '@contestant_one')
         where source = 'tiktok_external' and external_event_id = $1`,
        [ext]
      );

      const unknown = await c.query(
        `select public.trc_box_ingest_tiktok_support($1::jsonb) as r`,
        [
          JSON.stringify({
            box_application_id: appId,
            tiktok_coins: 100,
            external_event_id: `missing-${crypto.randomUUID()}`,
          }),
        ]
      );
      ok(
        "tiktok_unknown_external",
        unknown.rows[0].r.ok === false &&
          unknown.rows[0].r.code === "canonical_missing",
        JSON.stringify(unknown.rows[0].r)
      );

      // Ambiguous support rows: temporarily drop unique index, insert duplicate, test, restore
      await c.query(`drop index if exists public.box_support_events_external_uidx`);
      const dupExt = `dup-${crypto.randomUUID()}`;
      const dupGift = crypto.randomUUID();
      await c.query(
        `insert into public.tiktok_gift_events (
           id, sender_tiktok_handle, sender_display_name, gift_scope,
           recipient_handle, gift_name, coins_spent, external_event_id
         ) values (
           $1, '@sender', 'Sender', 'box_contestant',
           '@contestant_one', 'Rose', 50, $2
         )`,
        [dupGift, dupExt]
      );
      await c.query(
        `insert into public.box_support_events
           (event_id, application_id, source, coin_units, external_event_id, metadata)
         values
           ($1, $2, 'tiktok_external', 50, $3, jsonb_build_object('tiktok_gift_event_id', $4::text)),
           ($1, $2, 'tiktok_external', 50, $3, jsonb_build_object('tiktok_gift_event_id', $4::text))`,
        [eventId, appId, dupExt, dupGift]
      );
      const ambiguous = await c.query(
        `select public.trc_box_ingest_tiktok_support($1::jsonb) as r`,
        [
          JSON.stringify({
            box_application_id: appId,
            tiktok_coins: 50,
            external_event_id: dupExt,
            tiktok_gift_event_id: dupGift,
          }),
        ]
      );
      ok(
        "tiktok_support_ambiguous",
        ambiguous.rows[0].r.ok === false &&
          ambiguous.rows[0].r.code === "support_event_ambiguous",
        JSON.stringify(ambiguous.rows[0].r)
      );
      await c.query(`delete from public.box_support_events where external_event_id = $1`, [
        dupExt,
      ]);
      await c.query(`
        create unique index box_support_events_external_uidx
          on public.box_support_events (source, external_event_id)
          where external_event_id is not null
      `);

      // Concurrent duplicate delivery
      const concExt = `conc-${crypto.randomUUID()}`;
      const concGift = crypto.randomUUID();
      const coinsBefore = await c.query(
        `select support_tiktok_coins::numeric as c from public.box_applications where id = $1`,
        [appId]
      );
      const beforeBal = Number(coinsBefore.rows[0].c);
      await c.query(
        `insert into public.tiktok_gift_events (
           id, sender_tiktok_handle, sender_display_name, gift_scope,
           recipient_handle, gift_name, coins_spent, external_event_id
         ) values (
           $1, '@sender', 'Sender', 'box_contestant',
           '@contestant_one', 'Rose', 25, $2
         )`,
        [concGift, concExt]
      );
      await c.query("commit");

      const payload = JSON.stringify({
        box_application_id: appId,
        tiktok_coins: 25,
        external_event_id: concExt,
        tiktok_gift_event_id: concGift,
      });
      const c1 = client();
      const c2 = client();
      await c1.connect();
      await c2.connect();
      await asRole(c1, "service_role", staffId, { session: true });
      await asRole(c2, "service_role", staffId, { session: true });
      const [r1, r2] = await Promise.all([
        c1.query(`select public.trc_box_ingest_tiktok_support($1::jsonb) as r`, [payload]),
        c2.query(`select public.trc_box_ingest_tiktok_support($1::jsonb) as r`, [payload]),
      ]);
      await c1.end();
      await c2.end();

      const outs = [r1.rows[0].r, r2.rows[0].r];
      const success = outs.filter((o) => o.ok === true);
      const supportAfter = await c.query(
        `select count(*)::int as c, coalesce(sum(coin_units),0)::numeric as coins
         from public.box_support_events
         where source = 'tiktok_external' and external_event_id = $1`,
        [concExt]
      );
      const appCoins = await c.query(
        `select support_tiktok_coins::numeric as c, box_support_event_id
         from public.box_applications a
         left join public.tiktok_gift_events g on g.id = $2
         where a.id = $1`,
        [appId, concGift]
      );
      const giftPtr = await c.query(
        `select box_allocation_status, box_support_event_id
         from public.tiktok_gift_events where id = $1`,
        [concGift]
      );
      const afterBal = Number(appCoins.rows[0].c);
      const delta = afterBal - beforeBal;
      const supportRows = supportAfter.rows[0].c;
      ok(
        "tiktok_concurrent_duplicate",
        success.length >= 1 &&
          supportRows === 1 &&
          Number(supportAfter.rows[0].coins) === 25 &&
          delta === 25 &&
          giftPtr.rows[0].box_allocation_status === "allocated" &&
          Boolean(giftPtr.rows[0].box_support_event_id),
        JSON.stringify({
          outs,
          supportRows,
          beforeBal,
          afterBal,
          delta,
          gift: giftPtr.rows[0],
        })
      );

      // Migration idempotency: re-run repair migration
      await applyFile(
        c,
        "supabase/migrations/20261225_trc_tiktok_sender_handle_replay_guard.sql"
      );
      ok("migration_repair_idempotent", true, "20261225 reapplied");
      await applyFile(
        c,
        "supabase/migrations/20261228_trc_media_photo_insert_guard.sql"
      );
      ok("migration_20261228_idempotent", true, "20261228 reapplied");

      // Index already-exists path from 20261223 (DO block only — full file
      // would regress sender_handle until 20261225 is reapplied).
      const m23 = fs.readFileSync(
        path.join(ROOT, "supabase/migrations/20261223_trc_tiktok_replay_identity_guard.sql"),
        "utf8"
      );
      const idxStart = m23.indexOf("-- Fail safely if historical rows");
      const idxEnd = m23.indexOf("-- Strictly bind one canonical gift");
      await c.query(m23.slice(idxStart, idxEnd));
      ok(
        "migration_index_existing_idempotent",
        true,
        "20261223 index DO block reapplied with existing index"
      );
    } catch (e) {
      try {
        await c.query("rollback");
      } catch {}
      ok("live_fixture_suite", false, String(e.message || e));
    }
  }
} finally {
  await c.end();
}

console.log(
  JSON.stringify(
    {
      mode: allowLive ? "LIVE_MUTATION" : "SCHEMA_ONLY",
      env: "local",
      skipped,
      results,
      failed: results.filter((r) => !r.pass).map((r) => r.name),
    },
    null,
    2
  )
);
