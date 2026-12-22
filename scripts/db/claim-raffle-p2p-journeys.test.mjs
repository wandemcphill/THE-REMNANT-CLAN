// TQ-10 journey retests: daily claim, raffle entry denials, P2P happy path.
// Disposable replay DB only — never production / remote.
// Usage: TRC_TEST_DATABASE_URL=postgresql://trc@127.0.0.1:5432/trc_replay \
//   node scripts/db/claim-raffle-p2p-journeys.test.mjs
//
// Gaps filled (existing CI already covers raffle orphan seeds, concurrent raffle
// races, freeze-vs-buy, P2P oversell, and P2P escrow lock/expire in p0):
//   - successful 5 TRC promotional claim
//   - duplicate claim does not double-credit (idempotent replay)
//   - sequential raffle buy with insufficient Ordinary balance
//   - raffle buy refused on a closed draw
//   - P2P user_buys happy path reserves inventory
import pg from "pg";
import { createHash, randomUUID } from "node:crypto";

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
  await admin.query(
    "insert into public.trc_account_age_attestations (user_id,date_of_birth,adult_declaration_at,status,source,verification_status,attested_at,locked_at,legacy_sources) values ($1,null,now(),'attested','self_declared','self_declared',now(),now(),jsonb_build_object('declaration_type','18_plus_clickthrough'))",
    [id]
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

async function fundOrdinary(userId, coins) {
  await admin.query("select public.trc_coin_ensure_user_accounts($1::uuid, false)", [userId]);
  await admin.query(
    `update public.trc_coin_balance_projections p set balance = $2
       from public.trc_coin_accounts a
      where a.id = p.account_id and a.code = 'user:' || $1::text || ':trc_coin'`,
    [userId, coins]
  );
}

try {
  // Platform owner (required before profiles / promo fund).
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
      c.query("select public.trc_coin_approve_opening_inventory(1000000, 'TQ10 opening', $1)", [
        `open-tq10-${randomUUID()}`,
      ])
    );
  }

  // ---------------------------------------------------------------------------
  // Claim journeys
  // ---------------------------------------------------------------------------
  await runAsAuth(ownerId, (c) =>
    c.query("select public.trc_coin_fund_promotional_allocation(500, $1, 'tq10 claim pool')", [
      `promo-tq10-${randomUUID()}`,
    ])
  );

  const claimer = await makeUser("claim_user");
  const firstClaim = (
    await runAsAuth(claimer, (c) => c.query("select public.trc_claim_daily_promotional() as r"))
  ).rows[0].r;
  const promoAfterFirst = await getBalance(`user:${claimer}:trc_coin:promotional`);
  pass(
    "claim: first grant credits exactly 5 promotional TRC",
    Number(firstClaim?.amount) === 5 &&
      firstClaim?.classification === "promotional" &&
      promoAfterFirst === 5 &&
      firstClaim?.idempotent !== true,
    `amount=${firstClaim?.amount}, class=${firstClaim?.classification}, promo=${promoAfterFirst}, idempotent=${firstClaim?.idempotent}`
  );

  const secondClaim = (
    await runAsAuth(claimer, (c) => c.query("select public.trc_claim_daily_promotional() as r"))
  ).rows[0].r;
  const promoAfterSecond = await getBalance(`user:${claimer}:trc_coin:promotional`);
  const claimRows = Number(
    (
      await admin.query(
        `select count(*)::int as n from public.trc_daily_promotional_claims
          where user_id = $1 and claim_day = public.trc_lagos_today()`,
        [claimer]
      )
    ).rows[0].n
  );
  pass(
    "claim: duplicate same Lagos day does not double-credit",
    secondClaim?.idempotent === true &&
      Number(secondClaim?.amount) === 5 &&
      promoAfterSecond === 5 &&
      claimRows === 1,
    `idempotent=${secondClaim?.idempotent}, amount=${secondClaim?.amount}, promo=${promoAfterSecond}, rows=${claimRows}`
  );

  const status = (
    await runAsAuth(claimer, (c) => c.query("select public.trc_daily_claim_status() as r"))
  ).rows[0].r;
  pass(
    "claim: status reports already claimed for today",
    status?.claimed === true && status?.available === false,
    `claimed=${status?.claimed}, available=${status?.available}`
  );

  // ---------------------------------------------------------------------------
  // Raffle list hygiene + entry denials
  // ---------------------------------------------------------------------------
  const orphanOpen = Number(
    (
      await admin.query(`
        select count(*)::int as n
        from public.trc_raffle_draws
        where status in ('scheduled', 'open')
          and (sales_close_at is null or draw_at is null)
      `)
    ).rows[0].n
  );
  pass(
    "raffle: no orphan open/scheduled draws missing schedule",
    orphanOpen === 0,
    `count=${orphanOpen}`
  );

  await admin.query("select set_config('request.jwt.claim.role', 'service_role', false)");
  await admin.query(
    "select public.trc_raffle_generate_weekly_instances((timezone('Africa/Lagos', now()))::date, 14)"
  );

  const sellable = (
    await admin.query(
      `select d.id, d.ticket_price
         from public.trc_raffle_draws d
        where d.status in ('scheduled','open')
          and d.seed_commit is not null
          and d.sales_close_at > now() + interval '1 day'
          and d.draw_at is not null
        order by d.sales_close_at
        limit 1`
    )
  ).rows[0];
  if (!sellable) throw new Error("no sellable raffle draw after generator");
  const price = Number(sellable.ticket_price);

  const broke = await makeUser("raffle_broke");
  await fundOrdinary(broke, 0);
  let insufficientErr = "";
  try {
    await runAsAuth(broke, (c) =>
      c.query(
        "select public.trc_raffle_buy_tickets($1::uuid, 1, true, true, $2::text, 0) as r",
        [sellable.id, `tq10-broke-${randomUUID()}`]
      )
    );
  } catch (e) {
    insufficientErr = e.message || String(e);
  }
  const brokeTickets = Number(
    (
      await admin.query(
        "select count(*)::int as n from public.trc_raffle_tickets where draw_id=$1 and user_id=$2",
        [sellable.id, broke]
      )
    ).rows[0].n
  );
  pass(
    "raffle: insufficient Ordinary balance denies entry",
    /insufficient/i.test(insufficientErr) && brokeTickets === 0,
    `error="${insufficientErr}", tickets=${brokeTickets}`
  );

  // Closed-draw denial on a dedicated fixture (does not mutate generator draws used later in CI).
  const closedAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
  const drawAt = new Date(closedAt.getTime() + 60 * 60 * 1000);
  const seedCommit = createHash("sha256").update(`tq10-closed-${randomUUID()}`).digest("hex");
  const closedDraw = (
    await admin.query(
      `insert into public.trc_raffle_draws (
         weekday, ticket_price, winner_count, draw_time_local, status,
         sales_close_at, draw_at, seed_commit, audience_scope
       ) values (
         3, $1, 1, '20:00', 'closed', $2::timestamptz, $3::timestamptz, $4, 'all'
       )
       returning id, ticket_price`,
      [price, closedAt.toISOString(), drawAt.toISOString(), seedCommit]
    )
  ).rows[0];

  const funded = await makeUser("raffle_closed");
  await fundOrdinary(funded, Math.max(price * 5, 1000));
  let closedErr = "";
  try {
    await runAsAuth(funded, (c) =>
      c.query(
        "select public.trc_raffle_buy_tickets($1::uuid, 1, true, true, $2::text, 0) as r",
        [closedDraw.id, `tq10-closed-${randomUUID()}`]
      )
    );
  } catch (e) {
    closedErr = e.message || String(e);
  }
  const closedTickets = Number(
    (
      await admin.query(
        "select count(*)::int as n from public.trc_raffle_tickets where draw_id=$1 and user_id=$2",
        [closedDraw.id, funded]
      )
    ).rows[0].n
  );
  pass(
    "raffle: closed draw denies entry",
    /not open for sales|sales closed|not open/i.test(closedErr) && closedTickets === 0,
    `error="${closedErr}", tickets=${closedTickets}`
  );

  // ---------------------------------------------------------------------------
  // P2P happy path (oversell + escrow denial already covered elsewhere)
  // ---------------------------------------------------------------------------
  const trader = await makeUser("p2p_trader");
  await admin.query("select public.trc_coin_ensure_user_accounts($1::uuid, true)", [trader]);
  await admin.query(
    `update public.trc_coin_balance_projections p set balance = 1000000
       from public.trc_coin_accounts a
      where a.id = p.account_id and a.code like '%' || $1::text || '%'`,
    [trader]
  );
  const profile = (
    await admin.query(
      `insert into public.trc_trader_profiles
         (user_id, legal_name, username, nationality, country_of_operation, status, payment_methods, settlement_json)
       values ($1, 'TQ10 Trader', $2, 'Nigeria', 'Nigeria', 'approved', '["bank_transfer"]', '{"whatsapp_number":"+2348012345678"}'::jsonb)
       returning id`,
      [trader, `tq10t_${trader.slice(0, 8)}`]
    )
  ).rows[0];
  const offer = (
    await admin.query(
      `insert into public.trc_trader_offers
         (trader_profile_id, trader_user_id, side, asset_unit, rate_ngn, available_qty, min_qty, payment_methods, status)
       values ($1, $2, 'sell', 'trc_coin', 1000, 10, 1, '["bank_transfer"]', 'active')
       returning id, available_qty`,
      [profile.id, trader]
    )
  ).rows[0];
  const buyer = await makeUser("p2p_buyer");
  // Return type is a composite row; project .id so node-pg yields a UUID scalar
  // (select … as o leaves a stringified record without .id).
  const orderId = (
    await runAsAuth(buyer, (c) =>
      c.query(
        "select (public.trc_p2p_create_order($1::uuid, $2::numeric, $3::numeric, $4::text, $5::text, $6::jsonb)).id as id",
        [offer.id, 3, 1000, `p2p-tq10-${randomUUID()}`, "bank_transfer", JSON.stringify({ whatsapp_number: "+2348022222222" })]
      )
    )
  ).rows[0]?.id;
  const afterQty = Number(
    (
      await admin.query("select available_qty from public.trc_trader_offers where id = $1", [
        offer.id,
      ])
    ).rows[0].available_qty
  );
  const reserved = Number(
    (
      await admin.query(
        "select coalesce(sum(coin_qty),0)::numeric as q from public.trc_p2p_orders where offer_id = $1",
        [offer.id]
      )
    ).rows[0].q
  );
  pass(
    "p2p: user_buys happy path reserves inventory",
    Boolean(orderId) && afterQty === 7 && reserved === 3,
    `order=${orderId}, available_qty=${afterQty}, reserved=${reserved}`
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
