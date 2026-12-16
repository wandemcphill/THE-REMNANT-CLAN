// Real-database SQL-layer test for Property Tycoon (constraints, RLS, column grants, chat channel isolation, ledger gate).\n// Everything runs in ONE transaction that is ALWAYS rolled back. Usage:\n//   DATABASE_URL=postgresql://... node scripts/tycoon/db-sql-check.cjs     (credentials come from the environment only)\n//   FIX_SQL=<file> additionally applies a migration inside the same rolled-back transaction (dry validation).

const crypto = require("crypto");
const { Client } = require("pg");

const results = [];
let c;
let sp = 0;
const uid = () => crypto.randomUUID();

async function tryQ(sql, params) {
  const name = `sp${++sp}`;
  await c.query(`savepoint ${name}`);
  try {
    const r = await c.query(sql, params);
    await c.query(`release savepoint ${name}`);
    return { ok: true, rows: r.rows };
  } catch (e) {
    await c.query(`rollback to savepoint ${name}`);
    return { ok: false, err: e.message, code: e.code };
  }
}
// run sql as a DB role with JWT claims; always returns to the session role
async function asRole(role, userId, sql, params) {
  const name = `sp${++sp}`;
  await c.query(`savepoint ${name}`);
  try {
    const claims = JSON.stringify(userId ? { sub: userId, role } : { role });
    await c.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true), set_config('request.jwt.claim.role', $3, true)`, [claims, userId || "", role]);
    await c.query(`set local role ${role}`);
    const r = await c.query(sql, params);
    await c.query(`reset role`);
    await c.query(`release savepoint ${name}`);
    return { ok: true, rows: r.rows };
  } catch (e) {
    await c.query(`rollback to savepoint ${name}`);
    return { ok: false, err: e.message, code: e.code };
  }
}
function check(name, cond, detail) {
  results.push({ name, pass: !!cond, detail: cond ? "" : detail });
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  -> " + detail}`);
}
const expectFail = (name, r, re) => check(name, !r.ok && (!re || re.test(r.err)), r.ok ? "unexpectedly succeeded" : r.err);
const expectOk = (name, r) => check(name, r.ok, r.err);

(async () => {
  c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  await c.query("begin");
  try {
    // ---- users (profiles are created by the on_auth_user_created trigger)
    const [u1, u2, u3] = [uid(), uid(), uid()];
    for (const [i, id] of [u1, u2, u3].entries()) {
      const r = await tryQ(
        `insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
         values ($1,'authenticated','authenticated',$2,$3::jsonb, now(), now())`,
        [id, `ptt-test-${i}-${id.slice(0, 6)}@example.invalid`, JSON.stringify({ username: `ptt_test_${i}_${id.slice(0, 6)}`, display_name: `PTT Test ${i}` })]
      );
      if (!r.ok) throw new Error("cannot create test user: " + r.err);
    }
    const prof = await c.query("select count(*)::int n from public.profiles where id = any($1)", [[u1, u2, u3]]);
    check("test users + profiles created (trigger)", prof.rows[0].n === 3, `profiles=${prof.rows[0].n}`);

    if (process.env.FIX_SQL) { for (const p of process.env.FIX_SQL.split(';')) { await c.query(require('fs').readFileSync(p, 'utf8')); console.log('applied fix SQL inside txn: ' + p); } }
    // ---- constraints
    const code = () => crypto.randomBytes(4).toString("hex").toUpperCase().slice(0, 7);
    const roomIns = (over) => {
      const base = { code: code(), host_user_id: u1, visibility: "public", mode: "FRIENDLY", entry_trc: 0, ...over };
      const cols = Object.keys(base);
      return [`insert into public.trc_property_rooms (${cols.join(",")}) values (${cols.map((_, i) => `$${i + 1}`).join(",")}) returning id`, Object.values(base)];
    };
    expectFail("CHECK: FRIENDLY room cannot carry an entry fee", await tryQ(...roomIns({ entry_trc: 5 })), /check/i);
    expectFail("CHECK: real-value (CAPITALIST) room must carry a stake", await tryQ(...roomIns({ mode: "CAPITALIST", entry_trc: 0 })), /check/i);
    expectFail("CHECK: invalid room code rejected", await tryQ(...roomIns({ code: "ab" })), /check/i);
    expectFail("CHECK: invalid objective rejected (old LAST_PLAYER_STANDING bug)", await tryQ(...roomIns({ objective: "LAST_PLAYER_STANDING" })), /check/i);
    expectFail("CHECK: max_players < min_players rejected", await tryQ(...roomIns({ min_players: 4, max_players: 3 })), /check/i);

    const pub = await tryQ(...roomIns({ visibility: "public" }));
    const priv = await tryQ(...roomIns({ visibility: "private" }));
    expectOk("insert public + private FRIENDLY rooms", { ok: pub.ok && priv.ok, err: pub.err || priv.err });
    const pubId = pub.rows[0].id, privId = priv.rows[0].id;

    // ---- seats
    const seatIns = (room, user, seat, hash) =>
      tryQ(`insert into public.trc_property_room_seats (room_id,user_id,seat,display_name,session_token_hash) values ($1,$2,$3,'x',$4)`, [room, user, seat, hash]);
    expectOk("seat host in public room", await seatIns(pubId, u1, 1, "sha256:aaa"));
    expectFail("UNIQUE: two active players cannot share a seat", await seatIns(pubId, u2, 1, "sha256:bbb"), /unique|duplicate/i);
    expectFail("CHECK: seat number must be 1..6", await seatIns(pubId, u2, 7, "sha256:bbb"), /check/i);
    expectOk("seat second player in public room", await seatIns(pubId, u2, 2, "sha256:bbb"));
    expectOk("seat host in private room", await seatIns(privId, u1, 1, "sha256:ccc"));

    // ---- game_type constraints
    const m = await tryQ(`insert into public.trc_arena_matches (game_type, status) values ('property_tycoon', 'scheduled') returning id`);
    if (!m.ok) {
      const m2 = await tryQ(`insert into public.trc_arena_matches (game_type, status) values ('property_tycoon', 'live') returning id`);
      check("arena match accepts game_type property_tycoon", m2.ok, `${m.err} / ${m2.err}`);
      m.ok = m2.ok; m.rows = m2.rows;
    } else check("arena match accepts game_type property_tycoon", true);
    expectFail("arena match still rejects unknown game_type", await tryQ(`insert into public.trc_arena_matches (game_type) values ('not_a_game')`), /check/i);
    const matchId = m.rows && m.rows[0] && m.rows[0].id;

    // ---- RLS: rooms and seats
    const roomsFor = (role, user) => asRole(role, user, "select id from public.trc_property_rooms where id = any($1)", [[pubId, privId]]);
    let r = await roomsFor("authenticated", u3);
    check("RLS rooms: outsider sees the public room only", r.ok && r.rows.length === 1 && r.rows[0].id === pubId, JSON.stringify(r));
    r = await roomsFor("authenticated", u1);
    check("RLS rooms: host sees public + private", r.ok && r.rows.length === 2, JSON.stringify(r));
    r = await roomsFor("anon", null);
    expectFail("RLS rooms: anon has no access", r, /permission denied/i);
    expectFail("COLUMN GRANT: clients cannot select invited_user_ids", await asRole("authenticated", u3, "select invited_user_ids from public.trc_property_rooms"), /permission denied/i);
    expectFail("COLUMN GRANT: clients cannot select session_token_hash", await asRole("authenticated", u1, "select session_token_hash from public.trc_property_room_seats"), /permission denied/i);
    expectFail("COLUMN GRANT: clients cannot select session_expires_at", await asRole("authenticated", u1, "select session_expires_at from public.trc_property_room_seats"), /permission denied/i);
    r = await asRole("authenticated", u3, "select user_id, seat from public.trc_property_room_seats where room_id = any($1)", [[pubId, privId]]);
    check("RLS seats: outsider sees public-room seats only, never private", r.ok && r.rows.length === 2, JSON.stringify(r));
    expectFail("RLS rooms: clients cannot insert rooms", await asRole("authenticated", u3, `insert into public.trc_property_rooms (code, host_user_id) values ('ZZZZZZ', $1)`, [u3]), /permission denied|row-level/i);
    expectFail("RLS seats: clients cannot update seats", await asRole("authenticated", u1, "update public.trc_property_room_seats set ready = true"), /permission denied/i);
    expectFail("RLS ledger refs: clients cannot read", await asRole("authenticated", u1, "select * from public.trc_property_ledger_refs"), /permission denied/i);
    r = await asRole("service_role", null, "select count(*)::int n from public.trc_property_rooms where id = any($1)", [[pubId, privId]]);
    check("service_role can read all rooms (server path)", r.ok && r.rows[0].n === 2, JSON.stringify(r));

    // ---- RLS: chat channels
    if (matchId) {
      await c.query("insert into public.trc_arena_participants (match_id,user_id,seat_order) values ($1,$2,1),($1,$3,2)", [matchId, u1, u2]);
      for (const ch of ["public", "players", "spectators"]) {
        await c.query("insert into public.trc_arena_chat_messages (match_id,user_id,body,channel) values ($1,$2,$3,$4)", [matchId, u1, `msg-${ch}`, ch]);
      }
      const seen = async (role, user) => {
        const q = await asRole(role, user, "select channel from public.trc_arena_chat_messages where match_id=$1 order by channel", [matchId]);
        return q.ok ? q.rows.map((x) => x.channel).join(",") : "ERR " + q.err;
      };
      check("chat RLS: participant sees public + players, not spectators", (await seen("authenticated", u2)) === "players,public", await seen("authenticated", u2));
      check("chat RLS: spectator sees public + spectators, NEVER players", (await seen("authenticated", u3)) === "public,spectators", await seen("authenticated", u3));
      { const a = await seen("anon", null); check("chat RLS: anon sees no players/spectators chat (denied or public only)", a === "public" || /permission denied/.test(a), a); }
      expectFail("chat RLS: spectator cannot write to players channel", await asRole("authenticated", u3, "insert into public.trc_arena_chat_messages (match_id,user_id,body,channel) values ($1,$2,'leak','players')", [matchId, u3]), /row-level|violates/i);
      expectFail("chat RLS: spectator cannot write to spectators channel directly", await asRole("authenticated", u3, "insert into public.trc_arena_chat_messages (match_id,user_id,body,channel) values ($1,$2,'x','spectators')", [matchId, u3]), /row-level|violates/i);
      expectOk("chat RLS: user can still write to public channel", await asRole("authenticated", u3, "insert into public.trc_arena_chat_messages (match_id,user_id,body,channel) values ($1,$2,'hi','public')", [matchId, u3]));
      // Tycoon matches have NO trc_arena_participants rows (registerMatch never writes them): roles must come from room seats
      await c.query("delete from public.trc_arena_participants where match_id = $1", [matchId]);
      await c.query("update public.trc_property_rooms set match_id = $1 where id = $2", [matchId, pubId]);
      {
        const s2 = async (role, user) => { const q = await asRole(role, user, "select distinct channel from public.trc_arena_chat_messages where match_id=$1 order by channel", [matchId]); return q.ok ? q.rows.map((x) => x.channel).join(",") : "ERR " + q.err; };
        const sp = await s2("authenticated", u2), ss = await s2("authenticated", u3);
        check("chat RLS (seat-based, no participants rows): seated player sees public + players, not spectators", sp === "players,public", sp);
        check("chat RLS (seat-based): spectator still never sees players chat", ss === "public,spectators" || ss === "public,spectators", ss);
      }
    } else check("chat RLS tests (needs arena match)", false, "no match id");

    // ---- ledger gate: trc_property_tycoon_post
    const ESC = "platform:trc_coin:property_tycoon_escrow";
    const escRow = await c.query("select id from public.trc_coin_accounts where code=$1", [ESC]);
    check("escrow account exists", escRow.rows.length === 1, "missing");
    const payload = (over) => JSON.stringify({
      idempotency_key: "ptt-sqltest-" + uid(), reference: "PTT-SQLTEST", reason: "property_tycoon_entry", source_tag: "property_tycoon_entry",
      actor_user_id: u2, external_reference: "sqltest", metadata: { kind: "entry" },
      postings: [
        { account_code: `user:${u2}:trc_coin`, amount: "-10.0000", reason: "ptt_entry_debit" },
        { account_code: ESC, amount: "10.0000", reason: "ptt_entry_escrow" },
      ], ...over });
    const post = (role, user, p) => asRole(role, user, "select public.trc_property_tycoon_post($1::jsonb) as r", [p]);
    expectFail("post fn: authenticated users are refused", await post("authenticated", u2, payload()), /permission denied|owner or service/i);
    expectFail("post fn: anon is refused", await post("anon", null, payload()), /permission denied/i);
    expectFail("post fn: disallowed reason refused (service_role)", await post("service_role", null, payload({ reason: "withdrawal" })), /reason not permitted/i);
    expectFail("post fn: arbitrary treasury account refused", await post("service_role", null, payload({ postings: [{ account_code: "platform:trc_coin:treasury", amount: "-10.0000" }, { account_code: ESC, amount: "10.0000" }] })), /not permitted/i);
    expectFail("post fn: posting without escrow refused", await post("service_role", null, payload({ postings: [{ account_code: `user:${u2}:trc_coin`, amount: "-10.0000" }, { account_code: `user:${u1}:trc_coin`, amount: "10.0000" }] })), /escrow/i);
    expectFail("post fn: fee account refused outside settlement", await post("service_role", null, payload({ postings: [{ account_code: "platform:trc_coin:fee", amount: "10.0000" }, { account_code: ESC, amount: "-10.0000" }] })), /fee account only/i);
    expectFail("post fn: unfunded wallet cannot enter (no money from nothing)", await post("service_role", null, payload()), /insufficient|balance|negative|funds/i);

    // funded path inside the rolled-back txn: credit the wallet via the projection, then post entry, replay, settle
    await c.query("select public.trc_coin_ensure_user_accounts($1, false)", [u2]);
    const w = await tryQ("select a.id from public.trc_coin_accounts a where a.code = $1", [`user:${u2}:trc_coin`]);
    check("user wallet account auto-created by the posting gate", w.ok && w.rows.length === 1, JSON.stringify(w));
    if (w.ok && w.rows.length === 1) {
      const fund = await tryQ("update public.trc_coin_balance_projections set balance = 100 where account_id = $1", [w.rows[0].id]);
      if (fund.ok) {
        const bal = async (code) => (await c.query("select p.balance::text b from public.trc_coin_balance_projections p join public.trc_coin_accounts a on a.id=p.account_id where a.code=$1", [code])).rows[0]?.b;
        const key = "ptt-sqltest-fixed-" + uid();
        const p = payload({ idempotency_key: key });
        const e1 = await post("service_role", null, p);
        expectOk("post fn: funded entry (wallet -> escrow) succeeds", e1);
        if (e1.ok) {
          check("balances: wallet 90, escrow 10", Number(await bal(`user:${u2}:trc_coin`)) === 90 && Number(await bal(ESC)) === 10, `${await bal(`user:${u2}:trc_coin`)} / ${await bal(ESC)}`);
          const e2 = await post("service_role", null, p);
          check("idempotent replay does not double-charge", e2.ok && Number(await bal(`user:${u2}:trc_coin`)) === 90, JSON.stringify(e2) + " bal=" + (await bal(`user:${u2}:trc_coin`)));
          const s = await post("service_role", null, payload({
            idempotency_key: "ptt-sqltest-settle-" + uid(), reference: "PTT-SQLTEST-SETTLE-" + uid().slice(0, 8), reason: "property_tycoon_settlement", source_tag: "property_tycoon_settlement", metadata: { kind: "settle" },
            postings: [
              { account_code: ESC, amount: "-10.0000", reason: "ptt_settle_escrow" },
              { account_code: `user:${u1}:trc_coin:withdrawable_prize`, amount: "9.0000", reason: "ptt_prize" },
              { account_code: "platform:trc_coin:fee", amount: "1.0000", reason: "ptt_fee" },
            ] }));
          expectOk("post fn: settlement (escrow -> prize + fee) succeeds", s);
          if (s.ok) check("escrow returns to 0 after settlement", Number(await bal(ESC)) === 0, await bal(ESC));
        }
      } else check("fund test wallet inside txn (projection update)", false, fund.err);
    }
  } catch (e) {
    console.log("HARNESS ERROR:", e.message);
    results.push({ name: "harness", pass: false, detail: e.message });
  } finally {
    await c.query("rollback");
    const chk = await c.query("select (select count(*) from public.trc_property_rooms)::int rooms, (select count(*) from public.trc_property_room_seats)::int seats, (select count(*) from public.trc_property_ledger_refs)::int refs, (select count(*) from public.trc_arena_matches)::int matches, (select count(*) from public.profiles)::int profiles, (select count(*) from auth.users where email like 'ptt-test-%@example.invalid')::int test_users");
    console.log("AFTER ROLLBACK (expect 0,0,0,2,2,0):", JSON.stringify(chk.rows[0]));
    const pass = results.filter((x) => x.pass).length;
    console.log(`\n${pass}/${results.length} checks passed`);
    await c.end();
  }
})();
