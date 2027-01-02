// Proves the Birthday Celebrations Lane (20261430):
// - Admin/moderator scheduling with celebrant tagging & photo/video media
// - Idempotent Africa/Lagos publishing
// - Celebrant-bound TRC gifting reading active trc_gift_programmes split at transaction time
// - Strictly rejects crediting moderator/author unless they ARE the tagged celebrant
// - RLS visibility for scheduled vs published posts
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
const [modUser, celebrantUser, gifterUser] = [201, 202, 203].map(u);
const w = (uid) => `user:${uid}:trc_coin`;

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
  await c.query("savepoint bday_expected_rejection");
  let caught = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  if (caught) {
    await c.query("rollback to savepoint bday_expected_rejection");
  }
  await c.query("release savepoint bday_expected_rejection");
  assert.ok(caught, "expected SQL rejection");
  if (rx) assert.match(String(caught.message || caught), rx);
};

try {
  await c.query("begin");
  await setClaims({ role: "service_role" });

  // Seed moderator, celebrant, and gifter
  const specs = [
    [modUser, "bday_mod", "Moderator", "moderator"],
    [celebrantUser, "bday_celeb", "Celebrant", "member"],
    [gifterUser, "bday_gifter", "Gifter", "member"],
  ];
  for (const [uid, uname, dname, role] of specs) {
    await c.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [
      uid,
      `${uname}@trc.test`,
    ]);
    await c.query(
      `insert into public.profiles (id, username, display_name, role, is_verified)
       values ($1, $2, $3, $4, true) on conflict (id) do update set role = $4`,
      [uid, uname, dname, role]
    );
    await c.query(`select public.trc_coin_ensure_member_classifications($1)`, [uid]);
    await c.query(
      `update public.trc_coin_balance_projections p set balance = 50000
       from public.trc_coin_accounts a where p.account_id = a.id and a.code = $1`,
      [w(uid)]
    );
  }

  // Ensure standard_member_gift programme exists (dynamic split at transaction time)
  await c.query(
    `insert into public.trc_gift_programmes (code, title, host_share_authorised, platform_bps, host_bps, beneficiary_bps, is_active)
     values ('standard_member_gift', 'Standard member gift', false, 3000, 0, 7000, true)
     on conflict (code) do update set is_active = true, platform_bps = 3000, host_bps = 0, beneficiary_bps = 7000`
  );

  // 1. Moderator schedules a birthday post for 2027-05-10 Africa/Lagos with photo + video media
  const post = (
    await c.query(
      `insert into public.trc_birthday_posts
       (celebrant_user_id, created_by_user_id, celebration_date, publish_at, status, title, caption, media_items, idempotency_key)
       values (
         $1, $2, '2027-05-10', '2027-05-10T00:00:00+01:00'::timestamptz, 'SCHEDULED',
         'Happy Birthday Celebrant!', 'Celebrating you across TRC!',
         '[{"url":"https://cdn.trc.test/bday.jpg","mediaType":"image"},{"url":"https://cdn.trc.test/bday.mp4","mediaType":"video"}]'::jsonb,
         'bday-test-2027-05-10'
       ) returning id`,
      [celebrantUser, modUser]
    )
  ).rows[0];

  // RLS: regular authenticated member cannot see SCHEDULED post before publication
  await c.query("set local role authenticated");
  await setClaims({ role: "authenticated", sub: gifterUser });
  const hiddenCount = Number(
    (await c.query(`select count(*) as cnt from public.trc_birthday_posts where id = $1`, [post.id])).rows[0].cnt
  );
  assert.equal(hiddenCount, 0, "SCHEDULED birthday post must not be visible to non-staff");

  // Cannot gift an unpublished birthday post
  await rejects(
    () =>
      c.query(`select public.trc_send_gift($1::jsonb)`, [
        JSON.stringify({
          amount: 1000,
          idempotency_key: "bday-gift-before-pub",
          content_type: "birthday_post",
          content_id: post.id,
          beneficiary_profile_id: celebrantUser,
        }),
      ]),
    /not published/i
  );

  // 2. Idempotent Africa/Lagos publishing
  await c.query("reset role");
  await setClaims({ role: "service_role" });
  const pubBefore = (
    await c.query(`select public.trc_publish_due_birthday_posts('2027-05-09T23:59:00+01:00'::timestamptz) as r`)
  ).rows[0].r;
  assert.equal(pubBefore.published_count, 0, "must not publish before Lagos midnight");

  const pubOnTime = (
    await c.query(`select public.trc_publish_due_birthday_posts('2027-05-10T00:01:00+01:00'::timestamptz) as r`)
  ).rows[0].r;
  assert.equal(pubOnTime.published_count, 1);

  const pubReplay = (
    await c.query(`select public.trc_publish_due_birthday_posts('2027-05-10T00:05:00+01:00'::timestamptz) as r`)
  ).rows[0].r;
  assert.equal(pubReplay.published_count, 0, "publishing must be idempotent");

  // 3. Celebrant-bound gifting: MUST REJECT crediting the moderator/post author!
  const modBalBefore = await balance(w(modUser));
  const celebBalBefore = await balance(w(celebrantUser));
  await c.query("set local role authenticated");
  await setClaims({ role: "authenticated", sub: gifterUser });

  await rejects(
    () =>
      c.query(`select public.trc_send_gift($1::jsonb)`, [
        JSON.stringify({
          amount: 1000,
          idempotency_key: "bday-gift-wrong-ben-mod",
          content_type: "birthday_post",
          content_id: post.id,
          beneficiary_profile_id: modUser,
        }),
      ]),
    /must credit the tagged celebrant/i
  );

  // 4. Valid celebrant-bound gift reads active programme split (70% beneficiary / 30% platform)
  await c.query("set local role authenticated");
  await setClaims({ role: "authenticated", sub: gifterUser });
  const gift1 = (
    await c.query(`select public.trc_send_gift($1::jsonb) as r`, [
      JSON.stringify({
        amount: 1000,
        idempotency_key: "bday-gift-valid-1",
        content_type: "birthday_post",
        content_id: post.id,
        beneficiary_profile_id: celebrantUser,
      }),
    ])
  ).rows[0].r;
  assert.equal(Number(gift1.beneficiary_amount), 700);
  assert.equal(Number(gift1.platform_fee_amount), 300);

  await c.query("reset role");
  await setClaims({ role: "service_role" });
  const celebBalAfter1 = Number(
    (
      await c.query(
        `select coalesce(sum(p.balance), 0) as b from public.trc_coin_accounts a
         join public.trc_coin_balance_projections p on p.account_id = a.id
         where a.owner_user_id = $1`,
        [celebrantUser]
      )
    ).rows[0]?.b ?? 0
  );
  assert.ok(celebBalAfter1 >= celebBalBefore + 700, "celebrant wallet must be credited by 700");
  assert.equal(await balance(w(modUser)), modBalBefore, "moderator wallet must remain unchanged");

  // 5. Dynamic split check: update active programme to 80/20 and verify next gift reads it at transaction time!
  await c.query("reset role");
  await setClaims({ role: "service_role" });
  await c.query(
    `update public.trc_gift_programmes set platform_bps = 2000, beneficiary_bps = 8000 where code = 'standard_member_gift'`
  );
  await c.query("set local role authenticated");
  await setClaims({ role: "authenticated", sub: gifterUser });
  const gift2 = (
    await c.query(`select public.trc_send_gift($1::jsonb) as r`, [
      JSON.stringify({
        amount: 1000,
        idempotency_key: "bday-gift-valid-2",
        content_type: "birthday_post",
        content_id: post.id,
        beneficiary_profile_id: celebrantUser,
      }),
    ])
  ).rows[0].r;
  assert.equal(Number(gift2.beneficiary_amount), 800);
  assert.equal(Number(gift2.platform_fee_amount), 200);

  await c.query("reset role");
  await c.query("rollback");
  console.log("PASS: TRC Birthday Celebrations Lane scheduling, Lagos publishing, dynamic gift split & celebrant-bound security assertions");
} finally {
  await c.end();
}
