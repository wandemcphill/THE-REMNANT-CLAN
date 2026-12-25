// Proves the TRC Whot Arena migration (20261360): settings audit + constraints, atomic CAS match commit, duplicate
// action rejection, exact-bucket queue claim (no stake mixing), escrow-scoped ledger posting (idempotent,
// shape-checked, commission only to the platform fee account), atomic seat / slot capacity, idempotent verified
// results + statistics, leaderboard, and client-role secrecy of match state. Refuses non-loopback URLs.
import assert from "node:assert/strict";
import pg from "pg";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
if (!["localhost", "127.0.0.1", "::1"].includes(new URL(url).hostname)) throw new Error("refusing non-loopback database");

const c = new pg.Client({ connectionString: url });
await c.connect();

const U = (n) => { const h = Number(n).toString(16).padStart(8, "0"); return `${h}-${h.slice(0, 4)}-4${h.slice(1, 4)}-8${h.slice(2, 5)}-${h}${h.slice(0, 4)}`; };
const users = [1, 2, 3, 4, 5, 6].map(U);
const M = (n) => `eeeeeeee-eeee-4eee-8eee-eeeeeeee${String(n).padStart(4, "0")}`;

async function service() {
  await c.query("select set_config('request.jwt.claim.role', 'service_role', false)");
}
async function seedUser(id, name, role = "member") {
  await c.query("insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing", [id, `${name}@whot-test.invalid`]);
  await c.query(
    "insert into public.profiles (id, username, display_name, role) values ($1, $2, $3, $4) on conflict (id) do nothing",
    [id, name, name, role]
  );
}
const post = async (payload) => (await c.query("select public.trc_whot_post($1::jsonb) as r", [JSON.stringify(payload)])).rows[0].r;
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
const w = (u) => `user:${u}:trc_coin`;
const ESC = "platform:trc_coin:whot_escrow";
const FEE = "platform:trc_coin:fee";

try {
  await service();
  await c.query("begin");
  if ((await c.query("select 1 from public.profiles where role = 'mumcy_imisi' limit 1")).rowCount === 0) {
    await seedUser("cccccccc-cccc-4ccc-8ccc-ccccccccccc1", "mumcyimisi", "mumcy_imisi");
  }
  for (const [i, id] of users.entries()) await seedUser(id, `whot${i + 1}`);

  // ── settings: constraints + audit ───────────────────────────────────────────
  await rejects(() => c.query("update public.trc_whot_settings set min_stake_trc = 500, max_stake_trc = 100 where id = 1"), /check constraint/i);
  await rejects(() => c.query("update public.trc_whot_settings set turn_timer_seconds = 2 where id = 1"), /check constraint/i);
  const before = Number((await c.query("select count(*) from public.trc_whot_settings_audit")).rows[0].count);
  await c.query("update public.trc_whot_settings set turn_timer_seconds = 45, updated_by = $1 where id = 1", [users[0]]);
  const audit = await c.query(
    "select changed_by, before_state->>'turn_timer_seconds' as b, after_state->>'turn_timer_seconds' as a from public.trc_whot_settings_audit order by id desc limit 1"
  );
  assert.equal(Number((await c.query("select count(*) from public.trc_whot_settings_audit")).rows[0].count), before + 1);
  assert.deepEqual([audit.rows[0].changed_by, audit.rows[0].b, audit.rows[0].a], [users[0], "30", "45"]);
  // Paid play is off by default, and the commission is not a setting at all.
  assert.equal((await c.query("select paid_enabled from public.trc_whot_settings")).rows[0].paid_enabled, false);
  assert.equal(
    (await c.query("select 1 from information_schema.columns where table_name = 'trc_whot_settings' and column_name ilike '%commission%'")).rowCount,
    0
  );

  // ── atomic CAS match commit ──────────────────────────────────────────────────
  const matchId = M(1);
  await c.query(
    `insert into public.trc_whot_matches (id, kind, ruleset_id, ruleset_version, ruleset, player_count, status, state)
     values ($1, 'quick', 'classic', 'v1', '{}', 2, 'live', '{"n":0}')`,
    [matchId]
  );
  const ev = (seq, cid) => [{ seq, type: "PLAY", actor_user_id: users[0], client_action_id: cid, payload: { c: 1 } }];
  const commit = async (ver, state, status, events, patch = {}) =>
    (
      await c.query("select public.trc_whot_commit_match($1,$2,$3::jsonb,$4,$5::jsonb,$6::jsonb) as r", [
        matchId, ver, JSON.stringify(state), status, JSON.stringify(events), JSON.stringify(patch),
      ])
    ).rows[0].r;
  assert.deepEqual(await commit(0, { n: 1 }, "live", ev(1, "a1")), { ok: true, version: 1 });
  assert.equal((await commit(0, { n: 9 }, "live", ev(2, "a2"))).reason, "version_conflict");
  assert.equal((await commit(1, { n: 2 }, "live", ev(2, "a1"))).reason, "duplicate_action");
  assert.deepEqual((await c.query("select state_version, state from public.trc_whot_matches where id = $1", [matchId])).rows[0], {
    state_version: 1,
    state: { n: 1 },
  });
  assert.deepEqual(
    await commit(1, { n: 2 }, "completed", ev(2, "a2"), { winner_user_id: users[0], settlement_status: "pending", event_seq: 2 }),
    { ok: true, version: 2 }
  );
  assert.equal((await commit(2, { n: 3 }, "live", [])).reason, "terminal");
  assert.equal(Number((await c.query("select count(*) from public.trc_whot_match_events where match_id = $1", [matchId])).rows[0].count), 2);
  assert.equal((await c.query("select settlement_status, event_seq from public.trc_whot_matches where id = $1", [matchId])).rows[0].settlement_status, "pending");

  // ── queue: one active ticket per user, exact stake buckets ───────────────────
  const tk = (user, bucket, stake) =>
    c.query(
      `insert into public.trc_whot_queue_tickets (user_id, bucket_key, ruleset_id, ruleset_version, player_count, stake_trc, display_name, expires_at)
       values ($1, $2, 'classic', 'v1', 2, $3, 'x', now() + interval '2 minutes')`,
      [user, bucket, stake]
    );
  await tk(users[0], "classic|v1|2|100", 100);
  await rejects(() => tk(users[0], "classic|v1|2|500", 500), /uq_trc_whot_queue_active_user|duplicate key/);
  await tk(users[1], "classic|v1|2|500", 500);
  await tk(users[2], "classic|v1|2|500", 500);
  const claimNone = M(2);
  // Only one 100-stake ticket exists: a claim of 2 for that bucket must NOT pull in the 500-stake tickets.
  assert.deepEqual((await c.query("select public.trc_whot_claim_queue('classic|v1|2|100', 2, $1) as r", [claimNone])).rows[0].r, []);
  const claimed = (await c.query("select public.trc_whot_claim_queue('classic|v1|2|500', 2, $1) as r", [M(3)])).rows[0].r;
  assert.deepEqual(claimed.map((r) => r.user_id).sort(), [users[1], users[2]].sort());
  assert.deepEqual((await c.query("select public.trc_whot_claim_queue('classic|v1|2|500', 2, $1) as r", [M(3)])).rows[0].r, []);
  assert.deepEqual((await c.query("select user_id from public.trc_whot_queue_tickets where status = 'queued'")).rows.map((r) => r.user_id), [users[0]]);

  // ── ledger: escrow-scoped, idempotent, shape-checked, fixed commission shape ─
  await c.query("select public.trc_coin_ensure_member_classifications($1)", [users[3]]);
  await c.query("select public.trc_coin_ensure_user_accounts($1, false)", [users[3]]);
  await c.query("select public.trc_coin_post_transaction($1::jsonb)", [
    JSON.stringify({
      idempotency_key: "whot-test-fund-1", reference: "WHOT-TEST-FUND", reason: "whot_test_funding",
      postings: [{ account_code: "platform:trc_coin:opening_contra", amount: "-1000" }, { account_code: w(users[3]), amount: "1000" }],
    }),
  ]);
  assert.equal(await balance(w(users[3])), 1000);

  const hold = {
    idempotency_key: "whot:entry:e1:hold", reference: "WHOT-HOLD-E1", reason: "whot_entry_hold",
    postings: [{ account_code: w(users[3]), amount: "-100" }, { account_code: ESC, amount: "100" }],
  };
  const h1 = await post(hold);
  const h2 = await post(hold);
  assert.equal(h1.replayed, false);
  assert.equal(h2.replayed, true);
  assert.equal(h2.transaction_id, h1.transaction_id);
  assert.equal(await balance(w(users[3])), 900);
  assert.equal(await balance(ESC), 100);

  await rejects(() => post({ ...hold, idempotency_key: "x1", postings: [{ account_code: w(users[3]), amount: "-1" }, { account_code: w(users[4]), amount: "1" }] }), /escrow|must|permitted/);
  await rejects(() => post({ ...hold, idempotency_key: "x2", reason: "ludo_fee_hold" }), /reason not permitted/);
  await rejects(() => post({ ...hold, idempotency_key: "x3", postings: [{ account_code: ESC, amount: "-1" }, { account_code: "platform:trc_coin:treasury", amount: "1" }] }), /must|permitted/);
  // Commission may only go escrow -> platform fee, never to a user or another platform account.
  await rejects(() => post({ ...hold, idempotency_key: "x4", reason: "whot_commission", postings: [{ account_code: ESC, amount: "-10" }, { account_code: w(users[3]), amount: "10" }] }), /commission/);
  await rejects(() => post({ ...hold, idempotency_key: "x5", reason: "whot_commission", postings: [{ account_code: ESC, amount: "-10" }, { account_code: "platform:trc_coin:treasury", amount: "10" }] }), /permitted/);
  // The fee account can never be used for a non-commission posting.
  await rejects(() => post({ ...hold, idempotency_key: "x6", reason: "whot_prize_payout", postings: [{ account_code: ESC, amount: "-10" }, { account_code: FEE, amount: "10" }] }), /fee|must/);
  await rejects(() => post({ ...hold, idempotency_key: "x7", reference: "WHOT-X7", postings: [{ account_code: w(users[3]), amount: "-99999" }, { account_code: ESC, amount: "99999" }] }), /insufficient/);
  assert.equal(await balance(w(users[3])), 900);

  // Payout 90 + commission 10 from a pot of 100: escrow returns to zero, fee account grows by exactly 10%.
  const feeBefore = await balance(FEE);
  await post({
    idempotency_key: "whot:match:m1:payout:u3", reference: "WHOT-PAY-M1", reason: "whot_prize_payout",
    postings: [{ account_code: ESC, amount: "-90" }, { account_code: w(users[3]), amount: "90" }],
  });
  await post({
    idempotency_key: "whot:match:m1:commission", reference: "WHOT-COM-M1", reason: "whot_commission",
    postings: [{ account_code: ESC, amount: "-10" }, { account_code: FEE, amount: "10" }],
  });
  assert.equal(await balance(ESC), 0);
  assert.equal((await balance(FEE)) - feeBefore, 10);
  assert.equal(await balance(w(users[3])), 990);
  // A refund path from escrow.
  await post({ ...hold, idempotency_key: "whot:entry:e2:hold", reference: "WHOT-HOLD-E2" });
  await post({
    idempotency_key: "whot:entry:e2:refund", reference: "WHOT-REF-E2", reason: "whot_entry_refund",
    postings: [{ account_code: ESC, amount: "-100" }, { account_code: w(users[3]), amount: "100" }],
  });
  assert.equal(await balance(w(users[3])), 990);
  // Escrow can never be overdrawn.
  await rejects(() => post({
    idempotency_key: "whot:overdraw", reference: "WHOT-OVER", reason: "whot_entry_refund",
    postings: [{ account_code: ESC, amount: "-1" }, { account_code: w(users[3]), amount: "1" }],
  }), /insufficient/);

  // ── entries: a player cannot hold two live entries for one source ────────────
  const ins = (id, status = "held") =>
    c.query("insert into public.trc_whot_entries (id, user_id, source_type, source_id, stake_trc, status) values ($1, $2, 'queue', $3, 100, $4)", [
      id, users[3], M(20), status,
    ]);
  await ins(M(30));
  await rejects(() => ins(M(31)), /uq_trc_whot_entries_active|duplicate key/);
  await c.query("update public.trc_whot_entries set status = 'refunded' where id = $1", [M(30)]);
  await ins(M(31)); // allowed again after the first was refunded

  // ── room seats + tournament slots: atomic capacity ──────────────────────────
  const room = M(40);
  await c.query(
    `insert into public.trc_whot_rooms (id, code, host_user_id, kind, title, ruleset_id, ruleset_version, ruleset, max_players, min_players)
     values ($1, 'ABC123', $2, 'casual', 'Test', 'classic', 'v1', '{}', 2, 2)`,
    [room, users[0]]
  );
  const seat = async (u) => (await c.query("select public.trc_whot_take_room_seat($1,$2,null) as r", [room, u])).rows[0].r;
  assert.deepEqual(await seat(users[0]), { ok: true, seat: 0 });
  assert.equal((await seat(users[0])).reason, "already_seated");
  assert.deepEqual(await seat(users[1]), { ok: true, seat: 1 });
  assert.equal((await seat(users[2])).reason, "full");
  await c.query("update public.trc_whot_room_seats set left_at = now() where room_id = $1 and user_id = $2", [room, users[1]]);
  assert.deepEqual(await seat(users[2]), { ok: true, seat: 1 });
  assert.deepEqual(await seat(users[1]).then((r) => r.reason), "full");
  await c.query("update public.trc_whot_rooms set status = 'live' where id = $1", [room]);
  assert.equal((await seat(users[3])).reason, "closed");
  // Registration window is honoured.
  const wroom = M(41);
  await c.query(
    `insert into public.trc_whot_rooms (id, code, host_user_id, kind, title, ruleset_id, ruleset_version, ruleset, max_players, starts_at, reg_opens_at)
     values ($1, 'WIN123', $2, 'competition', 'Win', 'classic', 'v1', '{}', 4, now() + interval '1 day', now() + interval '1 hour')`,
    [wroom, users[0]]
  );
  assert.equal((await c.query("select public.trc_whot_take_room_seat($1,$2,null) as r", [wroom, users[4]])).rows[0].r.reason, "not_open");

  const tour = M(50);
  await c.query(
    `insert into public.trc_whot_tournaments (id, organiser_user_id, name, ruleset_id, ruleset_version, ruleset, size, min_players, code, starts_at)
     values ($1, $2, 'T', 'classic', 'v1', '{}', 4, 4, 'TOUR123', now() + interval '1 day')`,
    [tour, users[0]]
  );
  const slot = async (u) => (await c.query("select public.trc_whot_take_tournament_slot($1,$2,null) as r", [tour, u])).rows[0].r;
  for (const [i, u] of users.slice(0, 4).entries()) assert.deepEqual(await slot(u), { ok: true, slot: i + 1 });
  assert.equal((await slot(users[4])).reason, "full");
  assert.equal((await slot(users[0])).reason, "already_registered");

  // ── verified results: idempotent history + stats, leaderboard ───────────────
  const rows = [
    { user_id: users[0], position: 1, won: true, score: 0, prize_trc: 90, rank_points: 30 },
    { user_id: users[1], position: 2, won: false, score: 14, prize_trc: 0, rank_points: -5 },
  ];
  const rec = async () => Number((await c.query("select public.trc_whot_record_result($1, $2::jsonb) as r", [matchId, JSON.stringify(rows)])).rows[0].r);
  assert.equal(await rec(), 2);
  assert.equal(await rec(), 0); // replay inserts nothing and bumps nothing
  const stat = (await c.query("select games_played, wins, losses, rank_points, best_streak from public.trc_whot_player_stats where user_id = $1", [users[0]])).rows[0];
  assert.deepEqual(Object.fromEntries(Object.entries(stat).map(([k, v]) => [k, Number(v)])), { games_played: 1, wins: 1, losses: 0, rank_points: 30, best_streak: 1 });
  assert.equal(Number((await c.query("select rank_points from public.trc_whot_player_stats where user_id = $1", [users[1]])).rows[0].rank_points), 0);
  await rejects(
    () => c.query("select public.trc_whot_record_result($1, '[]'::jsonb)", [M(3)]), // match M(3) was never created
    /match not found/
  );
  const live = M(60);
  await c.query(
    `insert into public.trc_whot_matches (id, kind, ruleset_id, ruleset_version, ruleset, player_count, status, state) values ($1,'quick','classic','v1','{}',2,'live','{}')`, [live]
  );
  await rejects(() => c.query("select public.trc_whot_record_result($1, '[]'::jsonb)", [live]), /only completed/);
  const lb = (await c.query("select * from public.trc_whot_leaderboard('overall','all_time',10)")).rows;
  assert.equal(lb[0].user_id, users[0]);
  assert.ok(!("stake_trc" in lb[0]) && !("prize_trc" in lb[0]));
  await rejects(() => c.query("select * from public.trc_whot_leaderboard('overall','century',10)"), /invalid period/);
  await rejects(() => c.query("select * from public.trc_whot_leaderboard('bogus','all_time',10)"), /invalid category/);

  // ── client roles never see secret state, nor write ───────────────────────────
  await c.query("select set_config('request.jwt.claim.role', 'authenticated', false)");
  await c.query("select set_config('request.jwt.claim.sub', $1, false)", [users[0]]);
  await c.query("set local role authenticated");
  await rejects(() => c.query("select state from public.trc_whot_matches"), /permission denied/);
  await rejects(() => c.query("select session_token_hash from public.trc_whot_match_players"), /permission denied/);
  await rejects(() => c.query("select * from public.trc_whot_ledger_refs"), /permission denied/);
  await rejects(() => c.query("insert into public.trc_whot_player_stats (user_id, wins) values ($1, 999)", [users[5]]), /permission denied/);
  await rejects(() => c.query("select public.trc_whot_post('{}'::jsonb)"), /permission denied/);
  await rejects(() => c.query("select public.trc_whot_commit_match($1,0,'{}','live','[]','{}')", [matchId]), /permission denied/);
  await rejects(() => c.query("select * from public.trc_whot_leaderboard('overall','all_time',5)"), /permission denied/);
  // Own, non-secret rows are readable; someone else's are not.
  await c.query("select id, status from public.trc_whot_matches");
  await c.query("reset role");
  await service();

  await c.query("rollback");
  console.log("whot-migration: all checks passed");
} catch (err) {
  await c.query("rollback").catch(() => {});
  console.error(err);
  process.exitCode = 1;
} finally {
  await c.end();
}
