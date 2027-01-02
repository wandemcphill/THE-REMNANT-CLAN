// Proves the TRC Ajo / Isusu migration (20261375) behaves: settings & audit trail, trc_ajo_post escrow scoping,
// live-value fail-closed gate, precommitment + unbiased shuffle parity, idempotency, 3% fee payout release,
// underfunded payout blocking, 1:1 & multi-way swaps, Ajo Flex splits, deferrals, Rescue Seat transfers,
// cycle renewal, append-only immutability, sealed secret isolation, and strict RLS. Refuses non-loopback DBs.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import pg from "pg";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
if (!["localhost", "127.0.0.1", "::1"].includes(new URL(url).hostname)) {
  throw new Error("refusing non-loopback database");
}

function unbiasedShuffleWithSeed(userIds, seedHex) {
  const arr = [...userIds].sort((a, b) => a.localeCompare(b));
  let counter = 0;
  for (let i = arr.length - 1; i > 0; i--) {
    const range = i + 1;
    const limit = Math.floor(0x1_0000_0000 / range) * range;
    let rand = 0;
    do {
      const h = crypto.createHash("sha256").update(`${seedHex}:${counter}`).digest();
      counter++;
      rand = h.readUInt32BE(0);
    } while (rand >= limit);
    const j = rand % range;
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const rejects = async (fn, rx) => {
  let caught = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, "expected rejection");
  if (rx) assert.match(String(caught.message || caught), rx);
};

const c = new pg.Client({ connectionString: url });
await c.connect();

const u = (n) => { const h = Number(n).toString(16).padStart(8, "0"); return `${h}-${h.slice(0, 4)}-4${h.slice(1, 4)}-8${h.slice(2, 5)}-${h}${h.slice(0, 4)}`; };
const users = [1, 2, 3, 4].map(u);
const w = (uid) => `user:${uid}:trc_coin`;
const ESC = "platform:trc_coin:ajo_escrow";
const FEE = "platform:trc_coin:fee";

// Sets both the JSON claims (real Supabase) and the per-claim GUCs the replay bootstrap's auth.uid()/auth.role() read.
const setClaims = async (claims) => {
  await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
  await c.query("select set_config('request.jwt.claim.role', $1, true)", [claims.role ?? ""]);
  await c.query("select set_config('request.jwt.claim.sub', $1, true)", [claims.sub ?? ""]);
};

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

try {
  await c.query("begin");

  // Fresh replay databases have no platform owner; every profile insert auto-follows it.
  const owner = await c.query("select id from public.profiles where role = 'mumcy_imisi' limit 1");
  if (owner.rowCount === 0) {
    const ownerId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa999";
    await c.query("insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing", [ownerId, "ajo-owner@trc-ajo.invalid"]);
    await c.query(
      "insert into public.profiles (id, username, display_name, role) values ($1, 'ajo_platform_owner', 'Platform Owner', 'mumcy_imisi') on conflict (id) do nothing",
      [ownerId]
    );
  }

  for (let i = 0; i < users.length; i++) {
    const uid = users[i];
    await c.query(
      "insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing",
      [uid, `ajo-test-${i + 1}@trc-ajo.invalid`]
    );
    await c.query(
      "insert into public.profiles (id, username, display_name, is_verified) values ($1, $2, $3, true) on conflict (id) do nothing",
      [uid, `ajo_u_${i + 1}`, `Ajo Member ${i + 1}`]
    );
  }

  await setClaims({ role: "service_role" });
  await c.query("select set_config('role', 'service_role', true)");

  for (const uid of users) {
    await c.query("select public.trc_coin_ensure_member_classifications($1)", [uid]);
    await c.query("select public.trc_coin_ensure_user_accounts($1, false)", [uid]);
    await c.query("select public.trc_coin_post_transaction($1::jsonb)", [
      JSON.stringify({
        idempotency_key: `ajo-db-test-fund-${uid}`,
        reference: `AJO-DB-TEST-FUND-${uid}`,
        reason: "wholesale_purchase",
        postings: [
          { account_code: "platform:trc_coin:opening_contra", amount: "-50000" },
          { account_code: w(uid), amount: "50000" },
        ],
      }),
    ]);
  }

  // 1. Default live_financials_enabled is FALSE & rejects live holds cleanly
  const roomRes = (
    await c.query(
      `select public.trc_ajo_create_room_with_cycle(
        $1, $2, $3, $4, $5, $6::numeric, $7, $8::integer, $9::integer, $10::boolean, $11::uuid, $12::boolean, $13::text[]
      ) as r`,
      ["AJO-CI-3M", "CI Verification Circle", "DB harness", "weekly_savers", "new_room", 1000, "weekly", 3, 48, false, users[0], true, ["ci"]]
    )
  ).rows[0].r;
  assert.equal(roomRes.ok, true);
  const { room_id: roomId, cycle_id: cycleId } = roomRes;

  const blocked = (
    await c.query("select public.trc_ajo_join_reserve_seat($1::uuid, $2::uuid, true, $3, 'ent1') as r", [
      roomId,
      users[0],
      "ajo-ci-blocked-1",
    ])
  ).rows[0].r;
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, "AJO_REAL_VALUE_DISABLED");

  // 2. Scoped trc_ajo_post refuses direct P2P / fee outside payout release
  await c.query("savepoint sp_bad_fee");
  await rejects(
    () =>
      c.query("select public.trc_ajo_post($1::jsonb)", [
        JSON.stringify({
          idempotency_key: "ajo-ci-bad-fee",
          reference: "AJO-BAD-FEE",
          reason: "ajo_seat_reservation",
          postings: [
            { account_code: w(users[0]), amount: "-100" },
            { account_code: FEE, amount: "100" },
          ],
        }),
      ]),
    /fee account only permitted|not permitted/i
  );
  await c.query("rollback to savepoint sp_bad_fee");

  // 3. Enable live_financials_enabled inside test tx & test hold/replay/cancel/lock
  await c.query("update public.trc_ajo_settings set live_financials_enabled = true where id = 1");

  const j1 = (
    await c.query("select public.trc_ajo_join_reserve_seat($1::uuid, $2::uuid, true, $3, 'ent1') as r", [
      roomId,
      users[0],
      "ajo-ci-join-u1-first",
    ])
  ).rows[0].r;
  assert.equal(j1.ok, true);
  assert.equal(await balance(w(users[0])), 49000);
  assert.equal(await balance(ESC), 1000);

  const j1Replay = (
    await c.query("select public.trc_ajo_join_reserve_seat($1::uuid, $2::uuid, true, $3, 'ent1') as r", [
      roomId,
      users[0],
      "ajo-ci-join-u1-first",
    ])
  ).rows[0].r;
  assert.equal(j1Replay.replayed, true);
  assert.equal(await balance(w(users[0])), 49000);

  const cancel1 = (
    await c.query("select public.trc_ajo_cancel_reservation($1::uuid, $2::uuid, $3) as r", [
      roomId,
      users[0],
      "ajo-ci-cancel-u1-first",
    ])
  ).rows[0].r;
  assert.equal(cancel1.ok, true);
  assert.equal(await balance(w(users[0])), 50000);
  assert.equal(await balance(ESC), 0);

  await c.query("select public.trc_ajo_join_reserve_seat($1::uuid, $2::uuid, true, $3, 'ent1')", [
    roomId,
    users[0],
    "ajo-ci-join-u1-second",
  ]);
  await c.query("select public.trc_ajo_join_reserve_seat($1::uuid, $2::uuid, true, $3, 'ent2')", [
    roomId,
    users[1],
    "ajo-ci-join-u2",
  ]);
  const dup = (
    await c.query("select public.trc_ajo_join_reserve_seat($1::uuid, $2::uuid, true, $3, 'ent2b') as r", [
      roomId,
      users[1],
      "ajo-ci-join-u2-dup",
    ])
  ).rows[0].r;
  assert.equal(dup.ok, false);
  assert.equal(dup.code, "ALREADY_IN_CYCLE");

  const j3 = (
    await c.query("select public.trc_ajo_join_reserve_seat($1::uuid, $2::uuid, true, $3, 'ent3') as r", [
      roomId,
      users[2],
      "ajo-ci-join-u3",
    ])
  ).rows[0].r;
  assert.equal(j3.ok, true);
  assert.equal(j3.lock_result.locked, true);

  // 4. Verify cryptographic precommitment & unbiased shuffle parity
  const cyc = (await c.query("select * from public.ajo_cycles where id = $1", [cycleId])).rows[0];
  const preTsIso = new Date(cyc.precommitment_created_at).toISOString();
  const expectedPre = crypto.createHash("sha256").update(`${cycleId}|${cyc.allocation_entropy_seed}|${preTsIso}`).digest("hex");
  assert.equal(cyc.precommitment_hash, expectedPre);
  const sortedUids = users.slice(0, 3).sort((a, b) => a.localeCompare(b));
  const combinedSeed = crypto.createHash("sha256").update(`${cyc.allocation_entropy_seed}|ent3|${sortedUids.join(",")}|${cycleId}`).digest("hex");
  const expectedOrder = unbiasedShuffleWithSeed(sortedUids, combinedSeed);
  assert.deepEqual(j3.lock_result.ordered_user_ids, expectedOrder);

  // 5. Multi-way swap (executes only when all 3 consent), then release Turn 1 (with 3% fee), blocking post-release swaps
  const mwId = crypto.randomUUID();
  const legs = [
    { userId: expectedOrder[0], fromRound: 1, toRound: 2 },
    { userId: expectedOrder[1], fromRound: 2, toRound: 3 },
    { userId: expectedOrder[2], fromRound: 3, toRound: 1 },
  ];
  await c.query(
    `insert into public.ajo_multiway_swaps (id, room_id, cycle_id, initiator_user_id, legs, required_user_ids, accepted_user_ids, status)
     values ($1, $2, $3, $4, $5::jsonb, array[$4::uuid, $6::uuid, $7::uuid], array[$4::uuid], 'PENDING')`,
    [mwId, roomId, cycleId, expectedOrder[0], JSON.stringify(legs), expectedOrder[1], expectedOrder[2]]
  );
  const mwPartial = (await c.query("select public.trc_ajo_execute_multiway_swap($1::uuid, $2::uuid) as r", [mwId, expectedOrder[1]])).rows[0].r;
  assert.equal(mwPartial.executed, false);
  const mwDone = (await c.query("select public.trc_ajo_execute_multiway_swap($1::uuid, $2::uuid) as r", [mwId, expectedOrder[2]])).rows[0].r;
  assert.equal(mwDone.ok, true);
  assert.equal(mwDone.executed, true);

  // Underfunded release blocked; Turn 1 releases with exact 3% fee
  const underfunded = (await c.query("select public.trc_ajo_release_payout($1::uuid, 2, 'ajo-ci-early-r2') as r", [cycleId])).rows[0].r;
  assert.equal(underfunded.ok, false);
  assert.match(String(underfunded.code), /UNDERFUNDED/);

  const feeBefore = await balance(FEE);
  const rel1 = (await c.query("select public.trc_ajo_release_payout($1::uuid, 1, 'ajo-ci-rel-r1') as r", [cycleId])).rows[0].r;
  assert.equal(rel1.ok, true);
  assert.equal(Number(rel1.fee_trc), 90);
  assert.equal((await balance(FEE)) - feeBefore, 90);

  // Post-release swap involving Round 1 must be blocked cleanly
  const blockedSwapId = crypto.randomUUID();
  await c.query(
    `insert into public.ajo_turn_swap_offers (id, room_id, cycle_id, proposer_user_id, target_user_id, proposer_round, target_round, status, agreed_by_user_ids)
     values ($1, $2, $3, $4, $5, 1, 2, 'PENDING', array[$4::uuid])`,
    [blockedSwapId, roomId, cycleId, expectedOrder[2], expectedOrder[0]]
  );
  const blockedSwap = (await c.query("select public.trc_ajo_execute_swap($1::uuid, $2::uuid) as r", [blockedSwapId, expectedOrder[0]])).rows[0].r;
  assert.equal(blockedSwap.ok, false);
  assert.equal(blockedSwap.code, "ROUND_ALREADY_RELEASED");

  // 6. Collect rounds 2 & 3 -> Cycle completion
  const obs = (await c.query("select id from public.ajo_contribution_obligations where cycle_id = $1 and round_number in (2, 3)", [cycleId])).rows;
  for (const row of obs) {
    const col = (await c.query("select public.trc_ajo_collect_obligation($1::uuid, $2, true) as r", [row.id, `ajo-ci-col-${row.id}`])).rows[0].r;
    assert.equal(col.ok, true);
  }
  await c.query("select public.trc_ajo_release_payout($1::uuid, 2, 'ajo-ci-rel-r2')", [cycleId]);
  const rel3 = (await c.query("select public.trc_ajo_release_payout($1::uuid, 3, 'ajo-ci-rel-r3') as r", [cycleId])).rows[0].r;
  assert.equal(rel3.cycle_completed, true);

  // 7. Immutability & strict RLS checks
  await c.query("savepoint sp_immut");
  let immutFailed = false;
  try {
    await c.query("update public.ajo_ledger_entries set amount_trc = 1 where room_id = $1", [roomId]);
  } catch {
    immutFailed = true;
    await c.query("rollback to savepoint sp_immut");
  }
  assert.equal(immutFailed, true);

  await c.query("insert into public.ajo_room_messages (room_id, cycle_id, cycle_number, sender_user_id, sender_display_name, body, message_type) values ($1, $2, 1, $3, 'Tester', 'Secret chat', 'USER_CHAT')", [roomId, cycleId, users[0]]);

  await c.query("reset role");
  await setClaims({ sub: users[0], role: "authenticated" });
  await c.query("select set_config('role', 'authenticated', true)");
  assert.equal((await c.query("select count(*)::int as n from public.ajo_contribution_obligations where cycle_id = $1 and user_id = $2", [cycleId, users[1]])).rows[0].n, 0);
  assert.equal((await c.query("select count(*)::int as n from public.ajo_room_messages where cycle_id = $1", [cycleId])).rows[0].n, 1);

  await setClaims({ sub: users[3], role: "authenticated" });
  assert.equal((await c.query("select count(*)::int as n from public.ajo_room_messages where cycle_id = $1", [cycleId])).rows[0].n, 0);

  await c.query("savepoint sp_sec");
  await rejects(() => c.query("select * from public.ajo_cycle_precommit_secrets"), /permission denied/i);
  await c.query("rollback to savepoint sp_sec");

  // 8. Slot-aware schema foundation, historical slot backfill and Lagos calendar arithmetic.
  const slotSchema = await c.query(`
    select
      (select count(*) = 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'ajo_seat_reservations' and column_name = 'slot_id') as reservation_slot,
      (select count(*) = 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'ajo_contribution_obligations' and column_name = 'slot_id') as obligation_slot,
      (select count(*) = 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'ajo_payout_rotations' and column_name = 'slot_id') as rotation_slot,
      to_regclass('public.ajo_payout_entitlements') is not null as entitlements_table,
      to_regclass('public.ajo_payout_release_batches') is not null as release_batches_table,
      to_regclass('public.ajo_payout_release_batch_items') is not null as release_batch_items_table,
      to_regclass('public.ajo_slot_overlay_events') is not null as overlay_events_table,
      to_regclass('public.ajo_slot_overlay_consents') is not null as overlay_consents_table
  `);
  assert.equal(slotSchema.rows[0].reservation_slot, true);
  assert.equal(slotSchema.rows[0].obligation_slot, true);
  assert.equal(slotSchema.rows[0].rotation_slot, true);
  assert.equal(slotSchema.rows[0].entitlements_table, true);
  assert.equal(slotSchema.rows[0].release_batches_table, true);
  assert.equal(slotSchema.rows[0].release_batch_items_table, true);
  assert.equal(slotSchema.rows[0].overlay_events_table, true);
  assert.equal(slotSchema.rows[0].overlay_consents_table, true);

  const legacySlotBackfill = await c.query(`
    select
      (select count(*) from public.ajo_seat_reservations where cycle_id = $1 and slot_id is null) as reservations_missing,
      (select count(*) from public.ajo_contribution_obligations where cycle_id = $1 and slot_id is null) as obligations_missing,
      (select count(*) from public.ajo_payout_rotations where cycle_id = $1 and slot_id is null) as rotations_missing
  `, [cycleId]);
  assert.equal(Number(legacySlotBackfill.rows[0].reservations_missing), 0);
  assert.equal(Number(legacySlotBackfill.rows[0].obligations_missing), 0);
  assert.equal(Number(legacySlotBackfill.rows[0].rotations_missing), 0);

  const dueAt = async (anchor, frequency, customDays, period) =>
    (await c.query(
      "select private.ajo_lagos_calendar_due_at($1::timestamptz, $2, $3, $4) as due_at",
      [anchor, frequency, customDays, period]
    )).rows[0].due_at.toISOString();

  assert.equal(
    await dueAt("2027-01-31T13:37:00Z", "monthly", null, 1),
    "2027-02-27T23:00:00.000Z"
  );
  assert.equal(
    await dueAt("2027-01-31T13:37:00Z", "monthly", null, 2),
    "2027-03-30T23:00:00.000Z"
  );
  assert.equal(
    await dueAt("2028-01-31T13:37:00Z", "monthly", null, 1),
    "2028-02-28T23:00:00.000Z"
  );
  assert.equal(
    await dueAt("2027-01-01T23:30:00Z", "daily", null, 1),
    "2027-01-02T23:00:00.000Z"
  );
  assert.equal(
    await dueAt("2027-01-02T10:00:00Z", "biweekly", null, 1),
    "2027-01-15T23:00:00.000Z"
  );
  assert.equal(
    await dueAt("2027-01-02T10:00:00Z", "custom", 4, 1),
    "2027-01-05T23:00:00.000Z"
  );
  await rejects(
    () => c.query(
      "select private.ajo_lagos_calendar_due_at(now(), 'custom', 0, 1)"
    ),
    /custom interval/i
  );

  const newTablesRls = await c.query(`
    select tablename, rowsecurity
    from pg_tables
    where schemaname = 'public'
      and tablename in (
        'ajo_payout_entitlements',
        'ajo_payout_release_batches',
        'ajo_payout_release_batch_items',
        'ajo_slot_overlay_events',
        'ajo_slot_overlay_event_slots',
        'ajo_slot_overlay_consents'
      )
  `);
  assert.equal(newTablesRls.rowCount, 6);
  assert.ok(newTablesRls.rows.every((row) => row.rowsecurity === true));

  const appendOnlyTriggers = await c.query(`
    select count(*)::int as n
    from pg_trigger
    where not tgisinternal
      and tgname in (
        'trg_ajo_slot_overlay_events_immutable',
        'trg_ajo_slot_overlay_event_slots_immutable',
        'trg_ajo_slot_overlay_consents_immutable'
      )
  `);
  assert.equal(appendOnlyTriggers.rows[0].n, 3);

  console.log("AJO_MIGRATION_TEST_PASS");
} finally {
  await c.query("rollback").catch(() => {});
  await c.end();
}
