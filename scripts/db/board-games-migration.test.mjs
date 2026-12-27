// Proves the TRC Board Games (Scrabble & Checkers) migration (20261380):
// - Platform board escrow & default per-game settings + audit trigger
// - Ledger-conserving trc_board_post transfers (holds, refunds, commission, withdrawable prize payouts, idempotency, shape checks)
// - Atomic room seat locking (trc_board_take_room_seat), mutual rating matchmaking (trc_board_claim_queue)
// - Optimistic CAS match commit + clientActionId dedupe (trc_board_commit_match) & idempotent result recording (trc_board_record_result)
// - Strict RLS + service_role-only lockdown across all 17 trc_board_* tables and all RPCs.
// Refuses non-loopback database URLs.

import assert from "node:assert/strict";
import pg from "pg";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
if (!["localhost", "127.0.0.1", "::1"].includes(new URL(url).hostname)) {
  throw new Error("refusing non-loopback database");
}

const c = new pg.Client({ connectionString: url });
await c.connect();

const U = (n) => { const h = Number(n).toString(16).padStart(8, "0"); return `${h}-${h.slice(0, 4)}-4${h.slice(1, 4)}-8${h.slice(2, 5)}-${h}${h.slice(0, 4)}`; };
const M = (n) => `dddddddd-dddd-4ddd-8ddd-dddd${String(n).padStart(8, "0")}`;
const users = [1, 2, 3, 4, 5].map(U);

const service = () => c.query("select set_config('request.jwt.claim.role', 'service_role', false)");
async function seedUser(id, name, role = "member") {
  await c.query(
    "insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing",
    [id, `${name}@board-games-test.invalid`],
  );
  await c.query(
    "insert into public.profiles (id, username, display_name, role) values ($1, $2, $3, $4) on conflict (id) do nothing",
    [id, name, name, role],
  );
}
async function ensurePlatformOwner() {
  const existing = await c.query("select id from public.profiles where role = 'mumcy_imisi' limit 1");
  if (existing.rowCount === 0) {
    await seedUser(U(999), "mumcy_imisi_test", "mumcy_imisi");
  }
}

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

const balance = async (code) =>
  Number(
    (
      await c.query(
        `select coalesce(p.balance, 0) as b from public.trc_coin_accounts a
         left join public.trc_coin_balance_projections p on p.account_id = a.id where a.code = $1`,
        [code],
      )
    ).rows[0]?.b ?? 0,
  );

const w = (u) => `user:${u}:trc_coin`;
const wp = (u) => `user:${u}:trc_coin:withdrawable_prize`;
const ESCROW = "platform:trc_coin:board_escrow";
const FEE = "platform:trc_coin:fee";
const RENT_ESCROW = "platform:trc_coin:private_room_rent_escrow";

const post = async (payload) =>
  (await c.query("select public.trc_board_post($1::jsonb) as r", [JSON.stringify(payload)])).rows[0].r;

try {
  await service();
  await c.query("begin");

  await ensurePlatformOwner();
  for (const [i, id] of users.entries()) {
    await seedUser(id, `bgplayer${i + 1}`);
  }
  const [A, B, C, D, E] = users;

  // ── 1. Escrow account & seeded per-game settings + audit trigger ───────────
  const escrowCheck = await c.query("select code from public.trc_coin_accounts where code = $1", [ESCROW]);
  assert.equal(escrowCheck.rows.length, 1);

  const settings = (await c.query("select game, enabled, wagering_enabled, commission_bps from public.trc_board_settings order by game")).rows;
  assert.deepEqual(
    settings.map((r) => ({ game: r.game, enabled: r.enabled, wagering: r.wagering_enabled, bps: r.commission_bps })),
    [
      { game: "checkers", enabled: true, wagering: true, bps: 1000 },
      { game: "scrabble", enabled: true, wagering: true, bps: 1000 },
    ],
  );

  await rejects(
    () => c.query("update public.trc_board_settings set commission_bps = 1200 where game = 'scrabble'"),
    /trc_board_settings_fixed_commission_10_percent/,
  );
  const fixedRate = await c.query("select commission_bps from public.trc_board_settings where game = 'scrabble'");
  assert.equal(fixedRate.rows[0].commission_bps, 1000);

  // The audit trigger still records operator changes to other settings, while
  // the commission constraint prevents any non-10% wager configuration.
  await c.query("update public.trc_board_settings set enabled = false where game = 'scrabble'");
  const audits = await c.query(
    "select (before_row->>'enabled')::boolean as before_enabled, (after_row->>'enabled')::boolean as after_enabled, (after_row->>'commission_bps')::int as after_bps from public.trc_board_settings_audit where game = 'scrabble' order by id desc limit 1",
  );
  assert.equal(audits.rows[0].before_enabled, true);
  assert.equal(audits.rows[0].after_enabled, false);
  assert.equal(audits.rows[0].after_bps, 1000);
  await c.query("update public.trc_board_settings set enabled = true where game = 'scrabble'");

  // ── 2. Ledger safety & 4P 1,000 TRC wager -> 400 fee + 3,600 prize ─────────
  for (const [i, u] of [A, B, C, D].entries()) {
    await c.query("select public.trc_coin_ensure_member_classifications($1)", [u]);
    await c.query("select public.trc_coin_ensure_user_accounts($1, false)", [u]);
    await c.query("select public.trc_coin_post_transaction($1::jsonb)", [
      JSON.stringify({
        idempotency_key: `board-test-fund-${i}`,
        reference: `BOARD-TEST-FUND-${i}`,
        reason: "board_test_funding",
        postings: [
          { account_code: "platform:trc_coin:opening_contra", amount: "-2000" },
          { account_code: w(u), amount: "2000" },
        ],
      }),
    ]);
  }

  // ── 2. Private-room rent is separate from match stakes and prize escrow ──
  const rent24RoomId = M(80);
  await c.query(
    `insert into public.trc_board_rooms (
       id, game, name, host_id, visibility, code, entry_fee, max_players, ruleset,
       turn_timer_seconds, match_duration_minutes, formula, status
     ) values (
       $1, 'scrabble', 'Private 24h rent test', $2, 'private', 'RENT24', 100, 2,
       'standard_english', 90, 30,
       '{"presetId":"winner_takes_all","firstPlacePercent":100,"secondPlaceEnabled":false,"secondPlacePercent":0,"thirdPlaceEnabled":false,"thirdPlacePercent":0}'::jsonb,
       'open'
     )`,
    [rent24RoomId, A],
  );
  const rent24WalletBefore = await balance(w(A));
  const rentEscrowBefore = await balance(RENT_ESCROW);
  const matchEscrowBeforeRent = await balance(ESCROW);
  const roomRentFeeBefore = await balance(FEE);
  const held24 = (await c.query(
    "select public.trc_game_room_rent_hold('scrabble', $1, $2, 24) as r",
    [rent24RoomId, A],
  )).rows[0].r;
  assert.equal(Number(held24.amount_trc), 200);
  assert.equal(held24.status, "held");
  assert.equal(await balance(w(A)), rent24WalletBefore - 200);
  assert.equal(await balance(RENT_ESCROW), rentEscrowBefore + 200);
  assert.equal(await balance(ESCROW), matchEscrowBeforeRent);
  const held24Replay = (await c.query(
    "select public.trc_game_room_rent_hold('scrabble', $1, $2, 24) as r",
    [rent24RoomId, A],
  )).rows[0].r;
  assert.equal(held24Replay.replayed, true);
  assert.equal(await balance(w(A)), rent24WalletBefore - 200);
  const rent24Expiry = (await c.query("select expires_at from public.trc_board_rooms where id = $1", [rent24RoomId])).rows[0].expires_at;
  assert.ok(new Date(rent24Expiry).getTime() > Date.now() + 23 * 60 * 60_000);
  const settled24 = (await c.query(
    "select public.trc_game_room_rent_settle('scrabble', $1) as r",
    [rent24RoomId],
  )).rows[0].r;
  assert.equal(settled24.status, "settled");
  assert.equal(await balance(RENT_ESCROW), rentEscrowBefore);
  assert.equal(await balance(FEE), roomRentFeeBefore + 200);
  assert.equal(await balance(w(A)), rent24WalletBefore - 200);

  const rent48RoomId = M(81);
  await c.query(
    `insert into public.trc_board_rooms (
       id, game, name, host_id, visibility, code, entry_fee, max_players, ruleset,
       turn_timer_seconds, match_duration_minutes, formula, status
     ) values (
       $1, 'checkers', 'Private 48h rent test', $2, 'private', 'RENT48', 100, 2,
       'english_american', 60, 30,
       '{"presetId":"winner_takes_all","firstPlacePercent":100,"secondPlaceEnabled":false,"secondPlacePercent":0,"thirdPlaceEnabled":false,"thirdPlacePercent":0}'::jsonb,
       'open'
     )`,
    [rent48RoomId, B],
  );
  const rent48WalletBefore = await balance(w(B));
  const held48 = (await c.query(
    "select public.trc_game_room_rent_hold('checkers', $1, $2, 48) as r",
    [rent48RoomId, B],
  )).rows[0].r;
  assert.equal(Number(held48.amount_trc), 300);
  assert.equal(await balance(w(B)), rent48WalletBefore - 300);
  assert.equal(await balance(RENT_ESCROW), rentEscrowBefore + 300);
  const rent48Expiry = (await c.query("select expires_at from public.trc_board_rooms where id = $1", [rent48RoomId])).rows[0].expires_at;
  assert.ok(new Date(rent48Expiry).getTime() > Date.now() + 47 * 60 * 60_000);
  const refunded48 = (await c.query(
    "select public.trc_game_room_rent_refund('checkers', $1) as r",
    [rent48RoomId],
  )).rows[0].r;
  assert.equal(refunded48.status, "refunded");
  assert.equal(await balance(w(B)), rent48WalletBefore);
  assert.equal(await balance(RENT_ESCROW), rentEscrowBefore);
  const refunded48Replay = (await c.query(
    "select public.trc_game_room_rent_refund('checkers', $1) as r",
    [rent48RoomId],
  )).rows[0].r;
  assert.equal(refunded48Replay.replayed, true);

  const requestId = M(82);
  await c.query(
    `insert into public.trc_game_private_room_requests (
       id, game, room_id, room_name, host_user_id, host_name,
       requester_user_id, requester_name, message, status, expires_at
     ) values ($1, 'scrabble', $2, 'Private 24h rent test', $3, 'Host', $4, 'Requester', 'please let me in', 'pending', now() + interval '24 hours')`,
    [requestId, rent24RoomId, A, E],
  );
  await rejects(
    () => c.query(
      `insert into public.trc_game_private_room_requests (
         game, room_id, room_name, host_user_id, host_name,
         requester_user_id, requester_name, expires_at
       ) values ('scrabble', $1, 'duplicate request', $2, 'Host', $3, 'Requester', now() + interval '24 hours')`,
      [rent24RoomId, A, E],
    ),
    /duplicate key|unique constraint/i,
  );

  // ── 3. Ledger safety & 4P 1,000 TRC wager -> 400 fee + 3,600 prize ────────
  const feeBefore = await balance(FEE);
  const escrowBefore = await balance(ESCROW);

  // Hold 1,000 TRC each for A..D, testing idempotency on A
  const holdA = {
    idempotency_key: "board:hold:e1",
    reference: "BOARD-H1",
    reason: "board_entry_hold",
    actor_user_id: A,
    postings: [
      { account_code: w(A), amount: "-1000" },
      { account_code: ESCROW, amount: "1000" },
    ],
  };
  const h1 = await post(holdA);
  const h2 = await post(holdA);
  assert.equal(h2.transaction_id, h1.transaction_id);
  assert.equal(await balance(w(A)), rent24WalletBefore - 1200);

  for (const [i, u] of [B, C, D].entries()) {
    await post({
      idempotency_key: `board:hold:e${i + 2}`,
      reference: `BOARD-H${i + 2}`,
      reason: "board_entry_hold",
      actor_user_id: u,
      postings: [
        { account_code: w(u), amount: "-1000" },
        { account_code: ESCROW, amount: "1000" },
      ],
    });
  }
  assert.equal((await balance(ESCROW)) - escrowBefore, 4000);

  // Fail-closed guards on trc_board_post
  await rejects(() => post({ ...holdA, idempotency_key: "bad-reason", reason: "whot_entry_hold" }), /reason not permitted/);
  await rejects(
    () =>
      post({
        idempotency_key: "bad-p2p",
        reason: "board_entry_hold",
        postings: [
          { account_code: w(A), amount: "-10" },
          { account_code: w(B), amount: "10" },
        ],
      }),
    /ordinary entry account direction is invalid|escrow/,
  );
  await rejects(
    () =>
      post({
        idempotency_key: "bad-payout-ordinary",
        reason: "board_prize_payout",
        postings: [
          { account_code: ESCROW, amount: "-100" },
          { account_code: w(A), amount: "100" },
        ],
      }),
    /ordinary wallet is only used for board entry holds and refunds/,
  );
  await rejects(
    () =>
      post({
        idempotency_key: "bad-overdraft",
        reference: "BOARD-OVER",
        reason: "board_entry_hold",
        actor_user_id: E,
        postings: [
          { account_code: w(E), amount: "-500" },
          { account_code: ESCROW, amount: "500" },
        ],
      }),
    /insufficient|not found/i,
  );

  // Settle 400 fee + 80/20 split (2,880 to A + 720 to B) into withdrawable_prize
  await post({
    idempotency_key: "board:fee:m1",
    reference: "BOARD-FEE-M1",
    reason: "board_commission",
    postings: [
      { account_code: ESCROW, amount: "-400" },
      { account_code: FEE, amount: "400" },
    ],
  });
  await post({
    idempotency_key: "board:payout:m1:a",
    reference: "BOARD-PAY-M1-A",
    reason: "board_prize_payout",
    postings: [
      { account_code: ESCROW, amount: "-2880" },
      { account_code: wp(A), amount: "2880" },
    ],
  });
  await post({
    idempotency_key: "board:payout:m1:b",
    reference: "BOARD-PAY-M1-B",
    reason: "board_prize_payout",
    postings: [
      { account_code: ESCROW, amount: "-720" },
      { account_code: wp(B), amount: "720" },
    ],
  });
  assert.equal((await balance(ESCROW)) - escrowBefore, 0);
  assert.equal((await balance(FEE)) - feeBefore, 400);
  assert.equal(await balance(wp(A)), 2880);
  assert.equal(await balance(wp(B)), 720);

  // Hold + full refund round-trip for C
  await post({
    idempotency_key: "board:hold:refund-test",
    reference: "BOARD-H-REF",
    reason: "board_entry_hold",
    postings: [
      { account_code: w(C), amount: "-250" },
      { account_code: ESCROW, amount: "250" },
    ],
  });
  await post({
    idempotency_key: "board:refund:refund-test",
    reference: "BOARD-R-REF",
    reason: "board_entry_refund",
    postings: [
      { account_code: ESCROW, amount: "-250" },
      { account_code: w(C), amount: "250" },
    ],
  });
  assert.equal(await balance(w(C)), 1000);
  assert.equal((await balance(ESCROW)) - escrowBefore, 0);

  // ── 3. Public rooms have no access codes; private rooms require one ─────────
  const roomId = M(1);
  await rejects(
    () => c.query(
      `insert into public.trc_board_rooms (
         id, game, name, host_id, visibility, code, entry_fee, max_players, ruleset,
         turn_timer_seconds, match_duration_minutes, formula, status
       ) values ($1, 'checkers', 'Public code must be null', $2, 'public', 'CHK999', 0, 2, 'english_american', 60, 20, '{"presetId":"winner_takes_all","firstPlacePercent":100,"secondPlaceEnabled":false,"secondPlacePercent":0,"thirdPlaceEnabled":false,"thirdPlacePercent":0}'::jsonb, 'open')`,
      [M(90), A],
    ),
    /trc_board_rooms_visibility_code_check/,
  );
  await rejects(
    () => c.query(
      `insert into public.trc_board_rooms (
         id, game, name, host_id, visibility, code, entry_fee, max_players, ruleset,
         turn_timer_seconds, match_duration_minutes, formula, status
       ) values ($1, 'checkers', 'Private code is required', $2, 'private', null, 0, 2, 'english_american', 60, 20, '{"presetId":"winner_takes_all","firstPlacePercent":100,"secondPlaceEnabled":false,"secondPlacePercent":0,"thirdPlaceEnabled":false,"thirdPlacePercent":0}'::jsonb, 'open')`,
      [M(91), A],
    ),
    /trc_board_rooms_visibility_code_check/,
  );
  await c.query(
    `insert into public.trc_board_rooms (
       id, game, name, host_id, visibility, code, entry_fee, max_players, ruleset,
       turn_timer_seconds, match_duration_minutes, formula, status
     ) values ($1, 'checkers', 'Test 2P', $2, 'public', null, 0, 2, 'english_american', 60, 20, '{"presetId":"winner_takes_all","firstPlacePercent":100,"secondPlaceEnabled":false,"secondPlacePercent":0,"thirdPlaceEnabled":false,"thirdPlacePercent":0}'::jsonb, 'open')`,
    [roomId, A],
  );
  const publicRoomCode = await c.query("select code from public.trc_board_rooms where id = $1", [roomId]);
  assert.equal(publicRoomCode.rows[0].code, null);
  const s1 = (await c.query("select public.trc_board_take_room_seat($1,$2,$3,'Alice',1500,'hash1') as r", [roomId, A, M(10)])).rows[0].r;
  const dup = (await c.query("select public.trc_board_take_room_seat($1,$2,$3,'Alice',1500,'hash1b') as r", [roomId, A, M(11)])).rows[0].r;
  const s2 = (await c.query("select public.trc_board_take_room_seat($1,$2,$3,'Bob',1500,'hash2') as r", [roomId, B, M(12)])).rows[0].r;
  const full = (await c.query("select public.trc_board_take_room_seat($1,$2,$3,'Carol',1500,'hash3') as r", [roomId, C, M(13)])).rows[0].r;
  assert.deepEqual(s1, { ok: true, seat: 0 });
  assert.deepEqual(dup, { ok: false, reason: "seated" });
  assert.deepEqual(s2, { ok: true, seat: 1 });
  assert.deepEqual(full, { ok: false, reason: "full" });

  // ── 4. Matchmaking claim checks mutually compatible rating bands ───────────
  const queueClaimDefinition = await c.query(
    "select pg_get_functiondef('public.trc_board_claim_queue(text, integer, uuid)'::regprocedure) as definition",
  );
  assert.match(queueClaimDefinition.rows[0].definition, /pg_advisory_xact_lock/);

  const bucket = "checkers|english_american|2|0";
  await c.query(
    `insert into public.trc_board_queue_tickets
      (id, user_id, game, ruleset, player_count, stake, bucket_key, rating, rating_min, rating_max, status, display_name, enqueued_at)
     values
      ($1, $2, 'checkers', 'english_american', 2, 0, $7, 1500, 1400, 1600, 'queued', 'Alice', now() - interval '30 seconds'),
      ($3, $4, 'checkers', 'english_american', 2, 0, $7, 1900, 1700, 2100, 'queued', 'Bob', now() - interval '20 seconds'),
      ($5, $6, 'checkers', 'english_american', 2, 0, $7, 1540, 1450, 1650, 'queued', 'Carol', now() - interval '10 seconds')`,
    [M(20), A, M(21), B, M(22), C, bucket],
  );
  // Duplicate active queue ticket rejected
  await rejects(
    () =>
      c.query(
        `insert into public.trc_board_queue_tickets (id, user_id, game, ruleset, player_count, stake, bucket_key, status, display_name)
         values ($1, $2, 'checkers', 'english_american', 2, 0, $3, 'queued', 'Alice')`,
        [M(29), A, bucket],
      ),
    /uq_trc_board_queue_active|duplicate key/,
  );

  const claimId = M(30);
  const claimed = (await c.query("select public.trc_board_claim_queue($1, 2, $2) as r", [bucket, claimId])).rows[0].r;
  assert.equal(claimed.length, 2);
  assert.deepEqual(claimed.map((r) => r.user_id), [A, C]);

  // ── 5. CAS match commit, clientActionId dedupe, and idempotent results ─────
  const matchId = M(40);
  const nowMs = Date.now();
  await c.query(
    `insert into public.trc_board_matches (
       id, room_id, room_name, game, ruleset, state, version, stake, formula, status, settlement_status,
       turn_deadline_at, match_deadline_at, turn_timer_seconds, visibility, code
     ) values ($1, $2, 'CAS Checkers', 'checkers', 'english_american', '{}'::jsonb, 1, 0,
       '{"presetId":"winner_takes_all","firstPlacePercent":100,"secondPlaceEnabled":false,"secondPlacePercent":0,"thirdPlaceEnabled":false,"thirdPlacePercent":0}'::jsonb,
       'active', 'none', now() + interval '60 seconds', now() + interval '20 minutes', 60, 'public', null)`,
    [matchId, roomId],
  );
  const publicMatchCode = await c.query("select code from public.trc_board_matches where id = $1", [matchId]);
  assert.equal(publicMatchCode.rows[0].code, null);
  const patchRow = {
    state: { turn: 2 },
    version: 2,
    status: "active",
    settlementStatus: "none",
    turnDeadlineAt: nowMs + 60_000,
    matchDeadlineAt: nowMs + 1_200_000,
    publicLog: [],
    payouts: null,
    commission: 0,
    suspiciousFlag: null,
    completedAt: null,
  };
  const eventRow = { clientActionId: "act-1", version: 2, kind: "move", userId: A, createdAt: nowMs };
  const c1 = (await c.query("select public.trc_board_commit_match($1, 1, $2::jsonb, $3::jsonb) as r", [matchId, JSON.stringify(patchRow), JSON.stringify(eventRow)])).rows[0].r;
  const dupAct = (await c.query("select public.trc_board_commit_match($1, 2, $2::jsonb, $3::jsonb) as r", [matchId, JSON.stringify({ ...patchRow, version: 3 }), JSON.stringify(eventRow)])).rows[0].r;
  const staleVer = (await c.query("select public.trc_board_commit_match($1, 1, $2::jsonb, $3::jsonb) as r", [matchId, JSON.stringify({ ...patchRow, version: 2 }), JSON.stringify({ ...eventRow, clientActionId: "act-2" })])).rows[0].r;
  assert.deepEqual(c1, { ok: true, version: 2 });
  assert.deepEqual(dupAct, { ok: false, reason: "duplicate_action" });
  assert.deepEqual(staleVer, { ok: false, reason: "version_conflict" });

  const historyRows = [
    { userId: A, matchId, game: "checkers", ruleset: "english_american", mode: "free", stake: 0, result: "win", score: 12, captures: 12, kings: 2, prize: 0, durationSeconds: 90, ratingBefore: 1500, ratingAfter: 1516, opponents: [], replayMoves: [], finishedAt: nowMs },
    { userId: B, matchId, game: "checkers", ruleset: "english_american", mode: "free", stake: 0, result: "loss", score: 0, captures: 4, kings: 0, prize: 0, durationSeconds: 90, ratingBefore: 1500, ratingAfter: 1484, opponents: [], replayMoves: [], finishedAt: nowMs },
  ];
  assert.equal((await c.query("select public.trc_board_record_result($1::jsonb) as n", [JSON.stringify(historyRows)])).rows[0].n, 2);
  assert.equal((await c.query("select public.trc_board_record_result($1::jsonb) as n", [JSON.stringify(historyRows)])).rows[0].n, 0);

  // ── 6. Strict RLS: client roles cannot read any trc_board_* table or RPC ────
  await c.query("select set_config('request.jwt.claim.role', 'authenticated', false)");
  await c.query("select set_config('request.jwt.claim.sub', $1, false)", [A]);
  await c.query("set local role authenticated");

  for (const t of [
    "trc_board_settings",
    "trc_board_settings_audit",
    "trc_board_suspensions",
    "trc_board_rooms",
    "trc_board_room_seats",
    "trc_board_room_invites",
    "trc_board_matches",
    "trc_board_match_players",
    "trc_board_match_events",
    "trc_board_spectators",
    "trc_board_entries",
    "trc_board_ledger_refs",
    "trc_board_queue_tickets",
    "trc_board_match_history",
    "trc_board_player_stats",
    "trc_board_social_events",
    "trc_board_disputes",
    "trc_game_room_rentals",
    "trc_game_private_room_requests",
  ]) {
    await rejects(() => c.query(`select * from public.${t}`), /permission denied/);
  }
  await rejects(() => c.query("select public.trc_board_post('{}'::jsonb)"), /permission denied|owner or service role/);
  await rejects(() => c.query("select public.trc_board_take_room_seat($1,$2,$3,'x',1500,'h')", [roomId, D, M(99)]), /permission denied|service role/);
  await rejects(() => c.query("select public.trc_board_claim_queue('x',2,$1)", [claimId]), /permission denied|service role/);
  await rejects(() => c.query("select public.trc_board_commit_match($1,1,'{}'::jsonb,'{}'::jsonb)", [matchId]), /permission denied|service role/);
  await rejects(() => c.query("select public.trc_board_record_result('[]'::jsonb)"), /permission denied|service role/);
  await rejects(() => c.query("select public.trc_game_room_rent_hold('scrabble', $1, $2, 24)", [M(80), A]), /permission denied/);
  await rejects(() => c.query("select public.trc_game_room_rent_settle('scrabble', $1)", [M(80)]), /permission denied/);
  await rejects(() => c.query("select public.trc_game_room_rent_refund('checkers', $1)", [M(81)]), /permission denied/);

  await c.query("reset role");
  await service();

  await c.query("rollback");
  console.log("board-games-migration: all checks passed");
} catch (err) {
  await c.query("rollback").catch(() => {});
  console.error(err);
  process.exitCode = 1;
} finally {
  await c.end();
}
