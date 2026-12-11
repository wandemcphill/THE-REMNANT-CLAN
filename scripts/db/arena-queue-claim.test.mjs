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

async function seedUser(id, name, role = "member") {
  await c.query("insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing", [
    id,
    `${name}@queue-test.invalid`,
  ]);
  await c.query(
    `insert into public.profiles (id, username, display_name, role)
     values ($1, $2, $3, $4)
     on conflict (id) do nothing`,
    [id, name, name, role]
  );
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

  console.log("PASS arena queue claim is all-or-nothing");
} finally {
  await c.query("delete from public.trc_arena_queue_assignments where user_id = any($1::uuid[])", [[a, b, d]]).catch(() => {});
  await c.query("delete from public.trc_arena_queue_tickets where user_id = any($1::uuid[])", [[a, b, d]]).catch(() => {});
  await c.end();
}
