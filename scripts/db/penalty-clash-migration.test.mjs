// Proves the TRC Penalty Clash migration (20261350) on a DISPOSABLE loopback database:
//  - settings audit + pricing_version bump on price changes
//  - paid RPCs: explicit confirm, quote check, short key, insufficient balance, atomic debit+resource, replay, mismatched-args
//  - ordinary spendable wallet only, credited to the platform fee account
//  - free mode (prices disabled) never touches the ledger
//  - finalize match: idempotent, stats channels (practice never feeds overall), fixture + career side effects
//  - tournament completion: idempotent, exactly one trophy, entrant check, unique constraint
//  - RLS / grants: clients cannot call RPCs, read paid ops/settings, or read other members' private rows
// Refuses non-loopback URLs unless TRC_TEST_ALLOW_REMOTE_ROLLBACK=1. Everything runs inside one transaction that is rolled back.
import assert from "node:assert/strict";
import pg from "pg";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
const loopback = ["localhost", "127.0.0.1", "::1"].includes(new URL(url).hostname);
// A non-loopback database is only allowed for a run that is guaranteed to roll back (this script never commits) and
// only with this explicit opt-in. It seeds throwaway users and moves no real balance: everything is rolled back.
if (!loopback && process.env.TRC_TEST_ALLOW_REMOTE_ROLLBACK !== "1") throw new Error("refusing non-loopback database (set TRC_TEST_ALLOW_REMOTE_ROLLBACK=1 for a rolled-back verification run)");

const c = new pg.Client({ connectionString: url, ssl: loopback ? undefined : { rejectUnauthorized: false } });
await c.connect();

// The first segment varies per user: prod's auth trigger derives a unique username from it.
const U = (n) => `dddd${String(n).padStart(4, "0")}-dddd-4ddd-8ddd-eeeeeeeee${String(n).padStart(3, "0")}`;
const users = [1, 2, 3, 4, 5].map(U);
const wallet = (u) => `user:${u}:trc_coin`;

const service = () => c.query("select set_config('request.jwt.claim.role', 'service_role', false)");
async function seedUser(id, name, role = "member") {
  await c.query("insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing", [id, `${name}@pc-test.invalid`]);
  await c.query("insert into public.profiles (id, username, display_name, role) values ($1, $2, $3, $4) on conflict (id) do nothing", [id, name, name, role]);
}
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
  throw new Error(`expected rejection matching ${re}`);
};
const rpc = async (fn, ...args) => {
  const isObj = (a) => a !== null && typeof a === "object";
  const marks = args.map((a, i) => (isObj(a) ? `$${i + 1}::jsonb` : `$${i + 1}`)).join(",");
  const typed = args.map((a) => (isObj(a) ? JSON.stringify(a) : a));
  const r = await c.query(`select public.${fn}(${marks}) as r`, typed);
  return r.rows[0].r;
};
const count = async (sql, params = []) => Number((await c.query(sql, params)).rows[0].count);

try {
  await service();
  await c.query("begin");
  await c.query("delete from public.trc_pc_queue_tickets"); // rolled back; makes the queue test deterministic on a live database
  if ((await c.query("select 1 from public.profiles where role = 'mumcy_imisi' limit 1")).rowCount === 0) {
    await seedUser("cccccccc-cccc-4ccc-8ccc-ccccccccccc2", "mumcyimisi", "mumcy_imisi");
  }
  for (const [i, id] of users.entries()) await seedUser(id, `pc${i + 1}`);

  // ── settings: defaults are safe, price changes bump version and are audited ──────────────
  const s0 = (await c.query("select * from public.trc_pc_settings where id = 1")).rows[0];
  assert.equal(s0.prices_enabled, false);
  assert.equal(Number(s0.room_fee_trc), 0);
  await rejects(() => c.query("update public.trc_pc_settings set room_fee_trc = -1 where id = 1"), /check constraint/i);
  const auditBefore = await count("select count(*) from public.trc_pc_settings_audit");
  await c.query(
    "update public.trc_pc_settings set prices_enabled = true, room_fee_trc = 10, tournament_fee_trc = 25, career_fee_trc = 15, updated_by = $1 where id = 1",
    [users[0]]
  );
  const s1 = (await c.query("select * from public.trc_pc_settings where id = 1")).rows[0];
  assert.equal(Number(s1.pricing_version), Number(s0.pricing_version) + 1);
  assert.equal(await count("select count(*) from public.trc_pc_settings_audit"), auditBefore + 1);

  // fund the payer (the only way ordinary balance exists in the harness is an explicit opening posting)
  await c.query("select public.trc_coin_ensure_member_classifications($1)", [users[1]]);
  await c.query("select public.trc_coin_ensure_user_accounts($1, false)", [users[1]]);
  await c.query("select public.trc_coin_post_transaction($1::jsonb)", [
    JSON.stringify({
      idempotency_key: "pc-test-fund-1", reference: "PC-TEST-FUND", reason: "penalty_clash_test_funding",
      postings: [{ account_code: "platform:trc_coin:opening_contra", amount: "-200" }, { account_code: wallet(users[1]), amount: "200" }],
    }),
  ]);
  assert.equal(await balance(wallet(users[1])), 200);

  // ── paid room ────────────────────────────────────────────────────────────────────────────
  const room = { name: "Friday Cup", config: { penalties_per_team: 5 } };
  // Baselines make the harness valid on a database that already holds real Penalty Clash rows.
  const opsBase = await count("select count(*) from public.trc_pc_paid_operations");
  const trophyBase = await count("select count(*) from public.trc_pc_trophies");
  const key = "pc-room-key-0001";
  const feeBefore = await balance("platform:trc_coin:fee");
  await rejects(() => rpc("trc_pc_create_room_paid", users[1], key, false, 10, room), /Explicit confirmation/);
  await rejects(() => rpc("trc_pc_create_room_paid", users[1], key, true, 5, room), /Price changed/); // stale quote
  await rejects(() => rpc("trc_pc_create_room_paid", users[1], "short", true, 10, room), /idempotency key/);
  assert.equal(await balance(wallet(users[1])), 200); // nothing spent on any rejection
  assert.equal(await count("select count(*) from public.trc_pc_paid_operations"), opsBase);

  const r1 = await rpc("trc_pc_create_room_paid", users[1], key, true, 10, room);
  assert.equal(r1.replayed, false);
  assert.equal(r1.amount, 10);
  assert.match(r1.code, /^[A-Z0-9]{6}$/);
  assert.equal(await balance(wallet(users[1])), 190);
  assert.equal((await balance("platform:trc_coin:fee")) - feeBefore, 10);
  // Exactly one debit posting, on the ordinary wallet only.
  const postings = await c.query(
    `select a.code, p.amount from public.trc_coin_entries p
       join public.trc_coin_accounts a on a.id = p.account_id
      where p.transaction_id = $1 order by p.amount`,
    [r1.ledger_transaction_id]
  );
  assert.deepEqual(postings.rows.map((p) => [p.code, Number(p.amount)]), [[wallet(users[1]), -10], ["platform:trc_coin:fee", 10]]);
  const roomRow = (await c.query("select * from public.trc_pc_rooms where id = $1", [r1.resource_id])).rows[0];
  assert.equal(roomRow.host_user_id, users[1]);
  assert.equal(roomRow.paid_operation_id, r1.operation_id);

  // replay of the SAME request = no second charge, same room
  const r2 = await rpc("trc_pc_create_room_paid", users[1], key, true, 10, room);
  assert.equal(r2.replayed, true);
  assert.equal(r2.resource_id, r1.resource_id);
  assert.equal(await balance(wallet(users[1])), 190);
  assert.equal(await count("select count(*) from public.trc_pc_rooms where host_user_id = $1", [users[1]]), 1);
  // same key, different request: rejected, nothing created
  await rejects(() => rpc("trc_pc_create_room_paid", users[1], key, true, 10, { ...room, name: "Other" }), /different request/);
  assert.equal(await count("select count(*) from public.trc_pc_rooms where host_user_id = $1", [users[1]]), 1);
  // the key is scoped to the user: another user reusing it is a separate operation (and cannot afford it)
  await rejects(() => rpc("trc_pc_create_room_paid", users[2], key, true, 10, room), /Insufficient Ordinary TRC Coin/);
  assert.equal(await count("select count(*) from public.trc_pc_paid_operations where user_id = $1", [users[2]]), 0);

  // ── paid tournament ───────────────────────────────────────────────────────────────────────
  const cup = { name: "Remnant Cup", format: "single_elimination", max_entries: 4, penalties_per_team: 5, edition: "Season 1", environment: { stadium: "day" }, ball_skin: "classic" };
  await rejects(() => rpc("trc_pc_create_tournament_paid", users[1], "pc-cup-key-0001", true, 25, { ...cup, max_entries: 6 }), /size 6/);
  await rejects(() => rpc("trc_pc_create_tournament_paid", users[1], "pc-cup-key-0001", true, 25, { ...cup, format: "swiss" }), /format swiss/);
  const t1 = await rpc("trc_pc_create_tournament_paid", users[1], "pc-cup-key-0001", true, 25, cup);
  assert.equal(await balance(wallet(users[1])), 165);
  assert.equal(await count("select count(*) from public.trc_pc_tournament_entries where tournament_id = $1 and user_id = $2", [t1.resource_id, users[1]]), 1);
  assert.equal((await rpc("trc_pc_create_tournament_paid", users[1], "pc-cup-key-0001", true, 25, cup)).replayed, true);
  assert.equal(await balance(wallet(users[1])), 165);

  // ── paid career: session model, then season pass ──────────────────────────────────────────
  const careerArgs = (matchId) => ({ format: "complete", config: { opponent: "normal" }, target_attempts: 10, match_id: matchId });
  const m1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  const cr1 = await rpc("trc_pc_start_career_paid", users[1], "pc-career-key-1", true, 15, careerArgs(m1));
  assert.equal(await balance(wallet(users[1])), 150);
  await c.query("update public.trc_pc_settings set career_model = 'season_pass' where id = 1");
  const sPass = (await c.query("select pricing_version from public.trc_pc_settings")).rows[0];
  void sPass;
  // first season-pass purchase after the switch was already paid within the window -> quoted 0 now
  await rejects(() => rpc("trc_pc_start_career_paid", users[1], "pc-career-key-2", true, 15, careerArgs("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2")), /Price changed/);
  const cr2 = await rpc("trc_pc_start_career_paid", users[1], "pc-career-key-2", true, 0, careerArgs("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2"));
  assert.equal(cr2.season_pass, true);
  assert.equal(cr2.amount, 0);
  assert.equal(await balance(wallet(users[1])), 150);
  await rejects(() => rpc("trc_pc_start_career_paid", users[1], "pc-career-key-3", true, 0, { format: "shooter", config: {}, target_attempts: 5 }), /match_id required/);

  // ── free mode never touches the ledger ────────────────────────────────────────────────────
  await c.query("update public.trc_pc_settings set prices_enabled = false where id = 1");
  const free = await rpc("trc_pc_create_room_paid", users[2], "pc-free-room-01", true, 0, { name: "Free", config: {} });
  assert.equal(free.amount, 0);
  assert.equal(free.ledger_transaction_id, null);
  await c.query("update public.trc_pc_settings set enabled = false where id = 1");
  await rejects(() => rpc("trc_pc_create_room_paid", users[2], "pc-free-room-02", true, 0, { name: "Off", config: {} }), /disabled/);
  await c.query("update public.trc_pc_settings set enabled = true where id = 1");

  // ── finalize match: stats, idempotency, fixture, career ───────────────────────────────────
  const att = (n, seat, shooterUser, keeperUser, outcome, sh, home, away) => ({
    attempt_no: n, seat, phase: "regulation", shooter_user_id: shooterUser, keeper_user_id: keeperUser,
    shooter_id: `s${n}`, keeper_id: "k", shooter_zone: outcome === "SAVE" ? 3 : 1, keeper_zone: outcome === "SAVE" ? 3 : 5,
    outcome, shot_technique: "placed", dominant_foot: "right", run_up_style: "standard", auto_selected: false,
    score_home: home, score_away: away, occurred_at: new Date().toISOString(),
  });
  // Seed a started tournament with a fixture between users[1] (home) and users[3] (away)
  await c.query("update public.trc_pc_tournaments set status = 'in_progress' where id = $1", [t1.resource_id]);
  await c.query("insert into public.trc_pc_tournament_entries (tournament_id, user_id, team_name) values ($1, $2, 'B XI')", [t1.resource_id, users[3]]);
  await c.query(
    `insert into public.trc_pc_tournament_fixtures (tournament_id, fixture_key, round_number, position, slot1_user_id, slot2_user_id)
     values ($1, 'r1m1', 1, 0, $2, $3)`,
    [t1.resource_id, users[1], users[3]]
  );
  const mid = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
  const payload = {
    match: {
      id: mid, mode: "tournament", ranked: false, rated: false, rules_version: "pc-rules-1.0", home_user_id: users[1],
      away_user_id: users[3], home_team: "A XI", away_team: "B XI", home_score: 2, away_score: 1, winner_user_id: users[1],
      winner_seat: "home", completed_reason: "decided", penalties_per_team: 1, sudden_death: false, attempt_count: 3,
      tournament_id: t1.resource_id, fixture_key: "r1m1", environment: { stadium: "day" }, ball_skin: "classic",
    },
    attempts: [
      att(1, "home", users[1], users[3], "GOAL", 1, 1, 0),
      att(2, "away", users[3], users[1], "SAVE", 1, 1, 0),
      att(3, "home", users[1], users[3], "GOAL", 1, 2, 0),
    ],
    substitutions: [],
  };
  const f1 = await rpc("trc_pc_finalize_match", payload);
  assert.equal(f1.finalized, true);
  const f2 = await rpc("trc_pc_finalize_match", payload);
  assert.equal(f2.already, true);
  assert.equal(await count("select count(*) from public.trc_pc_attempts where match_id = $1", [mid]), 3);
  const stat = async (u, ch) =>
    (await c.query("select * from public.trc_pc_player_stats where user_id = $1 and channel = $2", [u, ch])).rows[0];
  const winnerOverall = await stat(users[1], "overall");
  assert.deepEqual(
    [Number(winnerOverall.shootouts_played), Number(winnerOverall.wins), Number(winnerOverall.penalties_taken), Number(winnerOverall.goals_scored)],
    [1, 1, 2, 2]
  );
  assert.equal(Number((await stat(users[1], "tournament")).shootouts_played), 1); // finalize twice -> still 1
  const loser = await stat(users[3], "overall");
  assert.deepEqual([Number(loser.shootouts_played), Number(loser.wins), Number(loser.saves_made)], [1, 0, 0]);
  const fx = (await c.query("select status, winner_user_id, arena_match_id from public.trc_pc_tournament_fixtures where tournament_id = $1 and fixture_key = 'r1m1'", [t1.resource_id])).rows[0];
  assert.deepEqual([fx.status, fx.winner_user_id, fx.arena_match_id], ["completed", users[1], mid]);

  // practice never feeds the overall channel and never counts as a played match
  const pid = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
  await rpc("trc_pc_finalize_match", {
    match: { id: pid, mode: "practice", rules_version: "pc-rules-1.0", home_user_id: users[4], home_team: "Me", away_team: "AI", away_ai: "easy",
      home_score: 1, away_score: 0, completed_reason: "drill_finished", penalties_per_team: 5, attempt_count: 1 },
    attempts: [att(1, "home", users[4], null, "GOAL", 1, 1, 0)],
  });
  assert.equal(await stat(users[4], "overall"), undefined);
  const pr = await stat(users[4], "practice");
  assert.deepEqual([Number(pr.shootouts_played), Number(pr.penalties_taken), Number(pr.goals_scored)], [0, 1, 1]);

  // a decided shootout LOST to the computer (no winning user) still counts as played + lost
  const cid = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb30";
  await rpc("trc_pc_finalize_match", {
    match: { id: cid, mode: "computer", ranked: false, rules_version: "pc-rules-1.0", home_user_id: users[4], home_team: "Me", away_team: "CPU",
      away_ai: "hard", home_score: 0, away_score: 1, winner_seat: "away", completed_reason: "decided", penalties_per_team: 1, attempt_count: 2 },
    attempts: [att(1, "home", users[4], null, "SAVE", 1, 0, 0), att(2, "away", null, users[4], "GOAL", 1, 0, 1)],
  });
  for (const ch of ["computer", "overall"]) {
    const s = await stat(users[4], ch);
    assert.deepEqual([Number(s.shootouts_played), Number(s.wins), Number(s.losses)], [1, 0, 1], `${ch} counts a loss to the computer`);
  }
  // career: session completes from the drill and counts only the human's role
  const csid = cr1.resource_id;
  const cmid = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3";
  await c.query("update public.trc_pc_career_sessions set arena_match_id = $2 where id = $1", [csid, cmid]);
  await rpc("trc_pc_finalize_match", {
    match: { id: cmid, mode: "career", rules_version: "pc-rules-1.0", home_user_id: users[1], home_team: "Me", away_team: "AI", away_ai: "normal",
      home_score: 1, away_score: 0, completed_reason: "drill_finished", penalties_per_team: 5, attempt_count: 1, career_session_id: csid },
    attempts: [att(1, "home", users[1], null, "GOAL", 1, 1, 0)],
  });
  const cs = (await c.query("select status, goals from public.trc_pc_career_sessions where id = $1", [csid])).rows[0];
  assert.deepEqual([cs.status, Number(cs.goals)], ["completed", 1]);

  // ── tournament completion: one trophy, idempotent ─────────────────────────────────────────
  await rejects(() => rpc("trc_pc_complete_tournament", t1.resource_id, users[4], users[3], "2-1"), /not an entrant/);
  const done = await rpc("trc_pc_complete_tournament", t1.resource_id, users[1], users[3], "2-1");
  assert.equal(done.completed, true);
  assert.equal((await rpc("trc_pc_complete_tournament", t1.resource_id, users[1], users[3], "2-1")).already, true);
  assert.equal(await count("select count(*) from public.trc_pc_trophies where tournament_id = $1", [t1.resource_id]), 1);
  assert.equal(Number((await stat(users[1], "tournament")).tournament_wins), 1);
  assert.equal(Number((await stat(users[3], "tournament")).runner_up_finishes), 1);
  await rejects(
    () => c.query(
      `insert into public.trc_pc_trophies (user_id, tournament_id, tournament_name, edition, participants_count, runner_up_name, final_score, style_variant)
       values ($1, $2, 'x', 'x', 2, 'x', '1-0', 'gold_chalice')`, [users[3], t1.resource_id]),
    /duplicate key|unique/i
  );
  // ── atomic two-player fixture check-in ───────────────────────────────────────────────────
  await c.query(
    `insert into public.trc_pc_tournament_fixtures (tournament_id, fixture_key, round_number, position, slot1_user_id, slot2_user_id, status)
     values ($1, 'chk1', 1, 1, $2, $3, 'ready'), ($1, 'chk2', 1, 2, $2, $3, 'pending')`,
    [t1.resource_id, users[1], users[3]]
  );
  await rejects(() => rpc("trc_pc_fixture_checkin", t1.resource_id, "chk1", users[2]), /not a participant/);
  await rejects(() => rpc("trc_pc_fixture_checkin", t1.resource_id, "chk2", users[1]), /not ready/);
  await rejects(() => rpc("trc_pc_fixture_checkin", t1.resource_id, "nope", users[1]), /fixture not found/);
  const ci1 = await rpc("trc_pc_fixture_checkin", t1.resource_id, "chk1", users[1]);
  assert.equal(ci1.status, "ready");
  assert.equal(ci1.launch, false);
  const ci1b = await rpc("trc_pc_fixture_checkin", t1.resource_id, "chk1", users[1]); // repeat is harmless
  assert.equal(ci1b.status, "ready");
  assert.equal(ci1b.checkins.length, 1);
  const ci2 = await rpc("trc_pc_fixture_checkin", t1.resource_id, "chk1", users[3]);
  assert.equal(ci2.status, "live");
  assert.equal(ci2.launch, true);
  assert.ok(ci2.arena_match_id);
  const ci3 = await rpc("trc_pc_fixture_checkin", t1.resource_id, "chk1", users[1]); // late repeat never relaunches
  assert.equal(ci3.launch, false);
  assert.equal(ci3.arena_match_id, ci2.arena_match_id);
  // ── tournament cancellation refunds the creation fee exactly once ─────────────────────────
  const feeAcct = "platform:trc_coin:fee";
  await c.query("update public.trc_pc_settings set prices_enabled = true, tournament_fee_trc = 25 where id = 1");
  const cup2 = await rpc("trc_pc_create_tournament_paid", users[1], "pc-cup-key-0002", true, 25, { ...cup, name: "Refund Cup" });
  const balPaid = await balance(wallet(users[1]));
  const feePaid = await balance(feeAcct);
  await rejects(() => rpc("trc_pc_cancel_tournament", cup2.resource_id, users[2]), /only the organiser/);
  await rejects(() => rpc("trc_pc_cancel_tournament", t1.resource_id, users[1]), /still in registration/);
  await rejects(() => rpc("trc_pc_cancel_tournament", "99999999-9999-4999-8999-999999999999", users[1]), /not found/);
  const cx = await rpc("trc_pc_cancel_tournament", cup2.resource_id, users[1]);
  assert.deepEqual([cx.cancelled, cx.already, cx.refunded, Number(cx.amount)], [true, false, true, 25]);
  assert.equal(await balance(wallet(users[1])), balPaid + 25);
  assert.equal(await balance(feeAcct), feePaid - 25);
  const cx2 = await rpc("trc_pc_cancel_tournament", cup2.resource_id, users[1]); // replay never pays twice
  assert.deepEqual([cx2.cancelled, cx2.already, cx2.refunded], [true, true, true]);
  assert.equal(await balance(wallet(users[1])), balPaid + 25);
  assert.equal(await count("select count(*) from public.trc_pc_paid_operations where resource_id = $1 and refunded_at is not null", [cup2.resource_id]), 1);
  assert.equal((await c.query("select status from public.trc_pc_tournaments where id = $1", [cup2.resource_id])).rows[0].status, "cancelled");

  // ── quick-match queue ────────────────────────────────────────────────────────────────────
  assert.equal((await rpc("trc_pc_queue_join", users[2])).status, "waiting");
  assert.equal((await rpc("trc_pc_queue_join", users[2])).status, "waiting"); // joining twice keeps one ticket
  assert.equal(await count("select count(*) from public.trc_pc_queue_tickets"), 1);
  await c.query("insert into public.trc_dm_blocks (blocker_user_id, blocked_user_id) values ($1, $2)", [users[2], users[4]]);
  assert.equal((await rpc("trc_pc_queue_join", users[4])).status, "waiting"); // blocked pair never matches
  const q5 = await rpc("trc_pc_queue_join", users[0]);
  assert.equal(q5.status, "matched");
  assert.equal(q5.home_user_id, users[2]); // the older ticket takes the home seat
  assert.equal(q5.away_user_id, users[0]);
  const st2 = await rpc("trc_pc_queue_status", users[2]);
  assert.equal(st2.status, "matched");
  assert.equal(st2.match_id, q5.match_id);
  assert.equal((await rpc("trc_pc_queue_status", users[2])).status, "idle"); // assignment is one-shot
  assert.equal((await rpc("trc_pc_queue_status", users[4])).status, "waiting");
  assert.equal(await rpc("trc_pc_queue_leave", users[4]), true);
  assert.equal((await rpc("trc_pc_queue_status", users[4])).status, "idle");
  assert.equal(await rpc("trc_pc_queue_leave", users[4]), false);
  await service();

  // a SAVE attempt must have equal zones (constraint) and a GOAL must differ
  await rejects(
    () => c.query(
      `insert into public.trc_pc_attempts (match_id, attempt_no, seat, phase, shooter_id, keeper_id, shooter_zone, keeper_zone, outcome, shot_technique, dominant_foot, run_up_style, score_home, score_away, occurred_at)
       values ($1, 9, 'home', 'regulation', 'a', 'b', 1, 2, 'SAVE', 'placed', 'right', 'standard', 0, 0, now())`, [mid]),
    /check constraint/i
  );

  // ── client roles: no RPCs, no paid ops, no settings, own rows only ────────────────────────
  await c.query("select set_config('request.jwt.claim.role', 'authenticated', false)");
  await c.query("select set_config('request.jwt.claim.sub', $1, false)", [users[2]]);
  await c.query("set local role authenticated");
  await rejects(() => rpc("trc_pc_create_room_paid", users[2], "pc-hax-key-001", true, 0, { name: "x", config: {} }), /permission denied/);
  await rejects(() => rpc("trc_pc_finalize_match", { match: { id: mid } }), /permission denied/);
  await rejects(() => rpc("trc_pc_complete_tournament", t1.resource_id, users[2], users[3], "1-0"), /permission denied/);
  await rejects(() => rpc("trc_pc_queue_join", users[2]), /permission denied/);
  await rejects(() => rpc("trc_pc_cancel_tournament", t1.resource_id, users[2]), /permission denied/);
  await rejects(() => c.query("select * from public.trc_pc_paid_operations"), /permission denied/);
  await rejects(() => c.query("select * from public.trc_pc_settings"), /permission denied/);
  await rejects(() => c.query("insert into public.trc_pc_trophies (user_id) values ($1)", [users[2]]), /permission denied/);
  await rejects(() => c.query("update public.trc_pc_player_stats set wins = 99"), /permission denied/);
  // users[2] is not in match `mid`, so cannot see it or its attempts; the trophy list is public to members.
  assert.equal(await count("select count(*) from public.trc_pc_matches"), 0);
  assert.equal(await count("select count(*) from public.trc_pc_attempts"), 0);
  assert.equal(await count("select count(*) from public.trc_pc_trophies"), trophyBase + 1);
  await c.query("select set_config('request.jwt.claim.sub', $1, false)", [users[1]]);
  assert.equal(await count("select count(*) from public.trc_pc_matches"), 2); // home participant (tournament + career)
  assert.equal(await count("select count(*) from public.trc_pc_career_sessions"), 2); // own sessions only
  await c.query("reset role");
  await service();

  await c.query("rollback");
  console.log("penalty-clash-migration: all checks passed");
} catch (err) {
  await c.query("rollback").catch(() => {});
  console.error(err);
  process.exitCode = 1;
} finally {
  await c.end();
}
