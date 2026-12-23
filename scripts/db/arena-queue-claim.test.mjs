// Proves trc_arena_claim_queue_group deletes a group only when every ticket still matches.
// Runs on the replayed expansion database after migration 20261278. Refuses non-loopback URLs.
import pg from "pg";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
const parsed = new URL(url);
if (!["localhost", "127.0.0.1", "::1"].includes(parsed.hostname)) {
  throw new Error("refusing non-loopback database");
}

const c = new pg.Client({ connectionString: url });
await c.connect();

const a = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const b = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const d = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
const matchOk = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const matchNo = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const matchAgain = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3";
const matchDone = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb6";

async function seedUser(id, name, role = "member") {
  await c.query("insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing", [
    id,
    `${name}@queue-test.invalid`,
  ]);
  // Expansion DB is cloned before the Phase 0 owner fixture is seeded.
  // Preserve the explicit platform-owner role through the guarded profile trigger.
  await c.query("begin");
  try {
    await c.query(
      "select set_config('request.jwt.claim.role', 'service_role', true), set_config('request.jwt.claims', $1, true)",
      [JSON.stringify({ role: "service_role" })]
    );
    await c.query(
      `insert into public.profiles (id, username, display_name, role)
       values ($1, $2, $3, $4)
       on conflict (id) do nothing`,
      [id, name, name, role]
    );
    await c.query("commit");
  } catch (err) {
    await c.query("rollback").catch(() => {});
    throw err;
  }
}

try {
  const platform = await c.query("select id from public.profiles where role = 'mumcy_imisi' limit 1");
  if (platform.rowCount === 0) {
    await seedUser("cccccccc-cccc-4ccc-8ccc-ccccccccccc1", "mumcyimisi", "mumcy_imisi");
  }
  await seedUser(a, "queuea");
  await seedUser(b, "queueb");
  await seedUser(d, "queued");
  await c.query("delete from public.trc_arena_queue_assignments where user_id = any($1::uuid[])", [[a, b, d]]);
  await c.query("delete from public.trc_arena_queue_tickets where user_id = any($1::uuid[])", [[a, b, d]]);

  const t1 = "2026-12-11T00:00:00.000Z";
  const t2 = "2026-12-11T00:00:01.000Z";
  const stale = "2026-12-11T00:00:02.000Z";
  await c.query(
    `insert into public.trc_arena_queue_tickets (user_id, mode, collection_id, rating, enqueued_at)
     values ($1, 'duel_1v1', 'global', 1000, $2), ($3, 'duel_1v1', 'global', 1000, $4), ($5, 'duel_1v1', 'global', 1000, $6)`,
    [a, t1, b, t2, d, t2]
  );

  const partial = await c.query("select public.trc_arena_claim_queue_group($1::jsonb, $2::uuid) as ok", [
    JSON.stringify([
      { user_id: a, enqueued_at: t1 },
      { user_id: b, enqueued_at: stale },
    ]),
    matchNo,
  ]);
  if (partial.rows[0].ok !== false) throw new Error("stale claim should return false");
  const still = await c.query(
    "select user_id from public.trc_arena_queue_tickets where user_id = any($1::uuid[]) order by user_id",
    [[a, b, d]]
  );
  if (still.rows.length !== 3) throw new Error(`partial claim deleted tickets: ${still.rows.length}`);
  const assigned = await c.query(
    "select user_id from public.trc_arena_queue_assignments where match_id = $1",
    [matchNo]
  );
  if (assigned.rows.length !== 0) throw new Error("failed claim wrote assignments");

  const full = await c.query("select public.trc_arena_claim_queue_group($1::jsonb, $2::uuid) as ok", [
    JSON.stringify([
      { user_id: a, enqueued_at: t1 },
      { user_id: b, enqueued_at: t2 },
    ]),
    matchOk,
  ]);
  if (full.rows[0].ok !== true) throw new Error("matching claim should return true");
  const left = await c.query(
    "select user_id from public.trc_arena_queue_tickets where user_id = any($1::uuid[]) order by user_id",
    [[a, b, d]]
  );
  if (left.rows.length !== 1 || left.rows[0].user_id !== d) {
    throw new Error("successful claim removed the wrong tickets");
  }
  const got = await c.query(
    "select user_id from public.trc_arena_queue_assignments where match_id = $1 order by user_id",
    [matchOk]
  );
  if (got.rows.map((row) => row.user_id).join() !== [a, b].join()) {
    throw new Error("successful claim did not assign both members");
  }

  await c.query(
    `insert into public.trc_arena_matches (id, game_type, status)
     values ($1, 'quiz_arena', 'live')`,
    [matchOk]
  );
  const t3 = "2026-12-11T00:01:00.000Z";
  const t4 = "2026-12-11T00:01:01.000Z";
  await c.query(
    `insert into public.trc_arena_queue_tickets (user_id, mode, collection_id, rating, enqueued_at)
     values ($1, 'duel_1v1', 'global', 1000, $2), ($3, 'duel_1v1', 'global', 1000, $4)`,
    [a, t3, b, t4]
  );
  const blocked = await c.query("select public.trc_arena_claim_queue_group($1::jsonb, $2::uuid) as ok", [
    JSON.stringify([
      { user_id: a, enqueued_at: t3 },
      { user_id: b, enqueued_at: t4 },
    ]),
    matchAgain,
  ]);
  if (blocked.rows[0].ok !== false) throw new Error("live assignment should block a second claim");
  const stillLive = await c.query(
    "select match_id from public.trc_arena_queue_assignments where user_id = $1",
    [a]
  );
  if (stillLive.rows[0]?.match_id !== matchOk) {
    throw new Error("second claim replaced a live assignment");
  }

  await c.query("update public.trc_arena_matches set status = 'completed' where id = $1", [matchOk]);
  const released = await c.query(
    "select user_id from public.trc_arena_queue_assignments where match_id = $1",
    [matchOk]
  );
  if (released.rows.length !== 0) throw new Error("completing a match left queue assignments behind");

  // Completing again must stay a no-op: no error, no resurrected assignments.
  await c.query("update public.trc_arena_matches set status = 'completed' where id = $1", [matchOk]);
  const releasedTwice = await c.query(
    "select user_id from public.trc_arena_queue_assignments where match_id = $1",
    [matchOk]
  );
  if (releasedTwice.rows.length !== 0) {
    throw new Error("double-complete resurrected queue assignments");
  }

  const again = await c.query("select public.trc_arena_claim_queue_group($1::jsonb, $2::uuid) as ok", [
    JSON.stringify([
      { user_id: a, enqueued_at: t3 },
      { user_id: b, enqueued_at: t4 },
    ]),
    matchAgain,
  ]);
  if (again.rows[0].ok !== true) throw new Error("members could not queue again after the match completed");
  await c.query(
    `insert into public.trc_arena_matches (id, game_type, status)
     values ($1, 'quiz_arena', 'live')`,
    [matchAgain]
  );
  const active = await c.query("select public.trc_arena_active_queue_match($1) as match_id", [a]);
  if (active.rows[0].match_id !== matchAgain) {
    throw new Error("active lookup did not keep the live assignment");
  }
  await c.query("update public.trc_arena_matches set status = 'cancelled' where id = $1", [matchAgain]);
  const afterCancel = await c.query(
    "select user_id from public.trc_arena_queue_assignments where user_id = any($1::uuid[])",
    [[a, b]]
  );
  if (afterCancel.rows.length !== 0) throw new Error("cancelling a match left queue assignments behind");

  await c.query(
    `insert into public.trc_arena_matches (id, game_type, status)
     values ($1, 'quiz_arena', 'completed')`,
    [matchDone]
  );
  await c.query(
    `insert into public.trc_arena_queue_assignments (user_id, match_id, assigned_at)
     values ($1, $2, now())`,
    [d, matchDone]
  );
  const cleared = await c.query("select public.trc_arena_active_queue_match($1) as match_id", [d]);
  if (cleared.rows[0].match_id !== null) throw new Error("completed assignment was still active");
  const gone = await c.query(
    "select user_id from public.trc_arena_queue_assignments where user_id = $1",
    [d]
  );
  if (gone.rows.length !== 0) throw new Error("completed assignment was not released");

  const missingOld = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4";
  await c.query(
    `insert into public.trc_arena_queue_assignments (user_id, match_id, assigned_at)
     values ($1, $2, now() - interval '31 seconds')`,
    [d, missingOld]
  );
  const staleLookup = await c.query("select public.trc_arena_active_queue_match($1) as match_id", [d]);
  if (staleLookup.rows[0].match_id !== null) throw new Error("stale missing match was still active");

  const missingFresh = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5";
  await c.query(
    `insert into public.trc_arena_queue_assignments (user_id, match_id, assigned_at)
     values ($1, $2, now())`,
    [d, missingFresh]
  );
  const inflight = await c.query("select public.trc_arena_active_queue_match($1) as match_id", [d]);
  if (inflight.rows[0].match_id !== missingFresh) {
    throw new Error("in-flight claim was released before its match row existed");
  }

  // 20261292 hardening: duplicate user_id in p_members must be rejected without touching tickets.
  const dupMatch = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb7";
  await c.query(
    `insert into public.trc_arena_queue_tickets (user_id, mode, collection_id, rating, enqueued_at)
     values ($1, 'duel_1v1', 'global', 1000, $2)
     on conflict (user_id) do update set enqueued_at = excluded.enqueued_at`,
    [a, t1]
  );
  const dupClaim = await c.query("select public.trc_arena_claim_queue_group($1::jsonb, $2::uuid) as ok", [
    JSON.stringify([
      { user_id: a, enqueued_at: t1 },
      { user_id: a, enqueued_at: t1 },
    ]),
    dupMatch,
  ]);
  if (dupClaim.rows[0].ok !== false) {
    throw new Error("duplicate user_id in claim group should return false");
  }

  // 20261292 hardening: restore with p_match_id must not erase a newer active match assignment.
  const newerMatch = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb8";
  const failedMatch = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb9";
  await c.query(
    `insert into public.trc_arena_matches (id, game_type, status)
     values ($1, 'quiz_arena', 'live')
     on conflict (id) do nothing`,
    [newerMatch]
  );
  await c.query(
    `insert into public.trc_arena_queue_assignments (user_id, match_id, assigned_at)
     values ($1, $2, now())
     on conflict (user_id) do update set match_id = excluded.match_id, assigned_at = now()`,
    [a, newerMatch]
  );
  await c.query("select public.trc_arena_restore_queue_group($1::jsonb, $2::uuid)", [
    JSON.stringify([
      {
        user_id: a,
        mode: "duel_1v1",
        collection_id: "global",
        rating: 1000,
        enqueued_at: t1,
      },
    ]),
    failedMatch,
  ]);
  const keptNewer = await c.query(
    "select match_id from public.trc_arena_queue_assignments where user_id = $1",
    [a]
  );
  if (keptNewer.rows[0]?.match_id !== newerMatch) {
    throw new Error("restore with mismatched p_match_id deleted a newer active assignment");
  }

  // 20261292 hardening: stale queue ticket pruner removes old rows and keeps fresh ones.
  await c.query("delete from public.trc_arena_queue_tickets where user_id = any($1::uuid[])", [[a, b]]);
  await c.query(
    `insert into public.trc_arena_queue_tickets (user_id, mode, collection_id, rating, enqueued_at)
     values ($1, 'duel_1v1', 'global', 1000, now() - interval '2 hours'),
            ($2, 'duel_1v1', 'global', 1000, now())`,
    [a, b]
  );
  const pruned = await c.query("select public.trc_arena_prune_stale_queue_tickets(900) as n");
  if (Number(pruned.rows[0].n) < 1) {
    throw new Error("stale ticket pruner did not prune expired ticket");
  }
  const remain = await c.query(
    "select user_id from public.trc_arena_queue_tickets where user_id = any($1::uuid[])",
    [[a, b]]
  );
  if (remain.rows.length !== 1 || remain.rows[0].user_id !== b) {
    throw new Error("stale ticket pruner removed the wrong ticket");
  }

  console.log("PASS arena queue claim releases finished matches, keeps live ones, and enforces 20261292 hardening");
} finally {
  await c.query("delete from public.trc_arena_queue_assignments where user_id = any($1::uuid[])", [[a, b, d]]).catch(() => {});
  await c.query("delete from public.trc_arena_queue_tickets where user_id = any($1::uuid[])", [[a, b, d]]).catch(() => {});
  await c
    .query("delete from public.trc_arena_matches where id = any($1::uuid[])", [
      [matchOk, matchAgain, matchDone, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb8"],
    ])
    .catch(() => {});
  await c.end();
}
