// End-to-end Postgres verification for TRC P2P marketplace changes:
//   - Different orders on the same trader offer get distinct deterministic ledger references
//   - Only the trader can confirm TRC Coin transfer; escrow releases immediately
//   - The customer can dispute before trader confirmation and prevent release
//   - TikTok Coin bilateral delivery remains unchanged
//   - Ledger reconciliation keeps other_non_contra = 0 and circulating sum conserved throughout
// Runs ONLY against a FRESH disposable local replay database!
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
  await admin.query("insert into auth.users (id, email) values ($1, $2)", [
    id,
    `${label}-${id}@test.invalid`,
  ]);
  await admin.query(
    "insert into public.profiles (id, username, display_name, role) values ($1, $2, $3, $4)",
    [id, `${label}_${id.slice(0, 8)}`, label, role]
  );
  await admin.query("select public.trc_coin_ensure_member_classifications($1::uuid)", [id]);
  return id;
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

async function runExpiryWorker() {
  await admin.query("begin");
  try {
    await admin.query("set local role service_role");
    await admin.query("select set_config('request.jwt.claim.role','service_role',true)");
    await admin.query("select set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ role: "service_role" }),
    ]);
    const result = await admin.query("select public.trc_p2p_expire_due_orders(50) as result");
    await admin.query("commit");
    return result.rows[0].result;
  } catch (err) {
    await admin.query("rollback").catch(() => {});
    throw err;
  }
}

try {
  let ownerId = (
    await admin.query("select id from public.profiles where role = 'mumcy_imisi' limit 1")
  ).rows[0]?.id;
  if (!ownerId) {
    ownerId = await makeUser("mumcy_20261305", "mumcy_imisi");
  }

  const existingOpen = await admin.query(
    "select quantity from public.trc_coin_opening_inventory where id = 'trc'"
  );
  if (existingOpen.rowCount === 0) {
    await runAsAuth(ownerId, (c) =>
      c.query("select public.trc_coin_approve_opening_inventory(1000000, '20261305 test opening', $1)", [
        `open-20261305-${randomUUID()}`,
      ])
    );
  }

  const reconBefore = (
    await runAsAuth(ownerId, (c) => c.query("select public.trc_coin_reconcile_supply() as r"))
  ).rows[0].r;

  // Create approved trader and fund from treasury (conserving ledger sum)
  const traderId = await makeUser("mp_trader");
  await admin.query("select public.trc_coin_ensure_user_accounts($1::uuid, true)", [traderId]);
  await admin.query(
    `with s as (select set_config('request.jwt.claim.role', 'service_role', true))
     select public.trc_coin_post_transaction($1::jsonb) from s`,
    [
      JSON.stringify({
        idempotency_key: `seed-trader-${randomUUID()}`,
        reference: `SEED-TRD-${randomUUID().slice(0, 12)}`,
        reason: "treasury_transfer",
        source_tag: "marketplace_test_seed",
        postings: [
          { account_code: "platform:trc_coin:treasury", amount: -100 },
          { account_code: `trader:${traderId}:trc_coin`, amount: 100 },
        ],
      }),
    ]
  );

  const profileRow = (
    await admin.query(
      `insert into public.trc_trader_profiles
         (user_id, legal_name, username, nationality, country_of_operation, status, payment_methods, settlement_json)
       values ($1, 'Marketplace Upgrade Trader', $2, 'Nigerian', 'Nigeria', 'approved',
         '["Bank transfer","OPay"]'::jsonb,
         '{"bank_name":"GTBank","account_number":"0123456789","account_name":"Marketplace Trader","tiktok_handle":"@mp_trader_desk","whatsapp_number":"+2348012345678"}'::jsonb)
       returning id`,
      [traderId, `mpt_${traderId.slice(0, 8)}`]
    )
  ).rows[0];

  // Trader publishes TRC Coin sell + buy offers AND TikTok Coin sell + buy offers via RPC
  const trcSellOffer = (
    await runAsAuth(traderId, (c) =>
      c.query("select * from public.trc_trader_upsert_offer($1::jsonb)", [
        JSON.stringify({
          side: "sell",
          asset_unit: "trc_coin",
          fiat_currency: "NGN",
          rate_ngn: 1,
          available_qty: 50,
          min_qty: 1,
          payment_methods: ["Bank transfer", "OPay"],
          status: "active",
        }),
      ])
    )
  ).rows[0];

  let duplicateTrcSellOfferRejected = false;
  try {
    await runAsAuth(traderId, (c) =>
      c.query("select * from public.trc_trader_upsert_offer($1::jsonb)", [
        JSON.stringify({
          side: "sell",
          asset_unit: "trc_coin",
          fiat_currency: "USD",
          rate_ngn: 1,
          available_qty: 50,
          min_qty: 1,
          payment_methods: ["Bank transfer"],
          status: "active",
        }),
      ])
    );
  } catch (e) {
    duplicateTrcSellOfferRejected = /already have an active sell offer/i.test(e.message || "");
  }
  pass(
    "trader can publish only one active TRC Coin SELL offer across fiat currencies",
    duplicateTrcSellOfferRejected,
    `duplicateRejected=${duplicateTrcSellOfferRejected}`
  );

  const tiktokSellOffer = (
    await runAsAuth(traderId, (c) =>
      c.query("select * from public.trc_trader_upsert_offer($1::jsonb)", [
        JSON.stringify({
          side: "sell",
          asset_unit: "tiktok_coin",
          tiktok_inventory_status: "manually_verified",
          fiat_currency: "NGN",
          rate_ngn: 25,
          available_qty: 2000,
          min_qty: 100,
          payment_methods: ["Bank transfer", "OPay"],
          status: "active",
        }),
      ])
    )
  ).rows[0];

  const tiktokBuyOffer = (
    await runAsAuth(traderId, (c) =>
      c.query("select * from public.trc_trader_upsert_offer($1::jsonb)", [
        JSON.stringify({
          side: "buy",
          asset_unit: "tiktok_coin",
          tiktok_inventory_status: "trader_reported",
          fiat_currency: "NGN",
          rate_ngn: 20,
          buy_capacity: 2000,
          min_qty: 100,
          payment_methods: ["Bank transfer"],
          status: "active",
        }),
      ])
    )
  ).rows[0];

  // 1. TRC Coin user_buys: escrow locks first; only trader can confirm transfer.
  const buyerId = await makeUser("mp_buyer");
  const trcOrder = (
    await runAsAuth(buyerId, (c) =>
      c.query(
        "select * from public.trc_p2p_create_order($1::uuid, $2, $3, $4, $5, $6::jsonb)",
        [trcSellOffer.id, 15, 1, `p2p:${trcSellOffer.id}:${buyerId}:15:Bank transfer:1:${randomUUID()}`, "Bank transfer", JSON.stringify({ whatsapp_number: "+2348022222222" })]
      )
    )
  ).rows[0];

  const traderEscrowAfterLock = await getBalance(`trader:${traderId}:trc_coin:escrow`);

  const secondBuyerId = await makeUser("mp_buyer_second");
  const secondOfferOrder = (
    await runAsAuth(secondBuyerId, (c) =>
      c.query(
        "select * from public.trc_p2p_create_order($1::uuid, $2, $3, $4, $5, $6::jsonb)",
        [trcSellOffer.id, 1, 1, `p2p:${trcSellOffer.id}:${secondBuyerId}:1:Bank transfer:1:${randomUUID()}`, "Bank transfer", JSON.stringify({ whatsapp_number: "+2348023333333" })]
      )
    )
  ).rows[0];
  const lockReferences = (
    await admin.query(
      "select reference from public.trc_coin_transactions where id = any($1::uuid[]) order by reference",
      [[trcOrder.lock_txn_id, secondOfferOrder.lock_txn_id]]
    )
  ).rows.map((row) => row.reference);
  const distinctOfferLockReferences =
    lockReferences.length === 2 &&
    new Set(lockReferences).size === 2 &&
    lockReferences.every((reference) => /^P2P-LOCK-[a-f0-9]{32}$/.test(reference));

  // Cancel the synthetic unpaid order as the customer and verify that the
  // cancellation posting also receives a full-key reference.
  const cancelledSecondOfferOrder = (
    await runAsAuth(secondBuyerId, (c) =>
      c.query("select * from public.trc_p2p_cancel_order($1::uuid, $2)", [
        secondOfferOrder.id,
        "Reference uniqueness test cleanup for unpaid order",
      ])
    )
  ).rows[0];
  const cancelReference = (
    await admin.query(
      "select reference from public.trc_coin_transactions where id=$1::uuid",
      [cancelledSecondOfferOrder.release_txn_id]
    )
  ).rows[0]?.reference;
  const uniqueOfferLockReferences =
    distinctOfferLockReferences &&
    /^P2P-CXL-[a-f0-9]{32}$/.test(cancelReference || "");
  pass(
    "same trader offer creates distinct collision-safe lock and cancellation references",
    uniqueOfferLockReferences,
    JSON.stringify({ lockReferences, cancelReference })
  );

  let proofDenied = false;
  try {
    await runAsAuth(buyerId, (c) =>
      c.query("select * from public.trc_p2p_submit_proof($1::uuid, $2::jsonb)", [
        trcOrder.id,
        JSON.stringify({ note: "NIP-REF-1001" }),
      ])
    );
  } catch (e) {
    proofDenied = /bilateral payment confirmation/i.test(e.message || "");
  }

  let buyerConfirmDenied = false;
  try {
    await runAsAuth(buyerId, (c) =>
      c.query("select * from public.trc_p2p_confirm_payment($1::uuid)", [trcOrder.id])
    );
  } catch (e) {
    buyerConfirmDenied = /only the trader can confirm/i.test(e.message || "");
  }
  let buyerLegacyConfirmDenied = false;
  try {
    await runAsAuth(buyerId, (c) =>
      c.query("select * from public.trc_p2p_confirm_fiat($1::uuid, $2::text)", [trcOrder.id, "sent"])
    );
  } catch (e) {
    buyerLegacyConfirmDenied = /only the trader can confirm/i.test(e.message || "");
  }
  const orderBeforeTraderConfirm = (
    await admin.query(
      "select status, trader_transfer_confirmed_at, trader_transfer_confirmed_by, fiat_sender_confirmed_at, fiat_receiver_confirmed_at, lock_txn_id from public.trc_p2p_orders where id=$1",
      [trcOrder.id]
    )
  ).rows[0];
  const buyerBeforeTraderConfirm = await getBalance(`user:${buyerId}:trc_coin`);
  const escrowBeforeTraderConfirm = await getBalance(`trader:${traderId}:trc_coin:escrow`);
  const releaseFunctions = (
    await admin.query(`
      select
        pg_get_functiondef('public.trc_p2p_confirm_payment(uuid)'::regprocedure) as confirm_def,
        pg_get_functiondef('private.trc_p2p_release_confirmed_order(uuid)'::regprocedure) as release_def
    `)
  ).rows[0];
  console.log("P2P_CONFIRM_FUNCTION_DIAGNOSTIC", JSON.stringify({
    orderBeforeTraderConfirm,
    hasImmediateReleaseCall: releaseFunctions.confirm_def.includes("private.trc_p2p_release_confirmed_order"),
    hasFiveMinuteReleaseGate: releaseFunctions.release_def.includes("interval '5 minutes'"),
    hasZeroMinuteMetadata: releaseFunctions.release_def.includes("'dispute_window_minutes', 0")
  }));
  const traderConfirm = (
    await runAsAuth(traderId, (c) =>
      c.query("select * from public.trc_p2p_confirm_payment($1::uuid)", [trcOrder.id])
    )
  ).rows[0];
  const buyerImmediatelyAfterConfirm = await getBalance(`user:${buyerId}:trc_coin`);
  const escrowImmediatelyAfterConfirm = await getBalance(`trader:${traderId}:trc_coin:escrow`);
  const releasedTrcOrder = (
    await admin.query("select * from public.trc_p2p_orders where id=$1", [trcOrder.id])
  ).rows[0];
  const duplicateTraderConfirm = (
    await runAsAuth(traderId, (c) =>
      c.query("select * from public.trc_p2p_confirm_payment($1::uuid)", [trcOrder.id])
    )
  ).rows[0];
  const buyerAfterDuplicateConfirm = await getBalance(`user:${buyerId}:trc_coin`);
  pass(
    "trc_coin user_buys: trader confirmation releases immediately and retries cannot double-credit",
    proofDenied &&
      buyerConfirmDenied &&
      buyerLegacyConfirmDenied &&
      buyerBeforeTraderConfirm === 0 &&
      escrowBeforeTraderConfirm >= 15 &&
      traderConfirm.status === "released" &&
      traderConfirm.release_txn_id !== null &&
      buyerImmediatelyAfterConfirm === 15 &&
      escrowImmediatelyAfterConfirm === 0 &&
      releasedTrcOrder.status === "released" &&
      duplicateTraderConfirm.status === "released" &&
      duplicateTraderConfirm.release_txn_id === traderConfirm.release_txn_id &&
      buyerAfterDuplicateConfirm === 15 &&
      releasedTrcOrder.terms_snapshot?.trader_settlement?.account_number === "0123456789" &&
      releasedTrcOrder.terms_snapshot?.trader_settlement?.whatsapp_number === "+2348012345678" &&
      releasedTrcOrder.delivery_details?.customer_settlement?.whatsapp_number === "+2348022222222",
    `proofDenied=${proofDenied}, customerConfirmDenied=${buyerConfirmDenied}, legacyCustomerConfirmDenied=${buyerLegacyConfirmDenied}, beforeConfirm=${JSON.stringify(orderBeforeTraderConfirm)}, afterTraderConfirm=${traderConfirm.status}, escrowAfterConfirm=${escrowImmediatelyAfterConfirm}, retryStatus=${duplicateTraderConfirm.status}, finalStatus=${releasedTrcOrder.status}, buyerBalance=${buyerAfterDuplicateConfirm}`
  );

  const outsiderId = await makeUser("p2p_outsider");
  let outsiderPaymentRpcDenied = false;
  let outsiderReleaseRpcDenied = false;
  try {
    await runAsAuth(outsiderId, (c) =>
      c.query("select * from public.trc_p2p_confirm_payment($1::uuid)", [trcOrder.id])
    );
  } catch (e) {
    outsiderPaymentRpcDenied = /only the trader can confirm/i.test(e.message || "");
  }
  try {
    await runAsAuth(outsiderId, (c) =>
      c.query("select * from public.trc_p2p_confirm_release($1::uuid)", [trcOrder.id])
    );
  } catch (e) {
    outsiderReleaseRpcDenied = /only order participants/i.test(e.message || "");
  }
  pass(
    "released TRC order private snapshot is not returned to unrelated authenticated users",
    outsiderPaymentRpcDenied && outsiderReleaseRpcDenied,
    "outsiderPaymentDenied=" + outsiderPaymentRpcDenied + ", outsiderReleaseDenied=" + outsiderReleaseRpcDenied
  );

  // 2. TRC Coin user_sells: member's withdrawable prize is locked; trader marks payout sent.
  const trcBuyOffer = (
    await runAsAuth(traderId, (c) =>
      c.query("select * from public.trc_trader_upsert_offer($1::jsonb)", [
        JSON.stringify({
          side: "buy",
          asset_unit: "trc_coin",
          fiat_currency: "NGN",
          rate_ngn: 1,
          buy_capacity: 2000,
          min_qty: 0.1,
          payment_methods: ["Bank transfer", "OPay"],
          status: "active",
        }),
      ])
    )
  ).rows[0];

  let duplicateTrcBuyOfferRejected = false;
  try {
    await runAsAuth(traderId, (c) =>
      c.query("select * from public.trc_trader_upsert_offer($1::jsonb)", [
        JSON.stringify({
          side: "buy",
          asset_unit: "trc_coin",
          fiat_currency: "USD",
          rate_ngn: 1,
          buy_capacity: 2000,
          min_qty: 0.1,
          payment_methods: ["Bank transfer"],
          status: "active",
        }),
      ])
    );
  } catch (e) {
    duplicateTrcBuyOfferRejected = /already have an active buy offer/i.test(e.message || "");
  }
  pass(
    "trader can publish only one active TRC Coin BUY offer across fiat currencies",
    duplicateTrcBuyOfferRejected,
    `duplicateRejected=${duplicateTrcBuyOfferRejected}`
  );

  const coinSellerId = await makeUser("mp_coin_seller");
  await admin.query("select public.trc_coin_ensure_member_classifications($1::uuid)", [coinSellerId]);
  await admin.query(
    `with s as (select set_config('request.jwt.claim.role', 'service_role', true))
     select public.trc_coin_post_transaction($1::jsonb) from s`,
    [JSON.stringify({
      idempotency_key: `seed-prize-${randomUUID()}`,
      reference: `SEED-PRIZE-${randomUUID().slice(0, 12)}`,
      reason: "sponsored_giveaway_prize",
      source_tag: "marketplace_test_seed",
      postings: [
        { account_code: "platform:trc_coin:treasury", amount: -1200 },
        { account_code: `user:${coinSellerId}:trc_coin:withdrawable_prize`, amount: 1200 },
      ],
    })]
  );
  let belowMinimumSellError = "";
  try {
    await runAsAuth(coinSellerId, (c) =>
      c.query(
        "select * from public.trc_p2p_create_order($1::uuid, $2, $3, $4, $5, $6::jsonb)",
        [trcBuyOffer.id, 0.5, 1, `trc-sell-below-min-${randomUUID()}`, "Bank transfer",
          JSON.stringify({ bank_name: "Access Bank", account_number: "1112223334", account_name: "Coin Seller", whatsapp_number: "+2348033333333" })]
      )
    );
  } catch (e) {
    belowMinimumSellError = e.message || String(e);
  }
  pass(
    "trc_coin user_sells: NGN orders below ₦1,000 are rejected",
    /Minimum TRC Coin withdrawal is ₦1,000/i.test(belowMinimumSellError),
    `error="${belowMinimumSellError}"`
  );

  const sellOrder = (
    await runAsAuth(coinSellerId, (c) =>
      c.query(
        "select * from public.trc_p2p_create_order($1::uuid, $2, $3, $4, $5, $6::jsonb)",
        [trcBuyOffer.id, 1000, 1, `trc-sell-${randomUUID()}`, "Bank transfer",
          JSON.stringify({ bank_name: "Access Bank", account_number: "1112223334", account_name: "Coin Seller", whatsapp_number: "+2348033333333" })]
      )
    )
  ).rows[0];
  const sellerPrizeAfterLock = await getBalance(`user:${coinSellerId}:trc_coin:withdrawable_prize`);
  const sellEscrowAfterLock = await getBalance(`user:${coinSellerId}:trc_coin:escrow`);
  const traderBalanceBeforeConfirm = await getBalance(`trader:${traderId}:trc_coin`);
  const traderFiatConfirm = (
    await runAsAuth(traderId, (c) =>
      c.query("select public.trc_p2p_confirm_fiat($1::uuid, $2::text) as result", [sellOrder.id, "sent"])
    )
  ).rows[0].result;
  const sellerBeforeConfirm = await getBalance(`user:${coinSellerId}:trc_coin:withdrawable_prize`);
  let sellerConfirmDenied = false;
  try {
    await runAsAuth(coinSellerId, (c) =>
      c.query("select * from public.trc_p2p_confirm_payment($1::uuid)", [sellOrder.id])
    );
  } catch (e) {
    sellerConfirmDenied = /only the trader can confirm/i.test(e.message || "");
  }
  const traderBalanceAfterSell = await getBalance(`trader:${traderId}:trc_coin`);
  const releasedSellOrder = (
    await admin.query("select * from public.trc_p2p_orders where id=$1", [sellOrder.id])
  ).rows[0];
  pass(
    "trc_coin user_sells: trader confirmation immediately releases coins to trader",
    sellerPrizeAfterLock === 200 &&
      sellEscrowAfterLock === 1000 &&
      traderFiatConfirm.status === "released" &&
      traderFiatConfirm.released === true &&
      sellerBeforeConfirm === 200 &&
      sellerConfirmDenied &&
      traderBalanceBeforeConfirm === 85 &&
      releasedSellOrder.status === "released" &&
      releasedSellOrder.release_txn_id !== null &&
      traderBalanceAfterSell === 1085 &&
      releasedSellOrder.delivery_details?.customer_settlement?.account_number === "1112223334",
    `sellerAfterLock=${sellerPrizeAfterLock}, sellerEscrow=${sellEscrowAfterLock}, afterTraderConfirm=${traderFiatConfirm.status}, released=${traderFiatConfirm.released}, memberConfirmDenied=${sellerConfirmDenied}, beforeConfirmTraderBalance=${traderBalanceBeforeConfirm}, finalStatus=${releasedSellOrder.status}, traderBalance=${traderBalanceAfterSell}`
  );

  // 3. The customer can dispute while payment is still pending; trader confirmation must not release disputed escrow.
  const disputeOrder = (
    await runAsAuth(buyerId, (c) =>
      c.query(
        "select * from public.trc_p2p_create_order($1::uuid, $2, $3, $4, $5, $6::jsonb)",
        [trcSellOffer.id, 5, 1, `trc-dispute-${randomUUID()}`, "Bank transfer",
          JSON.stringify({ whatsapp_number: "+2348022222222" })]
      )
    )
  ).rows[0];
  const openedDispute = (
    await runAsAuth(buyerId, (c) =>
      c.query("select * from public.trc_p2p_open_dispute($1::uuid, $2, $3::jsonb)", [
        disputeOrder.id,
        "Payment was not received",
        JSON.stringify({ note: "Bank transfer reference supplied in WhatsApp" }),
      ])
    )
  ).rows[0];
  let traderDisputeConfirmDenied = false;
  let traderDisputeConfirmError = "";
  let traderDisputeConfirmStatus = "";
  try {
    const postDisputeConfirm = await runAsAuth(traderId, (c) =>
      c.query("select * from public.trc_p2p_confirm_payment($1::uuid)", [disputeOrder.id])
    );
    traderDisputeConfirmStatus = postDisputeConfirm.rows[0]?.status || "no-row";
  } catch (e) {
    traderDisputeConfirmDenied = true;
    traderDisputeConfirmError = e.message || String(e);
  }
  const disputeWorkerResult = await runExpiryWorker();
  const statusAfterExpiryWorker = (
    await admin.query("select status from public.trc_p2p_orders where id=$1", [disputeOrder.id])
  ).rows[0].status;
  const escrowAfterExpiryWorker = await getBalance("trader:" + traderId + ":trc_coin:escrow");
  const disputeEvidence = (
    await admin.query("select status,evidence_json from public.trc_p2p_disputes where order_id=$1", [disputeOrder.id])
  ).rows[0];
  const orderStatusAfterDispute = (
    await admin.query("select status from public.trc_p2p_orders where id=$1", [disputeOrder.id])
  ).rows[0].status;
  const disputeRefund = (
    await runAsAuth(ownerId, (c) =>
      c.query("select * from public.trc_p2p_admin_resolve($1::uuid,'refund',$2::text)", [
        disputeOrder.id,
        "Payment could not be verified",
      ])
    )
  ).rows[0];
  pass(
    "trc_coin dispute: customer disputes before trader confirmation and escrow remains held",
    traderDisputeConfirmDenied &&
      disputeWorkerResult.auto_released === 0 &&
      statusAfterExpiryWorker === "disputed" &&
      escrowAfterExpiryWorker === 5 &&
      openedDispute.status === "open" &&
      orderStatusAfterDispute === "disputed" &&
      disputeEvidence.status === "open" &&
      disputeEvidence.evidence_json?.note === "Bank transfer reference supplied in WhatsApp" &&
      disputeRefund.status === "admin_refunded",
    `traderConfirmDenied=${traderDisputeConfirmDenied}, postDisputeStatus=${traderDisputeConfirmStatus}, postDisputeError=${traderDisputeConfirmError}, worker=${JSON.stringify(disputeWorkerResult)}, afterWorker=${statusAfterExpiryWorker}, escrowAfterWorker=${escrowAfterExpiryWorker}, disputeRecord=${openedDispute.status}, orderStatus=${orderStatusAfterDispute}, evidence=${JSON.stringify(disputeEvidence)}, resolved=${disputeRefund.status}`
  );

  // 4. Unpaid order cancel restores TRC escrow and offer capacity immediately
  const cancelOrder = (
    await runAsAuth(buyerId, (c) =>
      c.query(
        "select * from public.trc_p2p_create_order($1::uuid, $2, $3, $4, $5, $6::jsonb)",
        [trcSellOffer.id, 10, 1, `trc-cxl-${randomUUID()}`, "OPay", JSON.stringify({ whatsapp_number: "+2348022222222" })]
      )
    )
  ).rows[0];
  const cancelledOrder = (
    await runAsAuth(buyerId, (c) =>
      c.query("select * from public.trc_p2p_cancel_order($1::uuid, $2)", [
        cancelOrder.id,
        "changed mind",
      ])
    )
  ).rows[0];
  const offerQtyAfterCancel = Number(
    (
      await admin.query("select available_qty from public.trc_trader_offers where id = $1", [
        trcSellOffer.id,
      ])
    ).rows[0].available_qty
  );
  pass(
    "trc_coin: unpaid cancel restores offer inventory (35) without waiting for cron",
    cancelledOrder.status === "cancelled" && offerQtyAfterCancel === 35,
    `status=${cancelledOrder.status}, available_qty=${offerQtyAfterCancel}`
  );

  // 5. TikTok Coin BUY: create -> fiat proof -> trader marks coins sent -> buyer confirms release -> rating
  let missingHandleRejected = false;
  try {
    await runAsAuth(buyerId, (c) =>
      c.query(
        "select * from public.trc_p2p_create_order($1::uuid, $2, $3, $4, $5, $6::jsonb)",
        [tiktokSellOffer.id, 500, 25, `tt-nohandle-${randomUUID()}`, "OPay", JSON.stringify({})]
      )
    );
  } catch (e) {
    missingHandleRejected = /tiktok @handle is required/i.test(e.message || "");
  }

  const ttBuyOrder = (
    await runAsAuth(buyerId, (c) =>
      c.query(
        "select * from public.trc_p2p_create_order($1::uuid, $2, $3, $4, $5, $6::jsonb)",
        [
          tiktokSellOffer.id,
          500,
          25,
          `tt-buy-${randomUUID()}`,
          "OPay",
          JSON.stringify({ recipient_tiktok_handle: "@buyer_live" }),
        ]
      )
    )
  ).rows[0];

  await runAsAuth(buyerId, (c) =>
    c.query("select * from public.trc_p2p_submit_proof($1::uuid, $2::jsonb)", [
      ttBuyOrder.id,
      JSON.stringify({ note: "OPay-9988" }),
    ])
  );
  const ttSent = (
    await runAsAuth(traderId, (c) =>
      c.query("select * from public.trc_p2p_submit_asset_transfer($1::uuid, $2::jsonb)", [
        ttBuyOrder.id,
        JSON.stringify({ note: "Recharged 500 coins to @buyer_live" }),
      ])
    )
  ).rows[0];
  const ttReleased = (
    await runAsAuth(buyerId, (c) =>
      c.query("select * from public.trc_p2p_confirm_release($1::uuid)", [ttBuyOrder.id])
    )
  ).rows[0];
  await runAsAuth(buyerId, (c) =>
    c.query("select * from public.trc_p2p_rate_counterparty($1::uuid, 5, 'Fast delivery')", [
      ttBuyOrder.id,
    ])
  );
  const offerRowAfterTt = (
    await admin.query(
      "select available_qty, completed_orders, rating_avg from public.trc_trader_offers where id = $1",
      [tiktokSellOffer.id]
    )
  ).rows[0];
  pass(
    "tiktok_coin: full user_buys flow, handle guard, rating recompute, zero ledger touch",
    missingHandleRejected &&
      ttSent.status === "asset_transferred" &&
      ttReleased.status === "released" &&
      ttReleased.lock_txn_id === null &&
      Number(offerRowAfterTt.available_qty) === 1500 &&
      Number(offerRowAfterTt.completed_orders) === 1 &&
      Number(offerRowAfterTt.rating_avg) === 5,
    `missingHandleRejected=${missingHandleRejected}, status=${ttReleased.status}, rating=${offerRowAfterTt.rating_avg}`
  );

  // 6. TikTok Coin SELL + dispute -> admin refund restores buy_capacity
  const sellerId = await makeUser("mp_seller");
  const ttSellOrder = (
    await runAsAuth(sellerId, (c) =>
      c.query(
        "select * from public.trc_p2p_create_order($1::uuid, $2, $3, $4, $5, $6::jsonb)",
        [
          tiktokBuyOffer.id,
          400,
          20,
          `tt-sell-${randomUUID()}`,
          "Bank transfer",
          JSON.stringify({
            sender_tiktok_handle: "@seller_live",
            bank_name: "Kuda",
            account_number: "2001122334",
            account_name: "Seller User",
          }),
        ]
      )
    )
  ).rows[0];
  await runAsAuth(sellerId, (c) =>
    c.query("select * from public.trc_p2p_submit_asset_transfer($1::uuid, $2::jsonb)", [
      ttSellOrder.id,
      JSON.stringify({ note: "Sent 400 TikTok Coins gift" }),
    ])
  );
  await runAsAuth(sellerId, (c) =>
    c.query("select * from public.trc_p2p_open_dispute($1::uuid, $2, '{}'::jsonb)", [
      ttSellOrder.id,
      "Check receipt timing",
    ])
  );
  const resolvedAdmin = (
    await runAsAuth(ownerId, (c) =>
      c.query("select * from public.trc_p2p_admin_resolve($1::uuid, 'refund', 'Cancelled by mutual agreement')", [
        ttSellOrder.id,
      ])
    )
  ).rows[0];
  const buyCapAfterRefund = Number(
    (
      await admin.query("select buy_capacity from public.trc_trader_offers where id = $1", [
        tiktokBuyOffer.id,
      ])
    ).rows[0].buy_capacity
  );
  const recon = (
    await runAsAuth(ownerId, (c) => c.query("select public.trc_coin_reconcile_supply() as r"))
  ).rows[0].r;
  const traderFinalBal = await getBalance(`trader:${traderId}:trc_coin`);
  const traderEscrowFinal = await getBalance(`trader:${traderId}:trc_coin:escrow`);
  const buyerFinalBal = await getBalance(`user:${buyerId}:trc_coin`);
  const sellerFinalPrize = await getBalance(`user:${coinSellerId}:trc_coin:withdrawable_prize`);
  const conservedCirculating =
    Number(recon?.circulating_plus_treasury) === Number(reconBefore?.circulating_plus_treasury) &&
    Number(recon?.opening_contra) === Number(reconBefore?.opening_contra);
  const conservedParticipants =
    traderFinalBal + traderEscrowFinal + buyerFinalBal + sellerFinalPrize === 1300 &&
    sellerFinalPrize === 200 && traderEscrowFinal === 0;
  const traderCards = (
    await admin.query("select * from public.trc_list_marketplace_traders(array[$1::uuid])", [
      profileRow.id,
    ])
  ).rows[0];

  pass(
    "tiktok_coin: user_sells dispute refund + marketplace discovery + ledger conservation",
    resolvedAdmin.status === "admin_refunded" &&
      buyCapAfterRefund === 2000 &&
      conservedCirculating &&
      conservedParticipants &&
      Number(recon?.other_non_contra) === 0 &&
      traderCards?.supports_tiktok_coin === true &&
      Number(traderCards?.completed_orders) >= 2,
    `status=${resolvedAdmin.status}, buyCap=${buyCapAfterRefund}, conservedCirculating=${conservedCirculating}, conservedParticipants=${conservedParticipants}, balances={trader:${traderFinalBal},escrow:${traderEscrowFinal},buyer:${buyerFinalBal},sellerPrize:${sellerFinalPrize}}, other_non_contra=${recon?.other_non_contra}, supports_tt=${traderCards?.supports_tiktok_coin}`
  );
} catch (err) {
  pass("harness fatal", false, err?.message || String(err));
} finally {
  await admin.end();
}

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error(JSON.stringify({ failed }, null, 2));
  process.exit(1);
}
console.log(JSON.stringify({ ok: true, passed: results.length }));
