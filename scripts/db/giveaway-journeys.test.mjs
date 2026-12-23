// FP-GIVEAWAY journey retests: recharge PIN + lucky-draw enter/draw/denials.
// Disposable replay DB only — never production / remote. No live DB apply.
// Usage: TRC_TEST_DATABASE_URL=postgresql://trc@127.0.0.1:5432/trc_replay \
//   node scripts/db/giveaway-journeys.test.mjs
//
// Kept separate from paid weekday TRC Coin raffle (#273 / claim-raffle-p2p-journeys).
// Gaps filled (phase0-tail covers service_role draw loyalty; p0 covers ticket burn once):
//   - lucky_draw free enter + admin draw + replay
//   - recharge_card enter + draw assigns PIN (winner_user_id + revealed_at)
//   - insufficient loyalty tickets denial
//   - subscribers_only denial for non-subscriber
//   - inactive giveaway enter denial
//   - non-admin draw denial
//   - assert no trc_raffle_* tables mutated by these journeys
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

async function makeUser(label, role = "member", extras = {}) {
  const id = randomUUID();
  await admin.query("insert into auth.users (id, email) values ($1, $2)", [
    id,
    `${label}-${id}@test.invalid`,
  ]);
  await admin.query(
    `insert into public.profiles (id, username, display_name, role, is_subscriber, raffle_tickets, loyalty_points)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [
      id,
      `${label}_${id.slice(0, 8)}`,
      label,
      role,
      extras.is_subscriber === true,
      extras.raffle_tickets ?? 0,
      extras.loyalty_points ?? 0,
    ]
  );
  await admin.query("select public.trc_coin_ensure_member_classifications($1::uuid)", [id]);
  return id;
}

async function createGiveaway(fields) {
  const row = (
    await admin.query(
      `insert into public.giveaways
         (title, description, prize_summary, giveaway_type, audience_scope, ticket_cost, winner_count, ends_at, status, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, now() + interval '1 day', $8, $9)
       returning id`,
      [
        fields.title,
        fields.description ?? "FP-GIVEAWAY journey",
        fields.prize_summary ?? "Test prize",
        fields.giveaway_type ?? "lucky_draw",
        fields.audience_scope ?? "all",
        fields.ticket_cost ?? 0,
        fields.winner_count ?? 1,
        fields.status ?? "active",
        fields.created_by ?? null,
      ]
    )
  ).rows[0];
  return row.id;
}

async function raffleTicketSnapshot() {
  const r = await admin.query(
    `select
       (select count(*)::int from public.trc_raffle_draws) as draws,
       (select count(*)::int from public.trc_raffle_tickets) as tickets`
  );
  return r.rows[0];
}

try {
  let ownerId = (
    await admin.query("select id from public.profiles where role = 'mumcy_imisi' limit 1")
  ).rows[0]?.id;
  if (!ownerId) {
    ownerId = await makeUser("mumcy_owner", "mumcy_imisi");
  }

  const raffleBefore = await raffleTicketSnapshot();

  // ---------------------------------------------------------------------------
  // 1. Lucky draw: free enter → admin draw → replay draw
  // ---------------------------------------------------------------------------
  const luckyMember = await makeUser("lucky_member", "member", {
    raffle_tickets: 0,
    loyalty_points: 5,
  });
  const luckySecondMember = await makeUser("lucky_second_member", "member", {
    raffle_tickets: 0,
    loyalty_points: 0,
  });
  const luckyId = await createGiveaway({
    title: "Lucky Journey",
    giveaway_type: "lucky_draw",
    ticket_cost: 0,
    winner_count: 2,
    created_by: ownerId,
  });

  const luckyEnter = (
    await runAsAuth(luckyMember, (c) =>
      c.query("select public.enter_clan_giveaway($1::uuid) as r", [luckyId])
    )
  ).rows[0].r;
  await runAsAuth(luckySecondMember, (c) =>
    c.query("select public.enter_clan_giveaway($1::uuid) as r", [luckyId])
  );
  const luckyEnterReplay = (
    await runAsAuth(luckyMember, (c) =>
      c.query("select public.enter_clan_giveaway($1::uuid) as r", [luckyId])
    )
  ).rows[0].r;
  const luckyPoints = (
    await admin.query("select loyalty_points, raffle_tickets from public.profiles where id = $1", [
      luckyMember,
    ])
  ).rows[0];
  pass(
    "lucky_draw: free enter awards +10 loyalty once; replay is idempotent",
    luckyEnter?.entered === true &&
      luckyEnter?.replayed === false &&
      luckyEnterReplay?.entered === true &&
      luckyEnterReplay?.replayed === true &&
      Number(luckyPoints.loyalty_points) === 15 &&
      Number(luckyPoints.raffle_tickets) === 0,
    `enter=${JSON.stringify(luckyEnter)} replay=${JSON.stringify(luckyEnterReplay)} pts=${luckyPoints.loyalty_points} tickets=${luckyPoints.raffle_tickets}`
  );

  const luckyDraw = (
    await runAsAuth(ownerId, (c) =>
      c.query("select public.draw_giveaway_winners($1::uuid) as r", [luckyId])
    )
  ).rows[0].r;
  const luckyDrawReplay = (
    await runAsAuth(ownerId, (c) =>
      c.query("select public.draw_giveaway_winners($1::uuid) as r", [luckyId])
    )
  ).rows[0].r;
  const luckyAfterDraw = (
    await admin.query(
      `select g.status, e.is_winner, p.loyalty_points
         from public.giveaways g
         join public.giveaway_entries e on e.giveaway_id = g.id and e.user_id = $2
         join public.profiles p on p.id = $2
        where g.id = $1`,
      [luckyId, luckyMember]
    )
  ).rows[0];
  pass(
    "lucky_draw: admin draw selects winner once; replay does not re-award +100",
    luckyDraw?.winners_selected === 2 &&
      luckyDraw?.replayed === false &&
      luckyDrawReplay?.winners_selected === 2 &&
      luckyDrawReplay?.replayed === true &&
      luckyAfterDraw?.status === "completed" &&
      luckyAfterDraw?.is_winner === true &&
      Number(luckyAfterDraw.loyalty_points) === 115,
    `draw=${JSON.stringify(luckyDraw)} replay=${JSON.stringify(luckyDrawReplay)} status=${luckyAfterDraw?.status} winner=${luckyAfterDraw?.is_winner} pts=${luckyAfterDraw?.loyalty_points}`
  );

  // ---------------------------------------------------------------------------
  // 2. Recharge PIN: enter + draw assigns secret PIN to winner
  // ---------------------------------------------------------------------------
  const pinMember = await makeUser("pin_member", "member", {
    raffle_tickets: 2,
    loyalty_points: 0,
  });
  const pinSecondMember = await makeUser("pin_second_member", "member", {
    raffle_tickets: 1,
    loyalty_points: 0,
  });
  const pinId = await createGiveaway({
    title: "Recharge PIN Journey",
    giveaway_type: "recharge_card",
    ticket_cost: 1,
    winner_count: 1,
    created_by: ownerId,
  });
  const secret = `PIN-${randomUUID().slice(0, 12)}`;
  const pinRow = (
    await admin.query(
      `insert into public.recharge_pins
         (giveaway_id, network, denomination, secret_pin, dial_code)
       values ($1, 'MTN', '₦5,000', $2, '*311*PIN#')
       returning id`,
      [pinId, secret]
    )
  ).rows[0];

  const pinEnter = (
    await runAsAuth(pinMember, (c) =>
      c.query("select public.enter_clan_giveaway($1::uuid) as r", [pinId])
    )
  ).rows[0].r;
  await runAsAuth(pinSecondMember, (c) =>
    c.query("select public.enter_clan_giveaway($1::uuid) as r", [pinId])
  );
  const pinTicketsAfterEnter = (
    await admin.query("select raffle_tickets, loyalty_points from public.profiles where id = $1", [
      pinMember,
    ])
  ).rows[0];
  pass(
    "recharge_card: ticketed enter burns 1 loyalty ticket and awards +10 points",
    pinEnter?.entered === true &&
      pinEnter?.replayed === false &&
      Number(pinTicketsAfterEnter.raffle_tickets) === 1 &&
      Number(pinTicketsAfterEnter.loyalty_points) === 10,
    `enter=${JSON.stringify(pinEnter)} tickets=${pinTicketsAfterEnter.raffle_tickets} pts=${pinTicketsAfterEnter.loyalty_points}`
  );

  const pinDraw = (
    await runAsAuth(ownerId, (c) =>
      c.query("select public.draw_giveaway_winners($1::uuid) as r", [pinId])
    )
  ).rows[0].r;
  const assigned = (
    await admin.query(
      `select winner_user_id::text as winner, revealed_at is not null as revealed, secret_pin, is_redeemed
         from public.recharge_pins where id = $1`,
      [pinRow.id]
    )
  ).rows[0];
  pass(
    "recharge_card: draw assigns PIN to winner with revealed_at (secret preserved)",
    pinDraw?.winners_selected === 1 &&
      pinDraw?.replayed === false &&
      [pinMember, pinSecondMember].includes(assigned?.winner) &&
      assigned?.revealed === true &&
      assigned?.secret_pin === secret &&
      assigned?.is_redeemed === false,
    `draw=${JSON.stringify(pinDraw)} pin=${JSON.stringify(assigned)}`
  );

  // ---------------------------------------------------------------------------
  // 3. Denials
  // ---------------------------------------------------------------------------
  const broke = await makeUser("broke_member", "member", { raffle_tickets: 0 });
  const paidGa = await createGiveaway({
    title: "Ticketed Deny",
    giveaway_type: "lucky_draw",
    ticket_cost: 2,
    created_by: ownerId,
  });
  let insufficientErr = "";
  try {
    await runAsAuth(broke, (c) => c.query("select public.enter_clan_giveaway($1::uuid)", [paidGa]));
  } catch (e) {
    insufficientErr = e.message || String(e);
  }
  pass(
    "deny: insufficient loyalty tickets blocks enter",
    /not enough raffle tickets/i.test(insufficientErr),
    insufficientErr || "(no error)"
  );

  const nonSub = await makeUser("non_sub", "member", {
    is_subscriber: false,
    raffle_tickets: 5,
  });
  const subOnly = await createGiveaway({
    title: "Subscribers Only",
    giveaway_type: "lucky_draw",
    audience_scope: "subscribers_only",
    ticket_cost: 0,
    created_by: ownerId,
  });
  let subErr = "";
  try {
    await runAsAuth(nonSub, (c) => c.query("select public.enter_clan_giveaway($1::uuid)", [subOnly]));
  } catch (e) {
    subErr = e.message || String(e);
  }
  pass(
    "deny: non-subscriber blocked from subscribers_only giveaway",
    /exclusively for mumcy imisi subscribers/i.test(subErr),
    subErr || "(no error)"
  );

  const inactiveId = await createGiveaway({
    title: "Already Done",
    giveaway_type: "lucky_draw",
    ticket_cost: 0,
    status: "completed",
    created_by: ownerId,
  });
  let inactiveErr = "";
  try {
    await runAsAuth(luckyMember, (c) =>
      c.query("select public.enter_clan_giveaway($1::uuid)", [inactiveId])
    );
  } catch (e) {
    inactiveErr = e.message || String(e);
  }
  pass(
    "deny: enter rejected on completed/inactive giveaway",
    /no longer active/i.test(inactiveErr),
    inactiveErr || "(no error)"
  );

  const drawTarget = await createGiveaway({
    title: "Member Draw Deny",
    giveaway_type: "lucky_draw",
    ticket_cost: 0,
    created_by: ownerId,
  });
  await runAsAuth(luckyMember, (c) =>
    c.query("select public.enter_clan_giveaway($1::uuid)", [drawTarget])
  );
  let drawDenyErr = "";
  try {
    await runAsAuth(luckyMember, (c) =>
      c.query("select public.draw_giveaway_winners($1::uuid)", [drawTarget])
    );
  } catch (e) {
    drawDenyErr = e.message || String(e);
  }
  pass(
    "deny: ordinary member cannot run official draw",
    /only mumcy imisi or chief moderators can run the official draw/i.test(drawDenyErr),
    drawDenyErr || "(no error)"
  );

  // ---------------------------------------------------------------------------
  // 4. Separation: paid raffle tables untouched by giveaway journeys
  // ---------------------------------------------------------------------------
  const raffleAfter = await raffleTicketSnapshot();
  pass(
    "separation: giveaway journeys do not mutate trc_raffle_draws / trc_raffle_tickets",
    Number(raffleBefore.draws) === Number(raffleAfter.draws) &&
      Number(raffleBefore.tickets) === Number(raffleAfter.tickets),
    `before=${JSON.stringify(raffleBefore)} after=${JSON.stringify(raffleAfter)}`
  );

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) {
    console.error("FAILED:", failed.map((f) => f.name).join(", "));
    process.exitCode = 1;
  }
} catch (err) {
  console.error("FATAL", err);
  process.exitCode = 1;
} finally {
  await admin.end().catch(() => {});
}
