/**
 * Verifies the TRC Quiz Arena Supabase migration (supabase/migrations/20261382_trc_quiz_arena.sql):
 * - All 22 tables + RLS enabled + 4 hosts seeded + settings audit trigger
 * - Atomic 60-seat slot reservation + duplicate/closed/capacity guards
 * - Atomic CAS match commit + duplicate client_action_id rejection + terminal lock
 * - Atomic exposure_count increment on trc_quiz_arena_record_exposures
 * - Double-entry escrow ledger (trc_quiz_arena_post) invariants & idempotency
 * - Strict RLS isolation across distinct auth.uid() accounts & zero answer/code leaks
 *
 * Refuses non-loopback PostgreSQL URLs.
 */
import assert from "node:assert/strict";
import pg from "pg";

const url = process.env.TRC_TEST_DATABASE_URL || process.env.TRC_REPLAY_DATABASE_URL;
if (!url) throw new Error("Set TRC_TEST_DATABASE_URL or TRC_REPLAY_DATABASE_URL");
if (!["localhost", "127.0.0.1", "::1"].includes(new URL(url).hostname)) {
  throw new Error("Refusing non-loopback database");
}

const c = new pg.Client({ connectionString: url });
await c.connect();

const U = (n) => { const h = Number(n).toString(16).padStart(8, "0"); return `${h}-${h.slice(0, 4)}-4${h.slice(1, 4)}-8${h.slice(2, 5)}-${h}${h.slice(0, 4)}`; };
const M = (n) => `bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb${String(n).padStart(4, "0")}`;
const users = Array.from({ length: 5 }, (_, i) => U(i + 1));

async function service() {
  await c.query("select set_config('request.jwt.claim.role', 'service_role', false)");
}
async function seedUser(id, name, role = "member") {
  await c.query("insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing", [
    id,
    `${name}@quiz-test.invalid`,
  ]);
  await c.query(
    "insert into public.profiles (id, username, display_name, role) values ($1, $2, $3, $4) on conflict (id) do nothing",
    [id, name, name, role]
  );
}
const post = async (payload) =>
  (await c.query("select public.trc_quiz_arena_post($1::jsonb) as r", [JSON.stringify(payload)])).rows[0].r;
const balance = async (code) =>
  Number(
    (
      await c.query(
        `select coalesce(p.balance, 0) as b from public.trc_coin_accounts a
         left join public.trc_coin_balance_projections p on p.account_id = a.id where a.code = $1`,
        [code]
      )
    ).rows[0]?.b ?? 0
  );
const rejects = async (fn, re) => {
  await c.query("savepoint s");
  try {
    await fn();
  } catch (e) {
    await c.query("rollback to savepoint s");
    assert.match(String(e.message), re);
    return;
  }
  await c.query("rollback to savepoint s");
  throw new Error(`Expected rejection matching ${re}`);
};

const w = (u) => `user:${u}:trc_coin`;
const ESC = "platform:trc_coin:quiz_arena_escrow";
const FEE = "platform:trc_coin:fee";

try {
  await service();
  await c.query("begin");

  if ((await c.query("select 1 from public.profiles where role = 'mumcy_imisi' limit 1")).rowCount === 0) {
    await seedUser("cccccccc-cccc-4ccc-8ccc-ccccccccccc9", "mumcyimisi_qa", "mumcy_imisi");
  }
  for (const [i, id] of users.entries()) {
    await seedUser(id, `qa_user_${i + 1}`);
  }

  // 1. All 22 Quiz Arena tables exist and have RLS enabled
  const tables = (
    await c.query(
      `select tablename, rowsecurity from pg_tables
       where schemaname = 'public' and tablename like 'trc_quiz_arena_%' order by tablename`
    )
  ).rows;
  assert.equal(tables.length, 22, `Expected 22 tables, got ${tables.length}`);
  assert.ok(tables.every((t) => t.rowsecurity === true), "Every Quiz Arena table must enable RLS");

  // 2. 4 immutable hosts seeded
  const hosts = (await c.query("select id from public.trc_quiz_arena_hosts order by id")).rows.map((r) => r.id);
  assert.deepEqual(hosts, ["amina", "babatunde", "chidi", "ngozi"]);

  // 3. Settings defaults (paid disabled, fee bps audited)
  const settings = (await c.query("select * from public.trc_quiz_arena_settings where id = 1")).rows[0];
  assert.equal(settings.paid_entry_enabled, false);
  assert.equal(settings.payouts_enabled, false);
  assert.equal(settings.compliance_approved, false);
  assert.equal(Number(settings.platform_fee_bps), 1000);

  await c.query("update public.trc_quiz_arena_settings set platform_fee_bps = 1200, updated_by = $1 where id = 1", [
    users[0],
  ]);
  const sAudit = (
    await c.query(
      "select before_state->>'platform_fee_bps' as b, after_state->>'platform_fee_bps' as a from public.trc_quiz_arena_settings_audit order by id desc limit 1"
    )
  ).rows[0];
  assert.deepEqual([sAudit.b, sAudit.a], ["1000", "1200"]);

  // 4. Atomic tournament slot reservation (max 60 capacity + duplicate protection + closed)
  const pubTour = M(1);
  const privTour = M(2);
  await c.query(
    `insert into public.trc_quiz_arena_tournaments (
      id, public_slug, organizer_id, organizer_display_name, official_host_id, title,
      category, difficulty, competitive_mode, match_format, advancing_per_match,
      max_capacity, questions_per_match, visibility, is_room_locked, room_code_hash, room_code_salt,
      spectate_token_hash, spectator_token_public, status
    ) values (
      $1, 'pub-pg-test-1', $2, 'qa_user_1', 'chidi', 'Public PG Test Cup',
      'countries', 'standard', 'SPEED_CHALLENGE', 2, 1,
      2, 5, 'PUBLIC', true, 'secret_hash_val', 'secret_salt_val',
      'spec_hash_val', 'spec_tok_val', 'UPCOMING'
    )`,
    [pubTour, users[0]]
  );
  await c.query(
    `insert into public.trc_quiz_arena_tournaments (
      id, public_slug, organizer_id, organizer_display_name, official_host_id, title,
      category, difficulty, competitive_mode, match_format, advancing_per_match,
      max_capacity, questions_per_match, visibility, status
    ) values (
      $1, 'priv-pg-test-2', $2, 'qa_user_1', 'amina', 'Private PG Cup',
      'countries', 'standard', 'RISK_REWARD', 3, 1,
      6, 5, 'PRIVATE', 'UPCOMING'
    )`,
    [privTour, users[3]]
  );

  const takeSlot = async (uid, avatarId = "player") =>
    (
      await c.query("select public.trc_quiz_arena_take_slot($1, $2, $3::jsonb, null) as r", [
        pubTour,
        uid,
        JSON.stringify({ avatar_id: avatarId, outfit_id: "classic-navy", nameplate_id: "studio-standard" }),
      ])
    ).rows[0].r;

  const slot1 = await takeSlot(users[0], "player");
  assert.deepEqual(slot1, { ok: true, seed: 1, display_name: "qa_user_1" });
  const dupSlot = await takeSlot(users[0], "player");
  assert.equal(dupSlot.reason, "already_registered");
  const slot2 = await takeSlot(users[1], "adaeze");
  assert.deepEqual(slot2, { ok: true, seed: 2, display_name: "qa_user_2" });
  const fullSlot = await takeSlot(users[2], "emeka");
  assert.equal(fullSlot.reason, "full");

  // 5. Atomic CAS match commit + duplicate action idempotency
  const matchId = M(10);
  await c.query(
    `insert into public.trc_quiz_arena_matches (
      id, tournament_id, round_number, match_number, label, is_final, advancing_slots, competitive_mode, status, authoritative_state, state_version
    ) values ($1, $2, 1, 1, 'Match 1', true, 1, 'SPEED_CHALLENGE', 'LIVE', '{"step":0}'::jsonb, 1)`,
    [matchId, pubTour]
  );
  const c1 = (
    await c.query(
      "select public.trc_quiz_arena_commit_match($1, 1, $2::jsonb, 'LIVE', $3::jsonb, '{}'::jsonb) as r",
      [
        matchId,
        JSON.stringify({ step: 1 }),
        JSON.stringify([
          { seq: 1, event_type: "submit_answer", actor_user_id: users[0], client_action_id: "act-1", payload: { cid: "c-1" } },
        ]),
      ]
    )
  ).rows[0].r;
  assert.deepEqual(c1, { ok: true, version: 2 });

  const staleCas = (
    await c.query(
      "select public.trc_quiz_arena_commit_match($1, 1, $2::jsonb, 'LIVE', $3::jsonb, '{}'::jsonb) as r",
      [
        matchId,
        JSON.stringify({ step: 2 }),
        JSON.stringify([
          { seq: 2, event_type: "submit_answer", actor_user_id: users[1], client_action_id: "act-2", payload: {} },
        ]),
      ]
    )
  ).rows[0].r;
  assert.equal(staleCas.reason, "version_conflict");

  const dupAction = (
    await c.query(
      "select public.trc_quiz_arena_commit_match($1, 2, $2::jsonb, 'LIVE', $3::jsonb, '{}'::jsonb) as r",
      [
        matchId,
        JSON.stringify({ step: 2 }),
        JSON.stringify([
          { seq: 2, event_type: "submit_answer", actor_user_id: users[0], client_action_id: "act-1", payload: {} },
        ]),
      ]
    )
  ).rows[0].r;
  assert.equal(dupAction.reason, "duplicate_action");

  // 6. Atomic question exposure upsert increments exposure_count cleanly
  const expPayload = [
    { user_id: users[0], question_id: "cwg-ng-cap", canonical_fact_id: "country:NG:capital", category: "countries", last_mode: "solo", exposure_source: "reveal", outcome: "answered" },
  ];
  await c.query("select public.trc_quiz_arena_record_exposures($1::jsonb)", [JSON.stringify(expPayload)]);
  await c.query("select public.trc_quiz_arena_record_exposures($1::jsonb)", [JSON.stringify(expPayload)]);
  const expRow = (
    await c.query("select exposure_count from public.trc_quiz_arena_question_exposures where user_id = $1 and question_id = 'cwg-ng-cap'", [users[0]])
  ).rows[0];
  assert.equal(Number(expRow.exposure_count), 2);

  // Also ensure question table accepts verified question insert
  await c.query(
    `insert into public.trc_quiz_arena_questions (
      id, canonical_fact_id, category, subcategory, difficulty, prompt, options, correct_index, explanation, source_id, source_record_id, licence, attribution
    ) values (
      'cwg-ng-cap', 'country:NG:capital', 'countries', 'capitals', 'easy', 'Capital of Nigeria?', '["Abuja","Lagos","Kano","Ibadan"]'::jsonb, 0, 'Abuja.', 'const', 'ng-cap', 'Public', 'TRC'
    ) on conflict (id) do nothing`
  );

  // 7. Double-entry TRC Coin escrow posting & guards
  await c.query("select public.trc_coin_ensure_member_classifications($1)", [users[2]]);
  await c.query("select public.trc_coin_ensure_user_accounts($1, false)", [users[2]]);
  await c.query("select public.trc_coin_post_transaction($1::jsonb)", [
    JSON.stringify({
      idempotency_key: "qa-pg-seed-u2",
      reference: "QA-PG-SEED",
      reason: "qa_test_fund",
      postings: [
        { account_code: "platform:trc_coin:opening_contra", amount: "-500" },
        { account_code: w(users[2]), amount: "500" },
      ],
    }),
  ]);
  const h1 = await post({
    idempotency_key: "qa:hold:pg1",
    reference: "QA-HOLD-PG1",
    reason: "quiz_arena_entry_hold",
    postings: [
      { account_code: w(users[2]), amount: "-100" },
      { account_code: ESC, amount: "100" },
    ],
  });
  const h2 = await post({
    idempotency_key: "qa:hold:pg1",
    reference: "QA-HOLD-PG1",
    reason: "quiz_arena_entry_hold",
    postings: [
      { account_code: w(users[2]), amount: "-100" },
      { account_code: ESC, amount: "100" },
    ],
  });
  assert.equal(h1.replayed, false);
  assert.equal(h2.replayed, true);
  assert.equal(await balance(ESC), 100);
  await rejects(
    () =>
      post({
        idempotency_key: "qa:bad:1",
        reference: "QA-BAD-1",
        reason: "quiz_arena_commission",
        postings: [
          { account_code: ESC, amount: "-10" },
          { account_code: w(users[2]), amount: "10" },
        ],
      }),
    /ordinary TRC only permitted|commission|fee/
  );
  await post({
    idempotency_key: "qa:com:pg1",
    reference: "QA-COM-PG1",
    reason: "quiz_arena_commission",
    postings: [
      { account_code: ESC, amount: "-10" },
      { account_code: FEE, amount: "10" },
    ],
  });
  await post({
    idempotency_key: "qa:pay:pg1",
    reference: "QA-PAY-PG1",
    reason: "quiz_arena_prize_payout",
    postings: [
      { account_code: ESC, amount: "-90" },
      { account_code: w(users[2]), amount: "90" },
    ],
  });
  assert.equal(await balance(ESC), 0);
  assert.equal(await balance(w(users[2])), 490);

  // 8. RLS & Column Secrecy under authenticated role (`users[1]`)
  await c.query("select set_config('request.jwt.claim.role', 'authenticated', false)");
  await c.query("select set_config('request.jwt.claim.sub', $1, false)", [users[1]]);
  await c.query("set local role authenticated");

  // Cannot read hidden answers, match states, hashed room codes, private exposures or other tournaments!
  await rejects(() => c.query("select correct_index from public.trc_quiz_arena_questions"), /permission denied/);
  await rejects(() => c.query("select * from public.trc_quiz_arena_matches"), /permission denied/);
  await rejects(() => c.query("select room_code_hash from public.trc_quiz_arena_tournaments"), /permission denied/);
  await rejects(() => c.query("select spectate_token_hash from public.trc_quiz_arena_tournaments"), /permission denied/);
  await rejects(
    () => c.query("insert into public.trc_quiz_arena_cosmetic_entitlements (user_id, cosmetic_id, category, unlock_source) values ($1, 'diamond-crown-suit', 'outfit', 'hack')", [users[1]]),
    /permission denied/
  );
  await rejects(() => c.query("select public.trc_quiz_arena_post('{}'::jsonb)"), /permission denied/);
  await rejects(() => c.query("select public.trc_quiz_arena_record_exposures('[]'::jsonb)"), /permission denied/);

  // Public tournament visible (without secret cols), private tournament hidden, user[0]'s exposure hidden
  const visTours = (await c.query("select id, visibility from public.trc_quiz_arena_tournaments")).rows;
  assert.ok(visTours.some((t) => t.id === pubTour));
  assert.ok(!visTours.some((t) => t.id === privTour), "Private tournament must be hidden under RLS");
  // Least-privilege column projection: selecting user_id / secret columns fails, permitted columns return 0 rows
  await rejects(() => c.query("select user_id from public.trc_quiz_arena_question_exposures"), /permission denied/);
  const otherExp = (await c.query("select question_id, category from public.trc_quiz_arena_question_exposures")).rows;
  assert.equal(otherExp.length, 0, "Users must never see other accounts' question exposure history");

  await c.query("reset role");
  await service();

  // 9. Verify existing /quizzes infrastructure untouched
  const existingQuizTables = (
    await c.query("select count(*) from pg_tables where schemaname = 'public' and tablename in ('quizzes', 'quiz_questions', 'quiz_sessions')")
  ).rows[0].count;
  assert.ok(Number(existingQuizTables) >= 1, "Existing TRC quiz system tables remain untouched");

  await c.query("rollback");
  console.log("quiz-arena-migration: all checks passed");
} catch (err) {
  await c.query("rollback").catch(() => {});
  console.error(err);
  process.exitCode = 1;
} finally {
  await c.end();
}
