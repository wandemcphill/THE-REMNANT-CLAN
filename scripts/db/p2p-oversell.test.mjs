// Concurrent P2P offer oversell test against a DISPOSABLE replay database only.
// Usage: TRC_TEST_DATABASE_URL=postgresql://trc@127.0.0.1:5432/trc_replay node scripts/db/p2p-oversell.test.mjs
//
// Three buyers race for more TRC Coin than an offer holds. The offer row is locked in
// trc_p2p_create_order, so only what is available can be reserved. Checks that the sum of
// reserved orders never exceeds the offer's starting inventory, and that available_qty is
// reduced by exactly what was reserved.
import pg from "pg";
import { randomUUID } from "node:crypto";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
const host = new URL(url).hostname;
if (!["localhost", "127.0.0.1", "::1"].includes(host)) throw new Error("refusing non-loopback database");

const admin = new pg.Client({ connectionString: url });
await admin.connect();

// Official platform identity (Mumcy Imisi) must exist before any profile is created.
{
  const existing = await admin.query("select id from public.profiles where role = 'mumcy_imisi' limit 1");
  if (existing.rowCount === 0) {
    const pid = randomUUID();
    await admin.query("insert into auth.users (id, email) values ($1, $2)", [pid, `platform-${pid}@test.invalid`]);
    await admin.query(
      `insert into public.profiles (id, username, display_name, role) values ($1, 'mumcyimisi', 'Mumcy Imisi', 'mumcy_imisi')`,
      [pid]
    );
  }
}

async function makeUser(label) {
  const id = randomUUID();
  await admin.query("insert into auth.users (id, email) values ($1, $2)", [id, `${label}-${id}@test.invalid`]);
  await admin.query(
    `insert into public.profiles (id, username, display_name) values ($1, $2, $3)`,
    [id, `${label}${id.slice(0, 8)}`, label]
  );
  await admin.query("select public.trc_coin_ensure_user_accounts($1::uuid, false)", [id]);
  return id;
}

// Trader: approved profile with an active TRC Coin sell offer holding 10 coins.
const trader = await makeUser("trader");
const profile = (await admin.query(
  `insert into public.trc_trader_profiles
     (user_id, legal_name, username, nationality, country_of_operation, status, payment_methods, settlement_json)
   values ($1, 'Test Trader', 'testtrader', 'Nigeria', 'Nigeria', 'approved', '["bank_transfer"]', '{"whatsapp_number":"+2348012345678"}'::jsonb)
   returning id`, [trader]
)).rows[0];
// Create the trader-side accounts that the offer's escrow uses, then fund them (local test only).
await admin.query("select public.trc_coin_ensure_user_accounts($1::uuid, true)", [trader]);
const funded = await admin.query(
  `update public.trc_coin_balance_projections p set balance = 1000000
     from public.trc_coin_accounts a
    where a.id = p.account_id and a.code like '%' || $1::text || '%'
    returning a.code`, [trader]
);
if (funded.rowCount === 0) throw new Error("no trader accounts to fund");
const offer = (await admin.query(
  `insert into public.trc_trader_offers
     (trader_profile_id, trader_user_id, side, asset_unit, rate_ngn, available_qty, min_qty, payment_methods, status)
   values ($1, $2, 'sell', 'trc_coin', 1000, 10, 1, '["bank_transfer"]', 'active')
   returning id, available_qty`, [profile.id, trader]
)).rows[0];
const startingQty = Number(offer.available_qty);

// Three buyers, each asking for 6 coins at the same moment. Only one can fit in 10.
const buyers = [];
for (let i = 0; i < 3; i++) buyers.push(await makeUser(`buyer${i}`));

async function reserve(uid, qty) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("set local role authenticated");
    await c.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);
    const r = await c.query(
      "select public.trc_p2p_create_order($1::uuid, $2::numeric, $3::numeric, $4::text, $5::text, $6::jsonb) as o",
      [offer.id, qty, 1000, `p2p-${randomUUID()}`, "bank_transfer", JSON.stringify({ whatsapp_number: "+2348022222222" })]
    );
    await c.query("commit");
    return { ok: true, id: r.rows[0].o.id };
  } catch (e) {
    await c.query("rollback").catch(() => {});
    return { ok: false, err: e.message };
  } finally {
    await c.end();
  }
}

const results = await Promise.all(buyers.map((uid) => reserve(uid, 6)));
const okCount = results.filter((r) => r.ok).length;
const failMsgs = results.filter((r) => !r.ok).map((r) => r.err);
const reserved = Number((await admin.query(
  "select coalesce(sum(coin_qty),0)::numeric as q from public.trc_p2p_orders where offer_id = $1", [offer.id]
)).rows[0].q);
const after = Number((await admin.query(
  "select available_qty from public.trc_trader_offers where id = $1", [offer.id]
)).rows[0].available_qty);

const lines = [];
const pass = (name, ok, detail) => lines.push(`${ok ? "PASS" : "FAIL"}  ${name}  -- ${detail}`);
pass("oversell: three concurrent 6-coin buys on a 10-coin offer",
  okCount === 1 && failMsgs.every((m) => m.includes("insufficient offer inventory")),
  `successes=${okCount}, errors=${JSON.stringify([...new Set(failMsgs)])}`);
pass("reserved never exceeds starting inventory", reserved <= startingQty,
  `reserved=${reserved}, starting=${startingQty}`);
pass("available_qty reduced by exactly what was reserved", Math.abs(after - (startingQty - reserved)) < 1e-6,
  `available_qty=${after}, expected=${startingQty - reserved}`);

console.log(lines.join("\n"));
const failed = lines.filter((l) => l.startsWith("FAIL")).length;
await admin.end();
console.log(failed === 0 ? "ALL PASSED" : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
