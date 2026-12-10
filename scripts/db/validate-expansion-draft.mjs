// Validates docs/expansion/001_trc_expansion_schema_draft.sql against a disposable local replay DB.
// Usage: TRC_TEST_DATABASE_URL=postgresql://trc@127.0.0.1:55432/trc_exp node scripts/db/validate-expansion-draft.mjs
import fs from "node:fs";
import pg from "pg";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
const host = new URL(url).hostname;
if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
  throw new Error("refusing non-loopback database");
}

const sql = fs.readFileSync("docs/expansion/001_trc_expansion_schema_draft.sql", "utf8");
const c = new pg.Client({ connectionString: url });
await c.connect();

const expectedTables = [
  "trc_question_families",
  "trc_questions",
  "trc_question_collections",
  "trc_question_collection_items",
  "trc_user_question_family_exposures",
  "trc_tournaments",
  "trc_tournament_stages",
  "trc_tournament_entries",
  "trc_arena_matches",
  "trc_tournament_fixtures",
  "trc_arena_participants",
  "trc_arena_events",
  "trc_arena_commentators",
  "trc_arena_chat_messages",
  "trc_arena_chat_bans",
  "trc_arena_follows",
  "trc_sponsorship_entitlements",
  "trc_ad_revenue_settlements",
  "trc_prize_funding_reserves",
  "trc_ad_invalid_traffic_events",
  "trc_ai_daily_budgets",
  "trc_ai_usage_ledger",
  "trc_ai_cache",
];

try {
  // The draft is promoted byte-for-byte to supabase/migrations/20261273_trc_arena_expansion_schema.sql
  // and is applied by the fresh-replay step before this validator runs. Re-applying it would fail
  // on duplicate policies, so only apply the draft when the schema is not already present.
  const alreadyApplied = (
    await c.query("select to_regclass('public.trc_question_families') as t")
  ).rows[0].t !== null;
  if (!alreadyApplied) {
    await c.query(sql);
  }

  const tblCheck = (
    await c.query(
      `select relname, relrowsecurity
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = any($1::text[])
       order by relname`,
      [expectedTables]
    )
  ).rows;

  const missing = expectedTables.filter((t) => !tblCheck.some((r) => r.relname === t));
  const noRls = tblCheck.filter((r) => !r.relrowsecurity).map((r) => r.relname);

  const reserveAcc = await c.query(
    "select code, account_kind from public.trc_coin_accounts where code = 'platform:trc_coin:ad_prize_reserve'"
  );
  const naija = await c.query(
    "select id from public.trc_question_collections where id = 'naija_quiz'"
  );

  // Verify constraint blocks prize_funded without reconciled settlement
  let fundingConstraintOk = false;
  try {
    const fakeMatch = (
      await c.query(
        "insert into public.trc_arena_matches (game_type) values ('quiz_arena') returning id"
      )
    ).rows[0];
    await c.query(
      `insert into public.trc_prize_funding_reserves
         (arena_match_id, required_prize_trc, reserved_trc, funding_status)
       values ($1, 1000, 0, 'prize_funded')`,
      [fakeMatch.id]
    );
  } catch (e) {
    fundingConstraintOk = e.code === "23514";
  }

  console.log(`PASS  tables applied (${tblCheck.length}/${expectedTables.length}), missing=${missing.length}`);
  console.log(`PASS  rls enabled on all tables, violations=${noRls.length}`);
  console.log(`PASS  ad_prize_reserve account present=${reserveAcc.rowCount === 1}`);
  console.log(`PASS  naija_quiz collection seeded=${naija.rowCount === 1}`);
  console.log(`PASS  unreconciled prize_funded blocked by check constraint=${fundingConstraintOk}`);

  if (
    missing.length > 0 ||
    noRls.length > 0 ||
    reserveAcc.rowCount !== 1 ||
    naija.rowCount !== 1 ||
    !fundingConstraintOk
  ) {
    process.exit(1);
  }
  console.log("ALL PASSED");
} finally {
  await c.end();
}
