// Proves the TRC Ludo migration (20261317) behaves: settings audit + allocation constraint, atomic CAS match commit,
// duplicate-action rejection, ruleset-partitioned queue claim, escrow-scoped ledger posting (idempotent, shape-checked),
// stats upsert and column-level secrecy of the dice seed. Refuses non-loopback URLs.
import assert from "node:assert/strict";
import pg from "pg";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
if (!["localhost", "127.0.0.1", "::1"].includes(new URL(url).hostname)) throw new Error("refusing non-loopback database");

const c = new pg.Client({ connectionString: url });
await c.connect();

const U = (n) => { const h = Number(n).toString(16).padStart(8, "0"); return `${h}-${h.slice(0, 4)}-4${h.slice(1, 4)}-8${h.slice(2, 5)}-${h}${h.slice(0, 4)}`; };
const users = [1, 2, 3, 4, 5].map(U);

async function service() {
  await c.query("select set_config('request.jwt.claim.role', 'service_role', false)");
}
async function seedUser(id, name, role = "member") {
  await c.query("insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing", [id, `${name}@ludo-test.invalid`]);
  await c.query(
    "insert into public.profiles (id, username, display_name, role) values ($1, $2, $3, $4) on conflict (id) do nothing",
    [id, name, name, role]
  );
}
const post = async (payload) => (await c.query("select public.trc_ludo_post($1::jsonb) as r", [JSON.stringify(payload)])).rows[0].r;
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

try {
  await service();
  await c.query("begin");
  if ((await c.query("select 1 from public.profiles where role = 'mumcy_imisi' limit 1")).rowCount === 0) {
    await seedUser("cccccccc-cccc-4ccc-8ccc-ccccccccccc1", "mumcyimisi", "mumcy_imisi");
  }
  for (const [i, id] of users.entries()) await seedUser(id, `ludo${i + 1}`);

  // ── settings ───────────────────────────────────────────────────────────────
  await rejects(
    () => c.query("update public.trc_ludo_settings set revenue_bps = 5000, treasury_bps = 1000, burn_bps = 1000 where id = 1"),
    /check constraint/i
  );
  const before = Number((await c.query("select count(*) from public.trc_ludo_settings_audit")).rows[0].count);
  await c.query(
    "update public.trc_ludo_settings set revenue_bps = 7000, treasury_bps = 2000, burn_bps = 1000, updated_by = $1 where id = 1",
    [users[0]]
  );
  const audit = await c.query("select changed_by, before_state->>'revenue_bps' as b, after_state->>'revenue_bps' as a from public.trc_ludo_settings_audit order by id desc limit 1");
  assert.equal(Number((await c.query("select count(*) from public.trc_ludo_settings_audit")).rows[0].count), before + 1);
  assert.deepEqual([audit.rows[0].changed_by, audit.rows[0].b, audit.rows[0].a], [users[0], "10000", "7000"]);

  // ── atomic CAS match commit ─────────────────────────────────────────────────
  const matchId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
  await c.query(
    `insert into public.trc_ludo_matches (id, kind, ruleset_id, ruleset_version, player_count, status, state, dice_seed)
     values ($1, 'quick', 'classic', 'classic-1.0', 2, 'live', '{"n":0}', 'secret-seed')`,
    [matchId]
  );
  const ev = (seq, cid) => [{ seq, type: "ROLL", actor_user_id: users[0], client_action_id: cid, payload: { d: [3] } }];
  const commit = async (ver, state, status, events, patch = {}) =>
    (
      await c.query("select public.trc_ludo_commit_match($1,$2,$3::jsonb,$4,$5::jsonb,$6::jsonb) as r", [
        matchId, ver, JSON.stringify(state), status, JSON.stringify(events), JSON.stringify(patch),
      ])
    ).rows[0].r;
  assert.deepEqual(await commit(0, { n: 1 }, "live", ev(1, "a1")), { ok: true, version: 1 });
  assert.equal((await commit(0, { n: 9 }, "live", ev(2, "a2"))).reason, "version_conflict");
  assert.equal((await commit(1, { n: 2 }, "live", ev(2, "a1"))).reason, "duplicate_action"); // replayed client action id
  assert.deepEqual((await c.query("select state_version, state from public.trc_ludo_matches where id = $1", [matchId])).rows[0], {
    state_version: 1,
    state: { n: 1 },
  });
  assert.deepEqual(await commit(1, { n: 2 }, "completed", ev(2, "a2"), { winner_user_id: users[0], winner_color: 0 }), { ok: true, version: 2 });
  assert.equal((await commit(2, { n: 3 }, "live", [])).reason, "terminal");
  assert.equal(Number((await c.query("select count(*) from public.trc_ludo_match_events where match_id = $1", [matchId])).rows[0].count), 2);

  // ── queue: one active ticket per user, strict ruleset partition ──────────────
  const tk = (user, rs, ver, n) =>
    c.query(
      `insert into public.trc_ludo_queue_tickets (user_id, ruleset_id, ruleset_version, player_count, expires_at)
       values ($1, $2, $3, $4, now() + interval '2 minutes')`,
      [user, rs, ver, n]
    );
  await tk(users[0], "classic", "classic-1.0", 2);
  await rejects(() => tk(users[0], "naija", "naija-1.0", 2), /uq_trc_ludo_queue_active_user|duplicate key/);
  await tk(users[1], "naija", "naija-1.0", 2);
  await tk(users[2], "naija", "naija-1.0", 2);
  const claimMatch = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2";
  await c.query(
    `insert into public.trc_ludo_matches (id, kind, ruleset_id, ruleset_version, player_count, state, dice_seed)
     values ($1, 'quick', 'classic', 'classic-1.0', 2, '{}', 's')`, [claimMatch]);
  // Only one classic ticket exists, so a classic claim of 2 must not pull in the naija tickets.
  assert.deepEqual((await c.query("select public.trc_ludo_claim_queue('classic','classic-1.0',2,$1) as r", [claimMatch])).rows[0].r, []);
  const nm = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3";
  await c.query(
    `insert into public.trc_ludo_matches (id, kind, ruleset_id, ruleset_version, player_count, state, dice_seed)
     values ($1, 'quick', 'naija', 'naija-1.0', 2, '{}', 's')`, [nm]);
  const claimed = (await c.query("select public.trc_ludo_claim_queue('naija','naija-1.0',2,$1) as r", [nm])).rows[0].r;
  assert.deepEqual([...claimed].sort(), [users[1], users[2]].sort());
  assert.deepEqual((await c.query("select public.trc_ludo_claim_queue('naija','naija-1.0',2,$1) as r", [nm])).rows[0].r, []);
  const left = await c.query("select user_id from public.trc_ludo_queue_tickets where status = 'queued'");
  assert.deepEqual(left.rows.map((r) => r.user_id), [users[0]]);

  // ── ledger: escrow-scoped, idempotent, shape-checked ───────────────────────────
  const w = (u) => `user:${u}:trc_coin`;
  const fund = {
    idempotency_key: "ludo-test-fund-1", reference: "LUDO-TEST-FUND", reason: "ludo_test_funding",
    postings: [
      { account_code: "platform:trc_coin:opening_contra", amount: "-100" },
      { account_code: w(users[3]), amount: "100" },
    ],
  };
  await c.query("select public.trc_coin_ensure_member_classifications($1)", [users[3]]);
  await c.query("select public.trc_coin_ensure_user_accounts($1, false)", [users[3]]);
  await c.query("select public.trc_coin_post_transaction($1::jsonb)", [JSON.stringify(fund)]);
  assert.equal(await balance(w(users[3])), 100);

  const hold = {
    idempotency_key: "ludo:room:r1:host_fee", reference: "LUDO-HOLD-R1", reason: "ludo_fee_hold",
    postings: [
      { account_code: w(users[3]), amount: "-10" },
      { account_code: "platform:trc_coin:ludo_escrow", amount: "10" },
    ],
  };
  const h1 = await post(hold);
  const h2 = await post(hold); // retried request after a timeout
  assert.equal(h1.replayed, false);
  assert.equal(h2.replayed, true);
  assert.equal(h2.transaction_id, h1.transaction_id);
  assert.equal(await balance(w(users[3])), 90); // charged exactly once
  assert.equal(await balance("platform:trc_coin:ludo_escrow"), 10);

  // Shape checks: no user->user, no platform debit, no wrong reason, no foreign accounts.
  await rejects(() => post({ ...hold, idempotency_key: "x1", postings: [{ account_code: w(users[3]), amount: "-1" }, { account_code: w(users[4]), amount: "1" }] }), /escrow|not permitted|must/);
  await rejects(() => post({ ...hold, idempotency_key: "x2", reason: "ludo_theme_purchase" }), /theme purchase|escrow|not permitted|must/);
  await rejects(() => post({ ...hold, idempotency_key: "x3", reason: "property_tycoon_entry" }), /reason not permitted/);
  await rejects(() => post({ ...hold, idempotency_key: "x4", postings: [{ account_code: "platform:trc_coin:ludo_escrow", amount: "-1" }, { account_code: "platform:trc_coin:treasury", amount: "1" }] }), /must|permitted/);
  await rejects(() => post({ ...hold, idempotency_key: "x5", reference: "LUDO-X5", postings: [{ account_code: w(users[3]), amount: "-500" }, { account_code: "platform:trc_coin:ludo_escrow", amount: "500" }] }), /insufficient/);
  assert.equal(await balance(w(users[3])), 90);

  // Settlement with the configured 70/20/10 allocation as three explicit postings (revenue / treasury / burn).
  const settle = {
    idempotency_key: "ludo:room:r1:settle", reference: "LUDO-SETTLE-R1", reason: "ludo_fee_settle",
    postings: [
      { account_code: "platform:trc_coin:ludo_escrow", amount: "-10" },
      { account_code: "platform:trc_coin:fee", amount: "7" },
      { account_code: "platform:trc_coin:treasury", amount: "2" },
      { account_code: "platform:trc_coin:burned", amount: "1" },
    ],
  };
  const feeBefore = await balance("platform:trc_coin:fee");
  const burnBefore = await balance("platform:trc_coin:burned");
  await post(settle);
  assert.equal(await balance("platform:trc_coin:ludo_escrow"), 0);
  assert.equal((await balance("platform:trc_coin:fee")) - feeBefore, 7);
  assert.equal((await balance("platform:trc_coin:burned")) - burnBefore, 1);

  // Refund path from escrow, and theme purchase straight to platform accounts.
  await post({ ...hold, idempotency_key: "ludo:room:r2:host_fee", reference: "LUDO-HOLD-R2" });
  await post({
    idempotency_key: "ludo:room:r2:refund", reference: "LUDO-REFUND-R2", reason: "ludo_fee_refund",
    postings: [{ account_code: "platform:trc_coin:ludo_escrow", amount: "-10" }, { account_code: w(users[3]), amount: "10" }],
  });
  assert.equal(await balance(w(users[3])), 90);
  await post({
    idempotency_key: "ludo:theme:p1", reference: "LUDO-THEME-P1", reason: "ludo_theme_purchase",
    postings: [{ account_code: w(users[3]), amount: "-30" }, { account_code: "platform:trc_coin:fee", amount: "30" }],
  });
  assert.equal(await balance(w(users[3])), 60);

  // ── queue claim works before the match row exists (20261318 drops the informational FK) ──
  const ghost = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee9";
  await tk(users[4], "classic", "classic-1.0", 2);
  const ghostClaim = (await c.query("select public.trc_ludo_claim_queue('classic','classic-1.0',2,$1) as r", [ghost])).rows[0].r;
  assert.deepEqual([...ghostClaim].sort(), [users[0], users[4]].sort());

  // ── tournament counters ───────────────────────────────────────────────────────────
  await c.query("select public.trc_ludo_bump_tournament_stats($1, true)", [users[4]]);
  await c.query("select public.trc_ludo_bump_tournament_stats($1, false)", [users[4]]);
  const ts = (await c.query("select tournaments_played, tournaments_won from public.trc_ludo_player_stats where user_id = $1", [users[4]])).rows[0];
  assert.deepEqual({ p: Number(ts.tournaments_played), w: Number(ts.tournaments_won) }, { p: 2, w: 1 });

  // ── stats ───────────────────────────────────────────────────────────────────────
  await c.query("select public.trc_ludo_bump_stats($1,'naija',true,false,3,4)", [users[0]]);
  await c.query("select public.trc_ludo_bump_stats($1,'naija',false,true,1,0)", [users[0]]);
  const st = (await c.query("select games_played, wins, losses, forfeits, naija_played, naija_wins, captures, tokens_home from public.trc_ludo_player_stats where user_id = $1", [users[0]])).rows[0];
  assert.deepEqual(Object.fromEntries(Object.entries(st).map(([k, v]) => [k, Number(v)])), {
    games_played: 2, wins: 1, losses: 1, forfeits: 1, naija_played: 2, naija_wins: 1, captures: 4, tokens_home: 4,
  });

  // ── client roles never see the dice seed or write directly ────────────────────────
  await c.query("select set_config('request.jwt.claim.role', 'authenticated', false)");
  await c.query("set local role authenticated");
  await rejects(() => c.query("select dice_seed from public.trc_ludo_matches"), /permission denied/);
  await rejects(() => c.query("insert into public.trc_ludo_themes (id, name, kind) values ('hax','hax','board')"), /permission denied/);
  await rejects(() => c.query("select public.trc_ludo_post('{}'::jsonb)"), /permission denied/);
  await c.query("reset role");
  await service();

  await c.query("rollback");
  console.log("ludo-migration: all checks passed");
} catch (err) {
  await c.query("rollback").catch(() => {});
  console.error(err);
  process.exitCode = 1;
} finally {
  await c.end();
}
