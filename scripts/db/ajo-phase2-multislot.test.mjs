// Phase 2 TRC Ajo / Isusu Multi-Slot, KYC Precedence, Flexibility Overlay,
// Africa/Lagos Payout Sweep, Distinct-Account Trust Metrics, and Legacy Compatibility Harness.
// Refuses non-loopback DBs.
import assert from "node:assert/strict";
import pg from "pg";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
if (!["localhost", "127.0.0.1", "::1"].includes(new URL(url).hostname)) {
  throw new Error("refusing non-loopback database");
}

const c = new pg.Client({ connectionString: url });
await c.connect();

const u = (n) => {
  const h = Number(n).toString(16).padStart(8, "0");
  return `${h}-${h.slice(0, 4)}-4${h.slice(1, 4)}-8${h.slice(2, 5)}-${h}${h.slice(0, 4)}`;
};
const [u1, u2, u3, u4] = [101, 102, 103, 104].map(u);
const w = (uid) => `user:${uid}:trc_coin`;
const ESC = "platform:trc_coin:ajo_escrow";
const FEE = "platform:trc_coin:fee";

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

const rejects = async (fn, rx) => {
  await c.query("savepoint p2_expected_rejection");
  let caught = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  if (caught) {
    await c.query("rollback to savepoint p2_expected_rejection");
  }
  await c.query("release savepoint p2_expected_rejection");
  assert.ok(caught, "expected SQL rejection");
  if (rx) assert.match(String(caught.message || caught), rx);
};

try {
  await c.query("begin");
  await setClaims({ role: "service_role" });

  // Seed users & wallets
  for (const uid of [u1, u2, u3, u4]) {
    const idx = uid.slice(0, 8);
    await c.query(
      `insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`,
      [uid, `p2_${idx}@trc.test`]
    );
    await c.query(
      `insert into public.profiles (id, username, display_name, role, is_verified)
       values ($1, $2, $3, 'member', true) on conflict (id) do update set is_verified = true`,
      [uid, `p2_${idx}`, `Member ${idx}`]
    );
    await c.query(`select public.trc_coin_ensure_member_classifications($1)`, [uid]);
    await c.query(
      `update public.trc_coin_balance_projections p set balance = 500000
       from public.trc_coin_accounts a where p.account_id = a.id and a.code = $1`,
      [w(uid)]
    );
  }

  // Enable live financials inside disposable test transaction only
  await c.query(`update public.trc_ajo_settings set enabled = true, live_financials_enabled = true where id = 1`);

  // 1. Connections-first KYC precedence & cycle lock rejection
  // Give u2 a newer 'rejected' Connections decision despite profiles.is_verified = true
  // and ajo_verification_references = VERIFIED.
  await c.query(
    `insert into public.ajo_verification_references (user_id, status, source, liveness_verified, bvn_nin_attested, verified_at)
     values ($1, 'VERIFIED', 'TRC_ADMIN', true, true, now() - interval '2 days')
     on conflict (user_id) do update set status = 'VERIFIED'`,
    [u2]
  );
  await c.query(
    `insert into public.connections_verification_records (user_id, provider, status, created_at)
     values ($1, 'didit', 'rejected', now() - interval '1 hour')`,
    [u2]
  );
  const kycRejected = (
    await c.query(`select private.ajo_is_account_verified($1, now()) as ok`, [u2])
  ).rows[0].ok;
  assert.equal(kycRejected, false, "newer rejected Connections record must override older profile/ajo verification");

  // Create a 3-slot room (monthly, anchored Jan 31, 2027 14:37 Lagos = 13:37Z)
  const room1 = (
    await c.query(
      `select public.trc_ajo_create_room_with_cycle(
        'TRC-P2-MULTI', 'Phase 2 Multi-Slot Circle', 'Test', 'monthly_savers', 'new_room',
        10000, 'monthly', 3, 24, false, $1, true, '{}'::text[], null, null, 'amber', 'Monthly'
      ) as r`,
      [u1]
    )
  ).rows[0].r;

  // u2 rejected at join because Connections-first KYC is rejected
  const u2Blocked = (
    await c.query(
      `select public.trc_ajo_join_reserve_slot($1, $2, true, 'p2-u2-blocked', 'ent', '2027-01-31T13:37:00Z'::timestamptz) as r`,
      [room1.room_id, u2]
    )
  ).rows[0].r;
  assert.equal(u2Blocked.ok, false);
  assert.equal(u2Blocked.code, "VERIFICATION_REQUIRED");

  // 2. One account (u1) reserves slot #1, retries with SAME key (idempotent replay),
  //    then reserves slot #2 with a NEW key, then cancels slot #1 by exact reservationId!
  const u1BalStart = await balance(w(u1));
  const j1 = (
    await c.query(
      `select public.trc_ajo_join_reserve_slot($1, $2, true, 'p2-u1-slot-1', 'e1', '2027-01-31T13:37:00Z'::timestamptz) as r`,
      [room1.room_id, u1]
    )
  ).rows[0].r;
  assert.equal(j1.ok, true);
  assert.equal(j1.replayed, false);
  assert.ok(j1.slot_id);
  assert.equal(await balance(w(u1)), u1BalStart - 10000);

  // Exact retry returns original reservation & slot, zero extra debit
  const j1Retry = (
    await c.query(
      `select public.trc_ajo_join_reserve_slot($1, $2, true, 'p2-u1-slot-1', 'e1', '2027-01-31T13:37:00Z'::timestamptz) as r`,
      [room1.room_id, u1]
    )
  ).rows[0].r;
  assert.equal(j1Retry.ok, true);
  assert.equal(j1Retry.replayed, true);
  assert.equal(j1Retry.reservation_id, j1.reservation_id);
  assert.equal(j1Retry.slot_id, j1.slot_id);
  assert.equal(await balance(w(u1)), u1BalStart - 10000);

  // Deliberate second reservation with fresh key creates a second independent slot
  const j2 = (
    await c.query(
      `select public.trc_ajo_join_reserve_slot($1, $2, true, 'p2-u1-slot-2', 'e2', '2027-01-31T13:37:00Z'::timestamptz) as r`,
      [room1.room_id, u1]
    )
  ).rows[0].r;
  assert.equal(j2.ok, true);
  assert.equal(j2.replayed, false);
  assert.notEqual(j2.slot_id, j1.slot_id);
  assert.equal(await balance(w(u1)), u1BalStart - 20000);

  // Exact-slot cancellation: cancel ONLY slot #1; slot #2 stays intact!
  const cancelMissing = (
    await c.query(
      `select public.trc_ajo_cancel_slot_reservation($1, $2, null, null, 'cancel-missing', '2027-01-31T13:38:00Z'::timestamptz) as r`,
      [room1.room_id, u1]
    )
  ).rows[0].r;
  assert.equal(cancelMissing.ok, false);
  assert.equal(cancelMissing.code, "SLOT_OR_RESERVATION_ID_REQUIRED");

  const cancel1 = (
    await c.query(
      `select public.trc_ajo_cancel_slot_reservation($1, $2, $3, null, 'cancel-slot-1', '2027-01-31T13:38:00Z'::timestamptz) as r`,
      [room1.room_id, u1, j1.reservation_id]
    )
  ).rows[0].r;
  assert.equal(cancel1.ok, true);
  assert.equal(Number(cancel1.released_trc), 10000);
  assert.equal(await balance(w(u1)), u1BalStart - 10000);

  // Re-reserve slot #1b for u1, then test cycle-lock rejection when an existing slot owner's KYC is revoked before lock!
  const j1b = (
    await c.query(
      `select public.trc_ajo_join_reserve_slot($1, $2, true, 'p2-u1-slot-1b', 'e1b', '2027-01-31T01:39:00Z'::timestamptz) as r`,
      [room1.room_id, u1]
    )
  ).rows[0].r;
  assert.equal(j1b.ok, true);

  // Verify u2 via newer Connections record, let u2 join as 3rd slot, while revoking u1's Connections KYC right before lock!
  await c.query(
    `insert into public.connections_verification_records (user_id, provider, status, created_at)
     values ($1, 'didit', 'verified', now())`,
    [u2]
  );
  await c.query(
    `insert into public.connections_verification_records (user_id, provider, status, created_at)
     values ($1, 'didit', 'rejected', now())`,
    [u1]
  );

  const j3BlockedLock = (
    await c.query(
      `select public.trc_ajo_join_reserve_slot($1, $2, true, 'p2-u2-slot-3', 'e3', '2027-01-31T01:50:00Z'::timestamptz) as r`,
      [room1.room_id, u2]
    )
  ).rows[0].r;
  assert.equal(j3BlockedLock.ok, true);
  assert.equal(j3BlockedLock.lock_result.locked, false);
  assert.equal(j3BlockedLock.lock_result.code, "UNVERIFIED_SLOT_OWNER");
  assert.deepEqual(j3BlockedLock.lock_result.unverified_user_ids, [u1]);

  // Restore u1's Connections verification and lock cycle cleanly at 2027-01-31 02:50 Lagos (01:50Z)
  await c.query(
    `insert into public.connections_verification_records (user_id, provider, status, created_at)
     values ($1, 'didit', 'verified', now() + interval '1 second')`,
    [u1]
  );
  const lockOk = (
    await c.query(
      `select public.trc_ajo_lock_cycle_slot($1, 'lock-entropy', '2027-01-31T01:40:00Z'::timestamptz) as r`,
      [room1.cycle_id]
    )
  ).rows[0].r;
  assert.equal(lockOk.ok, true);
  assert.equal(lockOk.locked, true);
  assert.equal(lockOk.ordered_slot_ids.length, 3);

  // Lock occurred at 02:50 Africa/Lagos, inside the final 15-minute safety buffer before the 03:00 payout cutoff.
  // Defer every payout turn by one monthly period while retaining Jan 31 as
  // the original anchor: Feb 28 -> Mar 31 -> Apr 30 (2027 non-leap year).
  const ents = (
    await c.query(
      `select * from public.ajo_payout_entitlements where cycle_id = $1 order by original_turn asc`,
      [room1.cycle_id]
    )
  ).rows;
  assert.equal(ents.length, 3);
  assert.equal(ents[0].due_local_date.toISOString().slice(0, 10), "2027-02-28");
  assert.equal(ents[1].due_local_date.toISOString().slice(0, 10), "2027-03-31");
  assert.equal(ents[2].due_local_date.toISOString().slice(0, 10), "2027-04-30");

  // Snapshot original rotation proof (must NEVER change after swaps/deferrals/rescue!)
  const origRotations = (
    await c.query(
      `select turn_number, slot_id, user_id from public.ajo_payout_rotations where cycle_id = $1 order by turn_number`,
      [room1.cycle_id]
    )
  ).rows;

  // Verify active_rooms_count counted ONCE per distinct account (u1 owns 2 slots -> active_rooms_count = 1!)
  const u1ActiveRooms = (
    await c.query(`select active_rooms_count from public.ajo_trust_metrics where user_id = $1`, [u1])
  ).rows[0].active_rooms_count;
  assert.equal(Number(u1ActiveRooms), 1, "active_rooms_count must count distinct accounts, not slots");

  // 3. Voluntary 1:1 Swap between u1's two slots (same-owner swap requires per-slot consent!)
  const u1Slots = ents.filter((e) => e.recipient_user_id === u1);
  assert.equal(u1Slots.length, 2);
  const swapOffer = (
    await c.query(
      `insert into public.ajo_turn_swap_offers
       (room_id, cycle_id, proposer_user_id, proposer_slot_id, target_user_id, target_slot_id,
        proposer_round, target_round, status, agreed_by_user_ids, agreed_slot_ids)
       values ($1, $2, $3, $4, $3, $5, $6, $7, 'PENDING', array[$3]::uuid[], array[$4]::uuid[])
       returning id`,
      [
        room1.room_id,
        room1.cycle_id,
        u1,
        u1Slots[0].slot_id,
        u1Slots[1].slot_id,
        u1Slots[0].effective_turn,
        u1Slots[1].effective_turn,
      ]
    )
  ).rows[0];
  // First consent on already-consented slot does NOT execute; consenting the second slot executes!
  const swapStep1 = (
    await c.query(`select public.trc_ajo_execute_slot_swap($1, $2, $3, now()) as r`, [
      swapOffer.id,
      u1,
      u1Slots[0].slot_id,
    ])
  ).rows[0].r;
  assert.equal(swapStep1.executed, false);

  const swapStep2 = (
    await c.query(`select public.trc_ajo_execute_slot_swap($1, $2, $3, now()) as r`, [
      swapOffer.id,
      u1,
      u1Slots[1].slot_id,
    ])
  ).rows[0].r;
  assert.equal(swapStep2.ok, true);
  assert.equal(swapStep2.executed, true);

  // 4. Voluntary Multi-Way Swap across all 3 slots
  const curEnts = (
    await c.query(
      `select * from public.ajo_payout_entitlements where cycle_id = $1 order by effective_turn asc`,
      [room1.cycle_id]
    )
  ).rows;
  const legs = [
    { userId: curEnts[0].recipient_user_id, slotId: curEnts[0].slot_id, fromRound: 1, toRound: 2 },
    { userId: curEnts[1].recipient_user_id, slotId: curEnts[1].slot_id, fromRound: 2, toRound: 3 },
    { userId: curEnts[2].recipient_user_id, slotId: curEnts[2].slot_id, fromRound: 3, toRound: 1 },
  ];
  const mswap = (
    await c.query(
      `insert into public.ajo_multiway_swaps
       (room_id, cycle_id, initiator_user_id, legs, required_user_ids, accepted_user_ids, required_slot_ids, accepted_slot_ids, status)
       values ($1, $2, $3, $4::jsonb, $5::uuid[], array[$3]::uuid[], $6::uuid[], array[$7]::uuid[], 'PENDING')
       returning id`,
      [
        room1.room_id,
        room1.cycle_id,
        legs[0].userId,
        JSON.stringify(legs),
        legs.map((l) => l.userId),
        legs.map((l) => l.slotId),
        legs[0].slotId,
      ]
    )
  ).rows[0];
  await c.query(`select public.trc_ajo_execute_slot_multiway_swap($1, $2, $3, now())`, [
    mswap.id,
    legs[1].userId,
    legs[1].slotId,
  ]);
  const mswapFinal = (
    await c.query(`select public.trc_ajo_execute_slot_multiway_swap($1, $2, $3, now()) as r`, [
      mswap.id,
      legs[2].userId,
      legs[2].slotId,
    ])
  ).rows[0].r;
  assert.equal(mswapFinal.ok, true);
  assert.equal(mswapFinal.executed, true);

  // 5. Voluntary Payout Sharing (Ajo Flex) on exact slot entitlements
  const afterM = (
    await c.query(
      `select * from public.ajo_payout_entitlements where cycle_id = $1 order by effective_turn asc`,
      [room1.cycle_id]
    )
  ).rows;
  const u1Ent = afterM.find((e) => e.recipient_user_id === u1);
  const u2Ent = afterM.find((e) => e.recipient_user_id === u2);
  const flexOffer = (
    await c.query(
      `insert into public.ajo_payout_share_offers
       (room_id, cycle_id, proposer_user_id, proposer_slot_id, partner_user_id, partner_slot_id,
        proposer_round, partner_round, mode, proposer_round_share_pct, status)
       values ($1, $2, $3, $4, $5, $6, $7, $8, 'ONE_SIDED_SHARE', 25, 'PENDING')
       returning id`,
      [
        room1.room_id,
        room1.cycle_id,
        u1,
        u1Ent.slot_id,
        u2,
        u2Ent.slot_id,
        u1Ent.effective_turn,
        u2Ent.effective_turn,
      ]
    )
  ).rows[0];
  const flexRes = (
    await c.query(`select public.trc_ajo_accept_slot_flex($1, $2, now()) as r`, [flexOffer.id, u2])
  ).rows[0].r;
  assert.equal(flexRes.ok, true);
  assert.equal(flexRes.accepted, true);

  // 6. Direct Voluntary Deferral: move an earlier u1 slot onto turn #3 so TWO slots share turn #3 and date 2027-03-31!
  const earlierU1 = afterM.find((e) => e.recipient_user_id === u1 && e.effective_turn < 3);
  const defRow = (
    await c.query(
      `insert into public.ajo_deferral_requests
       (room_id, cycle_id, requester_user_id, requester_slot_id, current_round, preferred_target_round, status)
       values ($1, $2, $3, $4, $5, 3, 'OPEN_FOR_VOLUNTEERS')
       returning id`,
      [room1.room_id, room1.cycle_id, u1, earlierU1.slot_id, earlierU1.effective_turn]
    )
  ).rows[0];
  const defRes = (
    await c.query(`select public.trc_ajo_accept_slot_deferral($1, null, null, 3, now()) as r`, [
      defRow.id,
    ])
  ).rows[0].r;
  assert.equal(defRes.ok, true);
  assert.equal(defRes.target_turn, 3);

  const turn3Ents = (
    await c.query(
      `select * from public.ajo_payout_entitlements where cycle_id = $1 and effective_turn = 3`,
      [room1.cycle_id]
    )
  ).rows;
  assert.equal(turn3Ents.length, 2, "two slots must share effective_turn = 3 and due_local_date = 2027-03-31");

  // 7. Rescue transfer of u2's slot INTO u1 (who ALREADY owns 2 slots in this cycle!)
  const u2RescueSlot = (
    await c.query(
      `select * from public.ajo_payout_entitlements where cycle_id = $1 and recipient_user_id = $2 limit 1`,
      [room1.cycle_id, u2]
    )
  ).rows[0];
  const rescueLst = (
    await c.query(
      `insert into public.ajo_rescue_seat_listings
       (room_id, cycle_id, slot_id, outgoing_user_id, current_turn, contributions_paid_so_far_trc,
        future_contributions_remaining_trc, asked_settlement_trc, payout_entitlement_trc,
        status, proposed_to_user_id, incoming_accepted, outgoing_accepted)
       values ($1, $2, $3, $4, $5, 10000, 20000, 8000, 30000, 'BOTH_ACCEPTED', $6, true, true)
       returning id`,
      [room1.room_id, room1.cycle_id, u2RescueSlot.slot_id, u2, u2RescueSlot.effective_turn, u1]
    )
  ).rows[0];
  const rescueRes = (
    await c.query(
      `select public.trc_ajo_execute_slot_rescue_transfer($1, 'rescue-into-existing-owner', now()) as r`,
      [rescueLst.id]
    )
  ).rows[0].r;
  assert.equal(rescueRes.ok, true, "rescue into an account that already owns slots must succeed");
  assert.equal(rescueRes.slot_id, u2RescueSlot.slot_id);

  // Verify original rotation proof remained 100% immutable!
  const afterRotations = (
    await c.query(
      `select turn_number, slot_id, user_id from public.ajo_payout_rotations where cycle_id = $1 order by turn_number`,
      [room1.cycle_id]
    )
  ).rows;
  assert.deepEqual(afterRotations, origRotations, "original rotation proof must never mutate");

  // Verify append-only overlay audit events recorded (swap, multiway, flex, deferral, rescue = 5)
  const overlayCount = Number(
    (
      await c.query(`select count(*) as cnt from public.ajo_slot_overlay_events where cycle_id = $1`, [
        room1.cycle_id,
      ])
    ).rows[0].cnt
  );
  assert.equal(overlayCount, 5);

  // 8. Independent slot contribution collection for rounds 2 and 3
  const unpaidObs = (
    await c.query(
      `select id, idempotency_key from public.ajo_contribution_obligations
       where cycle_id = $1 and status <> 'PAID' order by round_number, slot_id`,
      [room1.cycle_id]
    )
  ).rows;
  assert.equal(unpaidObs.length, 6, "3 slots x 2 remaining rounds = 6 independent obligations");
  for (const ob of unpaidObs) {
    const col = (
      await c.query(
        `select public.trc_ajo_collect_slot_obligation($1, $2, true, '2027-03-31T00:05:00+01:00'::timestamptz) as r`,
        [ob.id, ob.idempotency_key]
      )
    ).rows[0].r;
    assert.equal(col.ok, true);
  }

  // 9. Payout release window enforcement + idempotent sweep + missed-window detection
  // All 3 entitlements: 1 on Feb 28 (or Jan 31) and 2 on Mar 31 (same owner u1!)
  // Test BEFORE window (2027-03-30 23:59 Lagos) -> cannot release Mar 31 entitlements
  const turn3Id = turn3Ents[0].id;
  const beforeWin = (
    await c.query(
      `select public.trc_ajo_release_payout_entitlement($1, null, 'early-try', '2027-03-30T23:59:00+01:00'::timestamptz, false, null) as r`,
      [turn3Id]
    )
  ).rows[0].r;
  assert.equal(beforeWin.ok, false);
  assert.equal(beforeWin.code, "PAYOUT_WINDOW_NOT_OPEN");

  // Test AFTER window (2027-03-31 03:01 Lagos) -> rejected unless explicit late recovery, AND sweep detects MISSED_WINDOW!
  const afterWin = (
    await c.query(
      `select public.trc_ajo_release_payout_entitlement($1, null, 'late-try', '2027-03-31T03:01:00+01:00'::timestamptz, false, null) as r`,
      [turn3Id]
    )
  ).rows[0].r;
  assert.equal(afterWin.ok, false);
  assert.equal(afterWin.code, "PAYOUT_WINDOW_MISSED");

  // Test IN WINDOW [00:00, 03:00) Africa/Lagos on 2027-03-31 01:15+01:00:
  // Sweep releases BOTH same-owner Mar 31 entitlements and detects the earlier missed window!
  const u1BeforeSweep = await balance(w(u1));
  const sweep1 = (
    await c.query(
      `select public.trc_ajo_sweep_due_payouts('2027-03-31T01:15:00+01:00'::timestamptz, false, null) as r`
    )
  ).rows[0].r;
  assert.equal(sweep1.ok, true);
  assert.equal(sweep1.entitlements_released, 2, "both same-date entitlements released in window");
  assert.ok(sweep1.missed_windows_detected >= 1, "earlier missed window detected");

  // Re-running sweep MUST NOT double-credit!
  const u1AfterSweep1 = await balance(w(u1));
  assert.ok(u1AfterSweep1 > u1BeforeSweep);
  const sweep2 = (
    await c.query(
      `select public.trc_ajo_sweep_due_payouts('2027-03-31T01:20:00+01:00'::timestamptz, false, null) as r`
    )
  ).rows[0].r;
  assert.equal(sweep2.entitlements_released, 0);
  assert.equal(await balance(w(u1)), u1AfterSweep1, "retry must never double-credit");

  // Audited late recovery releases the remaining earlier entitlement and completes the cycle!
  const sweepLate = (
    await c.query(
      `select public.trc_ajo_sweep_due_payouts('2027-03-31T01:25:00+01:00'::timestamptz, true, 'OPS_APPROVED_LATE_RECOVERY') as r`
    )
  ).rows[0].r;
  assert.equal(sweepLate.ok, true);
  assert.equal(sweepLate.entitlements_released, 1);

  // Verify trust metrics counted completed cycle ONCE for u1 even though u1 owned all 3 slots!
  const u1Metrics = (
    await c.query(
      `select completed_clean_cycles, ajo_stars from public.ajo_trust_metrics where user_id = $1`,
      [u1]
    )
  ).rows[0];
  assert.equal(Number(u1Metrics.completed_clean_cycles), 1, "completed_clean_cycles must count once per distinct account");
  assert.equal(Number(u1Metrics.ajo_stars), 1);

  // 10. Legacy-cycle compatibility: old trc_ajo_join_reserve_seat + trc_ajo_release_payout still work!
  const legRoom = (
    await c.query(
      `select public.trc_ajo_create_room_with_cycle(
        'TRC-P2-LEG', 'Legacy Compat Room', 'Legacy', 'weekly_savers', 'new_room',
        5000, 'weekly', 3, 24, false, $1, true, '{}'::text[], null, null, 'amber', 'Weekly'
      ) as r`,
      [u3]
    )
  ).rows[0].r;
  const leg1 = (
    await c.query(`select public.trc_ajo_join_reserve_seat($1, $2, true, 'leg-compat-1', 'e1', now()) as r`, [
      legRoom.room_id,
      u3,
    ])
  ).rows[0].r;
  const leg2 = (
    await c.query(`select public.trc_ajo_join_reserve_seat($1, $2, true, 'leg-compat-2', 'e2', now()) as r`, [
      legRoom.room_id,
      u4,
    ])
  ).rows[0].r;
  const leg3 = (
    await c.query(`select public.trc_ajo_join_reserve_seat($1, $2, true, 'leg-compat-3', 'e3', now()) as r`, [
      legRoom.room_id,
      u2,
    ])
  ).rows[0].r;
  assert.equal(leg1.ok, true);
  assert.equal(leg2.ok, true);
  assert.equal(leg3.ok, true);
  assert.equal(leg3.lock_result.locked, true);
  const legRel = (
    await c.query(`select public.trc_ajo_release_payout($1, 1, 'leg-rel-1', now()) as r`, [
      legRoom.cycle_id,
    ])
  ).rows[0].r;
  assert.equal(legRel.ok, true);

  // 11. Security / permissions: authenticated user cannot call slot financial RPCs directly
  await c.query("set local role authenticated");
  await setClaims({ role: "authenticated", sub: u1 });
  await rejects(
    () => c.query(`select public.trc_ajo_sweep_due_payouts(now(), false, null)`),
    /permission denied|service role required/i
  );
  await rejects(
    () => c.query(`select public.trc_ajo_join_reserve_slot($1, $2, true, 'unauth-slot', '', now())`, [room1.room_id, u1]),
    /permission denied|service role required/i
  );
  await c.query("reset role");

  await c.query("rollback");
  console.log("PASS: TRC Ajo Phase 2 multi-slot, KYC, overlays, Lagos payout sweep, trust metrics, legacy compat & security assertions");
} finally {
  await c.end();
}
