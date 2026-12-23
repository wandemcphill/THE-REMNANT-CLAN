// End-to-end Postgres verification for migration 20261271 (Phase 0 tail hardening)
// Runs ONLY against a FRESH disposable local replay database!
// Usage: TRC_TEST_DATABASE_URL=postgresql://trc@127.0.0.1:55432/trc_p0 node scripts/db/phase0-tail.test.mjs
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

async function runAsServiceRole(fn) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("set local role service_role");
    await c.query("select set_config('request.jwt.claim.role', 'service_role', true)");
    await c.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ role: "service_role" }),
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
  const insertProfile = () => admin.query(
    "insert into public.profiles (id, username, display_name, role) values ($1, $2, $3, $4)",
    [id, `${label}_${id.slice(0, 8)}`, label, role]
  );
  // Administrative fixtures preserve explicit roles through the guarded profile trigger.
  // Scope the service-role JWT context to this insert transaction; never disable production guards.
  await admin.query("begin");
  try {
    await admin.query(
      "select set_config('request.jwt.claim.role', 'service_role', true), set_config('request.jwt.claims', $1, true)",
      [JSON.stringify({ role: "service_role" })]
    );
    await insertProfile();
    await admin.query("commit");
  } catch (err) {
    await admin.query("rollback").catch(() => {});
    throw err;
  }
  await admin.query("select public.trc_coin_ensure_member_classifications($1::uuid)", [id]);
  return id;
}

async function postFromTreasury(destCode, amount, reason = "test_seed") {
  const key = `seed-${randomUUID()}`;
  await runAsServiceRole((c) =>
    c.query("select public.trc_coin_post_transaction($1::jsonb)", [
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
    ])
  );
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
      c.query("select public.trc_coin_approve_opening_inventory(1000000, 'Phase0 tail test', $1)", [
        `open-${randomUUID()}`,
      ])
    );
  }

  // ---------------------------------------------------------------------------
  // Test 1: draw_giveaway_winners sets trc.trusted_rpc='1' under service_role
  // ---------------------------------------------------------------------------
  const winnerId = await makeUser("ga_winner");
  const secondEntrantId = await makeUser("ga_second_entrant");
  await admin.query("begin");
  await admin.query("select set_config('trc.trusted_rpc', '1', true)");
  await admin.query("update public.profiles set loyalty_points = 10 where id = $1", [winnerId]);
  await admin.query("commit");

  const ga = (
    await admin.query(
      "insert into public.giveaways (title, description, prize_summary, ticket_cost, winner_count, ends_at) values ('Tail GA', 'Test', '5000', 1, 2, now() + interval '1 day') returning id"
    )
  ).rows[0];
  await runAsAuth(winnerId, (c) => c.query("select public.enter_clan_giveaway($1::uuid)", [ga.id]));
  await runAsAuth(secondEntrantId, (c) => c.query("select public.enter_clan_giveaway($1::uuid)", [ga.id]));
  const drawRes = (
    await runAsServiceRole((c) => c.query("select public.draw_giveaway_winners($1::uuid) as r", [ga.id]))
  ).rows[0].r;
  const winnerAfter = (
    await admin.query("select loyalty_points from public.profiles where id = $1", [winnerId])
  ).rows[0];
  // Both distinct entrants are selected; the original account must receive +100.
  // 10 initial + 10 for entering + 100 from the draw = 120.
  pass(
    "draw_giveaway_winners persists +100 winner loyalty_points under service_role",
    drawRes.winners_selected === 2 && winnerAfter.loyalty_points === 120,
    `winners=${drawRes.winners_selected}, points=${winnerAfter.loyalty_points} (exp 120)`
  );

  // ---------------------------------------------------------------------------
  // Test 2: Buyback delegate limits + trc_coin_cancel_buyback_order
  // ---------------------------------------------------------------------------
  const traderId = await makeUser("buyback_trader");
  await admin.query("select public.trc_coin_ensure_user_accounts($1::uuid, true)", [traderId]);
  await admin.query(
    `insert into public.trc_trader_profiles
       (user_id, legal_name, username, nationality, country_of_operation, status, payment_methods)
     values ($1, 'Buyback Trader', $2, 'Nigeria', 'Nigeria', 'approved', '["bank_transfer"]')`,
    [traderId, `btrader_${traderId.slice(0, 8)}`]
  );
  await postFromTreasury(`trader:${traderId}:trc_coin`, 250, "trader_seed");
  await admin.query(
    "update public.trc_coin_finance_settings set wholesale_buyback_rate_ngn = 0.78 where id = 'trc'"
  );

  const buybackOrder = (
    await runAsAuth(traderId, (c) =>
      c.query(
        "select id, status, coin_qty from public.trc_coin_create_buyback_order(100, $1, null)",
        [`bb-${randomUUID()}`]
      )
    )
  ).rows[0];

  const delegateId = await makeUser("treasury_del", "chief_moderator");
  await runAsAuth(ownerId, (c) =>
    c.query(
      `select public.trc_coin_grant_treasury_permission(
         $1::uuid, true, true, true, 50, 200, 50, null
       )`,
      [delegateId]
    )
  );

  let delegateErr = "";
  try {
    await runAsAuth(delegateId, (c) =>
      c.query("select public.trc_coin_confirm_buyback_payment($1::uuid, 'BANK-REF-1')", [
        buybackOrder.id,
      ])
    );
  } catch (e) {
    delegateErr = e.message;
  }

  const cancelled1 = (
    await runAsAuth(traderId, (c) =>
      c.query(
        "select status from public.trc_coin_cancel_buyback_order($1::uuid, 'Trader cancelled')",
        [buybackOrder.id]
      )
    )
  ).rows[0];
  const cancelled2 = (
    await runAsAuth(traderId, (c) =>
      c.query("select status from public.trc_coin_cancel_buyback_order($1::uuid, 'Retry')", [
        buybackOrder.id,
      ])
    )
  ).rows[0];

  const traderWalletAfter = await getBalance(`trader:${traderId}:trc_coin`);
  const traderEscrowAfter = await getBalance(`trader:${traderId}:trc_coin:escrow`);
  const recon = (
    await runAsAuth(ownerId, (c) => c.query("select public.trc_coin_reconcile_supply() as r"))
  ).rows[0].r;

  pass(
    "Buyback delegate max/approval enforced & cancel RPC refunds escrow idempotently",
    delegateErr.includes("delegate") &&
      cancelled1.status === "cancelled" &&
      cancelled2.status === "cancelled" &&
      traderWalletAfter === 250 &&
      traderEscrowAfter === 0 &&
      recon.balanced === true,
    `delegateErr="${delegateErr}", wallet=${traderWalletAfter}, escrow=${traderEscrowAfter}, balanced=${recon.balanced}`
  );

  // ---------------------------------------------------------------------------
  // Test 3: Persisted trc_live_chat_mutes blocks INSERT via RLS and unmute restores
  // ---------------------------------------------------------------------------
  const chatterId = await makeUser("live_chatter");
  const modId = await makeUser("live_mod", "moderator");

  await runAsAuth(chatterId, (c) =>
    c.query("insert into public.live_chat_messages (user_id, body) values ($1::uuid, 'hello!')", [
      chatterId,
    ])
  );

  const muteRow = (
    await runAsAuth(modId, (c) =>
      c.query(
        "insert into public.trc_live_chat_mutes (user_id, muted_by, reason) values ($1::uuid, $2::uuid, 'Spam') returning id",
        [chatterId, modId]
      )
    )
  ).rows[0];

  let mutedInsertErr = "";
  try {
    await runAsAuth(chatterId, (c) =>
      c.query("insert into public.live_chat_messages (user_id, body) values ($1::uuid, 'blocked')", [
        chatterId,
      ])
    );
  } catch (e) {
    mutedInsertErr = e.message;
  }

  await runAsAuth(modId, (c) =>
    c.query("delete from public.trc_live_chat_mutes where id = $1::uuid", [muteRow.id])
  );

  await runAsAuth(chatterId, (c) =>
    c.query("insert into public.live_chat_messages (user_id, body) values ($1::uuid, 'unmuted!')", [
      chatterId,
    ])
  );

  pass(
    "trc_live_chat_mutes blocks muted user live_chat_messages INSERT and unmute restores access",
    mutedInsertErr.toLowerCase().includes("row-level security"),
    `mutedInsertErr="${mutedInsertErr}"`
  );
} finally {
  await admin.end();
}

const failed = results.filter((r) => !r.ok).length;
console.log(failed === 0 ? "ALL PASSED" : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
