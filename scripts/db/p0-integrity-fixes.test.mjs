// End-to-end Postgres verification for migration 20261270 (P0/P1 integrity, security, realtime fixes)
// Runs ONLY against a FRESH disposable local replay database!
// Usage: TRC_TEST_DATABASE_URL=postgresql://trc@127.0.0.1:55432/trc_p0 node scripts/db/p0-integrity-fixes.test.mjs
import pg from "pg";
import { randomUUID } from "node:crypto";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
const host = new URL(url).hostname;
if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
  throw new Error("refusing non-loopback database");
}

const admin = new pg.Client({ connectionString: url });
await admin.connect();

const results = [];
function pass(name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  -- ${detail}`);
}

async function runAsAuth(userId, fn) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("set local role authenticated");
    await c.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    await c.query("select set_config('request.jwt.claim.role', 'authenticated', true)");
    await c.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (err) {
    await c.query("rollback").catch(() => {});
    throw err;
  } finally {
    await c.end();
  }
}

async function makeUser(label, role = "member") {
  const id = randomUUID();
  const email = `${label}-${id}@test.invalid`;
  const username = `${label}_${id.slice(0, 8)}`;
  const metadata = JSON.stringify({ username, display_name: label });
  const platformId = (
    await admin.query("select public.trc_official_platform_profile_id() as id")
  ).rows[0]?.id;

  if (role === "mumcy_imisi" && !platformId) {
    // Bootstrap the first official profile in a clean replay. The normal auth.users
    // trigger creates a member profile first, whose mandatory follow needs an
    // already-configured official account. Skip auth triggers for this one fixture,
    // then create the official profile as service_role so its own follow is skipped.
    await admin.query("set session_replication_role = replica");
    try {
      await admin.query(
        "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)",
        [id, email, metadata]
      );
    } finally {
      await admin.query("set session_replication_role = origin");
    }
    await admin.query("select set_config('request.jwt.claim.role', 'service_role', false)");
    try {
      await admin.query(
        "insert into public.profiles (id, username, display_name, role) values ($1, $2, $3, $4)",
        [id, username, label, role]
      );
    } finally {
      await admin.query("select set_config('request.jwt.claim.role', '', false)");
    }
  } else {
    // handle_new_auth_user creates the corresponding member profile using metadata.
    await admin.query(
      "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)",
      [id, email, metadata]
    );
  }

  // Ensure the profile exists whether the auth trigger was enabled in the fixture
  // database or the first-platform bootstrap deliberately skipped it.
  await admin.query(
    "insert into public.profiles (id, username, display_name, role) values ($1, $2, $3, $4) on conflict (id) do nothing",
    [id, username, label, role]
  );
  await admin.query(
    "insert into public.trc_account_age_attestations (user_id,date_of_birth,adult_declaration_at,status,source,verification_status,attested_at,locked_at,legacy_sources) values ($1,null,now(),'attested','self_declared','self_declared',now(),now(),jsonb_build_object('declaration_type','18_plus_clickthrough'))",
    [id]
  );
  await admin.query("select public.trc_coin_ensure_member_classifications($1::uuid)", [id]);
  return id;
}

async function postFromTreasury(destCode, amount, reason = "test_seed") {
  const key = `seed-${randomUUID()}`;
  const res = await admin.query(
    `with s as (
       select set_config('request.jwt.claim.role', 'service_role', true)
     )
     select public.trc_coin_post_transaction($1::jsonb) as res from s`,
    [
      JSON.stringify({
        idempotency_key: key,
        reference: `SEED-${key.slice(0, 18)}`,
        reason,
        source_tag: "test_fixture",
        postings: [
          { account_code: "platform:trc_coin:treasury", amount: -amount },
          { account_code: destCode, amount },
        ],
      }),
    ]
  );
  return res.rows[0].res;
}

async function getBalance(code) {
  const r = await admin.query(
    `select coalesce(p.balance, 0)::numeric as b
     from public.trc_coin_accounts a
     join public.trc_coin_balance_projections p on p.account_id = a.id
     where a.code = $1`,
    [code]
  );
  return Number(r.rows[0]?.b ?? 0);
}

try {
  // 0. Ensure owner (mumcy_imisi) & establish double-entry opening inventory
  let ownerId = (
    await admin.query("select id from public.profiles where role = 'mumcy_imisi' limit 1")
  ).rows[0]?.id;
  if (!ownerId) {
    ownerId = await makeUser("mumcy_owner", "mumcy_imisi");
  }

  const existingOpen = await admin.query(
    "select quantity from public.trc_coin_opening_inventory where id = 'trc'"
  );
  if (existingOpen.rowCount === 0) {
    await runAsAuth(ownerId, (c) =>
      c.query("select public.trc_coin_approve_opening_inventory(1000000, 'P0 test opening', $1)", [
        `open-${randomUUID()}`,
      ])
    );
  }

  // ---------------------------------------------------------------------------
  // Test 1: D1 — P2P user_sells uses withdrawable_prize & expires back to it
  // ---------------------------------------------------------------------------
  const traderId = await makeUser("trader");
  await admin.query("select public.trc_coin_ensure_user_accounts($1::uuid, true)", [traderId]);
  const traderProfile = (
    await admin.query(
      `insert into public.trc_trader_profiles
         (user_id, legal_name, username, nationality, country_of_operation, status, payment_methods, contact_json, settlement_json)
       values ($1, 'Secret Legal Name', $2, 'Nigeria', 'Nigeria', 'approved', '["bank_transfer"]', '{"phone":"+234000000"}', '{"acct":"12345","whatsapp_number":"+2348012345678"}')
       returning id`,
      [traderId, `trader_${traderId.slice(0, 8)}`]
    )
  ).rows[0];
  const buyOffer = (
    await admin.query(
      `insert into public.trc_trader_offers
         (trader_profile_id, trader_user_id, side, asset_unit, rate_ngn, buy_capacity, min_qty, payment_methods, status, payment_window_minutes)
       values ($1, $2, 'buy', 'trc_coin', 1000, 200, 1, '["bank_transfer"]', 'active', 15)
       returning id`,
      [traderProfile.id, traderId]
    )
  ).rows[0];

  const sellerId = await makeUser("seller");
  await postFromTreasury(`user:${sellerId}:trc_coin`, 50, "ordinary_seed");

  let ordOnlyErr = "";
  try {
    await runAsAuth(sellerId, (c) =>
      c.query("select public.trc_p2p_create_order($1::uuid, 10, 1000, $2, 'bank_transfer', $3::jsonb)", [
        buyOffer.id,
        `p2p-ord-fail-${randomUUID()}`,
        JSON.stringify({ whatsapp_number: "+2348011111111" }),
      ])
    );
  } catch (e) {
    ordOnlyErr = e.message;
  }
  pass(
    "D1.1 user_sells rejects Ordinary-only seller",
    ordOnlyErr.includes("withdrawable_prize") || ordOnlyErr.includes("insufficient balance"),
    `error="${ordOnlyErr}"`
  );

  await postFromTreasury(`user:${sellerId}:trc_coin:withdrawable_prize`, 25, "prize_seed");
  const sellOrder = (
    await runAsAuth(sellerId, (c) =>
      c.query("select (public.trc_p2p_create_order($1::uuid, 10, 1000, $2, 'bank_transfer', $3::jsonb)).* ", [
        buyOffer.id,
        `p2p-prize-ok-${randomUUID()}`,
        JSON.stringify({ whatsapp_number: "+2348011111111" }),
      ])
    )
  ).rows[0];

  const prizeAfterLock = await getBalance(`user:${sellerId}:trc_coin:withdrawable_prize`);
  const ordAfterLock = await getBalance(`user:${sellerId}:trc_coin`);
  const escrowAfterLock = await getBalance(`user:${sellerId}:trc_coin:escrow`);
  pass(
    "D1.2 user_sells locks withdrawable_prize (15 left) and leaves Ordinary (50) untouched",
    prizeAfterLock === 15 && ordAfterLock === 50 && escrowAfterLock === 10,
    `prize=${prizeAfterLock}, ord=${ordAfterLock}, escrow=${escrowAfterLock}`
  );

  await admin.query(
    "update public.trc_p2p_orders set payment_window_expires_at = now() - interval '2 minutes' where id = $1",
    [sellOrder.id]
  );
  await admin.query("select set_config('request.jwt.claim.role', 'service_role', false)");
  await admin.query("select public.trc_p2p_expire_order($1::uuid)", [sellOrder.id]);

  const prizeAfterExpire = await getBalance(`user:${sellerId}:trc_coin:withdrawable_prize`);
  const ordAfterExpire = await getBalance(`user:${sellerId}:trc_coin`);
  const escrowAfterExpire = await getBalance(`user:${sellerId}:trc_coin:escrow`);
  pass(
    "D1.3 trc_p2p_expire_order refunds back to withdrawable_prize (25)",
    prizeAfterExpire === 25 && ordAfterExpire === 50 && escrowAfterExpire === 0,
    `prize=${prizeAfterExpire}, ord=${ordAfterExpire}, escrow=${escrowAfterExpire}`
  );

  // ---------------------------------------------------------------------------
  // Test 2: D7 + D2 — fund promotional_allocation, daily claim, reconcile_supply
  // ---------------------------------------------------------------------------
  await runAsAuth(ownerId, (c) =>
    c.query("select public.trc_coin_fund_promotional_allocation(500, $1, 'initial pool')", [
      `promo-fund-${randomUUID()}`,
    ])
  );
  const buyerId = await makeUser("raffle_buyer");
  await runAsAuth(buyerId, (c) => c.query("select public.trc_claim_daily_promotional()"));
  const buyerPromo = await getBalance(`user:${buyerId}:trc_coin:promotional`);
  pass("D7 daily 5 TRC promo claim succeeds after owner fund", buyerPromo === 5, `promo=${buyerPromo}`);

  // ---------------------------------------------------------------------------
  // Test 3 & 4: D3 + D4 — generator audience_scope, fee freeze timing, 4-bug cancel cluster
  // ---------------------------------------------------------------------------
  await admin.query(
    "update public.trc_raffle_templates set audience_scope = 'subscribers_only' where weekday = 1"
  );
  await admin.query("select set_config('request.jwt.claim.role', 'service_role', false)");
  await admin.query(
    "select public.trc_raffle_generate_weekly_instances((timezone('Africa/Lagos', now()))::date + 21, 7)"
  );

  const subDraw = (
    await admin.query(
      `select audience_scope, fee_frozen_at from public.trc_raffle_draws
       where weekday = 1 and draw_at > now() order by draw_at desc limit 1`
    )
  ).rows[0];
  pass(
    "D3.1 generator copies audience_scope & does NOT freeze fee on generation",
    subDraw?.audience_scope === "subscribers_only" && subDraw?.fee_frozen_at === null,
    `audience=${subDraw?.audience_scope}, fee_frozen_at=${subDraw?.fee_frozen_at}`
  );

  // Pick a newly generated unfrozen non-subscribers draw with draw_at in future
  const targetDraw = (
    await admin.query(
      `select * from public.trc_raffle_draws
       where audience_scope = 'all'
         and draw_at > now() + interval '2 hours'
         and status in ('scheduled', 'open')
         and fee_frozen_at is null
       order by draw_at desc limit 1`
    )
  ).rows[0];
  if (!targetDraw) throw new Error("expected unfrozen generated draw with audience_scope='all'");
  const price = Number(targetDraw.ticket_price);

  // Sponsor BEFORE ticket #1 (company + personal gifter) should keep fee unfrozen
  const sponsorOwnerId = ownerId;
  const sponsor = (
    await runAsAuth(sponsorOwnerId, (c) =>
      c.query(
        `select (public.trc_sponsor_upsert($1::jsonb))->>'id' as id`,
        [JSON.stringify({ company_name: "TRC Test Sponsor Ltd", slug: `test-spon-${randomUUID().slice(0, 8)}` })]
      )
    )
  ).rows[0];
  await runAsAuth(ownerId, (c) =>
    c.query("select public.trc_company_treasury_admin_fund($1::jsonb)", [
      JSON.stringify({ sponsor_id: sponsor.id, amount: 400, idempotency_key: `comp-fund-${randomUUID()}` }),
    ])
  );
  await runAsAuth(ownerId, (c) =>
    c.query("select public.trc_raffle_sponsor_contribute($1::jsonb)", [
      JSON.stringify({
        raffle_draw_id: targetDraw.id,
        sponsor_id: sponsor.id,
        amount: 200,
        idempotency_key: `comp-spon-${randomUUID()}`,
      }),
    ])
  );

  const personalSponsorId = await makeUser("gifter_sponsor", "gifter");
  await postFromTreasury(`user:${personalSponsorId}:trc_coin`, 300, "gifter_seed");
  await runAsAuth(personalSponsorId, (c) =>
    c.query("select public.trc_raffle_sponsor_contribute($1::jsonb)", [
      JSON.stringify({
        raffle_draw_id: targetDraw.id,
        sponsor_profile_id: personalSponsorId,
        amount: 100,
        idempotency_key: `pers-spon-${randomUUID()}`,
      }),
    ])
  );

  // Check invalid fee bps, non-owner caller, valid 1500 bps BEFORE ticket #1
  let nonOwnerErr = "";
  try {
    await runAsAuth(buyerId, (c) =>
      c.query("select public.trc_raffle_set_fee_bps($1::uuid, 1500)", [targetDraw.id])
    );
  } catch (e) {
    nonOwnerErr = e.message;
  }
  let invalidBpsErr = "";
  try {
    await runAsAuth(ownerId, (c) =>
      c.query("select public.trc_raffle_set_fee_bps($1::uuid, 1200)", [targetDraw.id])
    );
  } catch (e) {
    invalidBpsErr = e.message;
  }
  await runAsAuth(ownerId, (c) =>
    c.query("select public.trc_raffle_set_fee_bps($1::uuid, 1500)", [targetDraw.id])
  );
  const afterFeeSet = (
    await admin.query("select platform_fee_bps, fee_frozen_at, fee_amount from public.trc_raffle_draws where id = $1", [
      targetDraw.id,
    ])
  ).rows[0];
  pass(
    "D3.2 owner-only 1500 bps fee set works even after pre-ticket sponsor & rejects invalid/non-owner",
    nonOwnerErr.includes("only platform owner") &&
      invalidBpsErr.includes("500, 1000, 1500, or 2000") &&
      afterFeeSet.platform_fee_bps === 1500 &&
      afterFeeSet.fee_frozen_at === null &&
      Number(afterFeeSet.fee_amount) === 45,
    `bps=${afterFeeSet.platform_fee_bps}, frozen=${afterFeeSet.fee_frozen_at}, provFee=${afterFeeSet.fee_amount}`
  );

  // Fund buyer with Ordinary and make TWO separate purchases (one mixed promo+ord, one ord-only)
  const initialBuyerOrd = price * 3;
  await postFromTreasury(`user:${buyerId}:trc_coin`, initialBuyerOrd, "buyer_seed");

  await runAsAuth(buyerId, (c) =>
    c.query("select public.trc_raffle_buy_tickets($1::uuid, 1, true, true, $2, 5)", [
      targetDraw.id,
      `buy1-${randomUUID()}`,
    ])
  );
  let postTicketFeeErr = "";
  try {
    await runAsAuth(ownerId, (c) =>
      c.query("select public.trc_raffle_set_fee_bps($1::uuid, 2000)", [targetDraw.id])
    );
  } catch (e) {
    postTicketFeeErr = e.message;
  }
  const afterTicket1 = (
    await admin.query("select fee_frozen_at, config_frozen from public.trc_raffle_draws where id = $1", [
      targetDraw.id,
    ])
  ).rows[0];
  pass(
    "D3.3 buying 1st ticket freezes fee & blocks subsequent fee edits",
    afterTicket1.fee_frozen_at !== null &&
      afterTicket1.config_frozen === true &&
      postTicketFeeErr.includes("frozen"),
    `frozen=${afterTicket1.fee_frozen_at !== null}, err="${postTicketFeeErr}"`
  );

  // Second purchase by SAME user (tests UNIQUE(reference) fix + multi-order cancel!)
  await runAsAuth(buyerId, (c) =>
    c.query("select public.trc_raffle_buy_tickets($1::uuid, 1, true, true, $2, 0)", [
      targetDraw.id,
      `buy2-${randomUUID()}`,
    ])
  );

  // Also test 0% legacy draw safety: insert synthetic purchase with 0 fee is covered by conditional leg omission; cancel live draw
  await admin.query("select set_config('request.jwt.claim.role', 'service_role', false)");
  const cancelRes = (
    await admin.query("select public.trc_raffle_cancel_refund_draw($1::uuid) as res", [targetDraw.id])
  ).rows[0].res;

  const buyerOrdAfterCancel = await getBalance(`user:${buyerId}:trc_coin`);
  const buyerPromoAfterCancel = await getBalance(`user:${buyerId}:trc_coin:promotional`);
  const compAfterCancel = await getBalance(`company:${sponsor.id}:trc_coin`);
  const gifterAfterCancel = await getBalance(`user:${personalSponsorId}:trc_coin`);
  const treasuryRefundEvent = (
    await admin.query(
      "select amount, event_type from public.trc_company_treasury_events where sponsor_id = $1 and event_type = 'raffle_sponsorship_refund'",
      [sponsor.id]
    )
  ).rows[0];
  const drawAfterCancel = (
    await admin.query(
      "select status, gross_pool, sponsorship_pool, fee_posted_amount, prize_pool from public.trc_raffle_draws where id = $1",
      [targetDraw.id]
    )
  ).rows[0];

  pass(
    "D4 cancel refunds multi-order buyer (promo->promo, ord->ord) AND refunds company+personal sponsors cleanly",
    cancelRes.status === "cancelled_refunded" &&
      cancelRes.purchases_refunded === 2 &&
      cancelRes.sponsorships_refunded === 2 &&
      buyerOrdAfterCancel === initialBuyerOrd &&
      buyerPromoAfterCancel === 5 &&
      compAfterCancel === 400 &&
      gifterAfterCancel === 300 &&
      Number(treasuryRefundEvent?.amount) === 200 &&
      Number(drawAfterCancel.gross_pool) === 0,
    `purchases=${cancelRes.purchases_refunded}, spons=${cancelRes.sponsorships_refunded}, ord=${buyerOrdAfterCancel}/${initialBuyerOrd}, promo=${buyerPromoAfterCancel}, comp=${compAfterCancel}, gifter=${gifterAfterCancel}`
  );

  const recon = (
    await runAsAuth(ownerId, (c) => c.query("select public.trc_coin_reconcile_supply() as r"))
  ).rows[0].r;
  pass(
    "D2 trc_coin_reconcile_supply reports balanced:true with all classification buckets",
    recon.balanced === true &&
      Number(recon.user_promotional_wallets) === 5 &&
      Number(recon.user_withdrawable_prize_wallets) === 25 &&
      Number(recon.promotional_allocation) === 495 &&
      Number(recon.company_sponsor_wallets) === 400 &&
      Number(recon.other_non_contra) === 0,
    JSON.stringify({
      balanced: recon.balanced,
      promo_wallets: recon.user_promotional_wallets,
      prize_wallets: recon.user_withdrawable_prize_wallets,
      promo_alloc: recon.promotional_allocation,
      company: recon.company_sponsor_wallets,
      other: recon.other_non_contra,
    })
  );

  // ---------------------------------------------------------------------------
  // Test 5: D6 — Approved trader PII hidden from ordinary member RLS; RPC works
  // ---------------------------------------------------------------------------
  const directRows = (
    await runAsAuth(buyerId, (c) => c.query("select count(*)::int as n from public.trc_trader_profiles"))
  ).rows[0].n;
  const rpcCards = (
    await runAsAuth(buyerId, (c) =>
      c.query("select * from public.trc_list_approved_trader_cards($1::uuid[])", [[traderProfile.id]])
    )
  ).rows;
  pass(
    "D6 trc_trader_profiles hides approved PII from ordinary users while safe card RPC returns marketplace card",
    directRows === 0 &&
      rpcCards.length === 1 &&
      rpcCards[0].nationality === "Nigeria" &&
      !("legal_name" in rpcCards[0]) &&
      !("settlement_json" in rpcCards[0]),
    `directRows=${directRows}, rpcCount=${rpcCards.length}`
  );

  // ---------------------------------------------------------------------------
  // Test 6: trc.trusted_rpc on 4 profile-mutating routines
  // ---------------------------------------------------------------------------
  const actorId = await makeUser("rpc_actor");
  const celebId = await makeUser("celebrant");
  await admin.query("begin");
  await admin.query("select set_config('trc.trusted_rpc', '1', true)");
  await admin.query("update public.profiles set raffle_tickets = 3, loyalty_points = 10 where id = $1", [
    actorId,
  ]);
  await admin.query("commit");
  const mission = (
    await admin.query(
      "insert into public.missions (title, description, points_reward, raffle_reward) values ('Daily M', 'Test', 25, 2) returning id"
    )
  ).rows[0];
  const giveaway = (
    await admin.query(
      "insert into public.giveaways (title, description, prize_summary, ticket_cost, ends_at) values ('GA', 'Test', '1000', 1, now() + interval '1 day') returning id"
    )
  ).rows[0];
  const cat = (
    await admin.query(
      "insert into public.box_categories (slug, name, subtitle, description) values ($1, 'Battle', 'Sub', 'Desc') returning id",
      [`cat-${randomUUID().slice(0, 8)}`]
    )
  ).rows[0];
  const boxEvent = (
    await admin.query(
      "insert into public.box_events (category_id, created_by, title, description, starts_at, status) values ($1, $2, 'Box', 'Desc', now(), 'voting') returning id",
      [cat.id, ownerId]
    )
  ).rows[0];
  const boxApp = (
    await admin.query(
      "insert into public.box_applications (event_id, user_id, tiktok_handle, status, is_published) values ($1, $2, '@celeb', 'approved', true) returning id",
      [boxEvent.id, celebId]
    )
  ).rows[0];

  // Run each routine in its own separate transaction so trc.trusted_rpc never carries over between steps
  await runAsAuth(actorId, (c) => c.query("select public.complete_clan_mission($1::uuid, 'ok')", [mission.id]));
  await runAsAuth(actorId, (c) => c.query("select public.enter_clan_giveaway($1::uuid)", [giveaway.id]));
  await runAsAuth(actorId, (c) =>
    c.query(
      "insert into public.birthday_wishes (celebrant_id, sender_id, wish_message) values ($1, $2, 'HBD!')",
      [celebId, actorId]
    )
  );
  await runAsAuth(actorId, (c) =>
    c.query("select public.trc_box_cast_vote($1::uuid, $2::uuid)", [boxEvent.id, boxApp.id])
  );

  const actorAfter = (
    await admin.query("select loyalty_points, raffle_tickets from public.profiles where id = $1", [actorId])
  ).rows[0];
  // Expected: 10 + 25 (mission) + 10 (giveaway) + 5 (wish) + 15 (box vote) = 65; tickets: 3 + 2 - 1 = 4
  pass(
    "trc.trusted_rpc persists points & tickets across 4 independent transactions",
    actorAfter.loyalty_points === 65 && actorAfter.raffle_tickets === 4,
    `loyalty_points=${actorAfter.loyalty_points} (exp 65), raffle_tickets=${actorAfter.raffle_tickets} (exp 4)`
  );

  // ---------------------------------------------------------------------------
  // Test 7: Quiz exploit + Realtime parity
  // ---------------------------------------------------------------------------
  const qSession = (
    await admin.query(
      "insert into public.quiz_sessions (created_by, title, theme, status, current_question_index, question_open) values ($1, 'QTest', 'naija_culture', 'draft', 0, true) returning id",
      [ownerId]
    )
  ).rows[0];
  const q0 = (
    await admin.query(
      `insert into public.quiz_questions (session_id, sort_order, prompt, options, correct_index, points)
       values ($1, 0, 'Q0?', '["A","B","C","D"]', 1, 10) returning id`,
      [qSession.id]
    )
  ).rows[0];
  const q1 = (
    await admin.query(
      `insert into public.quiz_questions (session_id, sort_order, prompt, options, correct_index, points)
       values ($1, 1, 'Q1?', '["A","B","C","D"]', 2, 10) returning id`,
      [qSession.id]
    )
  ).rows[0];

  let draftErr = "";
  try {
    await runAsAuth(actorId, (c) =>
      c.query("select public.submit_quiz_answer($1::uuid, 1::smallint)", [q0.id])
    );
  } catch (e) {
    draftErr = e.message;
  }

  await admin.query("update public.quiz_sessions set status = 'live' where id = $1", [qSession.id]);
  let aheadErr = "";
  try {
    await runAsAuth(actorId, (c) =>
      c.query("select public.submit_quiz_answer($1::uuid, 2::smallint)", [q1.id])
    );
  } catch (e) {
    aheadErr = e.message;
  }

  const q0Res = (
    await runAsAuth(actorId, (c) =>
      c.query("select public.submit_quiz_answer($1::uuid, 1::smallint) as res", [q0.id])
    )
  ).rows[0].res;
  pass(
    "submit_quiz_answer blocks draft & future questions and scores active Q0",
    draftErr.includes("not live") &&
      aheadErr.includes("currently active") &&
      q0Res.is_correct === true &&
      q0Res.points_awarded === 10,
    `draftErr="${draftErr}", aheadErr="${aheadErr}", q0=${JSON.stringify(q0Res)}`
  );

  // Realtime publication check
  const rtRows = (
    await admin.query(
      `select tablename from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public'
         and tablename = any($1::text[])
       order by tablename`,
      [["birthday_wishes", "coin_cashout_requests", "dm_messages", "live_chat_messages", "trc_notifications"]]
    )
  ).rows.map((r) => r.tablename);
  pass(
    "supabase_realtime includes dm_messages, live_chat_messages, birthday_wishes, coin_cashout_requests, trc_notifications",
    rtRows.length === 5,
    `present=${JSON.stringify(rtRows)}`
  );
} finally {
  await admin.end();
}

const failed = results.filter((r) => !r.ok).length;
console.log(failed === 0 ? "ALL PASSED" : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
