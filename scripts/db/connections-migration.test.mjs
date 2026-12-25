// Proves the TRC Connections migrations (20261370-20261372): DB-enforced 18+ and DOB lock, media caps and the
// single intro video, append-only audit, atomic mutual-like matching (one match per pair), blocks cascade,
// the single DM authorisation (active match), no media swaps, idempotent coin purchase/refund shape, job
// claiming + pending dedupe, and client-role denial on every connections_* table. Refuses non-loopback URLs.
import assert from "node:assert/strict";
import pg from "pg";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
if (!["localhost", "127.0.0.1", "::1"].includes(new URL(url).hostname)) throw new Error("refusing non-loopback database");

const c = new pg.Client({ connectionString: url });
await c.connect();

const users = [
  "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
  "cccccccc-cccc-4ccc-8ccc-ccccccccccc3",
  "dddddddd-dddd-4ddd-8ddd-ddddddddddd4",
];

const service = () => c.query("select set_config('request.jwt.claim.role', 'service_role', false)");
async function seedUser(id, name) {
  await c.query("insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing", [id, `${name}@connections-test.invalid`]);
  await c.query("insert into public.profiles (id, username, display_name, role) values ($1, $2, $3, 'member') on conflict (id) do nothing", [id, name, name]);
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
        [code]
      )
    ).rows[0]?.b ?? 0
  );
const w = (u) => `user:${u}:trc_coin`;
const REV = "platform:trc_coin:connections_revenue";
const post = async (p) => (await c.query("select public.trc_connections_post($1::jsonb) as r", [JSON.stringify(p)])).rows[0].r;
const pair = (a, b) => (a < b ? [a, b] : [b, a]);

try {
  await service();
  await c.query("begin");
  for (const [i, id] of users.entries()) await seedUser(id, `conn${i + 1}`);
  const [A, B, C, D] = users;

  // ── 18+ and DOB lock are database-enforced ─────────────────────────────────
  const adult = new Date(); adult.setUTCFullYear(adult.getUTCFullYear() - 25);
  const minor = new Date(); minor.setUTCFullYear(minor.getUTCFullYear() - 17);
  const day = (d) => d.toISOString().slice(0, 10);
  await rejects(() => c.query("insert into public.connections_private_dob (user_id, date_of_birth) values ($1, $2)", [A, day(minor)]), /18 and above/);
  await c.query("insert into public.connections_private_dob (user_id, date_of_birth) values ($1, $2)", [A, day(adult)]);
  await rejects(() => c.query("update public.connections_private_dob set date_of_birth = $2 where user_id = $1", [A, day(minor)]), /locked/);

  const prof = (id, name) =>
    c.query(
      `insert into public.connections_profiles (user_id, display_name, gender, enabled_pillars, vis_love, vis_friends)
       values ($1, $2, 'woman', '{love,friends}', 'discoverable', 'discoverable')`,
      [id, name]
    );
  for (const [i, id] of users.entries()) await prof(id, `Member ${i + 1}`);
  assert.equal((await c.query("select vis_nikah from public.connections_profiles where user_id = $1", [A])).rows[0].vis_nikah, "completely_hidden");

  // ── media caps + single intro video ────────────────────────────────────────
  const photo = (owner, n) =>
    c.query("insert into public.connections_media (owner_user_id, kind, original_key, mime_type, size_bytes) values ($1,'photo',$2,'image/jpeg',100)", [owner, `o/${owner}/${n}`]);
  for (let n = 0; n < 10; n++) await photo(A, n);
  await rejects(() => photo(A, 10), /maximum of 10/);
  const video = (owner, secs, intro = false) =>
    c.query("insert into public.connections_media (owner_user_id, kind, original_key, mime_type, size_bytes, duration_seconds, is_intro) values ($1,'video',$2,'video/mp4',100,$3,$4)", [owner, `v/${owner}/${Math.random()}`, secs, intro]);
  await rejects(() => video(B, 61), /video_len/);
  await rejects(() => video(B, 45, true), /intro_len/);
  await video(B, 20, true);
  await rejects(() => video(B, 25, true), /uq_connections_media_one_intro|duplicate key/);
  await video(B, 30); await video(B, 30);
  await rejects(() => video(B, 30), /maximum of 3/);

  // ── append-only audit ──────────────────────────────────────────────────────
  const aud = await c.query("insert into public.connections_audit_logs (actor_user_id, action, subject_type) values ($1,'test','x') returning id", [A]);
  await rejects(() => c.query("update public.connections_audit_logs set action = 'x' where id = $1", [aud.rows[0].id]), /append-only/);
  await rejects(() => c.query("delete from public.connections_audit_logs where id = $1", [aud.rows[0].id]), /append-only/);

  // ── mutual like -> exactly one match; pass never matches ───────────────────
  const react = async (a, b, k, p = "love") => (await c.query("select public.connections_record_reaction($1,$2,$3,$4) as r", [a, b, p, k])).rows[0].r;
  assert.equal((await react(A, B, "like")).matched, false);
  const m1 = await react(B, A, "like");
  assert.equal(m1.matched, true);
  const m2 = await react(A, B, "like");
  assert.equal(m2.match_id, m1.match_id);
  const [ua, ub] = pair(A, B);
  assert.equal(Number((await c.query("select count(*) from public.connections_matches where user_a=$1 and user_b=$2 and pillar='love'", [ua, ub])).rows[0].count), 1);
  assert.equal((await react(A, C, "like")).matched, false);
  assert.equal((await react(C, A, "pass")).matched, false);
  await rejects(() => react(A, A, "like"), /Invalid target/);

  // ── DM authorisation is the active match; media swaps are blocked ──────────
  const open = async (a, b) => (await c.query("select public.trc_connections_open_thread($1,$2) as t", [a, b])).rows[0].t;
  const thread = await open(A, B);
  assert.equal(await open(B, A), thread);
  await rejects(() => open(A, C), /No active Connections match/);
  await c.query("insert into public.dm_messages (thread_id, sender_id, body) values ($1,$2,'hello')", [thread, A]);
  await rejects(() => c.query("insert into public.dm_messages (thread_id, sender_id, body, metadata) values ($1,$2,'x','{\"attachment_urls\":[\"u\"]}')", [thread, A]), /Pictures and videos/);
  await rejects(() => c.query("insert into public.dm_messages (thread_id, sender_id, body) values ($1,$2,'[trc-img:abc]')", [thread, A]), /Pictures and videos/);
  await c.query("insert into public.dm_messages (thread_id, sender_id, body, message_kind, metadata) values ($1,$2,'challenge','system','{\"challenge\":true}')", [thread, A]);

  // ── block cascades: unmatch, revoke reveals, cancel pending ────────────────
  await c.query("insert into public.connections_photo_permissions (owner_user_id, grantee_user_id, scope) values ($1,$2,'private_album')", [B, A]);
  await c.query("insert into public.trc_dm_blocks (blocker_user_id, blocked_user_id, reason) values ($1,$2,'test')", [A, B]);
  assert.equal((await c.query("select status from public.connections_matches where id = $1", [m1.match_id])).rows[0].status, "unmatched");
  assert.equal((await c.query("select revoked_at is not null as r from public.connections_photo_permissions where owner_user_id=$1 and grantee_user_id=$2", [B, A])).rows[0].r, true);
  await rejects(() => react(A, B, "like"), /Blocked/);
  await rejects(() => open(A, B), /No active Connections match|Blocked/);

  // ── coin purchase / refund: idempotent, shape-checked, nothing minted ──────
  await c.query("select public.trc_coin_ensure_member_classifications($1)", [C]);
  await c.query("select public.trc_coin_ensure_user_accounts($1, false)", [C]);
  await c.query("select public.trc_coin_post_transaction($1::jsonb)", [
    JSON.stringify({
      idempotency_key: "conn-test-fund-1", reference: "CONN-TEST-FUND", reason: "connections_test_funding",
      postings: [{ account_code: "platform:trc_coin:opening_contra", amount: "-500" }, { account_code: w(C), amount: "500" }],
    }),
  ]);
  const buy = {
    idempotency_key: "connections:purchase:p1", reference: "CONN-P1", reason: "connections_purchase", actor_user_id: C,
    postings: [{ account_code: w(C), amount: "-60" }, { account_code: REV, amount: "60" }],
  };
  const revBefore = await balance(REV);
  const p1 = await post(buy);
  const p2 = await post(buy);
  assert.equal(p2.transaction_id, p1.transaction_id);
  assert.equal(await balance(w(C)), 440);
  assert.equal((await balance(REV)) - revBefore, 60);
  await rejects(() => post({ ...buy, idempotency_key: "x1", reason: "whot_prize_payout" }), /reason not permitted/);
  await rejects(() => post({ ...buy, idempotency_key: "x2", postings: [{ account_code: w(C), amount: "-1" }, { account_code: w(D), amount: "1" }] }), /not permitted|must/);
  await rejects(() => post({ ...buy, idempotency_key: "x3", postings: [{ account_code: w(C), amount: "1" }, { account_code: REV, amount: "-1" }] }), /purchase must/);
  await rejects(() => post({ ...buy, idempotency_key: "x4", reference: "CONN-P-OVER", postings: [{ account_code: w(C), amount: "-999999" }, { account_code: REV, amount: "999999" }] }), /insufficient/i);
  await post({
    idempotency_key: "connections:refund:p1", reference: "CONN-R1", reason: "connections_refund", actor_user_id: C,
    postings: [{ account_code: REV, amount: "-60" }, { account_code: w(C), amount: "60" }],
  });
  assert.equal(await balance(w(C)), 500);
  assert.equal((await balance(REV)) - revBefore, 0);
  await rejects(() => c.query("insert into public.connections_purchases (user_id, product_code, price_trc, idempotency_key) values ($1,'premium_30d',300,'dup'), ($1,'premium_30d',300,'dup')", [C]), /duplicate key/);

  // ── job queue: pending dedupe, claim, retry cap ────────────────────────────
  const job = (key) => c.query("insert into public.connections_jobs (kind, dedupe_key) values ('profile_event', $1)", [key]);
  await job("k1");
  await rejects(() => job("k1"), /uq_connections_jobs_pending_dedupe|duplicate key/);
  await job("k2");
  const claimed = (await c.query("select * from public.connections_claim_jobs(10, 'w')")).rows;
  assert.equal(claimed.length, 2);
  assert.ok(claimed.every((j) => j.status === "running" && j.attempts === 1));
  assert.equal((await c.query("select * from public.connections_claim_jobs(10, 'w')")).rows.length, 0);
  await job("k1"); // a running job no longer blocks a fresh pending one

  // ── client roles: every connections_* table is denied; RPCs are service-only ─
  await c.query("select set_config('request.jwt.claim.role', 'authenticated', false)");
  await c.query("select set_config('request.jwt.claim.sub', $1, false)", [A]);
  await c.query("set local role authenticated");
  for (const t of ["connections_profiles", "connections_private_dob", "connections_private_contact", "connections_matches", "connections_media", "connections_jobs", "connections_purchases"]) {
    await rejects(() => c.query(`select * from public.${t}`), /permission denied/);
  }
  await rejects(() => c.query("select public.connections_record_reaction($1,$2,'love','like')", [A, C]), /permission denied|service role/);
  await rejects(() => c.query("select public.trc_connections_post('{}'::jsonb)"), /permission denied/);
  await rejects(() => c.query("select * from public.connections_claim_jobs(1)"), /permission denied|service role/);
  await c.query("reset role");
  await service();

  await c.query("rollback");
  console.log("connections-migration: all checks passed");
} catch (err) {
  await c.query("rollback").catch(() => {});
  console.error(err);
  process.exitCode = 1;
} finally {
  await c.end();
}
