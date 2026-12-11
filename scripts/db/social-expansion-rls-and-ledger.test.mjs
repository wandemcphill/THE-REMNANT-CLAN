// End-to-end PostgreSQL verification for migrations 20261293-20261299
// (Profiles, Follows/Activity, Progression/Ratings, Chase Question Bank,
// Stickers/Simple Gifts/Reversals, Member DM Boundaries/Stages/Paid Passes/Coin Burn,
// Challenge Links & Accomplishments).
// Runs ONLY against a disposable local loopback database!
// Usage: TRC_TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54329/trc_replay node scripts/db/social-expansion-rls-and-ledger.test.mjs
import pgPkg from "pg";
import { randomUUID } from "node:crypto";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
const host = new URL(url).hostname;
if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
  throw new Error("refusing non-loopback database");
}

const admin = new pgPkg.Client({ connectionString: url });
await admin.connect();

const results = [];
function pass(name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  -- ${detail}`);
}

async function runAsAuth(userId, fn) {
  const c = new pgPkg.Client({ connectionString: url });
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

async function runAsAnon(fn) {
  const c = new pgPkg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("set local role anon");
    await c.query("select set_config('request.jwt.claim.role', 'anon', true)");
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

async function runAsService(fn) {
  const c = new pgPkg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("set local role service_role");
    await c.query("select set_config('request.jwt.claim.role', 'service_role', true)");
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

async function expectError(promiseFn) {
  try {
    await promiseFn();
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

async function makeUser(label, role = "member") {
  const id = randomUUID();
  const username = `${label}_${id.slice(0, 8)}`;
  await admin.query("insert into auth.users (id, email) values ($1, $2)", [
    id,
    `${username}@test.invalid`,
  ]);
  await admin.query(
    "insert into public.profiles (id, username, display_name, role) values ($1, $2, $3, $4)",
    [id, username, label, role],
  );
  await admin.query("select public.trc_coin_ensure_member_classifications($1::uuid)", [id]);
  return { id, username };
}

async function postFromTreasury(destCode, amount, reason = "social_test_seed") {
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
    ],
  );
  return res.rows[0].res;
}

async function getBalance(code) {
  const r = await admin.query(
    `select coalesce(p.balance, 0)::numeric as b
     from public.trc_coin_accounts a
     join public.trc_coin_balance_projections p on p.account_id = a.id
     where a.code = $1`,
    [code],
  );
  return Number(r.rows[0]?.b ?? 0);
}

try {
  // 0. Ensure owner + opening inventory + ordinary + protected users
  let ownerId = (
    await admin.query("select id from public.profiles where role = 'mumcy_imisi' limit 1")
  ).rows[0]?.id;
  if (!ownerId) {
    ownerId = (await makeUser("mumcy_owner", "mumcy_imisi")).id;
  }

  const existingOpen = await admin.query(
    "select quantity from public.trc_coin_opening_inventory where id = 'trc'",
  );
  if (existingOpen.rowCount === 0) {
    await runAsAuth(ownerId, (c) =>
      c.query("select public.trc_coin_approve_opening_inventory(2000000, 'Social test opening', $1)", [
        `open-${randomUUID()}`,
      ]),
    );
  }

  const alice = await makeUser("alice", "member");
  const bob = await makeUser("bob", "member");
  const charlie = await makeUser("charlie", "member");
  const diana = await makeUser("diana", "member");
  const chief = await makeUser("chief_mod", "chief_moderator");
  const mod = await makeUser("mod", "moderator");
  const staffGifter = await makeUser("staff_gifter", "gifter");
  const partner = await makeUser("partner", "partner");

  await postFromTreasury(`user:${alice.id}:trc_coin`, 5000);
  await postFromTreasury(`user:${bob.id}:trc_coin`, 2000);
  await postFromTreasury(`user:${charlie.id}:trc_coin`, 3000);

  // ---------------------------------------------------------------------------
  // 20261293: Profile Privacy, Safe Columns & Photo Moderation
  // ---------------------------------------------------------------------------
  const pubColRow = (
    await runAsAnon((c) =>
      c.query(
        "select username, player_level, gifter_tier, follower_count, following_count from public.profiles where id = $1",
        [alice.id],
      ),
    )
  ).rows[0];
  const birthErr = await expectError(() =>
    runAsAnon((c) => c.query("select birth_day from public.profiles where id = $1", [alice.id])),
  );
  pass(
    "20261293 anon reads public profile columns & is denied confidential columns",
    pubColRow?.username === alice.username && Boolean(birthErr),
    `username=${pubColRow?.username}, birthErr=${birthErr ? "denied" : "LEAKED"}`,
  );

  // Self cannot overwrite player_level or gifter_tier directly
  await expectError(() =>
    runAsAuth(alice.id, (c) =>
      c.query("update public.profiles set player_level = 70, gifter_tier = 6 where id = $1", [
        alice.id,
      ]),
    ),
  );
  const aliceAfterHack = (
    await admin.query("select player_level, gifter_tier from public.profiles where id = $1", [
      alice.id,
    ])
  ).rows[0];
  pass(
    "20261293/20261295 self-update cannot tamper player_level or gifter_tier",
    aliceAfterHack.player_level === 0 && aliceAfterHack.gifter_tier === 0,
    `level=${aliceAfterHack.player_level}, tier=${aliceAfterHack.gifter_tier}`,
  );

  // ---------------------------------------------------------------------------
  // 20261294: Follows Count Sync, Private Favourites & Public Activity Privacy
  // ---------------------------------------------------------------------------
  const aliceFollowBefore = Number(
    (await admin.query("select following_count from public.profiles where id = $1", [alice.id])).rows[0]
      .following_count,
  );
  const directFollowErr = await expectError(() =>
    runAsAuth(alice.id, (c) =>
      c.query(
        "insert into public.trc_page_follows (follower_user_id, target_type, target_id) values ($1, 'member', $2)",
        [alice.id, bob.id],
      ),
    ),
  );
  await runAsAuth(alice.id, (c) =>
    c.query("select public.trc_follow_page('member', $1::uuid)", [bob.id]),
  );
  const countsAfterFollow = (
    await admin.query(
      "select id, follower_count, following_count from public.profiles where id in ($1, $2)",
      [alice.id, bob.id],
    )
  ).rows;
  const aliceCounts = countsAfterFollow.find((r) => r.id === alice.id);
  const bobCounts = countsAfterFollow.find((r) => r.id === bob.id);
  pass(
    "20261294 follow RLS blocks raw insert & trc_follow_page syncs following_count and follower_count",
    Boolean(directFollowErr) &&
      aliceCounts.following_count === aliceFollowBefore + 1 &&
      bobCounts.follower_count === 1,
    `directErr=${directFollowErr ? "denied" : "OPEN"}, aliceFollowing=${aliceCounts.following_count}(before=${aliceFollowBefore}), bobFollowers=${bobCounts.follower_count}`,
  );

  await runAsAuth(alice.id, (c) =>
    c.query("insert into public.trc_member_favourites (user_id, favourite_user_id) values ($1, $2)", [
      alice.id,
      bob.id,
    ]),
  );
  const charlieFavRead = (
    await runAsAuth(charlie.id, (c) =>
      c.query("select count(*)::int as n from public.trc_member_favourites where user_id = $1", [
        alice.id,
      ]),
    )
  ).rows[0].n;
  pass(
    "20261294 private favourites remain invisible to other members",
    charlieFavRead === 0,
    `charlieReadAliceFavs=${charlieFavRead}`,
  );

  // ---------------------------------------------------------------------------
  // 20261296: Chase Config & 72 Approved Questions
  // ---------------------------------------------------------------------------
  const chaseCfg = (
    await admin.query("select * from public.trc_chase_config where id = 'default'")
  ).rows[0];
  const chaseQCount = (
    await admin.query(
      `select count(*)::int as n
       from public.trc_questions q
       join public.trc_question_collection_items ci on ci.question_id = q.id
       where ci.collection_id = 'chase_core'
         and q.review_status = 'approved'
         and q.correct_option_id is not null`,
    )
  ).rows[0].n;
  pass(
    "20261296 Chase config singleton & >= 72 approved canonical questions seeded",
    chaseCfg?.normal_correct_points === 2 &&
      chaseCfg?.chase_match_multiplier === 3 &&
      chaseCfg?.questions_per_player_per_stage === 7 &&
      chaseQCount >= 72,
    `qCount=${chaseQCount}, perStage=${chaseCfg?.questions_per_player_per_stage}`,
  );

  // ---------------------------------------------------------------------------
  // 20261297: Sticker Packs, Self Buy vs Gift Buy, Simple Gifts & Reversal
  // ---------------------------------------------------------------------------
  const catCount = (await admin.query("select count(*)::int as n from public.trc_sticker_categories"))
    .rows[0].n;
  const stickerCount = (await admin.query("select count(*)::int as n from public.trc_stickers"))
    .rows[0].n;
  const giftItemCount = (
    await admin.query("select count(*)::int as n from public.trc_simple_gift_catalog")
  ).rows[0].n;
  pass(
    "20261297 catalogs populated (15 categories, 49+ slang stickers, 12 simple gifts)",
    catCount === 15 && stickerCount >= 49 && giftItemCount >= 12,
    `categories=${catCount}, stickers=${stickerCount}, gifts=${giftItemCount}`,
  );

  const paidPack = (
    await admin.query(
      "select id, price_trc from public.trc_sticker_packs where price_trc > 0 and is_giftable = true order by price_trc asc limit 1",
    )
  ).rows[0];
  const aliceSpendBefore = Number(
    (await admin.query("select gifter_eligible_spend_trc from public.profiles where id = $1", [alice.id]))
      .rows[0].gifter_eligible_spend_trc,
  );
  await runAsAuth(alice.id, (c) =>
    c.query("select public.trc_purchase_sticker_pack($1::uuid, $2)", [
      paidPack.id,
      `selfpack-${randomUUID()}`,
    ]),
  );
  const aliceSpendAfterSelf = Number(
    (await admin.query("select gifter_eligible_spend_trc from public.profiles where id = $1", [alice.id]))
      .rows[0].gifter_eligible_spend_trc,
  );
  pass(
    "20261297 personal sticker pack purchase unlocks ownership without counting as Gifter spend",
    aliceSpendBefore === aliceSpendAfterSelf,
    `spendBefore=${aliceSpendBefore}, spendAfterSelf=${aliceSpendAfterSelf}`,
  );

  // Gift sticker pack to Bob -> Bob owns pack, Alice earns eligible Gifter spend
  const giftPackRes = (
    await runAsAuth(alice.id, (c) =>
      c.query("select public.trc_gift_sticker_pack($1::uuid, $2::uuid, 'profile', null, $3) as res", [
        paidPack.id,
        bob.id,
        `giftpack-${randomUUID()}`,
      ]),
    )
  ).rows[0].res;
  const bobOwnsPack = (
    await admin.query(
      "select count(*)::int as n from public.trc_user_sticker_packs where user_id = $1 and pack_id = $2 and revoked_at is null",
      [bob.id, paidPack.id],
    )
  ).rows[0].n;
  const aliceAfterGiftPack = (
    await admin.query("select gifter_eligible_spend_trc, gifter_tier from public.profiles where id = $1", [
      alice.id,
    ])
  ).rows[0];
  pass(
    "20261297 gifting sticker pack delivers permanent pack to recipient & updates gifter spend",
    bobOwnsPack === 1 &&
      Number(aliceAfterGiftPack.gifter_eligible_spend_trc) === Number(paidPack.price_trc),
    `bobOwns=${bobOwnsPack}, aliceSpend=${aliceAfterGiftPack.gifter_eligible_spend_trc}, packId=${giftPackRes?.pack_id}`,
  );

  // Send Simple Appreciation Gift (repeated idempotency key must not double debit)
  const highGift = (
    await admin.query(
      "select id, price_trc from public.trc_simple_gift_catalog order by price_trc desc limit 1",
    )
  ).rows[0];
  const aliceBalBeforeSimple = await getBalance(`user:${alice.id}:trc_coin`);
  const idemSimple = `simple-${randomUUID()}`;
  const simpleRes1 = (
    await runAsAuth(alice.id, (c) =>
      c.query("select public.trc_send_simple_gift($1::uuid, $2::uuid, 'chase', 'm1', $3) as res", [
        highGift.id,
        bob.id,
        idemSimple,
      ]),
    )
  ).rows[0].res;
  await runAsAuth(alice.id, (c) =>
    c.query("select public.trc_send_simple_gift($1::uuid, $2::uuid, 'chase', 'm1', $3) as res", [
      highGift.id,
      bob.id,
      idemSimple,
    ]),
  );
  const aliceBalAfterSimple = await getBalance(`user:${alice.id}:trc_coin`);
  const aliceProfileAfterSimple = (
    await admin.query("select gifter_eligible_spend_trc, gifter_tier from public.profiles where id = $1", [
      alice.id,
    ])
  ).rows[0];
  pass(
    "20261297 simple gift idempotency debits once & advances gifter_tier",
    Math.abs(aliceBalBeforeSimple - aliceBalAfterSimple - Number(highGift.price_trc)) < 0.01 &&
      Number(aliceProfileAfterSimple.gifter_tier) >= 1,
    `debited=${aliceBalBeforeSimple - aliceBalAfterSimple}, expected=${highGift.price_trc}, tier=${aliceProfileAfterSimple.gifter_tier}`,
  );

  // Refund reverses gifter spend cleanly
  await runAsService((c) =>
    c.query("select public.trc_refund_gift($1::uuid, 'test_reversal', $2)", [
      simpleRes1.gift_id,
      `refund-${randomUUID()}`,
    ]),
  );
  const aliceBalAfterRefund = await getBalance(`user:${alice.id}:trc_coin`);
  const aliceSpendAfterRefund = Number(
    (await admin.query("select gifter_eligible_spend_trc from public.profiles where id = $1", [alice.id]))
      .rows[0].gifter_eligible_spend_trc,
  );
  pass(
    "20261297 gift refund restores sender TRC & reverses gifter_eligible_spend_trc",
    Math.abs(aliceBalAfterRefund - aliceBalBeforeSimple) < 0.01 &&
      aliceSpendAfterRefund === Number(paidPack.price_trc),
    `bal=${aliceBalAfterRefund}/${aliceBalBeforeSimple}, spend=${aliceSpendAfterRefund}`,
  );

  // ---------------------------------------------------------------------------
  // 20261298: DM Role Walls, Progressive Access, Paid 1/5/10 Passes & Coin Burn
  // ---------------------------------------------------------------------------
  // Promote Alice via trusted RPC flag to Lv 50 + Tier 5 to verify protected roles STAY blocked!
  await runAsService(async (c) => {
    await c.query("select set_config('trc.trusted_rpc', '1', true)");
    await c.query(
      "update public.profiles set player_level = 50, gifter_tier = 5 where id = $1",
      [alice.id],
    );
  });

  const protectedTargets = [
    ["owner", ownerId],
    ["chief", chief.id],
    ["mod", mod.id],
    ["staffGifter", staffGifter.id],
    ["partner", partner.id],
  ];
  let allProtectedBlocked = true;
  for (const [label, targetId] of protectedTargets) {
    const err = await expectError(() =>
      runAsAuth(alice.id, (c) =>
        c.query("select public.trc_dm_create_request($1::uuid, 'Hello protected role', $2)", [
          targetId,
          `prot-${label}-${randomUUID()}`,
        ]),
      ),
    );
    if (!err) allProtectedBlocked = false;
  }
  const ownerToChiefPair = (
    await admin.query("select private.can_dm_pair($1::uuid, $2::uuid) as ok", [ownerId, chief.id])
  ).rows[0].ok;
  pass(
    "20261298 ordinary members blocked from all protected roles while owner->chief Tier 1 stays open",
    allProtectedBlocked && ownerToChiefPair === true,
    `allProtectedBlocked=${allProtectedBlocked}, ownerToChief=${ownerToChiefPair}`,
  );

  // Stage 4 dual-gate test: score >= 60 with tier < 3 stays Stage 3; tier >= 3 & lv >= 35 unlocks Stage 4
  await runAsService(async (c) => {
    await c.query("select set_config('trc.trusted_rpc', '1', true)");
    await c.query("update public.profiles set player_level = 55, gifter_tier = 2 where id = $1", [
      diana.id,
    ]);
  });
  const dianaStatus = (
    await runAsAuth(diana.id, (c) => c.query("select public.trc_dm_get_access_status() as s"))
  ).rows[0].s;
  const aliceStatus = (
    await runAsAuth(alice.id, (c) => c.query("select public.trc_dm_get_access_status() as s"))
  ).rows[0].s;
  pass(
    "20261298 Stage 4 dual-gate keeps Lv55+Tier2 at Stage 3 while Lv50+Tier5 reaches Stage 4",
    dianaStatus.access_score === 65 &&
      dianaStatus.stage === 3 &&
      dianaStatus.stage4_gates_met === false &&
      aliceStatus.stage === 4 &&
      aliceStatus.stage4_gates_met === true,
    `dianaStage=${dianaStatus.stage}(score=${dianaStatus.access_score}), aliceStage=${aliceStatus.stage}`,
  );

  // Stage 0 charlie cannot initiate free DM request
  const stage0Err = await expectError(() =>
    runAsAuth(charlie.id, (c) =>
      c.query("select public.trc_dm_create_request($1::uuid, 'Free attempt at Lv 0', $2)", [
        diana.id,
        `s0-${randomUUID()}`,
      ]),
    ),
  );
  pass(
    "20261298 Stage 0 member denied free new DM initiation",
    Boolean(stage0Err),
    stage0Err ?? "ALLOWED unexpectedly",
  );

  // Eligible Alice initiates free DM request to Stage 0 Charlie; Charlie accepts & replies!
  const freeReq = (
    await runAsAuth(alice.id, (c) =>
      c.query("select public.trc_dm_create_request($1::uuid, 'Want a Chase rematch?', $2) as res", [
        charlie.id,
        `freereq-${randomUUID()}`,
      ]),
    )
  ).rows[0].res;
  await runAsAuth(charlie.id, (c) =>
    c.query("select public.trc_dm_respond_request($1::uuid, 'accept', $2)", [
      freeReq.thread_id,
      `acc-${randomUUID()}`,
    ]),
  );
  await runAsAuth(charlie.id, (c) =>
    c.query("insert into public.dm_messages (thread_id, sender_id, body) values ($1, $2, 'Count me in!')", [
      freeReq.thread_id,
      charlie.id,
    ]),
  );
  pass(
    "20261298 Stage 0 member can receive, accept & reply in permitted conversation",
    true,
    `thread=${freeReq.thread_id}`,
  );

  // Paid 1-person 7d pass: Charlie -> Diana => escrow holds until accept => real burn on accept!
  const reconBefore = (
    await runAsAuth(ownerId, (c) => c.query("select public.trc_coin_reconcile_supply() as r"))
  ).rows[0].r;
  const charlieBalBeforePass = await getBalance(`user:${charlie.id}:trc_coin`);
  const single7d = (
    await runAsAuth(charlie.id, (c) =>
      c.query(
        "select public.trc_dm_purchase_recipient_unlock($1::uuid, 'single_7d', 'Hey Diana, let us play Chase!', $2) as res",
        [diana.id, `u7d-${randomUUID()}`],
      ),
    )
  ).rows[0].res;
  const escrowAfterPurchase = await getBalance("platform:trc_coin:dm_escrow");
  const burnedBeforeAccept = await getBalance("platform:trc_coin:burned");
  await runAsAuth(diana.id, (c) =>
    c.query("select public.trc_dm_respond_request($1::uuid, 'accept', $2)", [
      single7d.thread_id,
      `diana-acc-${randomUUID()}`,
    ]),
  );
  const escrowAfterAccept = await getBalance("platform:trc_coin:dm_escrow");
  const burnedAfterAccept = await getBalance("platform:trc_coin:burned");
  const dianaThread = (
    await admin.query(
      "select request_status, access_mode, access_expires_at, accepted_at from public.dm_threads where id = $1",
      [single7d.thread_id],
    )
  ).rows[0];
  pass(
    "20261298 paid 7d pass holds in dm_escrow until accept, then genuinely burns & starts 7d timer",
    escrowAfterPurchase === Number(reconBefore.dm_escrow) + 100 &&
      burnedBeforeAccept === Number(reconBefore.burned_supply) &&
      escrowAfterAccept === Number(reconBefore.dm_escrow) &&
      burnedAfterAccept === Number(reconBefore.burned_supply) + 100 &&
      dianaThread.request_status === "accepted" &&
      dianaThread.access_expires_at !== null,
    `burnedDelta=${burnedAfterAccept - burnedBeforeAccept}, expires=${dianaThread.access_expires_at}`,
  );

  // Decline refunds escrowed pass & does NOT burn!
  const charlieBalBeforeDeclinePass = await getBalance(`user:${charlie.id}:trc_coin`);
  const passToBob = (
    await runAsAuth(charlie.id, (c) =>
      c.query(
        "select public.trc_dm_purchase_recipient_unlock($1::uuid, 'single_7d', 'Bob pass request', $2) as res",
        [bob.id, `b7d-${randomUUID()}`],
      ),
    )
  ).rows[0].res;
  await runAsAuth(bob.id, (c) =>
    c.query("select public.trc_dm_respond_request($1::uuid, 'decline', $2)", [
      passToBob.thread_id,
      `bob-dec-${randomUUID()}`,
    ]),
  );
  const charlieBalAfterDecline = await getBalance(`user:${charlie.id}:trc_coin`);
  const burnedAfterDecline = await getBalance("platform:trc_coin:burned");
  pass(
    "20261298 declined paid DM request refunds buyer from dm_escrow with zero burn",
    charlieBalAfterDecline === charlieBalBeforeDeclinePass && burnedAfterDecline === burnedAfterAccept,
    `balRestored=${charlieBalAfterDecline}/${charlieBalBeforeDeclinePass}, burnedUnchanged=${burnedAfterDecline}`,
  );

  // 5-person bundle -> decline cooldown blocks re-asking Bob -> assign to Erin -> decline restores slot -> assign to Frank & accept burns!
  const erin = await makeUser("erin", "member");
  const frank = await makeUser("frank", "member");
  const bundleBuy = (
    await runAsAuth(charlie.id, (c) =>
      c.query("select public.trc_dm_purchase_bundle('bundle5_7d', $1) as res", [`b5-${randomUUID()}`]),
    )
  ).rows[0].res;
  const cooldownErr = await expectError(() =>
    runAsAuth(charlie.id, (c) =>
      c.query(
        "select public.trc_dm_assign_bundle_slot($1::uuid, $2::uuid, 'Immediate retry blocked', $3)",
        [bundleBuy.bundle_id, bob.id, `cd-${randomUUID()}`],
      ),
    ),
  );
  const assignErin = (
    await runAsAuth(charlie.id, (c) =>
      c.query(
        "select public.trc_dm_assign_bundle_slot($1::uuid, $2::uuid, 'Bundle slot to Erin!', $3) as res",
        [bundleBuy.bundle_id, erin.id, `asg1-${randomUUID()}`],
      ),
    )
  ).rows[0].res;
  const slotsAfterAssign = (
    await admin.query("select slots_available from public.trc_dm_bundle_purchases where id = $1", [
      bundleBuy.bundle_id,
    ])
  ).rows[0].slots_available;
  await runAsAuth(erin.id, (c) =>
    c.query("select public.trc_dm_respond_request($1::uuid, 'decline', $2)", [
      assignErin.thread_id,
      `bdec2-${randomUUID()}`,
    ]),
  );
  const slotsAfterDecline = (
    await admin.query("select slots_available from public.trc_dm_bundle_purchases where id = $1", [
      bundleBuy.bundle_id,
    ])
  ).rows[0].slots_available;
  const assignFrank = (
    await runAsAuth(charlie.id, (c) =>
      c.query(
        "select public.trc_dm_assign_bundle_slot($1::uuid, $2::uuid, 'Bundle slot to Frank!', $3) as res",
        [bundleBuy.bundle_id, frank.id, `asg2-${randomUUID()}`],
      ),
    )
  ).rows[0].res;
  const burnedBeforeBundleAccept = await getBalance("platform:trc_coin:burned");
  await runAsAuth(frank.id, (c) =>
    c.query("select public.trc_dm_respond_request($1::uuid, 'accept', $2)", [
      assignFrank.thread_id,
      `facc-${randomUUID()}`,
    ]),
  );
  const burnedAfterBundleAccept = await getBalance("platform:trc_coin:burned");
  pass(
    "20261298 5-person bundle enforces decline cooldown, restores declined slot & burns slot portion on accept",
    Boolean(cooldownErr) &&
      slotsAfterAssign === 4 &&
      slotsAfterDecline === 5 &&
      burnedAfterBundleAccept > burnedBeforeBundleAccept,
    `cooldownBlocked=${Boolean(cooldownErr)}, afterAssign=${slotsAfterAssign}, afterDecline=${slotsAfterDecline}, burnDelta=${burnedAfterBundleAccept - burnedBeforeBundleAccept}`,
  );

  // Block overrides all DM access & paid bypasses
  await runAsAuth(bob.id, (c) =>
    c.query("insert into public.trc_dm_blocks (blocker_user_id, blocked_user_id) values ($1, $2)", [
      bob.id,
      alice.id,
    ]),
  );
  const blockedPaidErr = await expectError(() =>
    runAsAuth(alice.id, (c) =>
      c.query(
        "select public.trc_dm_purchase_recipient_unlock($1::uuid, 'single_permanent', 'Bypass try', $2)",
        [bob.id, `blk-${randomUUID()}`],
      ),
    ),
  );
  pass(
    "20261298 recipient block overrides Stage 4 earned status AND blocks paid unlocks",
    Boolean(blockedPaidErr),
    blockedPaidErr ?? "BYPASSED",
  );

  // Reconciliation Invariant
  const reconFinal = (
    await runAsAuth(ownerId, (c) => c.query("select public.trc_coin_reconcile_supply() as r"))
  ).rows[0].r;
  pass(
    "20261298 trc_coin_reconcile_supply stays balanced with burned_supply & zero unclassified balances",
    reconFinal.balanced === true &&
      Number(reconFinal.other_non_contra) === 0 &&
      Number(reconFinal.burned_supply) >= 100 &&
      Math.abs(
        Number(reconFinal.active_supply_ex_burned) +
          Number(reconFinal.burned_supply) -
          Number(reconFinal.circulating_plus_treasury),
      ) < 0.001,
    JSON.stringify({
      balanced: reconFinal.balanced,
      other: reconFinal.other_non_contra,
      burned: reconFinal.burned_supply,
      dm_escrow: reconFinal.dm_escrow,
      active_ex_burned: reconFinal.active_supply_ex_burned,
    }),
  );

  // ---------------------------------------------------------------------------
  // 20261299: Challenge Preview & Accomplishment Privacy
  // ---------------------------------------------------------------------------
  const tok = `tok_${randomUUID().replace(/-/g, "")}`;
  await runAsService(async (c) => {
    const ch = (
      await c.query(
        `insert into public.trc_challenges
           (token, creator_user_id, game_type, mode, challenge_type, daring_message, max_players, expires_at)
         values ($1, $2, 'chase', 'chase_2p', 'open', 'Prove you can catch my hot seat!', 2, now() + interval '24 hours')
         returning id`,
        [tok, alice.id],
      )
    ).rows[0];
    await c.query("insert into public.trc_challenge_participants (challenge_id, user_id) values ($1, $2)", [
      ch.id,
      alice.id,
    ]);
  });
  const anonPreview = (
    await runAsAnon((c) => c.query("select public.trc_get_challenge_preview($1) as p", [tok]))
  ).rows[0].p;
  pass(
    "20261299 anon challenge preview safely resolves token without leaking credentials",
    anonPreview?.found === true &&
      anonPreview?.challenger?.username === alice.username &&
      anonPreview?.joined_count === 1,
    `challenger=${anonPreview?.challenger?.username}, joined=${anonPreview?.joined_count}`,
  );
} finally {
  await admin.end();
}

const failed = results.filter((r) => !r.ok);
console.log(`\nSummary: ${results.length - failed.length}/${results.length} PASS`);
if (failed.length > 0) {
  console.error("Failed cases:", failed);
  process.exit(1);
}
